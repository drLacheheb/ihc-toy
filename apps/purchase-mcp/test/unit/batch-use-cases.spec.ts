import { describe, expect, it } from 'vitest'

import { createInvoiceUseCases } from '../../src/application'
import { DEFAULT_CLINIC_IDS, type PurchaseInvoiceInput } from '../../src/domain'
import { FakeErpGateway } from '../mocks/FakeErpGateway'

function setupBatch() {
  const erp = new FakeErpGateway()
  return {
    erp,
    invoices: createInvoiceUseCases({ erp, defaults: DEFAULT_CLINIC_IDS })
  }
}

function makeInvoice(ref: string, date: string, qty: number): PurchaseInvoiceInput {
  return {
    supplierId: 42,
    supplierInvoiceNumber: ref,
    invoiceDate: date,
    lines: [{ itemId: 3002, quantity: qty, unitPrice: 400 }]
  }
}

describe('Batch purchase invoice preview and sequential create', () => {
  it('blocks exact intra-batch duplicates and warns on suspected same-day same-total duplicates', async () => {
    const { invoices } = setupBatch()
    const batch = await invoices.previewBatch({
      invoices: [
        makeInvoice('165/2026', '2026-09-12', 2),
        makeInvoice('165/2026', '2026-09-12', 2),
        makeInvoice('178/2026', '2026-09-30', 3),
        makeInvoice('242/2026', '2026-09-30', 3)
      ]
    })
    expect(batch.allValid).toBe(false)
    expect(batch.validCount).toBe(3)
    expect(batch.invalidCount).toBe(1)
    expect(batch.batchErrors[0]?.code).toBe('batch_duplicate_invoice_number')
    expect(batch.items[1]?.previewToken).toBeNull()
    expect(batch.batchWarnings[0]?.code).toBe('batch_suspected_duplicate')
    expect(batch.items[3]?.isValid).toBe(true)
    expect(batch.grandNetTotal).toBe(4000)
  })

  it('pre-validates all entries atomically before submitting strictly sequentially', async () => {
    const { erp, invoices } = setupBatch()
    const first = makeInvoice('101/2026', '2026-08-01', 2)
    const second = makeInvoice('102/2026', '2026-08-02', 3)
    const preview = await invoices.previewBatch({ invoices: [first, second] })
    const token1 = preview.items[0]?.previewToken ?? ''
    const token2 = preview.items[1]?.previewToken ?? ''

    await expect(
      invoices.createBatch({
        confirm: false,
        invoices: [{ ...first, previewToken: token1 }]
      })
    ).rejects.toThrow(/confirm must be true/)

    await expect(
      invoices.createBatch({
        confirm: true,
        invoices: [
          { ...first, previewToken: token1 },
          { ...second, previewToken: 'pv_0000000000000000' }
        ]
      })
    ).rejects.toThrow(/Invalid or stale previewToken/)
    expect(erp.submittedInvoices).toHaveLength(0)

    const result = await invoices.createBatch({
      confirm: true,
      invoices: [
        { ...first, previewToken: token1 },
        { ...second, previewToken: token2 }
      ]
    })
    expect(result.completed).toBe(true)
    expect(result.submittedCount).toBe(2)
    expect(result.remainingCount).toBe(0)
    expect(result.invoiceIds).toEqual([9001, 9002])
    expect(result.invoiceNumbers).toEqual([1599, 1600])
    expect(result.grandNetTotal).toBe(2000)
  })

  it('stops mid-batch cleanly on ERP rejection and supports dry-run batches', async () => {
    const { erp, invoices } = setupBatch()
    const first = makeInvoice('201/2026', '2026-08-01', 1)
    const second = makeInvoice('202/2026', '2026-08-02', 2)
    const third = makeInvoice('203/2026', '2026-08-03', 3)
    const preview = await invoices.previewBatch({ invoices: [first, second, third] })
    const entries = [first, second, third].map((inv, idx) => ({
      ...inv,
      previewToken: preview.items[idx]?.previewToken ?? ''
    }))

    erp.dryRun = true
    const dry = await invoices.createBatch({ confirm: true, invoices: entries })
    expect(dry.dryRun).toBe(true)
    expect(dry.submittedCount).toBe(0)
    expect(erp.submittedInvoices).toHaveLength(0)

    erp.dryRun = false
    erp.failOnSupplierInvoiceNumber = '202/2026'
    const partial = await invoices.createBatch({ confirm: true, invoices: entries })
    expect(partial.completed).toBe(false)
    expect(partial.submittedCount).toBe(1)
    expect(partial.remainingCount).toBe(2)
    expect(partial.invoiceIds).toEqual([9001])
    expect(partial.failedAt).toMatchObject({
      index: 1,
      supplierInvoiceNumber: '202/2026',
      needsShortShelfLifeApproval: true
    })
  })
})
