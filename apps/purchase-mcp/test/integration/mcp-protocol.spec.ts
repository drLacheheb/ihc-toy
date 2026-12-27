import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'

import { buildIhcPurchaseMcpServer } from '../../src/container'
import { DEFAULT_CLINIC_IDS } from '../../src/domain'
import { DEFAULTS_RESOURCE_URI } from '../../src/presentation/mcp'
import { FakeErpGateway } from '../mocks/FakeErpGateway'
import { FakeLocalFileGateway } from '../mocks/FakeLocalFileGateway'

async function connectInMemoryMcp() {
  const erp = new FakeErpGateway()
  const files = new FakeLocalFileGateway()
  const server = buildIhcPurchaseMcpServer(
    {
      baseUrl: 'http://mock-erp.local:800',
      username: 'buyer1',
      password: 'test-only-password',
      timeoutMs: 10_000,
      dryRun: false,
      defaults: DEFAULT_CLINIC_IDS
    },
    { erp, files }
  )
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test-client', version: '1.0.0' })
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
  return { client, server, erp }
}

describe('ERP Purchase MCP protocol surface', () => {
  it('namespaces all 12 tools with outputSchema, annotations, resource, and prompt', async () => {
    const { client, server } = await connectInMemoryMcp()
    try {
      const { tools } = await client.listTools()
      expect(tools).toHaveLength(12)
      expect(tools.every((tool) => tool.name.startsWith('ihc_'))).toBe(true)
      expect(tools.every((tool) => Boolean(tool.outputSchema))).toBe(true)

      const readOnlyCount = tools.filter((tool) => tool.annotations?.readOnlyHint === true).length
      expect(readOnlyCount).toBe(7)

      const destructive = tools
        .filter((tool) => tool.annotations?.destructiveHint === true)
        .map((tool) => tool.name)
      expect(destructive).toEqual(['ihc_delete_purchase_invoice'])

      const createTool = tools.find((tool) => tool.name === 'ihc_create_purchase_invoice')
      const createProps = Object.keys(createTool?.inputSchema.properties ?? {})
      const createRequired = createTool?.inputSchema.required ?? []
      expect(createProps).not.toContain('createInventoryDoc')
      expect(createProps).not.toContain('boxFile')
      expect(createProps).not.toContain('runLiveChecks')
      expect(createProps).not.toContain('supplierName')
      expect(createProps).toContain('invoiceSeries')
      expect(createProps).toContain('supplierInvoiceNumber')
      expect(createProps).toContain('dueDate')
      expect(createRequired).toEqual(
        expect.arrayContaining(['supplierId', 'lines', 'previewToken', 'confirm'])
      )
      expect(tools.some((t) => t.name === 'ihc_search_suppliers')).toBe(true)
      expect(tools.some((t) => t.name === 'ihc_search_items')).toBe(true)
      expect(tools.some((t) => t.name === 'ihc_preview_purchase_invoices_batch')).toBe(true)
      expect(tools.some((t) => t.name === 'ihc_create_purchase_invoices_batch')).toBe(true)

      const { resources } = await client.listResources()
      expect(resources.map((r) => r.uri)).toEqual([DEFAULTS_RESOURCE_URI])

      const { prompts } = await client.listPrompts()
      expect(prompts.map((p) => p.name)).toEqual(['add_purchase_invoice'])
    } finally {
      await Promise.all([client.close(), server.close()])
    }
  })

  it('executes stateless preview, create, update, and delete flows with safety guards', async () => {
    const { client, server } = await connectInMemoryMcp()
    try {
      const invoiceArgs = {
        supplierId: 42,
        supplierInvoiceNumber: 'INV-501',
        lines: [{ itemId: 3002, quantity: 4, unitPrice: 400 }]
      }

      const preview = await client.callTool({
        name: 'ihc_preview_purchase_invoice',
        arguments: invoiceArgs
      })
      const previewData = preview.structuredContent as { previewToken?: string }
      expect(preview.structuredContent).toMatchObject({
        isValid: true,
        readyToSubmit: true,
        preview: { invoiceSeries: 1, supplierName: 'PharmaDist DZ' }
      })
      expect(previewData.previewToken).toMatch(/^pv_[0-9a-f]{16}$/)

      const blocked = await client.callTool({
        name: 'ihc_create_purchase_invoice',
        arguments: { ...invoiceArgs, previewToken: previewData.previewToken, confirm: false }
      })
      expect(blocked.isError).toBe(true)

      const tampered = await client.callTool({
        name: 'ihc_create_purchase_invoice',
        arguments: { ...invoiceArgs, previewToken: 'pv_deadbeefdeadbeef', confirm: true }
      })
      expect(tampered.isError).toBe(true)

      const created = await client.callTool({
        name: 'ihc_create_purchase_invoice',
        arguments: { ...invoiceArgs, previewToken: previewData.previewToken, confirm: true }
      })
      expect(created.structuredContent).toMatchObject({
        created: true,
        invoiceId: 9001,
        invoiceNumber: 1599
      })

      const updated = await client.callTool({
        name: 'ihc_update_purchase_invoice',
        arguments: {
          ...invoiceArgs,
          invoiceId: 9001,
          lines: [{ lineId: 501, action: 'update', itemId: 3002, quantity: 5, unitPrice: 400 }],
          confirm: true
        }
      })
      expect(updated.structuredContent).toMatchObject({ updated: true, invoiceId: 9001 })

      const deleted = await client.callTool({
        name: 'ihc_delete_purchase_invoice',
        arguments: { invoiceId: 9001, confirm: true }
      })
      expect(deleted.structuredContent).toMatchObject({ deleted: true, invoiceId: 9001 })
    } finally {
      await Promise.all([client.close(), server.close()])
    }
  })

  it('executes batch preview and sequential create over MCP', async () => {
    const { client, server } = await connectInMemoryMcp()
    try {
      const batchArgs = [
        {
          supplierId: 42,
          supplierInvoiceNumber: 'B-1',
          lines: [{ itemId: 3002, quantity: 2, unitPrice: 400 }]
        },
        {
          supplierId: 42,
          supplierInvoiceNumber: 'B-2',
          lines: [{ itemId: 3002, quantity: 3, unitPrice: 400 }]
        }
      ]
      const batchPreview = await client.callTool({
        name: 'ihc_preview_purchase_invoices_batch',
        arguments: { invoices: batchArgs }
      })
      const bp = batchPreview.structuredContent as {
        allValid: boolean
        items: { previewToken: string }[]
      }
      expect(bp.allValid).toBe(true)

      const batchCreated = await client.callTool({
        name: 'ihc_create_purchase_invoices_batch',
        arguments: {
          confirm: true,
          invoices: batchArgs.map((inv, idx) => ({
            ...inv,
            previewToken: bp.items[idx]?.previewToken ?? ''
          }))
        }
      })
      expect(batchCreated.structuredContent).toMatchObject({
        completed: true,
        submittedCount: 2,
        invoiceIds: [9001, 9002],
        invoiceNumbers: [1599, 1600]
      })
    } finally {
      await Promise.all([client.close(), server.close()])
    }
  })

  it('downloads merged PDF defaulting to ar, serves resource, and renders prompt', async () => {
    const { client, server } = await connectInMemoryMcp()
    try {
      const pdf = await client.callTool({
        name: 'ihc_download_invoice_pdf',
        arguments: {
          invoiceIds: [9001, 9002],
          outputDir: '/tmp/ihc-out'
        }
      })
      expect(pdf.structuredContent).toMatchObject({
        documentType: 'invoice',
        language: 'ar',
        documentId: 9001,
        documentIds: [9001, 9002],
        invoiceCount: 2,
        filename: 'purchase-invoices-9001-to-9002-ar.pdf'
      })

      const resource = await client.readResource({ uri: DEFAULTS_RESOURCE_URI })
      expect(resource.contents[0]?.mimeType).toBe('application/json')

      const prompt = await client.getPrompt({
        name: 'add_purchase_invoice',
        arguments: { sourceDescription: 'supplier invoice photo' }
      })
      expect(prompt.messages[0]?.role).toBe('user')
    } finally {
      await Promise.all([client.close(), server.close()])
    }
  })
})
