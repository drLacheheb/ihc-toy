import { normalizeIsoDate, todayIsoDate } from '@ihc/erp-core'

import { calculateLineAmounts, recalculateInvoice } from './calculator'
import type {
  ClinicDefaults,
  InvoiceLineAction,
  InvoiceLineInput,
  PurchaseInvoice,
  PurchaseInvoiceInput,
  PurchaseInvoiceLine
} from './types'

const ZERO_TOTALS = {
  lineCount: 0,
  totalInvoice: 0,
  totalCashDiscount: 0,
  totalSalesTax: 0,
  invoiceNet: 0,
  invoiceTotalEquivalent: 0,
  invoiceNetEquivalent: 0
} as const

function trimStr(value: string | undefined): string {
  return value ? value.trim() : ''
}

function nullableId(
  value: number | null | undefined,
  fallback: number | null = null
): number | null {
  return value === undefined ? fallback : value
}

function resolveLineAction(input: InvoiceLineInput, lineId: number): InvoiceLineAction {
  if (input.action !== undefined) {
    return input.action
  }
  return lineId > 0 ? 'update' : 'add'
}

function buildLine(
  input: InvoiceLineInput,
  lineNumber: number,
  currencyRate: number
): PurchaseInvoiceLine {
  const lineId = input.lineId ?? 0
  return {
    lineNumber,
    lineId,
    action: resolveLineAction(input, lineId),
    itemId: nullableId(input.itemId),
    itemCode: trimStr(input.itemCode),
    itemName: trimStr(input.itemName),
    requiresExpiryDate: Boolean(input.requiresExpiryDate),
    minShelfLife: nullableId(input.minShelfLife),
    minShelfLifeUnit: input.minShelfLifeUnit ?? null,
    unitId: nullableId(input.unitId),
    unitName: trimStr(input.unitName),
    warehouseId: nullableId(input.warehouseId),
    warehouseName: trimStr(input.warehouseName),
    recipientId: nullableId(input.recipientId),
    recipientName: trimStr(input.recipientName),
    quantity: input.quantity ?? 0,
    unitPrice: input.unitPrice ?? 0,
    lastUnitPrice: nullableId(input.lastUnitPrice),
    unitRetailPrice: nullableId(input.unitRetailPrice),
    discountPercent: input.discountPercent ?? 0,
    vatPercent: input.vatPercent ?? 0,
    batch: trimStr(input.batch),
    lot: trimStr(input.lot),
    expiryDate: normalizeIsoDate(input.expiryDate),
    notes: trimStr(input.notes),
    computed: calculateLineAmounts(input, currencyRate)
  }
}

function buildHeaderIdentity(
  input: PurchaseInvoiceInput,
  d: ClinicDefaults,
  referenceDate: Date | undefined
) {
  return {
    invoiceId: nullableId(input.invoiceId),
    branchId: input.branchId ?? d.branchId,
    invoiceTypeId: input.invoiceTypeId ?? d.invoiceTypeId,
    supplierId: nullableId(input.supplierId),
    supplierName: trimStr(input.supplierName),
    purchaseAgentId: input.purchaseAgentId ?? d.purchaseAgentId,
    invoiceDate: normalizeIsoDate(input.invoiceDate) ?? todayIsoDate(referenceDate),
    dueDate: normalizeIsoDate(input.dueDate),
    invoiceNumber: input.invoiceNumber ?? 0,
    invoiceSeries: input.invoiceSeries ?? d.invoiceSeries
  }
}

function buildHeaderOrgAndCurrency(input: PurchaseInvoiceInput, d: ClinicDefaults) {
  return {
    supplierInvoiceNumber: trimStr(input.supplierInvoiceNumber),
    purchaseOrderNumber: trimStr(input.purchaseOrderNumber),
    paymentTermId: nullableId(input.paymentTermId, d.paymentTermId),
    integrationId: nullableId(input.integrationId, d.integrationId),
    departmentId: nullableId(input.departmentId, d.departmentId),
    warehouseId: nullableId(input.warehouseId, d.warehouseId),
    warehouseName: trimStr(input.warehouseName),
    recipientId: nullableId(input.recipientId, d.recipientId),
    recipientName: trimStr(input.recipientName),
    currencyId: input.currencyId ?? d.currencyId,
    currencyRate: input.currencyRate ?? d.currencyRate,
    mainCurrencyRate: input.mainCurrencyRate ?? d.mainCurrencyRate,
    notes: trimStr(input.notes)
  }
}

export function buildPurchaseInvoice(
  input: PurchaseInvoiceInput,
  defaults: ClinicDefaults,
  referenceDate?: Date
): PurchaseInvoice {
  const identity = buildHeaderIdentity(input, defaults, referenceDate)
  const org = buildHeaderOrgAndCurrency(input, defaults)
  const lines = input.lines.map((line, index) => buildLine(line, index + 1, org.currencyRate))
  return recalculateInvoice({
    ...identity,
    ...org,
    lines,
    totals: ZERO_TOTALS
  })
}
