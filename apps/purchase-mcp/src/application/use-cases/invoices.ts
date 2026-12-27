import type {
  ClinicDefaults,
  InvoiceTotalsSummary,
  PurchaseInvoice,
  PurchaseInvoiceInput,
  ValidationIssue
} from '../../domain'
import {
  buildPurchaseInvoice,
  buildPurchaseInvoiceFormPairs,
  computePreviewToken,
  McpDomainError,
  summarizeInvoiceTotals,
  validateInvoiceLocally
} from '../../domain'
import type { IErpGateway } from '../ports'
import { executeCreateBatch, executePreviewBatch } from './invoice-batch'
import type {
  CreateBatchInput,
  CreateBatchResult,
  PreviewBatchInput,
  PreviewBatchResult
} from './invoice-batch-types'
import {
  assertCreateGuards,
  assertNoValidationErrors,
  assertPreviewTokenMatches,
  buildValidationPreview,
  checkLiveRedundancy,
  fetchCreatedInvoiceNumber,
  hydrateInvoiceInput,
  runLiveValidationChecks
} from './invoice-helpers'
import {
  type DeleteInvoiceInput,
  type DeleteInvoiceResult,
  executeDelete,
  executeUpdate,
  type UpdateInvoiceInput,
  type UpdateInvoiceResult
} from './invoice-mutations'

export type PreviewInvoiceInput = PurchaseInvoiceInput

export interface PreviewLineSummary {
  readonly lineNumber: number
  readonly itemId: number | null
  readonly itemCode: string
  readonly itemName: string
  readonly unitId: number | null
  readonly unitName: string
  readonly warehouseId: number | null
  readonly recipientId: number | null
  readonly quantity: number
  readonly unitPrice: number
  readonly vatPercent: number
  readonly subtotal: number
  readonly vatAmount: number
  readonly netTotal: number
  readonly expiryDate: string | null
  readonly batch: string
  readonly lot: string
  readonly notes: string
}

export interface PreviewInvoiceResult {
  readonly isValid: boolean
  readonly readyToSubmit: boolean
  readonly previewToken: string | null
  readonly nextAction: string
  readonly errors: ValidationIssue[]
  readonly warnings: ValidationIssue[]
  readonly liveChecksPerformed: string[]
  readonly totals: InvoiceTotalsSummary
  readonly preview: {
    readonly supplierId: number | null
    readonly supplierName: string
    readonly supplierInvoiceNumber: string
    readonly purchaseOrderNumber: string
    readonly invoiceDate: string
    readonly dueDate: string
    readonly branchId: number
    readonly invoiceSeries: number
    readonly warehouseId: number | null
    readonly recipientId: number | null
    readonly notes: string
    readonly lines: PreviewLineSummary[]
  }
}

export interface CreateInvoiceInput extends PurchaseInvoiceInput {
  readonly previewToken: string
  readonly confirm: boolean
  readonly allowShortShelfLife?: boolean | undefined
}

export interface CreateInvoiceResult {
  readonly created: boolean
  readonly dryRun: boolean
  readonly needsShortShelfLifeApproval: boolean
  readonly invoiceId: number | null
  readonly invoiceNumber: number | null
  readonly message: string
  readonly nextAction: string
  readonly formFieldCount?: number | undefined
  readonly endpoint?: string | undefined
  readonly warnings: ValidationIssue[]
  readonly totals: InvoiceTotalsSummary
}

export interface InvoiceUseCases {
  previewInvoice: (input: PreviewInvoiceInput) => Promise<PreviewInvoiceResult>
  previewBatch: (input: PreviewBatchInput) => Promise<PreviewBatchResult>
  createInvoice: (input: CreateInvoiceInput) => Promise<CreateInvoiceResult>
  createBatch: (input: CreateBatchInput) => Promise<CreateBatchResult>
  updateInvoice: (input: UpdateInvoiceInput) => Promise<UpdateInvoiceResult>
  deleteInvoice: (input: DeleteInvoiceInput) => Promise<DeleteInvoiceResult>
}

export interface InvoiceUseCasesDeps {
  readonly erp: IErpGateway
  readonly defaults: ClinicDefaults
}

async function validateInvoice(
  deps: InvoiceUseCasesDeps,
  invoice: PurchaseInvoice
): Promise<{
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
  liveChecksPerformed: string[]
}> {
  const { errors, warnings } = validateInvoiceLocally(invoice)
  const liveChecksPerformed: string[] = []
  if (deps.erp.isConfigured) {
    await runLiveValidationChecks(deps.erp, invoice, {
      errors,
      warnings,
      checks: liveChecksPerformed
    })
  }
  return { errors, warnings, liveChecksPerformed }
}

async function executePreview(
  deps: InvoiceUseCasesDeps,
  input: PreviewInvoiceInput
): Promise<PreviewInvoiceResult> {
  const hydrated = await hydrateInvoiceInput(deps.erp, input)
  const invoice = buildPurchaseInvoice(hydrated, deps.defaults)
  const { errors, warnings, liveChecksPerformed } = await validateInvoice(deps, invoice)
  const isValid = errors.length === 0
  return {
    isValid,
    readyToSubmit: isValid,
    previewToken: isValid ? computePreviewToken(invoice) : null,
    nextAction: isValid
      ? 'Show a clear markdown table of the header, lines, totals, and any warnings to the user. STOP and wait for explicit approval before calling ihc_create_purchase_invoice with confirm=true and this exact previewToken.'
      : 'Fix the listed errors (use ihc_search_suppliers or ihc_search_items to resolve missing IDs) and call ihc_preview_purchase_invoice again.',
    errors,
    warnings,
    liveChecksPerformed,
    totals: summarizeInvoiceTotals(invoice.totals),
    preview: buildValidationPreview(invoice)
  }
}

function buildDryRunResult(
  invoice: PurchaseInvoice,
  baseUrl: string,
  options: { continueToSave: boolean; warnings: ValidationIssue[] }
): CreateInvoiceResult {
  const pairs = buildPurchaseInvoiceFormPairs(invoice, {
    oper: 'add',
    continueToSave: options.continueToSave
  })
  return {
    created: false,
    dryRun: true,
    needsShortShelfLifeApproval: false,
    invoiceId: null,
    invoiceNumber: null,
    message: 'ERP_DRY_RUN=true: validated and serialized payload without posting to live ERP.',
    nextAction:
      'Report the dry-run validation result to the user. Set ERP_DRY_RUN=false in MCP config and reload to submit live invoices.',
    formFieldCount: pairs.length,
    endpoint: `${baseUrl}/APTransaction/APInvoiceMasterEditDataRefactor?id=null`,
    warnings: options.warnings,
    totals: summarizeInvoiceTotals(invoice.totals)
  }
}

function buildExpiryOverrideResult(
  invoice: PurchaseInvoice,
  message: string,
  warnings: ValidationIssue[]
): CreateInvoiceResult {
  return {
    created: false,
    dryRun: false,
    needsShortShelfLifeApproval: true,
    invoiceId: null,
    invoiceNumber: null,
    message,
    nextAction:
      'Show the ERP short shelf-life warning to the user and retry with allowShortShelfLife=true and the same previewToken only if they approve.',
    warnings,
    totals: summarizeInvoiceTotals(invoice.totals)
  }
}

async function validateInvoiceForCreate(
  deps: InvoiceUseCasesDeps,
  invoice: PurchaseInvoice
): Promise<{
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
}> {
  const { errors, warnings } = validateInvoiceLocally(invoice)
  if (deps.erp.isConfigured) {
    await checkLiveRedundancy(deps.erp, invoice, { errors, warnings, checks: [] })
  }
  return { errors, warnings }
}

async function executeCreate(
  deps: InvoiceUseCasesDeps,
  input: CreateInvoiceInput
): Promise<CreateInvoiceResult> {
  assertCreateGuards(input)
  const hydrated = await hydrateInvoiceInput(deps.erp, input)
  const invoice = buildPurchaseInvoice(hydrated, deps.defaults)
  const { errors, warnings } = await validateInvoiceForCreate(deps, invoice)
  assertNoValidationErrors(errors)
  assertPreviewTokenMatches(invoice, input.previewToken)
  const continueToSave = input.allowShortShelfLife ?? false
  if (deps.erp.dryRun) {
    return buildDryRunResult(invoice, deps.erp.baseUrl, { continueToSave, warnings })
  }
  const res = await deps.erp.submitPurchaseInvoice({ invoice, continueToSave })
  if (!res.status) {
    if (res.haveRight && !continueToSave) {
      return buildExpiryOverrideResult(invoice, res.message, warnings)
    }
    throw new McpDomainError(
      'VALIDATION',
      `ERP rejected purchase invoice: ${res.message}`,
      'Fix the reported issue, re-run ihc_preview_purchase_invoice, and retry.'
    )
  }
  const invoiceNumber = await fetchCreatedInvoiceNumber(deps.erp, res.transId)
  return {
    created: true,
    dryRun: false,
    needsShortShelfLifeApproval: false,
    invoiceId: res.transId,
    invoiceNumber,
    message: res.message,
    nextAction:
      'Report the invoiceId and invoiceNumber to the user, and offer to download the official PDF via ihc_download_invoice_pdf (language: ar, fr, or en).',
    warnings,
    totals: summarizeInvoiceTotals(invoice.totals)
  }
}

export function createInvoiceUseCases(deps: InvoiceUseCasesDeps): InvoiceUseCases {
  const previewOne = (input: PreviewInvoiceInput): Promise<PreviewInvoiceResult> =>
    executePreview(deps, input)
  return {
    previewInvoice: previewOne,
    previewBatch: (input) => executePreviewBatch(input, previewOne),
    createInvoice: (input) => executeCreate(deps, input),
    createBatch: (input) => executeCreateBatch(deps, input),
    updateInvoice: (input) => executeUpdate(deps, input),
    deleteInvoice: (input) => executeDelete(deps, input)
  }
}
