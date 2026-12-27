import type { PurchaseInvoiceInput, ValidationIssue } from '../../domain'
import { McpDomainError } from '../../domain'
import type { PreviewInvoiceResult } from './invoices'

export const MAX_BATCH_SIZE = 100
export const PREVIEW_CONCURRENCY = 5

export interface PreviewBatchInput {
  readonly invoices: readonly PurchaseInvoiceInput[]
}

export interface PreviewBatchItem extends PreviewInvoiceResult {
  readonly index: number
}

export interface PreviewBatchResult {
  readonly allValid: boolean
  readonly totalCount: number
  readonly validCount: number
  readonly invalidCount: number
  readonly totalLines: number
  readonly grandNetTotal: number
  readonly batchErrors: ValidationIssue[]
  readonly batchWarnings: ValidationIssue[]
  readonly items: PreviewBatchItem[]
  readonly nextAction: string
}

export interface BatchCreateEntry extends PurchaseInvoiceInput {
  readonly previewToken: string
  readonly allowShortShelfLife?: boolean | undefined
}

export interface CreateBatchInput {
  readonly invoices: readonly BatchCreateEntry[]
  readonly confirm: boolean
}

export interface BatchCreatedItem {
  readonly index: number
  readonly supplierInvoiceNumber: string
  readonly invoiceDate: string
  readonly invoiceId: number | null
  readonly invoiceNumber: number | null
  readonly netTotal: number
  readonly message: string
}

export interface BatchFailureInfo {
  readonly index: number
  readonly supplierInvoiceNumber: string
  readonly needsShortShelfLifeApproval: boolean
  readonly message: string
}

export interface CreateBatchResult {
  readonly completed: boolean
  readonly dryRun: boolean
  readonly totalCount: number
  readonly submittedCount: number
  readonly remainingCount: number
  readonly invoiceIds: number[]
  readonly invoiceNumbers: number[]
  readonly grandNetTotal: number
  readonly created: BatchCreatedItem[]
  readonly failedAt: BatchFailureInfo | null
  readonly nextAction: string
}

export function roundBatchMoney(value: number): number {
  return Math.round(value * 100) / 100
}

export function batchRefKey(supplierId: number | null, ref: string): string | null {
  const clean = ref.trim().toLowerCase()
  return supplierId && clean.length > 0 ? `${String(supplierId)}:${clean}` : null
}

export function assertBatchBounds(count: number): void {
  if (count < 1 || count > MAX_BATCH_SIZE) {
    throw new McpDomainError(
      'VALIDATION',
      `Batch must contain between 1 and ${String(MAX_BATCH_SIZE)} invoices (got ${String(count)}).`
    )
  }
}

export async function mapChunked<T, R>(
  items: readonly T[],
  chunkSize: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = []
  for (let start = 0; start < items.length; start += chunkSize) {
    const slice = items.slice(start, start + chunkSize)
    const batch = await Promise.all(slice.map((item, offset) => worker(item, start + offset)))
    results.push(...batch)
  }
  return results
}
