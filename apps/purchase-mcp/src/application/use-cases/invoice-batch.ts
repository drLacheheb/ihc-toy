import type { PurchaseInvoice, PurchaseInvoiceInput, ValidationIssue } from '../../domain'
import {
  buildPurchaseInvoice,
  McpDomainError,
  summarizeInvoiceTotals,
  validateInvoiceLocally
} from '../../domain'
import {
  assertBatchBounds,
  type BatchCreatedItem,
  type BatchCreateEntry,
  type BatchFailureInfo,
  batchRefKey,
  type CreateBatchInput,
  type CreateBatchResult,
  mapChunked,
  PREVIEW_CONCURRENCY,
  type PreviewBatchInput,
  type PreviewBatchItem,
  type PreviewBatchResult,
  roundBatchMoney
} from './invoice-batch-types'
import {
  assertNoValidationErrors,
  assertPreviewTokenMatches,
  checkLiveRedundancy,
  fetchCreatedInvoiceNumber,
  hydrateInvoiceInput
} from './invoice-helpers'
import type { InvoiceUseCasesDeps, PreviewInvoiceResult } from './invoices'

interface PreparedBatchEntry {
  readonly index: number
  readonly invoice: PurchaseInvoice
  readonly allowShortShelfLife: boolean
}

function flagExactRefDuplicates(items: PreviewBatchItem[]): ValidationIssue[] {
  const seen = new Map<string, number>()
  const batchErrors: ValidationIssue[] = []
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]
    const key = item
      ? batchRefKey(item.preview.supplierId, item.preview.supplierInvoiceNumber)
      : null
    if (!item || !key) {
      continue
    }
    const firstIdx = seen.get(key)
    if (firstIdx === undefined) {
      seen.set(key, i)
      continue
    }
    const issue: ValidationIssue = {
      severity: 'error',
      code: 'batch_duplicate_invoice_number',
      field: 'supplierInvoiceNumber',
      lineNumber: null,
      message: `Invoice #${String(i + 1)} duplicates invoice #${String(firstIdx + 1)} (ref "${item.preview.supplierInvoiceNumber}" on supplier ${String(item.preview.supplierId)}).`
    }
    batchErrors.push(issue)
    items[i] = {
      ...item,
      isValid: false,
      readyToSubmit: false,
      previewToken: null,
      errors: [...item.errors, issue]
    }
  }
  return batchErrors
}

function hasSameNonEmptyRef(a: PreviewBatchItem, b: PreviewBatchItem): boolean {
  const refA = a.preview.supplierInvoiceNumber.trim().toLowerCase()
  const refB = b.preview.supplierInvoiceNumber.trim().toLowerCase()
  return refA.length > 0 && refA === refB
}

function flagSuspectedDuplicates(items: PreviewBatchItem[]): ValidationIssue[] {
  const seen = new Map<string, number>()
  const batchWarnings: ValidationIssue[] = []
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]
    const sup = item?.preview.supplierId
    if (!item || !sup) {
      continue
    }
    const key = `${String(sup)}:${item.preview.invoiceDate}:${item.totals.netTotal.toFixed(2)}`
    const firstIdx = seen.get(key)
    if (firstIdx === undefined) {
      seen.set(key, i)
      continue
    }
    const first = items[firstIdx]
    if (!first || hasSameNonEmptyRef(first, item)) {
      continue
    }
    const issue: ValidationIssue = {
      severity: 'warning',
      code: 'batch_suspected_duplicate',
      field: 'supplierInvoiceNumber',
      lineNumber: null,
      message: `Invoice #${String(i + 1)} ("${item.preview.supplierInvoiceNumber}") matches invoice #${String(firstIdx + 1)} ("${first.preview.supplierInvoiceNumber}") on supplier, date (${item.preview.invoiceDate}), and total (${item.totals.netTotal.toFixed(2)}). Confirm whether both are separate purchases.`
    }
    batchWarnings.push(issue)
    items[i] = { ...item, warnings: [...item.warnings, issue] }
  }
  return batchWarnings
}

export async function executePreviewBatch(
  input: PreviewBatchInput,
  previewOne: (entry: PurchaseInvoiceInput) => Promise<PreviewInvoiceResult>
): Promise<PreviewBatchResult> {
  assertBatchBounds(input.invoices.length)
  const items = await mapChunked(input.invoices, PREVIEW_CONCURRENCY, async (entry, index) => ({
    index,
    ...(await previewOne(entry))
  }))
  const batchErrors = flagExactRefDuplicates(items)
  const batchWarnings = flagSuspectedDuplicates(items)
  const validCount = items.filter((item) => item.isValid).length
  const totalLines = items.reduce((acc, item) => acc + item.totals.lineCount, 0)
  const grandNetTotal = roundBatchMoney(items.reduce((acc, item) => acc + item.totals.netTotal, 0))
  const allValid = validCount === items.length
  return {
    allValid,
    totalCount: items.length,
    validCount,
    invalidCount: items.length - validCount,
    totalLines,
    grandNetTotal,
    batchErrors,
    batchWarnings,
    items,
    nextAction: allValid
      ? 'Show a clear chronological markdown summary table of all invoices, totals, and any warnings. STOP and wait for explicit user approval before calling ihc_create_purchase_invoices_batch with confirm=true and each previewToken.'
      : 'Resolve the listed validation or duplicate errors (drop duplicates or fix invalid entries) and re-run preview before submitting.'
  }
}

async function preflightBatchEntry(
  deps: InvoiceUseCasesDeps,
  entry: BatchCreateEntry,
  index: number
): Promise<PreparedBatchEntry> {
  if (entry.previewToken.trim().length === 0) {
    throw new McpDomainError(
      'VALIDATION',
      `Invoice #${String(index + 1)} is missing previewToken.`,
      'Preview the batch first via ihc_preview_purchase_invoices_batch.'
    )
  }
  const hydrated = await hydrateInvoiceInput(deps.erp, entry)
  const invoice = buildPurchaseInvoice(hydrated, deps.defaults)
  const { errors, warnings } = validateInvoiceLocally(invoice)
  if (deps.erp.isConfigured) {
    await checkLiveRedundancy(deps.erp, invoice, { errors, warnings, checks: [] })
  }
  assertNoValidationErrors(errors)
  assertPreviewTokenMatches(invoice, entry.previewToken)
  return { index, invoice, allowShortShelfLife: entry.allowShortShelfLife ?? false }
}

function assertNoIntraBatchDuplicates(prepared: readonly PreparedBatchEntry[]): void {
  const seen = new Map<string, number>()
  for (const item of prepared) {
    const key = batchRefKey(item.invoice.supplierId, item.invoice.supplierInvoiceNumber)
    if (!key) {
      continue
    }
    const prev = seen.get(key)
    if (prev !== undefined) {
      throw new McpDomainError(
        'VALIDATION',
        `Batch blocked: invoice #${String(item.index + 1)} duplicates invoice #${String(prev + 1)} (ref "${item.invoice.supplierInvoiceNumber}" on supplier ${String(item.invoice.supplierId)}).`,
        'Remove the duplicate entry before calling ihc_create_purchase_invoices_batch.'
      )
    }
    seen.set(key, item.index)
  }
}

function buildDryRunBatchResult(prepared: readonly PreparedBatchEntry[]): CreateBatchResult {
  const created: BatchCreatedItem[] = prepared.map((item) => ({
    index: item.index,
    supplierInvoiceNumber: item.invoice.supplierInvoiceNumber,
    invoiceDate: item.invoice.invoiceDate,
    invoiceId: null,
    invoiceNumber: null,
    netTotal: summarizeInvoiceTotals(item.invoice.totals).netTotal,
    message: 'ERP_DRY_RUN=true: validated without posting to live ERP.'
  }))
  return {
    completed: false,
    dryRun: true,
    totalCount: prepared.length,
    submittedCount: 0,
    remainingCount: prepared.length,
    invoiceIds: [],
    invoiceNumbers: [],
    grandNetTotal: roundBatchMoney(created.reduce((acc, row) => acc + row.netTotal, 0)),
    created,
    failedAt: null,
    nextAction: 'Set ERP_DRY_RUN=false in MCP config and reload to submit live batch invoices.'
  }
}

async function submitSinglePrepared(
  deps: InvoiceUseCasesDeps,
  item: PreparedBatchEntry
): Promise<{ ok: true; row: BatchCreatedItem } | { ok: false; failure: BatchFailureInfo }> {
  const res = await deps.erp.submitPurchaseInvoice({
    invoice: item.invoice,
    continueToSave: item.allowShortShelfLife
  })
  if (!res.status) {
    return {
      ok: false,
      failure: {
        index: item.index,
        supplierInvoiceNumber: item.invoice.supplierInvoiceNumber,
        needsShortShelfLifeApproval: res.haveRight && !item.allowShortShelfLife,
        message: res.message
      }
    }
  }
  const invoiceNumber = await fetchCreatedInvoiceNumber(deps.erp, res.transId)
  return {
    ok: true,
    row: {
      index: item.index,
      supplierInvoiceNumber: item.invoice.supplierInvoiceNumber,
      invoiceDate: item.invoice.invoiceDate,
      invoiceId: res.transId,
      invoiceNumber,
      netTotal: summarizeInvoiceTotals(item.invoice.totals).netTotal,
      message: res.message
    }
  }
}

async function submitPreparedSequentially(
  deps: InvoiceUseCasesDeps,
  prepared: readonly PreparedBatchEntry[]
): Promise<CreateBatchResult> {
  const created: BatchCreatedItem[] = []
  let failedAt: BatchFailureInfo | null = null
  for (const item of prepared) {
    const outcome = await submitSinglePrepared(deps, item)
    if (!outcome.ok) {
      failedAt = outcome.failure
      break
    }
    created.push(outcome.row)
  }
  const invoiceIds = created.map((r) => r.invoiceId).filter((id): id is number => id !== null)
  const invoiceNumbers = created
    .map((r) => r.invoiceNumber)
    .filter((num): num is number => num !== null)
  const remainingCount = prepared.length - created.length
  return {
    completed: failedAt === null,
    dryRun: false,
    totalCount: prepared.length,
    submittedCount: created.length,
    remainingCount,
    invoiceIds,
    invoiceNumbers,
    grandNetTotal: roundBatchMoney(created.reduce((acc, row) => acc + row.netTotal, 0)),
    created,
    failedAt,
    nextAction:
      failedAt === null
        ? 'Report all created ERP invoiceNumbers and totals, and offer to download one merged official PDF via ihc_download_invoice_pdf({ invoiceIds, outputDir }).'
        : `Stopped at invoice #${String(failedAt.index + 1)} ("${failedAt.supplierInvoiceNumber}"): ${failedAt.message}. Already-created invoices were NOT rolled back — only retry the remaining ${String(remainingCount)} invoice(s) after fixing.`
  }
}

export async function executeCreateBatch(
  deps: InvoiceUseCasesDeps,
  input: CreateBatchInput
): Promise<CreateBatchResult> {
  if (!input.confirm) {
    throw new McpDomainError(
      'VALIDATION',
      'Batch submission blocked: confirm must be true only after explicit user approval.',
      'Show the preview table to the user and ask for confirmation first.'
    )
  }
  assertBatchBounds(input.invoices.length)
  const prepared = await mapChunked(input.invoices, PREVIEW_CONCURRENCY, (entry, index) =>
    preflightBatchEntry(deps, entry, index)
  )
  assertNoIntraBatchDuplicates(prepared)
  if (deps.erp.dryRun) {
    return buildDryRunBatchResult(prepared)
  }
  return submitPreparedSequentially(deps, prepared)
}
