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
} from '../../src/application'
import type { InvoicePdfDocumentType, PurchaseInvoice, ReportLanguage } from '../../src/domain'

export class FakeErpGateway implements IErpGateway {
  isConfigured = true
  baseUrl = 'http://mock-erp.local:800'
  dryRun = false
  requireExpiryOverride = false
  readonly duplicatePairs = new Set<string>(['42:DUP-001'])
  readonly postedInvoiceIds = new Set<number>([7777])
  readonly submittedInvoices: { invoice: PurchaseInvoice; continueToSave: boolean }[] = []
  readonly updatedInvoices: {
    invoiceId: number
    invoice: PurchaseInvoice
    continueToSave: boolean
  }[] = []
  readonly deletedInvoiceIds: number[] = []
  readonly linkedInventoryIds = new Map<number, number>([[9001, 4401]])
  readonly downloadedReports: {
    documentType: InvoicePdfDocumentType
    documentIds: readonly number[]
    language: ReportLanguage
  }[] = []
  lastUnitPriceCalls = 0
  private nextId = 9001
  private nextNumber = 1599
  private readonly createdNumbers = new Map<number, number>()
  failOnSupplierInvoiceNumber: string | null = null

  readonly suppliers: ErpSupplierOption[] = [
    { id: 42, name: 'PharmaDist DZ', code: 'SUP-042', organization: 'PharmaDist' },
    { id: 77, name: 'LabTech Medical', code: 'SUP-077', organization: 'LabTech' }
  ]

  readonly items: ErpItemOption[] = [
    {
      id: 3001,
      code: 'PH-101',
      name: 'Paracetamol 1g',
      description: 'Paracetamol 1g box',
      requiresExpiryDate: true,
      minShelfLife: 6,
      minShelfLifeUnit: 'Month',
      defaultUnitId: 1,
      defaultUnitName: 'Box',
      unitGroupId: 1,
      isService: false,
      unitRetailPrice: 200
    },
    {
      id: 3002,
      code: 'PH-102',
      name: 'Sterile Gauze',
      description: 'Sterile gauze pack',
      requiresExpiryDate: false,
      minShelfLife: null,
      minShelfLifeUnit: null,
      defaultUnitId: 1,
      defaultUnitName: 'Pack',
      unitGroupId: 1,
      isService: false,
      unitRetailPrice: 500
    }
  ]

  checkConnection(): Promise<ErpConnectionStatus> {
    return Promise.resolve({
      baseUrl: this.baseUrl,
      credentialsConfigured: this.isConfigured,
      username: this.isConfigured ? 'buyer1' : null,
      dryRun: this.dryRun,
      reachable: true,
      authenticated: this.isConfigured,
      loginPageStatus: 200,
      branches: [{ id: 1, name: 'IHC', code: 'BR01' }],
      error: null
    })
  }

  searchSuppliers(query: {
    text?: string | undefined
    contactId?: number | undefined
  }): Promise<ErpSupplierOption[]> {
    const q = (query.text ?? '').toLowerCase()
    return Promise.resolve(
      this.suppliers.filter((s) => {
        if (query.contactId !== undefined && s.id !== query.contactId) {
          return false
        }
        return (
          q.length === 0 || s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)
        )
      })
    )
  }

  getContactDefaults(input: {
    branchId: number
    supplierId: number
  }): Promise<Record<string, unknown> | null> {
    return Promise.resolve({
      SupplierId: input.supplierId,
      BranchId: input.branchId,
      PaymentTermId: 3,
      ApIntegrationId: 4
    })
  }

  getContactGroupIntegration(_contactId: number): Promise<Record<string, unknown> | null> {
    return Promise.resolve({ GroupId: 2, IntegrationId: 4 })
  }

  searchItems(query: SearchItemsQuery): Promise<ErpItemOption[]> {
    const q = (query.text ?? '').toLowerCase()
    return Promise.resolve(
      this.items.filter((i) => {
        if (query.itemId !== undefined && i.id !== query.itemId) {
          return false
        }
        return (
          q.length === 0 || i.code.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)
        )
      })
    )
  }

  getItemUnits(_input: { itemId: number }): Promise<ErpUnitOption[]> {
    return Promise.resolve([
      { id: 1, name: 'Box', equivalent: 1, unitRetailPrice: 200 },
      { id: 2, name: 'Carton', equivalent: 10, unitRetailPrice: 2000 }
    ])
  }

  getItemLastUnitPrice(input: { itemId: number; unitId: number }): Promise<number | null> {
    this.lastUnitPriceCalls += 1
    return Promise.resolve(input.itemId === 3001 ? 120 : 400)
  }

  getReferenceData(input: {
    kind: ReferenceDataKind
  }): Promise<ErpLookupOption[] | Record<string, unknown> | null> {
    if (input.kind === 'invoice_type_defaults') {
      return Promise.resolve({ BranchId: 1, APInvoiceTypeId: 1, DocumentSerialId: 50 })
    }
    return Promise.resolve([{ id: 144, name: 'Main Store', code: 'W144' }])
  }

  validateInvoiceRedundancy(input: {
    supplierId: number
    supplierInvoiceNumber: string
  }): Promise<ErpRedundancyResult> {
    const key = `${String(input.supplierId)}:${input.supplierInvoiceNumber}`
    if (this.duplicatePairs.has(key)) {
      return Promise.resolve({
        isUnique: false,
        message: 'This invoice already exist before from that supplier'
      })
    }
    return Promise.resolve({ isUnique: true, message: '' })
  }

  listRecentInvoices(query: ListRecentInvoicesQuery): Promise<Record<string, unknown>> {
    const id = query.invoiceId ?? 8471
    const invNum = this.createdNumbers.get(id) ?? (id === 9001 ? 1599 : 1598)
    return Promise.resolve({
      Success: true,
      MiniMasters: [
        {
          Id: id,
          InvceNum: invNum,
          BF: 1,
          SupN: 'PharmaDist DZ',
          SupplierInv: 'FAC-100',
          Dte: '24/12/2026',
          InvStpWhN: 'Main Store',
          CurrN: 'DZ',
          Ttl: 1600,
          Nt: 1600,
          GlPstd: null,
          CB: 'buyer1'
        }
      ]
    })
  }

  getInvoiceDetails(_masterId: number): Promise<Record<string, unknown>[]> {
    return Promise.resolve([
      {
        Id: 501,
        Item: { Id: 3001, Name: 'Paracetamol 1g' },
        ApCode: { Id: 3001, Code: 'PH-101' },
        UnitOfMeasure: { Id: 1, Name: 'Box' },
        Warehouse: { Id: 144, Name: 'Main Store' },
        Quantity: 10,
        UnitPrice: 200,
        LastUnitPrice: 120,
        SalesTaxPercentdet: 9,
        SalesTaxdet: 180,
        TotalPrice: 2000,
        Net: 2180,
        Notes: 'Line note'
      }
    ])
  }

  isInvoicePosted(transactionId: number): Promise<boolean> {
    return Promise.resolve(this.postedInvoiceIds.has(transactionId))
  }

  submitPurchaseInvoice(input: {
    invoice: PurchaseInvoice
    continueToSave: boolean
  }): Promise<ErpSubmitResult> {
    const failMatch =
      this.failOnSupplierInvoiceNumber !== null &&
      input.invoice.supplierInvoiceNumber === this.failOnSupplierInvoiceNumber
    if ((this.requireExpiryOverride || failMatch) && !input.continueToSave) {
      return Promise.resolve({
        status: false,
        transId: null,
        message: 'Item expired period is less than threshold. Continue?',
        haveRight: true
      })
    }
    const transId = this.nextId
    this.nextId += 1
    this.createdNumbers.set(transId, this.nextNumber)
    this.nextNumber += 1
    this.submittedInvoices.push(input)
    return Promise.resolve({
      status: true,
      transId,
      message: 'Purchase invoice saved successfully',
      haveRight: false
    })
  }

  updatePurchaseInvoice(input: {
    invoiceId: number
    invoice: PurchaseInvoice
    continueToSave: boolean
  }): Promise<ErpSubmitResult> {
    this.updatedInvoices.push(input)
    return Promise.resolve({
      status: true,
      transId: input.invoiceId,
      message: 'Purchase invoice updated successfully',
      haveRight: false
    })
  }

  deletePurchaseInvoice(transactionId: number): Promise<ErpDeleteResult> {
    this.deletedInvoiceIds.push(transactionId)
    return Promise.resolve({ status: true, message: 'Purchase invoice deleted successfully.' })
  }

  findLinkedInventoryTransactionId(invoiceTransactionId: number): Promise<number | null> {
    return Promise.resolve(this.linkedInventoryIds.get(invoiceTransactionId) ?? null)
  }

  downloadReportPdf(input: {
    documentType: InvoicePdfDocumentType
    documentIds: readonly number[]
    language: ReportLanguage
  }): Promise<Uint8Array> {
    this.downloadedReports.push(input)
    return Promise.resolve(new TextEncoder().encode('%PDF-1.4\n%fake-ihc-report\n%%EOF'))
  }
}
