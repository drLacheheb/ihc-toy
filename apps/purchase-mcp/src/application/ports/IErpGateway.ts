import type { InvoicePdfDocumentType, PurchaseInvoice, ReportLanguage } from '../../domain'

export type ReferenceDataKind =
  | 'branches'
  | 'warehouses'
  | 'recipients'
  | 'departments'
  | 'currencies'
  | 'payment_terms'
  | 'accounting_links'
  | 'purchase_agents'
  | 'invoice_series'
  | 'invoice_type_defaults'

export interface ErpLookupOption {
  readonly id: number
  readonly name: string
  readonly code?: string | undefined
  readonly extra?: Record<string, unknown> | undefined
}

export interface ErpSupplierOption {
  readonly id: number
  readonly name: string
  readonly code: string
  readonly organization: string
}

export interface ErpItemOption {
  readonly id: number
  readonly code: string
  readonly name: string
  readonly description: string
  readonly requiresExpiryDate: boolean
  readonly minShelfLife: number | null
  readonly minShelfLifeUnit: string | null
  readonly defaultUnitId: number | null
  readonly defaultUnitName: string
  readonly unitGroupId: number | null
  readonly isService: boolean
  readonly unitRetailPrice: number | null
}

export interface ErpUnitOption {
  readonly id: number
  readonly name: string
  readonly equivalent: number | null
  readonly unitRetailPrice: number | null
}

export interface ErpConnectionStatus {
  readonly baseUrl: string
  readonly credentialsConfigured: boolean
  readonly username: string | null
  readonly dryRun: boolean
  readonly reachable: boolean
  readonly authenticated: boolean
  readonly loginPageStatus: number | null
  readonly branches: readonly ErpLookupOption[]
  readonly error: string | null
}

export interface ErpRedundancyResult {
  readonly isUnique: boolean
  readonly message: string
}

export interface ErpSubmitResult {
  readonly status: boolean
  readonly transId: number | null
  readonly message: string
  readonly haveRight: boolean
}

export interface ErpDeleteResult {
  readonly status: boolean
  readonly message: string
}

export interface SearchItemsQuery {
  readonly text?: string | undefined
  readonly itemId?: number | undefined
  readonly warehouseId?: number | undefined
  readonly onlyServiceItems?: boolean | undefined
  readonly onlyInventoryItems?: boolean | undefined
}

export interface ListRecentInvoicesQuery {
  readonly supplierId?: number | undefined
  readonly supplierInvoiceNumber?: string | undefined
  readonly invoiceSeries?: number | undefined
  readonly invoiceId?: number | undefined
  readonly notes?: string | undefined
}

export interface IErpGateway {
  readonly isConfigured: boolean
  readonly baseUrl: string
  readonly dryRun: boolean
  checkConnection(): Promise<ErpConnectionStatus>
  searchSuppliers(query: {
    text?: string | undefined
    contactId?: number | undefined
  }): Promise<ErpSupplierOption[]>
  getContactDefaults(input: {
    branchId: number
    supplierId: number
  }): Promise<Record<string, unknown> | null>
  getContactGroupIntegration(contactId: number): Promise<Record<string, unknown> | null>
  searchItems(query: SearchItemsQuery): Promise<ErpItemOption[]>
  getItemUnits(input: {
    itemId: number
    text?: string | undefined
    unitGroupId?: number | null | undefined
  }): Promise<ErpUnitOption[]>
  getItemLastUnitPrice(input: { itemId: number; unitId: number }): Promise<number | null>
  getReferenceData(input: {
    kind: ReferenceDataKind
    query?: string | undefined
    branchId: number
    departmentId?: number | undefined
    invoiceTypeId?: number | undefined
  }): Promise<ErpLookupOption[] | Record<string, unknown> | null>
  validateInvoiceRedundancy(input: {
    supplierId: number
    supplierInvoiceNumber: string
  }): Promise<ErpRedundancyResult>
  listRecentInvoices(query: ListRecentInvoicesQuery): Promise<Record<string, unknown>>
  getInvoiceDetails(invoiceId: number): Promise<Record<string, unknown>[]>
  isInvoicePosted(invoiceId: number): Promise<boolean>
  submitPurchaseInvoice(input: {
    invoice: PurchaseInvoice
    continueToSave: boolean
  }): Promise<ErpSubmitResult>
  updatePurchaseInvoice(input: {
    invoiceId: number
    invoice: PurchaseInvoice
    continueToSave: boolean
  }): Promise<ErpSubmitResult>
  deletePurchaseInvoice(invoiceId: number): Promise<ErpDeleteResult>
  findLinkedInventoryTransactionId(invoiceId: number): Promise<number | null>
  downloadReportPdf(input: {
    documentType: InvoicePdfDocumentType
    documentIds: readonly number[]
    language: ReportLanguage
  }): Promise<Uint8Array>
}
