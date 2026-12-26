export interface InvoiceMasterSummary {
  readonly invoiceId: number
  readonly invoiceNumber: number | null
  readonly invoiceSeries: number | null
  readonly supplierName: string
  readonly supplierInvoiceNumber: string
  readonly date: string
  readonly warehouseName: string
  readonly currency: string
  readonly subtotal: number
  readonly netTotal: number
  readonly isPosted: boolean
  readonly createdBy: string
  readonly notes: string
}

export interface InvoiceDetailSummary {
  readonly lineId: number
  readonly itemName: string
  readonly unitName: string
  readonly warehouseName: string
  readonly quantity: number
  readonly unitPrice: number
  readonly lastUnitPrice: number | null
  readonly vatPercent: number
  readonly vatAmount: number
  readonly subtotal: number
  readonly netTotal: number
  readonly expiryDate: string | null
  readonly batch: string
  readonly lot: string
  readonly notes: string
}

function readString(row: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const val = row[key]
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim()
    }
  }
  return ''
}

function readNumber(row: Record<string, unknown>, keys: readonly string[]): number | null {
  for (const key of keys) {
    const val = row[key]
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val
    }
    if (typeof val === 'string' && val.trim().length > 0) {
      const parsed = Number(val)
      if (Number.isFinite(parsed)) {
        return parsed
      }
    }
  }
  return null
}

function asRecordList(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    return []
  }
  return value.filter(
    (item): item is Record<string, unknown> =>
      typeof item === 'object' && item !== null && !Array.isArray(item)
  )
}

export function extractMasterRows(raw: Record<string, unknown>): Record<string, unknown>[] {
  const candidates = [raw.MiniMasters, raw.Results, raw.Data, raw.rows]
  for (const list of candidates) {
    if (Array.isArray(list)) {
      return asRecordList(list)
    }
  }
  return []
}

export function mapInvoiceMasterRow(row: Record<string, unknown>): InvoiceMasterSummary {
  return {
    invoiceId: readNumber(row, ['Id', 'id']) ?? 0,
    invoiceNumber: readNumber(row, ['InvceNum', 'InvoiceNumber']),
    invoiceSeries: readNumber(row, ['BF', 'BoxFile']),
    supplierName: readString(row, ['SupN', 'SupplierName']),
    supplierInvoiceNumber: readString(row, ['SupplierInv', 'supplierInv']),
    date: readString(row, ['Dte', 'InvoiceDate']),
    warehouseName: readString(row, ['InvStpWhN', 'WarehouseName']),
    currency: readString(row, ['CurrN', 'CurrencyName']),
    subtotal: readNumber(row, ['Ttl', 'TotalInvoice']) ?? 0,
    netTotal: readNumber(row, ['Nt', 'InvoiceNet']) ?? 0,
    isPosted: row.GlPstd === true || row.IsPosted === true,
    createdBy: readString(row, ['CB', 'CreatedBy']),
    notes: readString(row, ['Nts', 'MasterNotes'])
  }
}

function resolveDetailVatAmount(
  row: Record<string, unknown>,
  amounts: { subtotal: number; netTotal: number; vatPercent: number }
): number {
  const raw = readNumber(row, ['St', 'SalesTax', 'SalesTaxdet'])
  if (raw !== null) {
    return raw
  }
  return amounts.vatPercent > 0
    ? Math.max(0, Math.round((amounts.netTotal - amounts.subtotal) * 100) / 100)
    : 0
}

export function mapInvoiceDetailRow(row: Record<string, unknown>): InvoiceDetailSummary {
  const expiry = readString(row, ['Ex', 'ExpiryDate'])
  const vatPercent = readNumber(row, ['Stp', 'SalesTaxPercent']) ?? 0
  const subtotal = readNumber(row, ['Ltp', 'LineTotal']) ?? 0
  const netTotal = readNumber(row, ['DNt', 'LineNet']) ?? 0
  return {
    lineId: readNumber(row, ['Id', 'DetailId', 'id']) ?? 0,
    itemName: readString(row, ['I', 'ItemName']),
    unitName: readString(row, ['U', 'UomName']),
    warehouseName: readString(row, ['W', 'WarehouseName']),
    quantity: readNumber(row, ['Q', 'Quantity']) ?? 0,
    unitPrice: readNumber(row, ['P', 'UnitPrice']) ?? 0,
    lastUnitPrice: readNumber(row, ['LUP', 'LastUnitPrice']),
    vatPercent,
    vatAmount: resolveDetailVatAmount(row, { subtotal, netTotal, vatPercent }),
    subtotal,
    netTotal,
    expiryDate: expiry.length > 0 ? expiry : null,
    batch: readString(row, ['B', 'Batch']),
    lot: readString(row, ['L', 'Lott']),
    notes: readString(row, ['N', 'Notes'])
  }
}
