import { asArray, asObjectOrNull, ErpHttpSession, type HttpSessionConfig } from '@ihc/erp-core/http'

import type {
  ErpConnectionStatus,
  ErpDeleteResult,
  ErpItemOption,
  ErpLookupOption,
  ErpRedundancyResult,
  ErpSubmitResult,
  ErpSupplierOption,
  ErpUnitOption,
  IErpGateway,
  ListRecentInvoicesQuery,
  ReferenceDataKind,
  SearchItemsQuery
} from '../application'
import {
  buildPurchaseInvoiceFormBody,
  type InvoicePdfDocumentType,
  type PurchaseInvoice,
  type ReportLanguage
} from '../domain'
import { probeErpConnection } from './erp-connection'
import { downloadErpReportPdf, lookupLinkedInventoryReceiptId } from './erp-reports'
import { searchErpItems, searchErpSuppliers } from './erp-search'
import {
  buildReferenceEndpoint,
  mapDeleteResponse,
  mapLookupOption,
  mapRedundancyResponse,
  mapSubmitResponse,
  mapUnitOption
} from './purchase-mappers'

export interface HttpErpGatewayConfig extends HttpSessionConfig {
  readonly dryRun?: boolean | undefined
}

export class HttpErpGateway implements IErpGateway {
  readonly baseUrl: string
  readonly dryRun: boolean
  private readonly session: ErpHttpSession

  constructor(config: HttpErpGatewayConfig) {
    this.session = new ErpHttpSession({
      ...config,
      userAgent: config.userAgent ?? 'ihc-purchase-mcp/0.1.0'
    })
    this.baseUrl = this.session.baseUrl
    this.dryRun = config.dryRun ?? false
  }

  get isConfigured(): boolean {
    return this.session.isConfigured
  }

  checkConnection(): Promise<ErpConnectionStatus> {
    return probeErpConnection(this.session, this.dryRun)
  }

  searchSuppliers(query: {
    text?: string | undefined
    contactId?: number | undefined
  }): Promise<ErpSupplierOption[]> {
    return searchErpSuppliers(this.session, query)
  }

  async getContactDefaults(input: {
    branchId: number
    supplierId: number
  }): Promise<Record<string, unknown> | null> {
    return asObjectOrNull(
      await this.session.requestJson({
        method: 'GET',
        path: '/ContactDefault/GetContactDefaults',
        params: { branchId: input.branchId, supplierId: input.supplierId },
        context: 'ContactDefault/GetContactDefaults'
      })
    )
  }

  async getContactGroupIntegration(contactId: number): Promise<Record<string, unknown> | null> {
    return asObjectOrNull(
      await this.session.requestJson({
        method: 'GET',
        path: '/ApGroupIntegration/GetContactGroupApIntegration',
        params: { contactId },
        context: 'ApGroupIntegration/GetContactGroupApIntegration'
      })
    )
  }

  searchItems(query: SearchItemsQuery): Promise<ErpItemOption[]> {
    return searchErpItems(this.session, query)
  }

  async getItemUnits(input: {
    itemId: number
    text?: string | undefined
    unitGroupId?: number | null | undefined
  }): Promise<ErpUnitOption[]> {
    const raw = await this.session.requestJson({
      method: 'GET',
      path: '/UOM/LookupUom',
      params: {
        text: input.text ?? '',
        itemId: input.itemId,
        uomGrp: input.unitGroupId ?? undefined
      },
      context: 'UOM/LookupUom'
    })
    return asArray(raw).map(mapUnitOption)
  }

  async getItemLastUnitPrice(input: { itemId: number; unitId: number }): Promise<number | null> {
    const raw = await this.session.requestJson({
      method: 'GET',
      path: '/ApInvoices/GetItemLastUnitPrice',
      params: { Id: input.itemId, UomId: input.unitId },
      context: 'ApInvoices/GetItemLastUnitPrice'
    })
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : null
  }

  async getReferenceData(input: {
    kind: ReferenceDataKind
    query?: string | undefined
    branchId: number
    departmentId?: number | undefined
    invoiceTypeId?: number | undefined
  }): Promise<ErpLookupOption[] | Record<string, unknown> | null> {
    const spec = buildReferenceEndpoint(input)
    const raw = await this.session.requestJson({
      method: 'GET',
      path: spec.path,
      params: spec.params,
      context: spec.path
    })
    return input.kind === 'invoice_type_defaults'
      ? asObjectOrNull(raw)
      : asArray(raw).map(mapLookupOption)
  }

  async validateInvoiceRedundancy(input: {
    supplierId: number
    supplierInvoiceNumber: string
  }): Promise<ErpRedundancyResult> {
    const formBody = new URLSearchParams({
      invoiceNumber: input.supplierInvoiceNumber,
      SupplierId: String(input.supplierId)
    }).toString()
    const raw = await this.session.requestJson({
      method: 'POST',
      path: '/APTransaction/ValidateInvoiceRedundancy',
      formBody,
      context: 'APTransaction/ValidateInvoiceRedundancy'
    })
    return mapRedundancyResponse(raw)
  }

  async listRecentInvoices(query: ListRecentInvoicesQuery): Promise<Record<string, unknown>> {
    return (
      asObjectOrNull(
        await this.session.requestJson({
          method: 'GET',
          path: '/TbApInvoice/MastersQuery',
          params: {
            SupplierFilter: query.supplierId,
            SupplierInvFilter: query.supplierInvoiceNumber,
            BoxFileFilter: query.invoiceSeries,
            transactionId: query.invoiceId,
            NotesFilter: query.notes
          },
          context: 'TbApInvoice/MastersQuery'
        })
      ) ?? { Success: false }
    )
  }

  async getInvoiceDetails(invoiceId: number): Promise<Record<string, unknown>[]> {
    const raw = await this.session.requestJson({
      method: 'GET',
      path: '/APTransaction/Select',
      params: { masterId: invoiceId, page: 1, pageSize: 500 },
      context: 'APTransaction/Select'
    })
    const obj = asObjectOrNull(raw)
    const rows = obj ? asArray(obj.Data) : asArray(raw)
    return rows.map((item) => asObjectOrNull(item) ?? {})
  }

  async isInvoicePosted(invoiceId: number): Promise<boolean> {
    const raw = await this.session.requestJson({
      method: 'GET',
      path: '/APTransaction/IsPostedApInvoice',
      params: { invoiceId },
      context: 'APTransaction/IsPostedApInvoice'
    })
    return raw === true
  }

  async submitPurchaseInvoice(input: {
    invoice: PurchaseInvoice
    continueToSave: boolean
  }): Promise<ErpSubmitResult> {
    const formBody = buildPurchaseInvoiceFormBody(input.invoice, {
      oper: 'add',
      continueToSave: input.continueToSave
    })
    const raw = await this.session.requestJson({
      method: 'POST',
      path: '/APTransaction/APInvoiceMasterEditDataRefactor',
      params: { id: 'null' },
      formBody,
      context: 'APTransaction/APInvoiceMasterEditDataRefactor'
    })
    return mapSubmitResponse(raw)
  }

  async updatePurchaseInvoice(input: {
    invoiceId: number
    invoice: PurchaseInvoice
    continueToSave: boolean
  }): Promise<ErpSubmitResult> {
    const formBody = buildPurchaseInvoiceFormBody(
      { ...input.invoice, invoiceId: input.invoiceId },
      { oper: 'edit', continueToSave: input.continueToSave }
    )
    const raw = await this.session.requestJson({
      method: 'POST',
      path: '/APTransaction/APInvoiceMasterEditDataRefactor',
      params: { id: input.invoiceId },
      formBody,
      context: 'APTransaction/APInvoiceMasterEditDataRefactor(edit)'
    })
    return mapSubmitResponse(raw)
  }

  async deletePurchaseInvoice(invoiceId: number): Promise<ErpDeleteResult> {
    const formBody = new URLSearchParams({
      id: String(invoiceId),
      oper: 'del'
    }).toString()
    const raw = await this.session.requestJson({
      method: 'POST',
      path: '/APTransaction/APInvoiceMasterEditDataRefactor',
      formBody,
      context: 'APTransaction/APInvoiceMasterEditDataRefactor(del)'
    })
    return mapDeleteResponse(raw)
  }

  findLinkedInventoryTransactionId(invoiceId: number): Promise<number | null> {
    return lookupLinkedInventoryReceiptId(this.session, invoiceId)
  }

  downloadReportPdf(input: {
    documentType: InvoicePdfDocumentType
    documentIds: readonly number[]
    language: ReportLanguage
  }): Promise<Uint8Array> {
    return downloadErpReportPdf(this.session, input)
  }
}
