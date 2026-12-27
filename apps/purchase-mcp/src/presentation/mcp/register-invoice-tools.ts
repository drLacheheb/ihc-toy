import {
  DESTRUCTIVE_ANNOTATIONS,
  executeTool,
  IDEMPOTENT_WRITE_ANNOTATIONS,
  READ_ONLY_ANNOTATIONS,
  WRITE_ANNOTATIONS
} from '@ihc/mcp-kit'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import type { InvoiceUseCases, PdfUseCases } from '../../application'
import {
  createInvoiceOutput,
  createLineInputSchema,
  deleteInvoiceOutput,
  downloadInvoicePdfOutput,
  invoiceHeaderInputSchema,
  pdfDocumentTypeSchema,
  previewInvoiceOutput,
  reportLanguageSchema,
  updateInvoiceOutput,
  updateLineInputSchema
} from './invoice-schemas'
import { registerBatchTools } from './register-batch-tools'

const previewInvoiceInputSchema = {
  ...invoiceHeaderInputSchema,
  lines: z.array(createLineInputSchema).min(1).describe('One or more invoice line items')
}

const createInvoiceInputSchema = {
  ...invoiceHeaderInputSchema,
  lines: z.array(createLineInputSchema).min(1).describe('One or more invoice line items'),
  previewToken: z
    .string()
    .trim()
    .min(1)
    .describe('Exact previewToken returned by ihc_preview_purchase_invoice for these details'),
  confirm: z
    .boolean()
    .describe('Must be true ONLY after showing preview totals and getting explicit user approval'),
  allowShortShelfLife: z
    .boolean()
    .optional()
    .describe('Set true only after user explicitly approves a short shelf-life warning')
}

const updateInvoiceInputSchema = {
  ...invoiceHeaderInputSchema,
  lines: z.array(updateLineInputSchema).min(1).describe('Updated invoice line items'),
  invoiceId: z
    .number()
    .int()
    .positive()
    .describe('Existing ERP Purchase Invoice ID from ihc_inspect_invoices'),
  confirm: z
    .boolean()
    .describe('Must be true ONLY after explicit user approval of the planned update'),
  allowShortShelfLife: z
    .boolean()
    .optional()
    .describe('Set true only after user approves a short shelf-life warning')
}

function registerPreviewInvoice(server: McpServer, invoices: InvoiceUseCases): void {
  server.registerTool(
    'ihc_preview_purchase_invoice',
    {
      title: 'Validate and Preview Purchase Invoice',
      description: [
        'Read-only preview: applies clinic defaults (invoiceSeries 1, Main Store 144, DZ, Cash), auto-fills missing item units and names from ERP, calculates exact totals, checks duplicate invoice numbers, expiry rules, and >25% price anomalies, and returns a previewToken when valid.',
        'Always call this first, show the preview table to the user, and wait for approval before calling ihc_create_purchase_invoice with the returned previewToken.'
      ].join(' '),
      inputSchema: previewInvoiceInputSchema,
      outputSchema: previewInvoiceOutput,
      annotations: READ_ONLY_ANNOTATIONS
    },
    executeTool((args) => invoices.previewInvoice(args))
  )
}

function registerCreateInvoice(server: McpServer, invoices: InvoiceUseCases): void {
  server.registerTool(
    'ihc_create_purchase_invoice',
    {
      title: 'Create Accounting Purchase Invoice',
      description: [
        'Create a new accounting Purchase Invoice in ERP (does NOT touch warehouse stock) and return both invoiceId and ERP invoiceNumber.',
        'Applies clinic defaults (invoiceSeries 1, Main Store 144) and auto-fills missing item units automatically.',
        'ALWAYS preview via ihc_preview_purchase_invoice and get explicit user approval before calling with confirm=true and the exact previewToken. For batches, submit one invoice at a time.'
      ].join(' '),
      inputSchema: createInvoiceInputSchema,
      outputSchema: createInvoiceOutput,
      annotations: WRITE_ANNOTATIONS
    },
    executeTool((args) => invoices.createInvoice(args))
  )
}

function registerUpdateInvoice(server: McpServer, invoices: InvoiceUseCases): void {
  server.registerTool(
    'ihc_update_purchase_invoice',
    {
      title: 'Update Unposted Purchase Invoice',
      description: [
        'Update an existing unposted Purchase Invoice by invoiceId (blocks GL-posted invoices).',
        'Call ihc_inspect_invoices (mode="detail") first to get each lineId.',
        'Use action="add" for added lines, "update" with lineId for changed qty/price, "remove" with lineId to delete, and "keep" for unchanged. To change item or unit, remove the old lineId and add a new line.'
      ].join(' '),
      inputSchema: updateInvoiceInputSchema,
      outputSchema: updateInvoiceOutput,
      annotations: WRITE_ANNOTATIONS
    },
    executeTool((args) => invoices.updateInvoice(args))
  )
}

function registerDeleteInvoice(server: McpServer, invoices: InvoiceUseCases): void {
  server.registerTool(
    'ihc_delete_purchase_invoice',
    {
      title: 'Delete Unposted Purchase Invoice',
      description: [
        'Permanently delete an unposted Purchase Invoice by invoiceId (blocks GL-posted invoices).',
        'ONLY call after explicit user confirmation with confirm=true.'
      ].join(' '),
      inputSchema: {
        invoiceId: z
          .number()
          .int()
          .positive()
          .describe('Existing ERP Purchase Invoice ID to delete'),
        confirm: z
          .boolean()
          .describe('Must be true ONLY after explicit user approval to permanently delete')
      },
      outputSchema: deleteInvoiceOutput,
      annotations: DESTRUCTIVE_ANNOTATIONS
    },
    executeTool((args) => invoices.deleteInvoice(args))
  )
}

const downloadInvoicePdfInputSchema = {
  invoiceId: z
    .number()
    .int()
    .positive()
    .optional()
    .describe('Single ERP Purchase Invoice ID (omit when passing invoiceIds)'),
  invoiceIds: z
    .array(z.number().int().positive())
    .min(1)
    .max(200)
    .optional()
    .describe(
      'Multiple ERP Purchase Invoice IDs to export as ONE merged official PDF in a single call'
    ),
  language: reportLanguageSchema
    .optional()
    .describe('Report language: ar (default), fr (French), or en (English)'),
  outputDir: z
    .string()
    .trim()
    .min(1)
    .describe('Local folder where the PDF will be saved (supports ~/)'),
  filename: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      'Optional filename override (defaults to purchase-invoice-<id>-<lang>.pdf or purchase-invoices-<first>-to-<last>-<lang>.pdf)'
    ),
  documentType: pdfDocumentTypeSchema
    .optional()
    .describe('Optional: invoice (default) or inventory_receipt'),
  inventoryReceiptId: z
    .number()
    .int()
    .positive()
    .optional()
    .describe('Optional direct inventory receipt ID when documentType="inventory_receipt"'),
  inventoryReceiptIds: z
    .array(z.number().int().positive())
    .min(1)
    .max(200)
    .optional()
    .describe('Optional multiple direct inventory receipt IDs for a merged receipt PDF')
}

function registerDownloadInvoicePdf(server: McpServer, pdfs: PdfUseCases): void {
  server.registerTool(
    'ihc_download_invoice_pdf',
    {
      title: 'Download Purchase Invoice PDF (Single or Merged Batch)',
      description: [
        'Download an official ERP Purchase Invoice PDF in ar (default), fr, or en and save it to outputDir.',
        'Pass invoiceId for one invoice OR invoiceIds ([id1, id2, ...]) to export an entire batch as ONE merged multi-page PDF natively from ERP in a single call (cross-platform, no external PDF tools needed).'
      ].join(' '),
      inputSchema: downloadInvoicePdfInputSchema,
      outputSchema: downloadInvoicePdfOutput,
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS
    },
    executeTool((args) => pdfs.downloadInvoicePdf(args))
  )
}

export function registerInvoiceTools(
  server: McpServer,
  invoices: InvoiceUseCases,
  pdfs: PdfUseCases
): void {
  registerPreviewInvoice(server, invoices)
  registerCreateInvoice(server, invoices)
  registerBatchTools(server, invoices)
  registerUpdateInvoice(server, invoices)
  registerDeleteInvoice(server, invoices)
  registerDownloadInvoicePdf(server, pdfs)
}
