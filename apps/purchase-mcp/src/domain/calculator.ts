import type {
  ComputedLineAmounts,
  InvoiceLineInput,
  InvoiceTotals,
  InvoiceTotalsSummary,
  PurchaseInvoice,
  PurchaseInvoiceLine
} from './types'

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10_000) / 10_000
}

export function calculateLineAmounts(
  line: InvoiceLineInput,
  currencyRate = 1
): ComputedLineAmounts {
  const gross = (line.unitPrice ?? 0) * (line.quantity ?? 0)
  const totalPrice = round2(gross)
  const cashDiscount = round2(gross * ((line.discountPercent ?? 0) / 100))
  const afterDiscount = totalPrice - cashDiscount
  const salesTax = round2(afterDiscount * ((line.vatPercent ?? 0) / 100))
  const net = round2(afterDiscount + salesTax)
  const rate = currencyRate > 0 ? currencyRate : 1

  return {
    totalPrice,
    cashDiscount,
    salesTax,
    net,
    totalPriceEquivalent: round4(totalPrice * rate),
    netEquivalent: round4(net * rate)
  }
}

function sumField(
  lines: readonly PurchaseInvoiceLine[],
  pick: (c: ComputedLineAmounts) => number
): number {
  return lines.reduce((acc, line) => acc + pick(line.computed), 0)
}

export function aggregateTotals(lines: readonly PurchaseInvoiceLine[]): InvoiceTotals {
  const active = lines.filter((line) => line.action !== 'remove')
  return {
    lineCount: active.length,
    totalInvoice: round2(sumField(active, (c) => c.totalPrice)),
    totalCashDiscount: round2(sumField(active, (c) => c.cashDiscount)),
    totalSalesTax: round2(sumField(active, (c) => c.salesTax)),
    invoiceNet: round2(sumField(active, (c) => c.net)),
    invoiceTotalEquivalent: round4(sumField(active, (c) => c.totalPriceEquivalent)),
    invoiceNetEquivalent: round4(sumField(active, (c) => c.netEquivalent))
  }
}

export function summarizeInvoiceTotals(totals: InvoiceTotals): InvoiceTotalsSummary {
  return {
    lineCount: totals.lineCount,
    subtotal: totals.totalInvoice,
    totalDiscount: totals.totalCashDiscount,
    totalVat: totals.totalSalesTax,
    netTotal: totals.invoiceNet
  }
}

export function recalculateInvoice(invoice: PurchaseInvoice): PurchaseInvoice {
  const lines = invoice.lines.map((line) => ({
    ...line,
    computed: calculateLineAmounts(line, invoice.currencyRate)
  }))
  return { ...invoice, lines, totals: aggregateTotals(lines) }
}
