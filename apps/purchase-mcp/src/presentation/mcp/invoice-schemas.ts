import { z } from 'zod'

import { invoiceTotalsOutput } from './schemas'

const optionalLineFields = {
  unitId: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe('Optional unit ID — omit to auto-fill the item default unit from ERP'),
  vatPercent: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .describe('Optional VAT / TVA rate % (e.g. 0, 9, or 19; defaults to 0)'),
  discountPercent: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .describe('Optional line discount % (0–100; defaults to 0)'),
  expiryDate: z
    .string()
    .nullable()
    .optional()
    .describe('Expiry date in YYYY-MM-DD or dd/MM/yyyy (required when requiresExpiryDate=true)'),
  batch: z.string().optional().describe('Optional batch number'),
  lot: z.string().optional().describe('Optional lot code'),
  notes: z.string().optional().describe('Optional line note')
}

export const createLineInputSchema = z.object({
  itemId: z.number().int().positive().describe('ERP item ID from ihc_search_items'),
  quantity: z.number().positive().describe('Purchased quantity (> 0)'),
  unitPrice: z
    .number()
    .min(0)
    .describe('Exact unit price printed on the paper invoice (before VAT/discounts)'),
  ...optionalLineFields
})

export const updateLineInputSchema = z.object({
  lineId: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe('Existing lineId from ihc_inspect_invoices (mode="detail"); omit or 0 for add'),
  action: z
    .enum(['add', 'update', 'remove', 'keep'])
    .optional()
    .describe('Line action: add, update (with lineId), remove (with lineId), or keep'),
  itemId: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe('ERP item ID from ihc_search_items (omit only when action="remove")'),
  quantity: z.number().positive().optional().describe('Purchased quantity (> 0)'),
  unitPrice: z
    .number()
    .min(0)
    .optional()
    .describe('Exact unit price printed on the paper invoice (before VAT/discounts)'),
  ...optionalLineFields
})

export const invoiceHeaderInputSchema = {
  supplierId: z.number().int().positive().describe('ERP supplier ID from ihc_search_suppliers'),
  supplierInvoiceNumber: z.string().optional().describe('Paper supplier invoice reference number'),
  invoiceDate: z
    .string()
    .optional()
    .describe('Invoice date in YYYY-MM-DD or dd/MM/yyyy (defaults to today)'),
  dueDate: z
    .string()
    .nullable()
    .optional()
    .describe('Optional due date in YYYY-MM-DD or dd/MM/yyyy (defaults to invoiceDate)'),
  purchaseOrderNumber: z.string().optional().describe('Optional manual PO / BC reference number'),
  notes: z.string().optional().describe('Optional invoice note'),
  invoiceSeries: z
    .number()
    .int()
    .positive()
    .optional()
    .describe('Optional numbering series (رقم الملف in ERP) — omit to use clinic default 1'),
  warehouseId: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe('Optional warehouse ID override — omit to use clinic default 144 (Main Store)'),
  paymentTermId: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe('Optional payment term override — omit to use clinic default 3 (Cash)'),
  currencyId: z
    .number()
    .int()
    .positive()
    .optional()
    .describe('Optional currency override — omit to use clinic default 3 (DZ)')
}

export const validationIssueOutput = z.object({
  severity: z.enum(['error', 'warning']),
  code: z.string(),
  field: z.string(),
  message: z.string(),
  lineNumber: z.number().int().nullable()
})

export const previewLineSummaryOutput = z.object({
  lineNumber: z.number().int(),
  itemId: z.number().int().nullable(),
  itemCode: z.string(),
  itemName: z.string(),
  unitId: z.number().int().nullable(),
  unitName: z.string(),
  warehouseId: z.number().int().nullable(),
  recipientId: z.number().int().nullable(),
  quantity: z.number(),
  unitPrice: z.number(),
  vatPercent: z.number(),
  subtotal: z.number(),
  vatAmount: z.number(),
  netTotal: z.number(),
  expiryDate: z.string().nullable(),
  batch: z.string(),
  lot: z.string(),
  notes: z.string()
})

export const previewInvoiceOutput = z.object({
  isValid: z.boolean(),
  readyToSubmit: z.boolean(),
  previewToken: z.string().nullable(),
  nextAction: z.string(),
  errors: z.array(validationIssueOutput),
  warnings: z.array(validationIssueOutput),
  liveChecksPerformed: z.array(z.string()),
  totals: invoiceTotalsOutput,
  preview: z.object({
    supplierId: z.number().int().nullable(),
    supplierName: z.string(),
    supplierInvoiceNumber: z.string(),
    purchaseOrderNumber: z.string(),
    invoiceDate: z.string(),
    dueDate: z.string(),
    branchId: z.number().int(),
    invoiceSeries: z.number().int(),
    warehouseId: z.number().int().nullable(),
    recipientId: z.number().int().nullable(),
    notes: z.string(),
    lines: z.array(previewLineSummaryOutput)
  })
})

export const createInvoiceOutput = z.object({
  created: z.boolean(),
  dryRun: z.boolean(),
  needsShortShelfLifeApproval: z.boolean(),
  invoiceId: z.number().int().nullable(),
  invoiceNumber: z.number().int().nullable(),
  message: z.string(),
  nextAction: z.string(),
  formFieldCount: z.number().int().optional(),
  endpoint: z.string().optional(),
  warnings: z.array(validationIssueOutput),
  totals: invoiceTotalsOutput
})

export const updateInvoiceOutput = z.object({
  updated: z.boolean(),
  dryRun: z.boolean(),
  needsShortShelfLifeApproval: z.boolean(),
  invoiceId: z.number().int(),
  message: z.string(),
  formFieldCount: z.number().int().optional(),
  endpoint: z.string().optional(),
  warnings: z.array(validationIssueOutput),
  totals: invoiceTotalsOutput
})

export const deleteInvoiceOutput = z.object({
  deleted: z.boolean(),
  dryRun: z.boolean(),
  invoiceId: z.number().int(),
  message: z.string(),
  endpoint: z.string().optional()
})

export const pdfDocumentTypeSchema = z.enum(['invoice', 'inventory_receipt'])
export const reportLanguageSchema = z.enum(['fr', 'ar', 'en'])

export const downloadInvoicePdfOutput = z.object({
  documentType: pdfDocumentTypeSchema,
  language: reportLanguageSchema,
  documentId: z.number().int(),
  documentIds: z.array(z.number().int()),
  invoiceCount: z.number().int().positive(),
  savedPath: z.string(),
  filename: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  contentType: z.string()
})
