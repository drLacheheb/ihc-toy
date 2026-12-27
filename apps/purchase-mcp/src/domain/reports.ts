import { sanitizeDownloadFilename } from '@ihc/erp-core'

export type InvoicePdfDocumentType = 'invoice' | 'inventory_receipt'
export type ReportLanguage = 'en' | 'fr' | 'ar'
export const DEFAULT_REPORT_LANGUAGE: ReportLanguage = 'ar'

export function defaultInvoicePdfFilename(
  documentType: InvoicePdfDocumentType,
  recordId: number,
  language: ReportLanguage
): string {
  const prefix = documentType === 'invoice' ? 'purchase-invoice' : 'inventory-receipt'
  return `${prefix}-${String(recordId)}-${language}.pdf`
}

export function defaultBatchPdfFilename(
  documentType: InvoicePdfDocumentType,
  recordIds: readonly number[],
  language: ReportLanguage
): string {
  const first = recordIds[0] ?? 0
  if (recordIds.length <= 1) {
    return defaultInvoicePdfFilename(documentType, first, language)
  }
  const last = recordIds[recordIds.length - 1] ?? first
  const prefix = documentType === 'invoice' ? 'purchase-invoices' : 'inventory-receipts'
  return `${prefix}-${String(first)}-to-${String(last)}-${language}.pdf`
}

export function resolvePdfFilename(requested: string | undefined, fallback: string): string {
  const cleaned = requested ? sanitizeDownloadFilename(requested, fallback) : fallback
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`
}
