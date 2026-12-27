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
  readonly itemId: number | null
  readonly itemCode: string
  readonly itemName: string
  readonly unitId: number | null
  readonly unitName: string
  readonly warehouseId: number | null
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

function readNested(row: Record<string, unknown>, key: string): Record<string, unknown> | null {
  const val = row[key]
  return typeof val === 'object' && val !== null && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null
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
  const raw = readNumber(row, ['SalesTaxdet', 'St', 'SalesTax'])
  if (raw !== null) {
    return raw
  }
  return amounts.vatPercent > 0
    ? Math.max(0, Math.round((amounts.netTotal - amounts.subtotal) * 100) / 100)
    : 0
}

function readNestedNumber(
  row: Record<string, unknown>,
  nestedKey: string,
  fallbackKeys: readonly string[]
): number | null {
  const nested = readNested(row, nestedKey)
  const nestedVal = nested ? readNumber(nested, ['Id']) : null
  return nestedVal ?? readNumber(row, fallbackKeys)
}

function readNestedString(
  row: Record<string, unknown>,
  spec: { readonly key: string; readonly field: string },
  fallbackKeys: readonly string[]
): string {
  const nested = readNested(row, spec.key)
  const nestedVal = nested ? readString(nested, [spec.field]) : ''
  return nestedVal || readString(row, fallbackKeys)
}

function extractDetailRefs(row: Record<string, unknown>) {
  return {
    itemId: readNestedNumber(row, 'Item', ['ItemId']),
    itemCode: readNestedString(row, { key: 'ApCode', field: 'Code' }, ['ItemCode', 'Code']),
    itemName: readNestedString(row, { key: 'Item', field: 'Name' }, ['I', 'ItemName']),
    unitId: readNestedNumber(row, 'UnitOfMeasure', ['UomId', 'UnitId']),
    unitName: readNestedString(row, { key: 'UnitOfMeasure', field: 'Name' }, ['U', 'UomName']),
    warehouseId: readNestedNumber(row, 'Warehouse', ['WarehouseId']),
    warehouseName: readNestedString(row, { key: 'Warehouse', field: 'Name' }, [
      'W',
      'WarehouseName'
    ])
  }
}

export function mapInvoiceDetailRow(row: Record<string, unknown>): InvoiceDetailSummary {
  const refs = extractDetailRefs(row)
  const expiry = readString(row, ['ExpiryDate', 'Ex'])
  const vatPercent = readNumber(row, ['SalesTaxPercentdet', 'Stp', 'SalesTaxPercent']) ?? 0
  const subtotal = readNumber(row, ['TotalPrice', 'Ltp', 'LineTotal']) ?? 0
  const netTotal = readNumber(row, ['Net', 'DNt', 'LineNet']) ?? 0
  return {
    lineId: readNumber(row, ['Id', 'DetailId', 'id']) ?? 0,
    ...refs,
    quantity: readNumber(row, ['Quantity', 'Q']) ?? 0,
    unitPrice: readNumber(row, ['UnitPrice', 'P']) ?? 0,
    lastUnitPrice: readNumber(row, ['LastUnitPrice', 'LUP']),
    vatPercent,
    vatAmount: resolveDetailVatAmount(row, { subtotal, netTotal, vatPercent }),
    subtotal,
    netTotal,
    expiryDate: expiry.length > 0 ? expiry : null,
    batch: readString(row, ['Batch', 'B']),
    lot: readString(row, ['Lott', 'L']),
    notes: readString(row, ['Notes', 'N'])
  }
}
