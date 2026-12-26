import { isBelowMinimumShelfLife } from '@ihc/erp-core'

import type { PurchaseInvoice, PurchaseInvoiceLine, ValidationIssue } from './types'

export const DEFAULT_PRICE_VARIANCE_WARN_PCT = 25

export interface ValidationBuckets {
  readonly errors: ValidationIssue[]
  readonly warnings: ValidationIssue[]
}

function pushError(
  out: ValidationBuckets,
  entry: { code: string; field: string; message: string; lineNumber?: number }
): void {
  out.errors.push({ severity: 'error', ...entry, lineNumber: entry.lineNumber ?? null })
}

function pushWarning(
  out: ValidationBuckets,
  entry: { code: string; field: string; message: string; lineNumber?: number }
): void {
  out.warnings.push({ severity: 'warning', ...entry, lineNumber: entry.lineNumber ?? null })
}

function isPositiveId(value: number | null): boolean {
  return value !== null && value > 0
}

function validateHeader(invoice: PurchaseInvoice, out: ValidationBuckets): void {
  if (!isPositiveId(invoice.supplierId)) {
    pushError(out, {
      code: 'missing_supplier',
      field: 'supplierId',
      message: 'Supplier ID is required. Use ihc_search_suppliers to pick a supplier.'
    })
  }
  if (invoice.invoiceSeries <= 0) {
    pushError(out, {
      code: 'missing_invoice_series',
      field: 'invoiceSeries',
      message: 'invoiceSeries must be a positive integer (default is 1).'
    })
  }
  if (!isPositiveId(invoice.integrationId)) {
    pushError(out, {
      code: 'missing_accounting_link',
      field: 'accountingLinkId',
      message: 'Accounting link ID is required by ERP.'
    })
  }
  if (invoice.supplierInvoiceNumber.trim().length === 0) {
    pushWarning(out, {
      code: 'empty_supplier_invoice_number',
      field: 'supplierInvoiceNumber',
      message:
        'supplierInvoiceNumber is empty; providing the paper invoice number enables duplicate checks.'
    })
  }
}

function validateLineIdentifiers(
  line: PurchaseInvoiceLine,
  invoice: PurchaseInvoice,
  out: ValidationBuckets
): void {
  const ln = line.lineNumber
  const label = line.itemName || line.itemCode
  if (!isPositiveId(line.itemId)) {
    pushError(out, {
      code: 'unresolved_item',
      field: 'itemId',
      lineNumber: ln,
      message: `Line ${String(ln)} ("${label}") has no ERP itemId.`
    })
  }
  if (!isPositiveId(line.unitId)) {
    pushError(out, {
      code: 'unresolved_unit',
      field: 'unitId',
      lineNumber: ln,
      message: `Line ${String(ln)} ("${label}") has no ERP unitId.`
    })
  }
  if (!isPositiveId(line.warehouseId ?? invoice.warehouseId)) {
    pushError(out, {
      code: 'missing_warehouse',
      field: 'warehouseId',
      lineNumber: ln,
      message: `Line ${String(ln)} has no warehouseId and invoice header warehouseId is unset.`
    })
  }
  if (!isPositiveId(line.recipientId ?? invoice.recipientId)) {
    pushError(out, {
      code: 'missing_recipient',
      field: 'recipientId',
      lineNumber: ln,
      message: `Line ${String(ln)} has no recipientId and invoice header recipientId is unset.`
    })
  }
}

function checkMinimumShelfLife(
  line: PurchaseInvoiceLine,
  dates: { invoiceDateIso: string; expiryDateIso: string },
  out: ValidationBuckets
): void {
  const belowMin = isBelowMinimumShelfLife({
    invoiceDateIso: dates.invoiceDateIso,
    expiryDateIso: dates.expiryDateIso,
    period: line.minShelfLife,
    category: line.minShelfLifeUnit
  })
  if (belowMin) {
    pushWarning(out, {
      code: 'short_shelf_life',
      field: 'expiryDate',
      lineNumber: line.lineNumber,
      message: `Line ${String(line.lineNumber)} ("${line.itemName}") shelf life is below ERP threshold (${String(line.minShelfLife)} ${line.minShelfLifeUnit ?? ''}).`
    })
  }
}

function checkLineExpiry(
  line: PurchaseInvoiceLine,
  invoiceDateIso: string,
  out: ValidationBuckets
): void {
  const ln = line.lineNumber
  if (line.requiresExpiryDate && !line.expiryDate) {
    pushError(out, {
      code: 'missing_expiry_date',
      field: 'expiryDate',
      lineNumber: ln,
      message: `Line ${String(ln)} ("${line.itemName}") requires an expiryDate (requiresExpiryDate=true).`
    })
    return
  }
  if (!line.expiryDate) {
    return
  }
  if (line.expiryDate <= invoiceDateIso) {
    pushWarning(out, {
      code: 'already_expired',
      field: 'expiryDate',
      lineNumber: ln,
      message: `Line ${String(ln)} expiryDate (${line.expiryDate}) is on or before invoiceDate (${invoiceDateIso}).`
    })
    return
  }
  checkMinimumShelfLife(line, { invoiceDateIso, expiryDateIso: line.expiryDate }, out)
}

function validateLineValuesAndExpiry(
  line: PurchaseInvoiceLine,
  invoice: PurchaseInvoice,
  out: ValidationBuckets
): void {
  const ln = line.lineNumber
  if (line.quantity <= 0) {
    pushError(out, {
      code: 'invalid_quantity',
      field: 'quantity',
      lineNumber: ln,
      message: `Line ${String(ln)} quantity must be > 0.`
    })
  }
  if (line.computed.net < 0) {
    pushError(out, {
      code: 'negative_net',
      field: 'net',
      lineNumber: ln,
      message: `Line ${String(ln)} net (${String(line.computed.net)}) cannot be negative.`
    })
  }
  if (line.unitPrice === 0) {
    pushWarning(out, {
      code: 'zero_unit_price',
      field: 'unitPrice',
      lineNumber: ln,
      message: `Line ${String(ln)} ("${line.itemName}") has unitPrice = 0.`
    })
  }
  checkLineExpiry(line, invoice.invoiceDate, out)
}

export function checkPriceVarianceWarning(
  line: PurchaseInvoiceLine,
  lastUnitPrice: number | null,
  warnPercent = DEFAULT_PRICE_VARIANCE_WARN_PCT
): ValidationIssue | null {
  if (!lastUnitPrice || lastUnitPrice <= 0 || line.unitPrice <= 0) {
    return null
  }
  const pctDiff = (Math.abs(line.unitPrice - lastUnitPrice) / lastUnitPrice) * 100
  if (pctDiff < warnPercent) {
    return null
  }
  return {
    severity: 'warning',
    code: 'price_variance',
    field: 'unitPrice',
    lineNumber: line.lineNumber,
    message: `Line ${String(line.lineNumber)} ("${line.itemName}") unitPrice ${line.unitPrice.toFixed(2)} differs by ${pctDiff.toFixed(1)}% from last purchase price ${lastUnitPrice.toFixed(2)}.`
  }
}

export function validateInvoiceLocally(invoice: PurchaseInvoice): ValidationBuckets {
  const out: ValidationBuckets = { errors: [], warnings: [] }
  validateHeader(invoice, out)
  const activeLines = invoice.lines.filter((line) => line.action !== 'remove')
  if (activeLines.length === 0) {
    pushError(out, {
      code: 'no_lines',
      field: 'lines',
      message: 'Invoice must contain at least one active line item.'
    })
  }
  for (const line of invoice.lines) {
    if (line.action === 'remove') {
      if (line.lineId <= 0) {
        pushError(out, {
          code: 'missing_line_id',
          field: 'lineId',
          lineNumber: line.lineNumber,
          message: `Removed line ${String(line.lineNumber)} requires a positive lineId.`
        })
      }
      continue
    }
    validateLineIdentifiers(line, invoice, out)
    validateLineValuesAndExpiry(line, invoice, out)
  }
  return out
}
