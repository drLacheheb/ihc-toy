import {
  defaultInvoicePdfFilename,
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
  readonly inventoryReceiptId?: number | undefined
  readonly language?: ReportLanguage | undefined
  readonly outputDir: string
  readonly filename?: string | undefined
}

export interface DownloadInvoicePdfResult {
  readonly documentType: InvoicePdfDocumentType
  readonly language: ReportLanguage
  readonly documentId: number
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
}

async function resolveTargetDocumentId(
  erp: IErpGateway,
  documentType: InvoicePdfDocumentType,
  input: DownloadInvoicePdfInput
): Promise<number> {
  if (documentType === 'invoice') {
    if (!input.invoiceId) {
      throw new McpDomainError(
        'VALIDATION',
        'invoiceId is required when documentType="invoice".',
        'Pass the invoiceId returned by ihc_create_purchase_invoice or ihc_inspect_invoices.'
      )
    }
    return input.invoiceId
  }
  if (input.inventoryReceiptId) {
    return input.inventoryReceiptId
  }
  if (!input.invoiceId) {
    throw new McpDomainError(
      'VALIDATION',
      'Pass either inventoryReceiptId or invoiceId when documentType="inventory_receipt".'
    )
  }
  const linkedId = await erp.findLinkedInventoryTransactionId(input.invoiceId)
  if (!linkedId) {
    throw new McpDomainError(
      'NOT_FOUND',
      `Purchase invoice ${String(input.invoiceId)} has no linked inventory receipt document.`,
      'Pass documentType="invoice" to download the Purchase Invoice PDF, or pass inventoryReceiptId directly.'
    )
  }
  return linkedId
}

export function createPdfUseCases(deps: PdfUseCasesDeps): PdfUseCases {
  return {
    async downloadInvoicePdf(input) {
      const documentType: InvoicePdfDocumentType = input.documentType ?? 'invoice'
      const language: ReportLanguage = input.language ?? 'fr'
      const documentId = await resolveTargetDocumentId(deps.erp, documentType, input)
      const bytes = await deps.erp.downloadReportPdf({
        documentType,
        documentId,
        language
      })
      validatePdfBytes(bytes, `${documentType} #${String(documentId)}`)
      const fallback = defaultInvoicePdfFilename(documentType, documentId, language)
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
        documentId,
        ...saved
      }
    }
  }
}
