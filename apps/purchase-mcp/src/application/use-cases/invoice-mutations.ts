import type {
  InvoiceTotalsSummary,
  PurchaseInvoice,
  PurchaseInvoiceInput,
  ValidationIssue
} from '../../domain'
import {
  buildPurchaseInvoice,
  buildPurchaseInvoiceFormPairs,
  McpDomainError,
  summarizeInvoiceTotals,
  validateInvoiceLocally
} from '../../domain'
import {
  assertNoValidationErrors,
  checkLinePriceAnomalies,
  hydrateInvoiceInput
} from './invoice-helpers'
import type { InvoiceUseCasesDeps } from './invoices'

export interface UpdateInvoiceInput extends PurchaseInvoiceInput {
  readonly invoiceId: number
  readonly confirm: boolean
  readonly allowShortShelfLife?: boolean | undefined
}

export interface UpdateInvoiceResult {
  readonly updated: boolean
  readonly dryRun: boolean
  readonly needsShortShelfLifeApproval: boolean
  readonly invoiceId: number
  readonly message: string
  readonly formFieldCount?: number | undefined
  readonly endpoint?: string | undefined
  readonly warnings: ValidationIssue[]
  readonly totals: InvoiceTotalsSummary
}

export interface DeleteInvoiceInput {
  readonly invoiceId: number
  readonly confirm: boolean
}

export interface DeleteInvoiceResult {
  readonly deleted: boolean
  readonly dryRun: boolean
  readonly invoiceId: number
  readonly message: string
  readonly endpoint?: string | undefined
}

async function assertInvoiceEditable(
  deps: InvoiceUseCasesDeps,
  invoiceId: number,
  action: 'update' | 'delete'
): Promise<void> {
  if (!deps.erp.isConfigured) {
    return
  }
  const posted = await deps.erp.isInvoicePosted(invoiceId)
  if (posted) {
    throw new McpDomainError(
      'CONFLICT',
      `Purchase invoice ${String(invoiceId)} is already GL-posted and cannot be ${action === 'update' ? 'updated' : 'deleted'}.`,
      'Reverse GL posting in ERP first or create an adjustment/credit transaction instead.'
    )
  }
}

function buildUpdateDryRun(
  invoiceId: number,
  invoice: PurchaseInvoice,
  options: { baseUrl: string; continueToSave: boolean; warnings: ValidationIssue[] }
): UpdateInvoiceResult {
  const pairs = buildPurchaseInvoiceFormPairs(
    { ...invoice, invoiceId },
    { oper: 'edit', continueToSave: options.continueToSave }
  )
  return {
    updated: false,
    dryRun: true,
    needsShortShelfLifeApproval: false,
    invoiceId,
    message: 'ERP_DRY_RUN=true: validated and serialized update payload without modifying ERP.',
    formFieldCount: pairs.length,
    endpoint: `${options.baseUrl}/APTransaction/APInvoiceMasterEditDataRefactor?id=${String(invoiceId)}`,
    warnings: options.warnings,
    totals: summarizeInvoiceTotals(invoice.totals)
  }
}

function mapUpdateResponse(
  input: UpdateInvoiceInput,
  invoice: PurchaseInvoice,
  params: {
    res: { status: boolean; transId: number | null; message: string; haveRight: boolean }
    continueToSave: boolean
    warnings: ValidationIssue[]
  }
): UpdateInvoiceResult {
  if (!params.res.status) {
    if (params.res.haveRight && !params.continueToSave) {
      return {
        updated: false,
        dryRun: false,
        needsShortShelfLifeApproval: true,
        invoiceId: input.invoiceId,
        message: params.res.message,
        warnings: params.warnings,
        totals: summarizeInvoiceTotals(invoice.totals)
      }
    }
    throw new McpDomainError(
      'VALIDATION',
      `ERP rejected purchase invoice update: ${params.res.message}`,
      'Inspect the invoice via ihc_inspect_invoices (mode="detail") and verify line actions and permissions.'
    )
  }
  return {
    updated: true,
    dryRun: false,
    needsShortShelfLifeApproval: false,
    invoiceId: params.res.transId ?? input.invoiceId,
    message: params.res.message || 'Purchase invoice updated successfully.',
    warnings: params.warnings,
    totals: summarizeInvoiceTotals(invoice.totals)
  }
}

export async function executeUpdate(
  deps: InvoiceUseCasesDeps,
  input: UpdateInvoiceInput
): Promise<UpdateInvoiceResult> {
  if (!input.confirm) {
    throw new McpDomainError(
      'VALIDATION',
      'Update blocked: confirm must be true only after explicit user approval.',
      'Show the planned changes and ihc_preview_purchase_invoice totals to the user first.'
    )
  }
  await assertInvoiceEditable(deps, input.invoiceId, 'update')
  const hydrated = await hydrateInvoiceInput(deps.erp, input)
  const invoice = buildPurchaseInvoice(hydrated, deps.defaults)
  const { errors, warnings } = validateInvoiceLocally(invoice)
  if (deps.erp.isConfigured) {
    await checkLinePriceAnomalies(deps.erp, invoice, { warnings, checks: [] })
  }
  assertNoValidationErrors(errors)
  const continueToSave = input.allowShortShelfLife ?? false
  if (deps.erp.dryRun) {
    return buildUpdateDryRun(input.invoiceId, invoice, {
      baseUrl: deps.erp.baseUrl,
      continueToSave,
      warnings
    })
  }
  const res = await deps.erp.updatePurchaseInvoice({
    invoiceId: input.invoiceId,
    invoice,
    continueToSave
  })
  return mapUpdateResponse(input, invoice, { res, continueToSave, warnings })
}

export async function executeDelete(
  deps: InvoiceUseCasesDeps,
  input: DeleteInvoiceInput
): Promise<DeleteInvoiceResult> {
  if (!input.confirm) {
    throw new McpDomainError(
      'VALIDATION',
      'Deletion blocked: confirm must be true only after explicit user approval.',
      'Inspect the invoice via ihc_inspect_invoices and get explicit user confirmation before deleting.'
    )
  }
  await assertInvoiceEditable(deps, input.invoiceId, 'delete')
  if (deps.erp.dryRun) {
    return {
      deleted: false,
      dryRun: true,
      invoiceId: input.invoiceId,
      message: 'ERP_DRY_RUN=true: verified delete request without modifying live ERP.',
      endpoint: `${deps.erp.baseUrl}/APTransaction/APInvoiceMasterEditDataRefactor`
    }
  }
  const res = await deps.erp.deletePurchaseInvoice(input.invoiceId)
  if (!res.status) {
    throw new McpDomainError(
      'VALIDATION',
      `ERP rejected purchase invoice deletion: ${res.message}`,
      'Verify delete permission and that the invoice has no posted inventory or fixed-asset links.'
    )
  }
  return {
    deleted: true,
    dryRun: false,
    invoiceId: input.invoiceId,
    message: res.message
  }
}
