import { describe, expect, it } from 'vitest'

import {
  buildPurchaseInvoice,
  buildPurchaseInvoiceFormBody,
  buildPurchaseInvoiceFormPairs,
  calculateLineAmounts,
  computePreviewToken,
  DEFAULT_CLINIC_IDS,
  isoToDmy,
  normalizeIsoDate,
  type PurchaseInvoice,
  serializeNestedForm,
  validateInvoiceLocally
} from '../../src/domain'

function sampleInvoice(): PurchaseInvoice {
  return buildPurchaseInvoice(
    {
      supplierId: 42,
      supplierName: 'PharmaDist DZ',
      supplierInvoiceNumber: 'FAC-2026-0099',
      purchaseOrderNumber: 'PO-88',
      invoiceDate: '2026-12-24',
      dueDate: '2027-01-23',
      warehouseName: 'Central Store',
      recipientName: 'Pharmacy',
      notes: 'Urgent',
      lines: [
        {
          itemId: 3001,
          itemCode: 'MED-01',
          itemName: 'Amoxicillin 1g',
          requiresExpiryDate: true,
          minShelfLife: 6,
          minShelfLifeUnit: 'Month',
          unitId: 1,
          unitName: 'Box',
          quantity: 20,
          unitPrice: 350,
          vatPercent: 9,
          batch: 'B22',
          lot: 'L99',
          expiryDate: '2028-06-30'
        }
      ]
    },
    DEFAULT_CLINIC_IDS
  )
}

describe('ERP domain rules', () => {
  it.each([
    {
      quantity: 10,
      unitPrice: 100,
      discountPercent: 10,
      vatPercent: 19,
      currencyRate: 1,
      totalPrice: 1000,
      cashDiscount: 100,
      salesTax: 171,
      net: 1071,
      netEquivalent: 1071
    },
    {
      quantity: 10,
      unitPrice: 100,
      discountPercent: 0,
      vatPercent: 9,
      currencyRate: 1.5,
      totalPrice: 1000,
      cashDiscount: 0,
      salesTax: 90,
      net: 1090,
      netEquivalent: 1635
    },
    {
      quantity: 3,
      unitPrice: 420,
      discountPercent: 0,
      vatPercent: 0,
      currencyRate: 1,
      totalPrice: 1260,
      cashDiscount: 0,
      salesTax: 0,
      net: 1260,
      netEquivalent: 1260
    }
  ])(
    'computes line totals for discount=$discountPercent% vat=$vatPercent% rate=$currencyRate',
    (c) => {
      const res = calculateLineAmounts(
        {
          quantity: c.quantity,
          unitPrice: c.unitPrice,
          discountPercent: c.discountPercent,
          vatPercent: c.vatPercent
        },
        c.currencyRate
      )
      expect(res.totalPrice).toBe(c.totalPrice)
      expect(res.cashDiscount).toBe(c.cashDiscount)
      expect(res.salesTax).toBe(c.salesTax)
      expect(res.net).toBe(c.net)
      expect(res.netEquivalent).toBe(c.netEquivalent)
    }
  )

  it('encodes nested dot-notation payload with dd/MM/yyyy dates and zero duplicate keys', () => {
    const dotEncoded = serializeNestedForm({
      models: [{ Id: 0, Status: 'newRow', Item: { Id: 55, IsExpired: true } }]
    })
    const dotParams = new URLSearchParams(dotEncoded)
    expect(dotParams.get('models[0].Item.Id')).toBe('55')
    expect(dotParams.get('models[0].Item.IsExpired')).toBe('true')

    const invoice = sampleInvoice()
    const pairs = buildPurchaseInvoiceFormPairs(invoice)
    const keys = pairs.map(([k]) => k)
    expect(new Set(keys).size).toBe(keys.length)

    const body = new URLSearchParams(buildPurchaseInvoiceFormBody(invoice))
    expect(body.get('InvoiceDate')).toBe('24/12/2026')
    expect(body.get('Invoice_Date')).toBe('24/12/2026')
    expect(body.get('InvoiceDueDate')).toBe('23/01/2027')
    expect(body.get('models[0].ExpiryDate')).toBe('30/06/2028')
    expect(body.get('models[0].Warehouse.Id')).toBe('144')
    expect(body.get('InvoiceNet')).toBe('7630')
  })

  it('normalizes ISO and DMY dates and validates expiry constraints', () => {
    expect(normalizeIsoDate('24/12/2026')).toBe('2026-12-24')
    expect(isoToDmy('2026-12-24')).toBe('24/12/2026')

    const invoice = sampleInvoice()
    const firstLine = invoice.lines[0]
    expect(firstLine).toBeDefined()
    const missingExpiry: PurchaseInvoice = {
      ...invoice,
      lines: firstLine ? [{ ...firstLine, expiryDate: null }] : []
    }
    const res = validateInvoiceLocally(missingExpiry)
    expect(res.errors.some((e) => e.code === 'missing_expiry_date')).toBe(true)
  })

  it('serializes edit payloads with edited, newRow, and deleted lines excluding deleted from totals', () => {
    const edited = buildPurchaseInvoice(
      {
        invoiceId: 8471,
        supplierId: 42,
        supplierInvoiceNumber: 'FAC-8471',
        invoiceDate: '2026-12-24',
        lines: [
          { lineId: 501, action: 'update', itemId: 3001, unitId: 1, quantity: 2, unitPrice: 100 },
          { lineId: 502, action: 'remove' },
          { itemId: 3002, unitId: 1, quantity: 3, unitPrice: 50 }
        ]
      },
      DEFAULT_CLINIC_IDS
    )
    expect(edited.totals.lineCount).toBe(2)
    expect(edited.totals.invoiceNet).toBe(350)
    expect(validateInvoiceLocally(edited).errors).toHaveLength(0)

    const body = new URLSearchParams(buildPurchaseInvoiceFormBody(edited, { oper: 'edit' }))
    expect(body.get('Id')).toBe('8471')
    expect(body.get('oper')).toBe('edit')
    expect(body.get('models[0].Id')).toBe('501')
    expect(body.get('models[0].Status')).toBe('edited')
    expect(body.get('models[1].Id')).toBe('502')
    expect(body.get('models[1].Status')).toBe('deleted')
    expect(body.get('models[2].Id')).toBe('0')
    expect(body.get('models[2].Status')).toBe('newRow')
  })

  it('computes deterministic SHA-256 preview tokens that change when invoice amounts change', () => {
    const first = sampleInvoice()
    const tokenA = computePreviewToken(first)
    const tokenB = computePreviewToken(sampleInvoice())
    expect(tokenA).toMatch(/^pv_[0-9a-f]{16}$/)
    expect(tokenA).toBe(tokenB)

    const altered = buildPurchaseInvoice(
      {
        supplierId: 42,
        supplierInvoiceNumber: 'FAC-2026-0099',
        invoiceDate: '2026-12-24',
        dueDate: '2027-01-23',
        lines: [{ itemId: 3001, unitId: 1, quantity: 20, unitPrice: 351, vatPercent: 9 }]
      },
      DEFAULT_CLINIC_IDS
    )
    expect(computePreviewToken(altered)).not.toBe(tokenA)
  })
})
