import type { ClinicDefaults, PublicClinicDefaults } from '../../domain'
import { McpDomainError, toPublicClinicDefaults } from '../../domain'
import type {
  ErpConnectionStatus,
  ErpItemOption,
  ErpLookupOption,
  ErpSupplierOption,
  ErpUnitOption,
  IErpGateway,
  ReferenceDataKind
} from '../ports'
import {
  extractMasterRows,
  type InvoiceDetailSummary,
  type InvoiceMasterSummary,
  mapInvoiceDetailRow,
  mapInvoiceMasterRow
} from './inspect-mappers'

export interface LookupSuppliersInput {
  readonly query?: string | undefined
  readonly supplierId?: number | undefined
  readonly includeSupplierDefaults?: boolean | undefined
  readonly branchId?: number | undefined
}

export interface LookupSuppliersResult {
  readonly count: number
  readonly suppliers: ErpSupplierOption[]
  readonly supplierDefaults?: Record<string, unknown> | null | undefined
  readonly accountingLink?: Record<string, unknown> | null | undefined
}

export interface LookupItemsInput {
  readonly query?: string | undefined
  readonly itemId?: number | undefined
  readonly warehouseId?: number | undefined
  readonly onlyServiceItems?: boolean | undefined
  readonly onlyInventoryItems?: boolean | undefined
  readonly includeUnitsAndPrice?: boolean | undefined
  readonly unitId?: number | undefined
}

export interface LookupItemsResult {
  readonly count: number
  readonly items: ErpItemOption[]
  readonly units?: ErpUnitOption[] | undefined
  readonly checkedUnitId?: number | null | undefined
  readonly lastUnitPrice?: number | null | undefined
}

export interface LookupReferenceDataInput {
  readonly kind: ReferenceDataKind
  readonly query?: string | undefined
  readonly branchId?: number | undefined
  readonly departmentId?: number | undefined
  readonly invoiceTypeId?: number | undefined
}

export interface LookupReferenceDataResult {
  readonly kind: ReferenceDataKind
  readonly count: number
  readonly items?: ErpLookupOption[] | undefined
  readonly defaults?: Record<string, unknown> | null | undefined
}

export interface InspectInvoicesInput {
  readonly mode: 'list' | 'detail' | 'duplicate_check'
  readonly supplierId?: number | undefined
  readonly supplierInvoiceNumber?: string | undefined
  readonly invoiceSeries?: number | undefined
  readonly invoiceId?: number | undefined
  readonly notes?: string | undefined
  readonly limit?: number | undefined
}

export interface InspectInvoicesResult {
  readonly mode: 'list' | 'detail' | 'duplicate_check'
  readonly count?: number | undefined
  readonly totalMatched?: number | undefined
  readonly truncated?: boolean | undefined
  readonly invoices?: InvoiceMasterSummary[] | undefined
  readonly details?: InvoiceDetailSummary[] | undefined
  readonly isUnique?: boolean | undefined
  readonly message?: string | undefined
}

export interface LookupUseCases {
  checkConnection: () => Promise<ErpConnectionStatus & { readonly defaults: PublicClinicDefaults }>
  getSafeConfig: () => {
    readonly baseUrl: string
    readonly credentialsConfigured: boolean
    readonly dryRun: boolean
    readonly defaults: PublicClinicDefaults
  }
  lookupSuppliers: (input: LookupSuppliersInput) => Promise<LookupSuppliersResult>
  lookupItems: (input: LookupItemsInput) => Promise<LookupItemsResult>
  lookupReferenceData: (input: LookupReferenceDataInput) => Promise<LookupReferenceDataResult>
  inspectInvoices: (input: InspectInvoicesInput) => Promise<InspectInvoicesResult>
}

export interface LookupUseCasesDeps {
  readonly erp: IErpGateway
  readonly defaults: ClinicDefaults
}

async function resolveItemPricing(
  erp: IErpGateway,
  item: ErpItemOption,
  requestedUnitId: number | undefined
): Promise<{
  units: ErpUnitOption[]
  checkedUnitId: number | null
  lastUnitPrice: number | null
}> {
  const units = await erp.getItemUnits({ itemId: item.id, unitGroupId: item.unitGroupId })
  const targetUnitId = requestedUnitId ?? item.defaultUnitId ?? units[0]?.id ?? null
  const lastUnitPrice =
    targetUnitId !== null
      ? await erp.getItemLastUnitPrice({ itemId: item.id, unitId: targetUnitId })
      : null
  return { units, checkedUnitId: targetUnitId, lastUnitPrice }
}

function selectSingleItem(
  items: readonly ErpItemOption[],
  itemId: number | undefined
): ErpItemOption | undefined {
  if (itemId !== undefined) {
    return items.find((i) => i.id === itemId) ?? items[0]
  }
  return items.length === 1 ? items[0] : undefined
}

async function runLookupSuppliers(
  deps: LookupUseCasesDeps,
  input: LookupSuppliersInput
): Promise<LookupSuppliersResult> {
  const suppliers = await deps.erp.searchSuppliers({
    text: input.query,
    contactId: input.supplierId
  })
  if (!input.includeSupplierDefaults || suppliers.length === 0) {
    return { count: suppliers.length, suppliers }
  }
  const targetId = input.supplierId ?? suppliers[0]?.id ?? 0
  const branchId = input.branchId ?? deps.defaults.branchId
  const [supplierDefaults, accountingLink] = await Promise.all([
    deps.erp.getContactDefaults({ branchId, supplierId: targetId }),
    deps.erp.getContactGroupIntegration(targetId)
  ])
  return { count: suppliers.length, suppliers, supplierDefaults, accountingLink }
}

async function runLookupItems(
  erp: IErpGateway,
  input: LookupItemsInput
): Promise<LookupItemsResult> {
  const items = await erp.searchItems({
    text: input.query,
    itemId: input.itemId,
    warehouseId: input.warehouseId,
    onlyServiceItems: input.onlyServiceItems,
    onlyInventoryItems: input.onlyInventoryItems
  })
  const target = selectSingleItem(items, input.itemId)
  if (!input.includeUnitsAndPrice || !target) {
    return { count: items.length, items }
  }
  const [pricing, detailed] = await Promise.all([
    resolveItemPricing(erp, target, input.unitId),
    input.itemId === undefined && input.warehouseId === undefined
      ? erp.searchItems({ itemId: target.id })
      : Promise.resolve([])
  ])
  const hydrated = detailed[0]
  const finalItems = hydrated ? items.map((i) => (i.id === hydrated.id ? hydrated : i)) : items
  return { count: finalItems.length, items: finalItems, ...pricing }
}

async function runLookupReference(
  deps: LookupUseCasesDeps,
  input: LookupReferenceDataInput
): Promise<LookupReferenceDataResult> {
  const data = await deps.erp.getReferenceData({
    kind: input.kind,
    query: input.query,
    branchId: input.branchId ?? deps.defaults.branchId,
    departmentId: input.departmentId ?? 0,
    invoiceTypeId: input.invoiceTypeId ?? deps.defaults.invoiceTypeId
  })
  if (input.kind === 'invoice_type_defaults') {
    const record = Array.isArray(data) ? null : data
    return { kind: input.kind, count: record ? 1 : 0, defaults: record }
  }
  const items = Array.isArray(data) ? data : []
  return { kind: input.kind, count: items.length, items }
}

async function runDuplicateCheck(
  erp: IErpGateway,
  input: InspectInvoicesInput
): Promise<InspectInvoicesResult> {
  if (!input.supplierId || !input.supplierInvoiceNumber?.trim()) {
    throw new McpDomainError(
      'VALIDATION',
      'duplicate_check mode requires both supplierId and supplierInvoiceNumber.'
    )
  }
  const res = await erp.validateInvoiceRedundancy({
    supplierId: input.supplierId,
    supplierInvoiceNumber: input.supplierInvoiceNumber.trim()
  })
  return { mode: 'duplicate_check', isUnique: res.isUnique, message: res.message }
}

async function runInspectInvoices(
  erp: IErpGateway,
  input: InspectInvoicesInput
): Promise<InspectInvoicesResult> {
  if (input.mode === 'duplicate_check') {
    return runDuplicateCheck(erp, input)
  }
  if (input.mode === 'detail') {
    if (!input.invoiceId) {
      throw new McpDomainError('VALIDATION', 'detail mode requires invoiceId.')
    }
    const details = (await erp.getInvoiceDetails(input.invoiceId)).map(mapInvoiceDetailRow)
    return { mode: 'detail', count: details.length, details }
  }
  const limit = Math.min(Math.max(input.limit ?? 20, 1), 100)
  const rawMasters = await erp.listRecentInvoices({
    supplierId: input.supplierId,
    supplierInvoiceNumber: input.supplierInvoiceNumber,
    invoiceSeries: input.invoiceSeries,
    invoiceId: input.invoiceId,
    notes: input.notes
  })
  const allRows = extractMasterRows(rawMasters)
  const invoices = allRows.slice(0, limit).map(mapInvoiceMasterRow)
  return {
    mode: 'list',
    count: invoices.length,
    totalMatched: allRows.length,
    truncated: allRows.length > limit,
    invoices
  }
}

export function createLookupUseCases(deps: LookupUseCasesDeps): LookupUseCases {
  const publicDefaults = toPublicClinicDefaults(deps.defaults)
  return {
    async checkConnection() {
      const status = await deps.erp.checkConnection()
      return { ...status, defaults: publicDefaults }
    },
    getSafeConfig() {
      return {
        baseUrl: deps.erp.baseUrl,
        credentialsConfigured: deps.erp.isConfigured,
        dryRun: deps.erp.dryRun,
        defaults: publicDefaults
      }
    },
    lookupSuppliers: (input) => runLookupSuppliers(deps, input),
    lookupItems: (input) => runLookupItems(deps.erp, input),
    lookupReferenceData: (input) => runLookupReference(deps, input),
    inspectInvoices: (input) => runInspectInvoices(deps.erp, input)
  }
}
