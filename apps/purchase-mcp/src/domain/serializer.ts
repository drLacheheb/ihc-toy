import { encodeFormPairs, flattenNestedParams, type FormPair, isoToDmy } from '@ihc/erp-core'

import { recalculateInvoice } from './calculator'
import type { InvoiceLineAction, PurchaseInvoice, PurchaseInvoiceLine } from './types'

const ERP_LINE_STATUS: Record<InvoiceLineAction, string> = {
  add: 'newRow',
  update: 'edited',
  remove: 'deleted',
  keep: ''
}

function optNumOrEmpty(val: number | null): number | string {
  return val ?? ''
}

function buildMasterIdentityFields(
  calc: PurchaseInvoice,
  oper: 'add' | 'edit'
): Record<string, unknown> {
  const invoiceDmy = isoToDmy(calc.invoiceDate)
  const dueDmy = isoToDmy(calc.dueDate ?? calc.invoiceDate)
  return {
    Id: oper === 'edit' ? (calc.invoiceId ?? 0) : 0,
    BranchId: calc.branchId,
    SupplierId: optNumOrEmpty(calc.supplierId),
    PurchaseAgentId: calc.purchaseAgentId,
    InvoiceNumber: calc.invoiceNumber,
    BoxFile: calc.invoiceSeries,
    InvoiceDate: invoiceDmy,
    Invoice_Date: invoiceDmy,
    InvoiceDueDate: dueDmy,
    PaymentTermId: optNumOrEmpty(calc.paymentTermId),
    IntegrationManagementSetupAPId: optNumOrEmpty(calc.integrationId),
    RecipientId: optNumOrEmpty(calc.recipientId),
    WarehouseId: optNumOrEmpty(calc.warehouseId),
    CurrencyId: calc.currencyId,
    CurrencyRate: calc.currencyRate,
    MainCurrencyRate: calc.mainCurrencyRate,
    APInvoiceTypeId: calc.invoiceTypeId,
    DepartmentId: optNumOrEmpty(calc.departmentId),
    SupplierInv: calc.supplierInvoiceNumber,
    SpecialNum: calc.specialNumber,
    SpecialNumber: calc.specialNumber,
    BoxNum: calc.boxNumber,
    BoxNumber: calc.boxNumber,
    PoNumManual: calc.purchaseOrderNumber,
    PoNumberManual: calc.purchaseOrderNumber,
    PricelistId: optNumOrEmpty(calc.pricelistId),
    ContractId: optNumOrEmpty(calc.contractId),
    AssignToId: optNumOrEmpty(calc.assignToId),
    GlSetupGeneralJournalId: optNumOrEmpty(calc.glJournalId)
  }
}

function buildMasterTotalFields(
  calc: PurchaseInvoice,
  oper: 'add' | 'edit',
  continueToSave: boolean
): Record<string, unknown> {
  const t = calc.totals
  return {
    CumulativeDiscount: calc.cumulativeDiscount,
    SalesTaxAfterDiscount: calc.salesTaxAfterDiscount,
    WithHoldTaxAfterDiscount: calc.withholdTaxAfterDiscount,
    CashDiscountPercent: calc.headerCashDiscountPercent,
    SeasonalDiscountPercent: calc.headerSeasonalDiscountPercent,
    QuantityDiscountPercent: calc.headerQuantityDiscountPercent,
    SpecialDiscountPercent: calc.headerSpecialDiscountPercent,
    SalesTaxPercent: calc.headerSalesTaxPercent,
    AddRatioTaxPercent: calc.headerAddRatioTaxPercent,
    WithHoldCollectTaxPercent: calc.headerWithholdTaxPercent,
    TotalInvoice: t.totalInvoice,
    TotalCashDiscount: t.totalCashDiscount,
    TotalSeasonalDiscount: t.totalSeasonalDiscount,
    TotalQuantityDiscount: t.totalQuantityDiscount,
    TotalSpecialDiscount: t.totalSpecialDiscount,
    TotalSalesTax: t.totalSalesTax,
    TotalAddRatioTax: t.totalAddRatioTax,
    TotalWithHoldTax: t.totalWithholdTax,
    InvoiceTotalEquivalent: t.invoiceTotalEquivalent,
    InvoiceNet: t.invoiceNet,
    InvoiceNetEquivalent: t.invoiceNetEquivalent,
    InvoiceBalance: t.invoiceNet,
    InvoiceBalanceEquivalent: t.invoiceNetEquivalent,
    MasterNotes: calc.notes,
    oper,
    continueToSave
  }
}

function buildLineEntityRefs(
  line: PurchaseInvoiceLine,
  calc: PurchaseInvoice
): Record<string, unknown> {
  return {
    Id: line.lineId,
    Status: ERP_LINE_STATUS[line.action],
    Item: {
      Id: line.itemId ?? 0,
      Name: line.itemName,
      Code: line.itemCode,
      IsExpired: line.requiresExpiryDate,
      ExpierdPeriod: optNumOrEmpty(line.minShelfLife),
      ExpierdPeriodCategory: line.minShelfLifeUnit ?? ''
    },
    UnitOfMeasure: { Id: line.unitId ?? 0, Name: line.unitName },
    Warehouse: {
      Id: line.warehouseId ?? calc.warehouseId ?? 0,
      Name: line.warehouseName || calc.warehouseName
    },
    Recipient: {
      Id: line.recipientId ?? calc.recipientId ?? 0,
      Name: line.recipientName || calc.recipientName
    }
  }
}

function buildLineAmountFields(line: PurchaseInvoiceLine): Record<string, unknown> {
  const c = line.computed
  return {
    Batch: line.batch,
    Lott: line.lot,
    Quantity: line.quantity,
    UnitPrice: line.unitPrice,
    LastUnitPrice: optNumOrEmpty(line.lastUnitPrice),
    UnitRetailPrice: optNumOrEmpty(line.unitRetailPrice),
    CashDiscountPercentdet: line.discountPercent,
    CashDiscountdet: c.cashDiscount,
    SeasonalDiscountPercentdet: line.seasonalDiscountPercent,
    SeasonalDiscountdet: c.seasonalDiscount,
    QuantityDiscountPercentdet: line.quantityDiscountPercent,
    QuantityDiscountdet: c.quantityDiscount,
    SpecialDiscountPercentdet: line.specialDiscountPercent,
    SpecialDiscountdet: c.specialDiscount,
    SalesTaxPercentdet: line.vatPercent,
    SalesTaxdet: c.salesTax,
    AddRatioTaxPercentdet: line.addRatioTaxPercent,
    AddRatioTaxdet: c.addRatioTax,
    WithHoldCollectTaxPercentdet: line.withholdTaxPercent,
    WithHoldCollectTaxdet: c.withholdTax,
    TotalPrice: c.totalPrice,
    TotalPriceEquivalent: c.totalPriceEquivalent,
    Net: c.net,
    NetEquivalent: c.netEquivalent,
    Notes: line.notes
  }
}

function buildOptionalLineFields(line: PurchaseInvoiceLine): Record<string, unknown> {
  const extra: Record<string, unknown> = {}
  if (line.expiryDate) {
    extra.ExpiryDate = isoToDmy(line.expiryDate)
  }
  if (line.poDetailId !== null) {
    extra.PoId = line.poDetailId
  }
  if (line.bonusQuantity !== null) {
    extra.BonusQuantity = line.bonusQuantity
  }
  if (line.quantityBeforeBonus !== null) {
    extra.QuantityBeforeBonus = line.quantityBeforeBonus
  }
  if (line.quantityBonusPercent !== null) {
    extra.QuantityBonusPercent = line.quantityBonusPercent
  }
  return extra
}

export interface BuildInvoiceFormOptions {
  readonly oper?: 'add' | 'edit' | undefined
  readonly continueToSave?: boolean | undefined
}

function serializeLineModel(
  line: PurchaseInvoiceLine,
  calc: PurchaseInvoice
): Record<string, unknown> {
  if (line.action === 'remove') {
    return { Id: line.lineId, Status: ERP_LINE_STATUS.remove }
  }
  return {
    ...buildLineEntityRefs(line, calc),
    ...buildLineAmountFields(line),
    ...buildOptionalLineFields(line)
  }
}

export function buildPurchaseInvoiceFormPairs(
  invoice: PurchaseInvoice,
  options: BuildInvoiceFormOptions = {}
): FormPair[] {
  const calc = recalculateInvoice(invoice)
  const oper = options.oper ?? 'add'
  const continueToSave = options.continueToSave ?? false
  const masterFields = {
    ...buildMasterIdentityFields(calc, oper),
    ...buildMasterTotalFields(calc, oper, continueToSave)
  }
  const models = calc.lines.map((line) => serializeLineModel(line, calc))
  return flattenNestedParams({ ...masterFields, models })
}

export function buildPurchaseInvoiceFormBody(
  invoice: PurchaseInvoice,
  options: BuildInvoiceFormOptions = {}
): string {
  return encodeFormPairs(buildPurchaseInvoiceFormPairs(invoice, options))
}
