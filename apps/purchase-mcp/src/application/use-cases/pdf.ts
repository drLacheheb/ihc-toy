import {
  DEFAULT_REPORT_LANGUAGE,
  defaultBatchPdfFilename,
  type InvoicePdfDocumentType,
  McpDomainError,
  type ReportLanguage,
  resolvePdfFilename,
  validatePdfBytes
} from '../../domain'
import type { IErpGateway, ILocalFileGateway } from '../ports'

export interface DownloadInvoicePdfInput {
  readonly documentType?: InvoicePdfDocumentType | undefined
  readonly invoiceId?: number | undefined
  readonly invoiceIds?: readonly number[] | undefined
  readonly inventoryReceiptId?: number | undefined
  readonly inventoryReceiptIds?: readonly number[] | undefined
  readonly language?: ReportLanguage | undefined
  readonly outputDir: string
  readonly filename?: string | undefined
}

export interface DownloadInvoicePdfResult {
  readonly documentType: InvoicePdfDocumentType
  readonly language: ReportLanguage
  readonly documentId: number
  readonly documentIds: number[]
  readonly invoiceCount: number
  readonly savedPath: string
  readonly filename: string
  readonly sizeBytes: number
  readonly contentType: string
}

export interface PdfUseCases {
  downloadInvoicePdf: (input: DownloadInvoicePdfInput) => Promise<DownloadInvoicePdfResult>
}

export interface PdfUseCasesDeps {
  readonly erp: IErpGateway
  readonly files: ILocalFileGateway
  readonly defaultLanguage?: ReportLanguage | undefined
}

function collectUniqueIds(
  single: number | undefined,
  many: readonly number[] | undefined
): number[] {
  const out: number[] = []
  const seen = new Set<number>()
  const push = (id: number | undefined): void => {
    if (id && !seen.has(id)) {
      seen.add(id)
      out.push(id)
    }
  }
  push(single)
  for (const id of many ?? []) {
    push(id)
  }
  return out
}

async function resolveInventoryReceiptIds(
  erp: IErpGateway,
  input: DownloadInvoicePdfInput
): Promise<number[]> {
  const direct = collectUniqueIds(input.inventoryReceiptId, input.inventoryReceiptIds)
  if (direct.length > 0) {
    return direct
  }
  const invoiceIds = collectUniqueIds(input.invoiceId, input.invoiceIds)
  if (invoiceIds.length === 0) {
    throw new McpDomainError(
      'VALIDATION',
      'Pass invoiceId/invoiceIds or inventoryReceiptId/inventoryReceiptIds when documentType="inventory_receipt".'
    )
  }
  const resolved: number[] = []
  for (const invoiceId of invoiceIds) {
    const linkedId = await erp.findLinkedInventoryTransactionId(invoiceId)
    if (!linkedId) {
      throw new McpDomainError(
        'NOT_FOUND',
        `Purchase invoice ${String(invoiceId)} has no linked inventory receipt document.`,
        'Pass documentType="invoice" to download the Purchase Invoice PDF, or pass inventoryReceiptId directly.'
      )
    }
    resolved.push(linkedId)
  }
  return resolved
}

async function resolveTargetDocumentIds(
  erp: IErpGateway,
  documentType: InvoicePdfDocumentType,
  input: DownloadInvoicePdfInput
): Promise<number[]> {
  if (documentType === 'inventory_receipt') {
    return resolveInventoryReceiptIds(erp, input)
  }
  const ids = collectUniqueIds(input.invoiceId, input.invoiceIds)
  if (ids.length === 0) {
    throw new McpDomainError(
      'VALIDATION',
      'Pass invoiceId (single) or invoiceIds (batch) when documentType="invoice".',
      'Pass the invoiceId(s) returned by ihc_create_purchase_invoice, ihc_create_purchase_invoices_batch, or ihc_inspect_invoices.'
    )
  }
  return ids
}

export function createPdfUseCases(deps: PdfUseCasesDeps): PdfUseCases {
  const defaultLanguage: ReportLanguage = deps.defaultLanguage ?? DEFAULT_REPORT_LANGUAGE
  return {
    async downloadInvoicePdf(input) {
      const documentType: InvoicePdfDocumentType = input.documentType ?? 'invoice'
      const language: ReportLanguage = input.language ?? defaultLanguage
      const documentIds = await resolveTargetDocumentIds(deps.erp, documentType, input)
      const bytes = await deps.erp.downloadReportPdf({ documentType, documentIds, language })
      const label =
        documentIds.length === 1
          ? `${documentType} #${String(documentIds[0])}`
          : `${documentType} batch (${String(documentIds.length)})`
      validatePdfBytes(bytes, label)
      const fallback = defaultBatchPdfFilename(documentType, documentIds, language)
      const filename = resolvePdfFilename(input.filename, fallback)
      const saved = await deps.files.writeDownload({
        outputDir: input.outputDir,
        filename,
        bytes,
        contentType: 'application/pdf'
      })
      return {
        documentType,
        language,
        documentId: documentIds[0] ?? 0,
        documentIds,
        invoiceCount: documentIds.length,
        ...saved
      }
    }
  }
}
