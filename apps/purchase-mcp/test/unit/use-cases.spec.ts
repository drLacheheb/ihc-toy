import { describe, expect, it } from 'vitest'

import {
  createInvoiceUseCases,
  createLookupUseCases,
  createPdfUseCases
} from '../../src/application'
import { DEFAULT_CLINIC_IDS, type PurchaseInvoiceInput } from '../../src/domain'
import { FakeErpGateway } from '../mocks/FakeErpGateway'
import { FakeLocalFileGateway } from '../mocks/FakeLocalFileGateway'

function setupUseCases() {
  const erp = new FakeErpGateway()
  const files = new FakeLocalFileGateway()
  return {
    erp,
    files,
    lookups: createLookupUseCases({ erp, defaults: DEFAULT_CLINIC_IDS }),
    invoices: createInvoiceUseCases({ erp, defaults: DEFAULT_CLINIC_IDS }),
    pdfs: createPdfUseCases({ erp, files })
  }
}

function sampleInvoiceInput(supplierInvoiceNumber: string): PurchaseInvoiceInput {
  return {
    supplierId: 42,
    supplierName: 'PharmaDist DZ',
    supplierInvoiceNumber,
    invoiceDate: '2026-12-24',
    lines: [
      {
        itemId: 3001,
        itemCode: 'PH-101',
        itemName: 'Paracetamol 1g',
        requiresExpiryDate: true,
        minShelfLife: 6,
        minShelfLifeUnit: 'Month',
        unitId: 1,
        unitName: 'Box',
        quantity: 10,
        unitPrice: 200,
        vatPercent: 9,
        expiryDate: '2027-02-01'
      },
      {
        itemId: 3002,
        itemCode: 'PH-102',
        itemName: 'Sterile Gauze',
        unitId: 1,
        unitName: 'Pack',
        quantity: 5,
        unitPrice: 400,
        vatPercent: 19
      }
    ]
  }
}

describe('ERP application use cases', () => {
  it('resolves suppliers, items, and clean paginated invoice inspection results', async () => {
    const { lookups } = setupUseCases()
    const sup = await lookups.lookupSuppliers({ query: 'Pharma', includeSupplierDefaults: true })
    expect(sup.count).toBe(1)
    expect(sup.supplierDefaults).toMatchObject({ PaymentTermId: 3 })

    const items = await lookups.lookupItems({ itemId: 3001, includeUnitsAndPrice: true })
    expect(items.checkedUnitId).toBe(1)
    expect(items.lastUnitPrice).toBe(120)

    const list = await lookups.inspectInvoices({ mode: 'list', limit: 10 })
    expect(list.count).toBe(1)
    expect(list.invoices?.[0]).toMatchObject({
      invoiceId: 8471,
      invoiceNumber: 1598,
      invoiceSeries: 1,
      supplierName: 'PharmaDist DZ',
      subtotal: 1600,
      netTotal: 1600,
      isPosted: false
    })

    const detail = await lookups.inspectInvoices({ mode: 'detail', invoiceId: 8471 })
    expect(detail.details?.[0]).toMatchObject({
      lineId: 501,
      itemId: 3001,
      itemCode: 'PH-101',
      itemName: 'Paracetamol 1g',
      unitId: 1,
      unitName: 'Box',
      warehouseId: 144,
      quantity: 10,
      subtotal: 2000,
      vatAmount: 180,
      netTotal: 2180,
      notes: 'Line note'
    })
  })

  it('auto-hydrates missing unit, notes, and supplier names and flags warnings', async () => {
    const { invoices } = setupUseCases()
    const minimalPreview = await invoices.previewInvoice({
      supplierId: 42,
      supplierInvoiceNumber: 'FAC-AUTO-1',
      invoiceDate: '2026-12-24',
      notes: 'Supplier header note',
      lines: [{ itemId: 3002, quantity: 3, unitPrice: 400, notes: 'Paper item note' }]
    })
    expect(minimalPreview.isValid).toBe(true)
    expect(minimalPreview.preview.invoiceSeries).toBe(1)
    expect(minimalPreview.preview.supplierName).toBe('PharmaDist DZ')
    expect(minimalPreview.preview.notes).toBe('Supplier header note')
    expect(minimalPreview.totals).toEqual({
      lineCount: 1,
      subtotal: 1200,
      totalDiscount: 0,
      totalVat: 0,
      netTotal: 1200
    })
    expect(minimalPreview.preview.lines[0]).toMatchObject({
      itemCode: 'PH-102',
      itemName: 'Sterile Gauze',
      unitId: 1,
      unitName: 'Pack',
      subtotal: 1200,
      netTotal: 1200,
      notes: 'Paper item note'
    })
    expect(minimalPreview.nextAction).toContain('STOP')
    expect(minimalPreview.previewToken).toMatch(/^pv_[0-9a-f]{16}$/)

    const dupReport = await invoices.previewInvoice(sampleInvoiceInput('DUP-001'))
    expect(dupReport.isValid).toBe(false)
    expect(dupReport.previewToken).toBeNull()
    expect(dupReport.errors.some((e) => e.code === 'duplicate_supplier_invoice')).toBe(true)
    expect(dupReport.warnings.some((w) => w.code === 'price_variance')).toBe(true)
    expect(dupReport.warnings.some((w) => w.code === 'short_shelf_life')).toBe(true)
  })

  it('skips redundant price fetches on create and handles shelf-life approval', async () => {
    const { erp, invoices } = setupUseCases()
    erp.requireExpiryOverride = true

    const validInput = sampleInvoiceInput('FAC-2026-999')
    const validPreview = await invoices.previewInvoice(validInput)
    const token = validPreview.previewToken ?? ''
    const callsBeforeCreate = erp.lastUnitPriceCalls
    const firstAttempt = await invoices.createInvoice({
      ...validInput,
      previewToken: token,
      confirm: true
    })
    expect(firstAttempt.needsShortShelfLifeApproval).toBe(true)
    expect(firstAttempt.created).toBe(false)
    expect(erp.lastUnitPriceCalls).toBe(callsBeforeCreate)

    const finalSubmit = await invoices.createInvoice({
      ...validInput,
      previewToken: token,
      confirm: true,
      allowShortShelfLife: true
    })
    expect(finalSubmit.created).toBe(true)
    expect(finalSubmit.invoiceId).toBe(9001)
    expect(finalSubmit.invoiceNumber).toBe(1599)
    expect(erp.submittedInvoices).toHaveLength(1)
  })

  it('blocks unconfirmed or stale-token submits and supports dry-run mode', async () => {
    const { erp, invoices } = setupUseCases()
    erp.dryRun = true

    const input: PurchaseInvoiceInput = {
      supplierId: 42,
      supplierInvoiceNumber: 'DRY-1',
      lines: [{ itemId: 3002, itemName: 'Sterile Gauze', unitId: 1, quantity: 2, unitPrice: 400 }]
    }
    const preview = await invoices.previewInvoice(input)
    const token = preview.previewToken ?? ''
    await expect(
      invoices.createInvoice({ ...input, previewToken: token, confirm: false })
    ).rejects.toThrow(/confirm must be true/)
    await expect(
      invoices.createInvoice({ ...input, previewToken: 'pv_0000000000000000', confirm: true })
    ).rejects.toThrow(/Invalid or stale previewToken/)

    const res = await invoices.createInvoice({ ...input, previewToken: token, confirm: true })
    expect(res.dryRun).toBe(true)
    expect(res.created).toBe(false)
    expect(res.invoiceNumber).toBeNull()
    expect(erp.submittedInvoices).toHaveLength(0)
  })

  it('updates and deletes unposted invoices while blocking GL-posted ones', async () => {
    const { erp, invoices } = setupUseCases()
    const baseInput: PurchaseInvoiceInput = {
      supplierId: 42,
      supplierInvoiceNumber: 'FAC-8471',
      lines: [
        { lineId: 501, action: 'update', itemId: 3002, unitId: 1, quantity: 3, unitPrice: 400 },
        { lineId: 502, action: 'remove' }
      ]
    }
    await expect(
      invoices.updateInvoice({ ...baseInput, invoiceId: 7777, confirm: true })
    ).rejects.toThrow(/GL-posted/)
    await expect(invoices.deleteInvoice({ invoiceId: 7777, confirm: true })).rejects.toThrow(
      /GL-posted/
    )

    const updated = await invoices.updateInvoice({
      ...baseInput,
      invoiceId: 8471,
      confirm: true
    })
    expect(updated.updated).toBe(true)
    expect(updated.invoiceId).toBe(8471)
    expect(erp.updatedInvoices).toHaveLength(1)

    const deleted = await invoices.deleteInvoice({ invoiceId: 8471, confirm: true })
    expect(deleted.deleted).toBe(true)
    expect(erp.deletedInvoiceIds).toEqual([8471])
  })

  it('downloads single and merged multi-invoice PDFs defaulting to ar', async () => {
    const { erp, files, pdfs } = setupUseCases()
    const invPdf = await pdfs.downloadInvoicePdf({
      invoiceId: 9001,
      outputDir: '/tmp/ihc-pdfs'
    })
    expect(invPdf.language).toBe('ar')
    expect(invPdf.filename).toBe('purchase-invoice-9001-ar.pdf')
    expect(invPdf.documentId).toBe(9001)
    expect(invPdf.documentIds).toEqual([9001])
    expect(invPdf.invoiceCount).toBe(1)

    const mergedPdf = await pdfs.downloadInvoicePdf({
      invoiceIds: [9001, 9002, 9001],
      outputDir: '/tmp/ihc-pdfs'
    })
    expect(mergedPdf.filename).toBe('purchase-invoices-9001-to-9002-ar.pdf')
    expect(mergedPdf.documentIds).toEqual([9001, 9002])
    expect(mergedPdf.invoiceCount).toBe(2)

    const receiptPdf = await pdfs.downloadInvoicePdf({
      documentType: 'inventory_receipt',
      invoiceId: 9001,
      language: 'fr',
      outputDir: '/tmp/ihc-pdfs'
    })
    expect(receiptPdf.documentId).toBe(4401)
    expect(receiptPdf.filename).toBe('inventory-receipt-4401-fr.pdf')
    expect(files.written).toHaveLength(3)
    expect(erp.downloadedReports[2]).toEqual({
      documentType: 'inventory_receipt',
      documentIds: [4401],
      language: 'fr'
    })

    await expect(
      pdfs.downloadInvoicePdf({
        documentType: 'inventory_receipt',
        invoiceId: 9999,
        outputDir: '/tmp/ihc-pdfs'
      })
    ).rejects.toThrow(/no linked inventory receipt/)
  })
})
