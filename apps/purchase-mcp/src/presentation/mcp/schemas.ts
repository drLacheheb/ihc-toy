import { z } from 'zod'

export const referenceKindSchema = z.enum([
  'branches',
  'warehouses',
  'recipients',
  'departments',
  'currencies',
  'payment_terms',
  'accounting_links',
  'purchase_agents',
  'invoice_series',
  'invoice_type_defaults'
])

export const clinicDefaultsOutput = z.object({
  branchId: z.number().int(),
  invoiceTypeId: z.number().int(),
  currencyId: z.number().int(),
  paymentTermId: z.number().int(),
  accountingLinkId: z.number().int(),
  purchaseAgentId: z.number().int(),
  departmentId: z.number().int(),
  recipientId: z.number().int(),
  warehouseId: z.number().int(),
  invoiceSeries: z.number().int()
})

export const lookupOptionOutput = z.object({
  id: z.number().int(),
  name: z.string(),
  code: z.string().optional()
})

export const checkConnectionOutput = z.object({
  baseUrl: z.string(),
  credentialsConfigured: z.boolean(),
  username: z.string().nullable(),
  dryRun: z.boolean(),
  reachable: z.boolean(),
  authenticated: z.boolean(),
  loginPageStatus: z.number().int().nullable(),
  branches: z.array(lookupOptionOutput),
  error: z.string().nullable(),
  defaults: clinicDefaultsOutput
})

export const supplierOptionOutput = z.object({
  id: z.number().int(),
  name: z.string(),
  code: z.string(),
  organization: z.string()
})

export const lookupSuppliersOutput = z.object({
  count: z.number().int().nonnegative(),
  suppliers: z.array(supplierOptionOutput),
  supplierDefaults: z.record(z.string(), z.unknown()).nullable().optional(),
  accountingLink: z.record(z.string(), z.unknown()).nullable().optional()
})

export const itemOptionOutput = z.object({
  id: z.number().int(),
  code: z.string(),
  name: z.string(),
  description: z.string(),
  requiresExpiryDate: z.boolean(),
  minShelfLife: z.number().nullable(),
  minShelfLifeUnit: z.string().nullable(),
  defaultUnitId: z.number().int().nullable(),
  defaultUnitName: z.string(),
  unitGroupId: z.number().int().nullable(),
  isService: z.boolean(),
  unitRetailPrice: z.number().nullable()
})

export const unitOptionOutput = z.object({
  id: z.number().int(),
  name: z.string(),
  equivalent: z.number().nullable(),
  unitRetailPrice: z.number().nullable()
})

export const lookupItemsOutput = z.object({
  count: z.number().int().nonnegative(),
  items: z.array(itemOptionOutput),
  units: z.array(unitOptionOutput).optional(),
  checkedUnitId: z.number().int().nullable().optional(),
  lastUnitPrice: z.number().nullable().optional()
})

export const lookupReferenceDataOutput = z.object({
  kind: referenceKindSchema,
  count: z.number().int().nonnegative(),
  items: z.array(lookupOptionOutput).optional(),
  defaults: z.record(z.string(), z.unknown()).nullable().optional()
})

export const invoiceMasterSummaryOutput = z.object({
  invoiceId: z.number().int(),
  invoiceNumber: z.number().int().nullable(),
  invoiceSeries: z.number().int().nullable(),
  supplierName: z.string(),
  supplierInvoiceNumber: z.string(),
  date: z.string(),
  warehouseName: z.string(),
  currency: z.string(),
  subtotal: z.number(),
  netTotal: z.number(),
  isPosted: z.boolean(),
  createdBy: z.string(),
  notes: z.string()
})

export const invoiceDetailSummaryOutput = z.object({
  lineId: z.number().int(),
  itemId: z.number().int().nullable(),
  itemCode: z.string(),
  itemName: z.string(),
  unitId: z.number().int().nullable(),
  unitName: z.string(),
  warehouseId: z.number().int().nullable(),
  warehouseName: z.string(),
  quantity: z.number(),
  unitPrice: z.number(),
  lastUnitPrice: z.number().nullable(),
  vatPercent: z.number(),
  vatAmount: z.number(),
  subtotal: z.number(),
  netTotal: z.number(),
  expiryDate: z.string().nullable(),
  batch: z.string(),
  lot: z.string(),
  notes: z.string()
})

export const inspectInvoicesOutput = z.object({
  mode: z.enum(['list', 'detail', 'duplicate_check']),
  count: z.number().int().nonnegative().optional(),
  totalMatched: z.number().int().nonnegative().optional(),
  truncated: z.boolean().optional(),
  invoices: z.array(invoiceMasterSummaryOutput).optional(),
  details: z.array(invoiceDetailSummaryOutput).optional(),
  isUnique: z.boolean().optional(),
  message: z.string().optional()
})

export const invoiceTotalsOutput = z.object({
  lineCount: z.number().int().nonnegative(),
  subtotal: z.number(),
  totalDiscount: z.number(),
  totalVat: z.number(),
  netTotal: z.number()
})
