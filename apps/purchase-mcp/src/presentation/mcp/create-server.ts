import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

import type { InvoiceUseCases, LookupUseCases, PdfUseCases } from '../../application'
import { registerInvoiceTools } from './register-invoice-tools'
import { registerLookupTools } from './register-lookup-tools'
import { registerIhcPrompts } from './register-prompts'
import { registerIhcResources } from './register-resources'

export interface IhcPurchaseMcpDependencies {
  readonly serverVersion?: string | undefined
  readonly lookups: LookupUseCases
  readonly invoices: InvoiceUseCases
  readonly pdfs: PdfUseCases
}

const SERVER_INSTRUCTIONS = [
  'IHC accounting Purchase Invoice MCP server (read lookups, single & batch validation preview, sequential create, update/delete unposted invoices, and single or merged multi-invoice official PDFs).',
  'Scope: Accounting Purchase Invoices ONLY. Never create or modify warehouse stock.',
  'Mandatory workflow rules:',
  '1. Resolve real ERP IDs first via ihc_search_suppliers and ihc_search_items. Never invent or guess IDs. If a search returns 0 matches, retry with shorter keywords or inspect past supplier invoices via ihc_inspect_invoices (mode="detail", which returns itemId and itemCode), or ask the user.',
  '2. Omit optional header/line IDs (invoiceSeries, warehouseId, currencyId, paymentTermId, unitId) unless the user explicitly asks to override them. IHC clinic defaults (invoiceSeries 1, Warehouse 144 Main Store, DZ, Cash) and item default units are applied automatically.',
  '3. Always use the exact unitPrice written on the paper invoice — do not alter unit prices to fix paper rounding.',
  '4. Always preview first (ihc_preview_purchase_invoice for 1 invoice, or ihc_preview_purchase_invoices_batch for 2–100 invoices in chronological order), show a clear markdown table of headers, lines, net totals, duplicates, and warnings, then STOP and wait for explicit user approval before submitting.',
  '5. For approved batches, call ihc_create_purchase_invoices_batch with confirm=true and each previewToken — the server submits strictly one-by-one in chronological order so ERP invoice serial numbers stay sequential.',
  '6. After saving, offer to download the official PDF via ihc_download_invoice_pdf (language defaults to ar; pass invoiceIds for a single merged multi-page PDF across a batch).',
  '7. Before editing or deleting, inspect the invoice via ihc_inspect_invoices (mode="detail"). Only call ihc_delete_purchase_invoice on explicit user request.'
].join('\n')

export function createIhcPurchaseMcpServer(deps: IhcPurchaseMcpDependencies): McpServer {
  const server = new McpServer(
    { name: 'ihc-purchase', version: deps.serverVersion ?? '0.1.0' },
    { instructions: SERVER_INSTRUCTIONS }
  )

  registerLookupTools(server, deps.lookups)
  registerInvoiceTools(server, deps.invoices, deps.pdfs)
  registerIhcResources(server, deps.lookups)
  registerIhcPrompts(server)

  return server
}
