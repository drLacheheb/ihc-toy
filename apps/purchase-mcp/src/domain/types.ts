export type InvoiceLineAction = 'add' | 'update' | 'remove' | 'keep'

export interface ClinicDefaults {
  readonly branchId: number
  readonly invoiceTypeId: number
  readonly currencyId: number
  readonly currencyRate: number
  readonly mainCurrencyRate: number
  readonly paymentTermId: number
  readonly integrationId: number
  readonly purchaseAgentId: number
  readonly departmentId: number
  readonly recipientId: number
  readonly warehouseId: number
  readonly invoiceSeries: number
  readonly salesTaxAfterDiscount: boolean
  readonly withholdTaxAfterDiscount: boolean
  readonly cumulativeDiscount: boolean
}

export const DEFAULT_CLINIC_IDS: ClinicDefaults = {
  branchId: 1,
  invoiceTypeId: 1,
  currencyId: 3,
  currencyRate: 1,
  mainCurrencyRate: 0.14286,
  paymentTermId: 3,
  integrationId: 4,
  purchaseAgentId: 116,
  departmentId: 2,
  recipientId: 15,
  warehouseId: 144,
  invoiceSeries: 1,
  salesTaxAfterDiscount: true,
  withholdTaxAfterDiscount: true,
  cumulativeDiscount: false
}

export interface PublicClinicDefaults {
  readonly branchId: number
  readonly invoiceTypeId: number
  readonly currencyId: number
  readonly paymentTermId: number
  readonly accountingLinkId: number
  readonly purchaseAgentId: number
  readonly departmentId: number
  readonly recipientId: number
  readonly warehouseId: number
  readonly invoiceSeries: number
}

export function toPublicClinicDefaults(defaults: ClinicDefaults): PublicClinicDefaults {
  return {
    branchId: defaults.branchId,
    invoiceTypeId: defaults.invoiceTypeId,
    currencyId: defaults.currencyId,
    paymentTermId: defaults.paymentTermId,
    accountingLinkId: defaults.integrationId,
    purchaseAgentId: defaults.purchaseAgentId,
    departmentId: defaults.departmentId,
    recipientId: defaults.recipientId,
    warehouseId: defaults.warehouseId,
    invoiceSeries: defaults.invoiceSeries
  }
}

export interface InvoiceLineInput {
  readonly lineId?: number | undefined
  readonly action?: InvoiceLineAction | undefined
  readonly itemId?: number | null | undefined
  readonly itemCode?: string | undefined
  readonly itemName?: string | undefined
  readonly requiresExpiryDate?: boolean | undefined
  readonly minShelfLife?: number | null | undefined
  readonly minShelfLifeUnit?: string | null | undefined
  readonly unitId?: number | null | undefined
  readonly unitName?: string | undefined
  readonly warehouseId?: number | null | undefined
  readonly warehouseName?: string | undefined
  readonly recipientId?: number | null | undefined
  readonly recipientName?: string | undefined
  readonly quantity?: number | undefined
  readonly unitPrice?: number | undefined
  readonly lastUnitPrice?: number | null | undefined
  readonly unitRetailPrice?: number | null | undefined
  readonly discountPercent?: number | undefined
  readonly seasonalDiscountPercent?: number | undefined
  readonly quantityDiscountPercent?: number | undefined
  readonly specialDiscountPercent?: number | undefined
  readonly vatPercent?: number | undefined
  readonly addRatioTaxPercent?: number | undefined
  readonly withholdTaxPercent?: number | undefined
  readonly batch?: string | undefined
  readonly lot?: string | undefined
  readonly expiryDate?: string | null | undefined
  readonly bonusQuantity?: number | null | undefined
  readonly quantityBeforeBonus?: number | null | undefined
  readonly quantityBonusPercent?: number | null | undefined
  readonly poDetailId?: number | null | undefined
  readonly notes?: string | undefined
}

export interface PurchaseInvoiceInput {
  readonly invoiceId?: number | undefined
  readonly supplierId?: number | null | undefined
  readonly supplierName?: string | undefined
  readonly supplierInvoiceNumber?: string | undefined
  readonly invoiceDate?: string | undefined
  readonly dueDate?: string | null | undefined
  readonly invoiceNumber?: number | undefined
  readonly purchaseOrderNumber?: string | undefined
  readonly specialNumber?: string | undefined
  readonly boxNumber?: string | undefined
  readonly invoiceSeries?: number | undefined
  readonly branchId?: number | undefined
  readonly invoiceTypeId?: number | undefined
  readonly purchaseAgentId?: number | undefined
  readonly paymentTermId?: number | null | undefined
  readonly integrationId?: number | null | undefined
  readonly departmentId?: number | null | undefined
  readonly warehouseId?: number | null | undefined
  readonly warehouseName?: string | undefined
  readonly recipientId?: number | null | undefined
  readonly recipientName?: string | undefined
  readonly currencyId?: number | undefined
  readonly currencyRate?: number | undefined
  readonly mainCurrencyRate?: number | undefined
  readonly pricelistId?: number | null | undefined
  readonly contractId?: number | null | undefined
  readonly assignToId?: number | null | undefined
  readonly glJournalId?: number | null | undefined
  readonly cumulativeDiscount?: boolean | undefined
  readonly salesTaxAfterDiscount?: boolean | undefined
  readonly withholdTaxAfterDiscount?: boolean | undefined
  readonly headerCashDiscountPercent?: number | undefined
  readonly headerSeasonalDiscountPercent?: number | undefined
  readonly headerQuantityDiscountPercent?: number | undefined
  readonly headerSpecialDiscountPercent?: number | undefined
  readonly headerSalesTaxPercent?: number | undefined
  readonly headerAddRatioTaxPercent?: number | undefined
  readonly headerWithholdTaxPercent?: number | undefined
  readonly notes?: string | undefined
  readonly lines: readonly InvoiceLineInput[]
}

export interface ComputedLineAmounts {
  readonly billableQuantity: number
  readonly totalPrice: number
  readonly cashDiscount: number
  readonly seasonalDiscount: number
  readonly quantityDiscount: number
  readonly specialDiscount: number
  readonly salesTax: number
  readonly addRatioTax: number
  readonly withholdTax: number
  readonly net: number
  readonly totalPriceEquivalent: number
  readonly netEquivalent: number
}

export interface PurchaseInvoiceLine {
  readonly lineNumber: number
  readonly lineId: number
  readonly action: InvoiceLineAction
  readonly itemId: number | null
  readonly itemCode: string
  readonly itemName: string
  readonly requiresExpiryDate: boolean
  readonly minShelfLife: number | null
  readonly minShelfLifeUnit: string | null
  readonly unitId: number | null
  readonly unitName: string
  readonly warehouseId: number | null
  readonly warehouseName: string
  readonly recipientId: number | null
  readonly recipientName: string
  readonly quantity: number
  readonly unitPrice: number
  readonly lastUnitPrice: number | null
  readonly unitRetailPrice: number | null
  readonly discountPercent: number
  readonly seasonalDiscountPercent: number
  readonly quantityDiscountPercent: number
  readonly specialDiscountPercent: number
  readonly vatPercent: number
  readonly addRatioTaxPercent: number
  readonly withholdTaxPercent: number
  readonly batch: string
  readonly lot: string
  readonly expiryDate: string | null
  readonly bonusQuantity: number | null
  readonly quantityBeforeBonus: number | null
  readonly quantityBonusPercent: number | null
  readonly poDetailId: number | null
  readonly notes: string
  readonly computed: ComputedLineAmounts
}

export interface InvoiceTotals {
  readonly lineCount: number
  readonly totalInvoice: number
  readonly totalCashDiscount: number
  readonly totalSeasonalDiscount: number
  readonly totalQuantityDiscount: number
  readonly totalSpecialDiscount: number
  readonly totalDiscounts: number
  readonly totalSalesTax: number
  readonly totalAddRatioTax: number
  readonly totalWithholdTax: number
  readonly invoiceNet: number
  readonly invoiceTotalEquivalent: number
  readonly invoiceNetEquivalent: number
}

export interface InvoiceTotalsSummary {
  readonly lineCount: number
  readonly subtotal: number
  readonly totalDiscount: number
  readonly totalVat: number
  readonly netTotal: number
}

export interface PurchaseInvoice {
  readonly invoiceId: number | null
  readonly branchId: number
  readonly invoiceTypeId: number
  readonly supplierId: number | null
  readonly supplierName: string
  readonly purchaseAgentId: number
  readonly invoiceDate: string
  readonly dueDate: string | null
  readonly invoiceNumber: number
  readonly invoiceSeries: number
  readonly supplierInvoiceNumber: string
  readonly specialNumber: string
  readonly boxNumber: string
  readonly purchaseOrderNumber: string
  readonly paymentTermId: number | null
  readonly integrationId: number | null
  readonly departmentId: number | null
  readonly warehouseId: number | null
  readonly warehouseName: string
  readonly recipientId: number | null
  readonly recipientName: string
  readonly currencyId: number
  readonly currencyRate: number
  readonly mainCurrencyRate: number
  readonly pricelistId: number | null
  readonly contractId: number | null
  readonly assignToId: number | null
  readonly glJournalId: number | null
  readonly cumulativeDiscount: boolean
  readonly salesTaxAfterDiscount: boolean
  readonly withholdTaxAfterDiscount: boolean
  readonly headerCashDiscountPercent: number
  readonly headerSeasonalDiscountPercent: number
  readonly headerQuantityDiscountPercent: number
  readonly headerSpecialDiscountPercent: number
  readonly headerSalesTaxPercent: number
  readonly headerAddRatioTaxPercent: number
  readonly headerWithholdTaxPercent: number
  readonly notes: string
  readonly lines: readonly PurchaseInvoiceLine[]
  readonly totals: InvoiceTotals
}

export interface ValidationIssue {
  readonly severity: 'error' | 'warning'
  readonly code: string
  readonly field: string
  readonly message: string
  readonly lineNumber: number | null
}
