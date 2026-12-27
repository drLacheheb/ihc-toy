import { createHash } from 'node:crypto'

import type { PurchaseInvoice } from './types'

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
  const digest = createHash('sha256').update(canonicalInvoicePayload(invoice)).digest('hex')
  return `pv_${digest.slice(0, 16)}`
}
