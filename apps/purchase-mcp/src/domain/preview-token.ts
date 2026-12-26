import type { PurchaseInvoice } from './types'

function fnv1a32(input: string, seed: number): string {
  let hash = seed >>> 0
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

function canonicalInvoicePayload(invoice: PurchaseInvoice): string {
  const activeLines = invoice.lines
    .filter((line) => line.action !== 'remove')
    .map((line) => [
      line.itemId ?? 0,
      line.unitId ?? 0,
      line.quantity,
      line.unitPrice,
      line.vatPercent,
      line.discountPercent,
      line.expiryDate ?? '',
      line.batch,
      line.lot,
      line.notes
    ])
  return JSON.stringify({
    s: invoice.supplierId ?? 0,
    inv: invoice.supplierInvoiceNumber,
    dt: invoice.invoiceDate,
    due: invoice.dueDate ?? invoice.invoiceDate,
    ser: invoice.invoiceSeries,
    wh: invoice.warehouseId ?? 0,
    pt: invoice.paymentTermId ?? 0,
    cur: invoice.currencyId,
    po: invoice.purchaseOrderNumber,
    nt: invoice.notes,
    net: invoice.totals.invoiceNet,
    lines: activeLines
  })
}

export function computePreviewToken(invoice: PurchaseInvoice): string {
  const canonical = canonicalInvoicePayload(invoice)
  const partA = fnv1a32(canonical, 0x811c9dc5)
  const partB = fnv1a32(`ihc:${canonical}`, 0x9e3779b9)
  return `pv_${partA}${partB}`
}
