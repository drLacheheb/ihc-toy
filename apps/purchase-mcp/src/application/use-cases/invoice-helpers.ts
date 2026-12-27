import type {
  InvoiceLineInput,
  PurchaseInvoice,
  PurchaseInvoiceInput,
  ValidationIssue
} from '../../domain'
import { checkPriceVarianceWarning, computePreviewToken, McpDomainError } from '../../domain'
import type { ErpItemOption, IErpGateway } from '../ports'
import { extractMasterRows, mapInvoiceMasterRow } from './inspect-mappers'
import type { CreateInvoiceInput, PreviewInvoiceResult, PreviewLineSummary } from './invoices'

function needsItemHydration(line: InvoiceLineInput): boolean {
  if (line.action === 'remove' || !line.itemId) {
    return false
  }
  return (
    !line.unitId ||
    !line.itemName?.trim() ||
    !line.itemCode?.trim() ||
    line.requiresExpiryDate === undefined
  )
}

function pickNonEmpty(value: string | undefined, fallback: string): string {
  return value?.trim() ? value : fallback
}

function mergeHydratedLine(line: InvoiceLineInput, found: ErpItemOption): InvoiceLineInput {
  return {
    ...line,
    itemCode: pickNonEmpty(line.itemCode, found.code),
    itemName: pickNonEmpty(line.itemName, found.name),
    unitId: line.unitId ?? found.defaultUnitId,
    unitName: pickNonEmpty(line.unitName, found.defaultUnitName),
    requiresExpiryDate: line.requiresExpiryDate ?? found.requiresExpiryDate,
    minShelfLife: line.minShelfLife ?? found.minShelfLife,
    minShelfLifeUnit: line.minShelfLifeUnit ?? found.minShelfLifeUnit,
    unitRetailPrice: line.unitRetailPrice ?? found.unitRetailPrice
  }
}

async function fetchHydratedItems(
  erp: IErpGateway,
  ids: readonly number[]
): Promise<Map<number, ErpItemOption>> {
  const byId = new Map<number, ErpItemOption>()
  if (ids.length === 0) {
    return byId
  }
  const results = await Promise.all(
    ids.map(async (itemId) => {
      try {
        const matches = await erp.searchItems({ itemId })
        return matches.find((m) => m.id === itemId) ?? matches[0]
      } catch {
        return undefined
      }
    })
  )
  for (const item of results) {
    if (item) {
      byId.set(item.id, item)
    }
  }
  return byId
}

async function fetchSupplierNameIfMissing(
  erp: IErpGateway,
  supplierId: number | null | undefined,
  currentName: string | undefined
): Promise<string> {
  if (!supplierId || currentName?.trim()) {
    return ''
  }
  try {
    const list = await erp.searchSuppliers({ contactId: supplierId })
    return list[0]?.name ?? ''
  } catch {
    return ''
  }
}

export async function hydrateInvoiceInput<T extends PurchaseInvoiceInput>(
  erp: IErpGateway,
  input: T
): Promise<T> {
  if (!erp.isConfigured) {
    return input
  }
  const missingItemIds = [
    ...new Set(
      input.lines
        .filter(needsItemHydration)
        .map((l) => l.itemId ?? 0)
        .filter((id) => id > 0)
    )
  ]
  const [itemsById, supplierName] = await Promise.all([
    fetchHydratedItems(erp, missingItemIds),
    fetchSupplierNameIfMissing(erp, input.supplierId, input.supplierName)
  ])
  const lines = input.lines.map((line) => {
    const found = line.itemId ? itemsById.get(line.itemId) : undefined
    return found ? mergeHydratedLine(line, found) : line
  })
  return {
    ...input,
    ...(supplierName.length > 0 ? { supplierName } : {}),
    lines
  }
}

export async function checkLiveRedundancy(
  erp: IErpGateway,
  invoice: PurchaseInvoice,
  out: { errors: ValidationIssue[]; warnings: ValidationIssue[]; checks: string[] }
): Promise<void> {
  if (!invoice.supplierId || invoice.supplierInvoiceNumber.trim().length === 0) {
    return
  }
  try {
    const dup = await erp.validateInvoiceRedundancy({
      supplierId: invoice.supplierId,
      supplierInvoiceNumber: invoice.supplierInvoiceNumber.trim()
    })
    out.checks.push('ValidateInvoiceRedundancy')
    if (!dup.isUnique) {
      out.errors.push({
        severity: 'error',
        code: 'duplicate_supplier_invoice',
        field: 'supplierInvoiceNumber',
        lineNumber: null,
        message:
          dup.message ||
          `Supplier invoice "${invoice.supplierInvoiceNumber}" already exists for supplier ${String(invoice.supplierId)}.`
      })
    }
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error)
    out.warnings.push({
      severity: 'warning',
      code: 'live_redundancy_check_skipped',
      field: 'supplierInvoiceNumber',
      lineNumber: null,
      message: `Live duplicate check skipped: ${msg}`
    })
  }
}

export async function runLiveValidationChecks(
  erp: IErpGateway,
  invoice: PurchaseInvoice,
  out: { errors: ValidationIssue[]; warnings: ValidationIssue[]; checks: string[] }
): Promise<void> {
  await Promise.all([
    checkLiveRedundancy(erp, invoice, out),
    checkLinePriceAnomalies(erp, invoice, out)
  ])
}

async function fetchUniqueLastPrices(
  erp: IErpGateway,
  invoice: PurchaseInvoice
): Promise<Map<string, number | null>> {
  const keys = new Map<string, { itemId: number; unitId: number }>()
  for (const line of invoice.lines) {
    if (line.action !== 'remove' && line.lastUnitPrice === null && line.itemId && line.unitId) {
      keys.set(`${String(line.itemId)}:${String(line.unitId)}`, {
        itemId: line.itemId,
        unitId: line.unitId
      })
    }
  }
  const resolved = new Map<string, number | null>()
  await Promise.all(
    [...keys.entries()].map(async ([key, pair]) => {
      try {
        resolved.set(key, await erp.getItemLastUnitPrice(pair))
      } catch {
        // Best-effort price anomaly check; skip failed line lookup cleanly.
      }
    })
  )
  return resolved
}

export async function checkLinePriceAnomalies(
  erp: IErpGateway,
  invoice: PurchaseInvoice,
  out: { warnings: ValidationIssue[]; checks: string[] }
): Promise<void> {
  const fetched = await fetchUniqueLastPrices(erp, invoice)
  for (const line of invoice.lines) {
    if (line.action === 'remove') {
      continue
    }
    const key = line.itemId && line.unitId ? `${String(line.itemId)}:${String(line.unitId)}` : ''
    const lastPrice = line.lastUnitPrice ?? fetched.get(key) ?? null
    const warning = checkPriceVarianceWarning(line, lastPrice)
    if (warning) {
      out.warnings.push(warning)
    }
  }
  if (fetched.size > 0) {
    out.checks.push('GetItemLastUnitPrice')
  }
}

export function buildValidationPreview(invoice: PurchaseInvoice): PreviewInvoiceResult['preview'] {
  const lines: PreviewLineSummary[] = invoice.lines.map((line) => ({
    lineNumber: line.lineNumber,
    itemId: line.itemId,
    itemCode: line.itemCode,
    itemName: line.itemName,
    unitId: line.unitId,
    unitName: line.unitName,
    warehouseId: line.warehouseId ?? invoice.warehouseId,
    recipientId: line.recipientId ?? invoice.recipientId,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    vatPercent: line.vatPercent,
    subtotal: line.computed.totalPrice,
    vatAmount: line.computed.salesTax,
    netTotal: line.computed.net,
    expiryDate: line.expiryDate,
    batch: line.batch,
    lot: line.lot,
    notes: line.notes
  }))
  return {
    supplierId: invoice.supplierId,
    supplierName: invoice.supplierName,
    supplierInvoiceNumber: invoice.supplierInvoiceNumber,
    purchaseOrderNumber: invoice.purchaseOrderNumber,
    invoiceDate: invoice.invoiceDate,
    dueDate: invoice.dueDate ?? invoice.invoiceDate,
    branchId: invoice.branchId,
    invoiceSeries: invoice.invoiceSeries,
    warehouseId: invoice.warehouseId,
    recipientId: invoice.recipientId,
    notes: invoice.notes,
    lines
  }
}

export function assertCreateGuards(input: CreateInvoiceInput): void {
  if (!input.confirm) {
    throw new McpDomainError(
      'VALIDATION',
      'Submission blocked: confirm must be true only after explicit user approval.',
      'Call ihc_preview_purchase_invoice, present the totals and warnings to the user, and ask for confirmation first.'
    )
  }
  if (input.previewToken.trim().length === 0) {
    throw new McpDomainError(
      'VALIDATION',
      'Submission blocked: previewToken is required.',
      'Call ihc_preview_purchase_invoice first and pass its returned previewToken after user approval.'
    )
  }
}

export function assertPreviewTokenMatches(invoice: PurchaseInvoice, previewToken: string): void {
  const expected = computePreviewToken(invoice)
  if (previewToken.trim() !== expected) {
    throw new McpDomainError(
      'VALIDATION',
      'Invalid or stale previewToken: invoice payload does not match an approved preview.',
      'Call ihc_preview_purchase_invoice with the exact invoice details, show the preview to the user for approval, and pass the returned previewToken.'
    )
  }
}

export async function fetchCreatedInvoiceNumber(
  erp: IErpGateway,
  invoiceId: number | null
): Promise<number | null> {
  if (!invoiceId || !erp.isConfigured) {
    return null
  }
  try {
    const raw = await erp.listRecentInvoices({ invoiceId })
    const rows = extractMasterRows(raw).map(mapInvoiceMasterRow)
    const matched = rows.find((row) => row.invoiceId === invoiceId) ?? rows[0]
    return matched?.invoiceNumber ?? null
  } catch {
    return null
  }
}

export function assertNoValidationErrors(errors: readonly ValidationIssue[]): void {
  if (errors.length === 0) {
    return
  }
  const summary = errors.map((e) => `${e.code}: ${e.message}`).join('; ')
  throw new McpDomainError(
    'VALIDATION',
    `Invoice failed validation (${String(errors.length)} error(s)): ${summary}`,
    'Resolve the listed validation errors and run ihc_preview_purchase_invoice again.'
  )
}
