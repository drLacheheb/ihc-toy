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
    SpecialNum: '',
    SpecialNumber: '',
    BoxNum: '',
    BoxNumber: '',
    PoNumManual: calc.purchaseOrderNumber,
    PoNumberManual: calc.purchaseOrderNumber,
    PricelistId: '',
    ContractId: '',
    AssignToId: '',
    GlSetupGeneralJournalId: ''
  }
}

function buildMasterTotalFields(
  calc: PurchaseInvoice,
  oper: 'add' | 'edit',
  continueToSave: boolean
): Record<string, unknown> {
  const t = calc.totals
  return {
    CumulativeDiscount: false,
    SalesTaxAfterDiscount: true,
    WithHoldTaxAfterDiscount: true,
    CashDiscountPercent: 0,
    SeasonalDiscountPercent: 0,
    QuantityDiscountPercent: 0,
    SpecialDiscountPercent: 0,
    SalesTaxPercent: 0,
    AddRatioTaxPercent: 0,
    WithHoldCollectTaxPercent: 0,
    TotalInvoice: t.totalInvoice,
    TotalCashDiscount: t.totalCashDiscount,
    TotalSeasonalDiscount: 0,
    TotalQuantityDiscount: 0,
    TotalSpecialDiscount: 0,
    TotalSalesTax: t.totalSalesTax,
    TotalAddRatioTax: 0,
    TotalWithHoldTax: 0,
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
    SeasonalDiscountPercentdet: 0,
    SeasonalDiscountdet: 0,
    QuantityDiscountPercentdet: 0,
    QuantityDiscountdet: 0,
    SpecialDiscountPercentdet: 0,
    SpecialDiscountdet: 0,
    SalesTaxPercentdet: line.vatPercent,
    SalesTaxdet: c.salesTax,
    AddRatioTaxPercentdet: 0,
    AddRatioTaxdet: 0,
    WithHoldCollectTaxPercentdet: 0,
    WithHoldCollectTaxdet: 0,
    TotalPrice: c.totalPrice,
    TotalPriceEquivalent: c.totalPriceEquivalent,
    Net: c.net,
    NetEquivalent: c.netEquivalent,
    Notes: line.notes,
    ...(line.expiryDate ? { ExpiryDate: isoToDmy(line.expiryDate) } : {})
  }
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
    ...buildLineAmountFields(line)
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
