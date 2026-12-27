import { userPromptResult } from '@ihc/mcp-kit'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

export function registerIhcPrompts(server: McpServer): void {
  server.registerPrompt(
    'add_purchase_invoice',
    {
      title: 'Add ERP Purchase Invoice',
      description:
        'Guided workflow to resolve live ERP supplier and item IDs, preview exact totals and warnings, and create a Purchase Invoice only after explicit approval.',
      argsSchema: {
        sourceDescription: z
          .string()
          .trim()
          .optional()
          .describe('Optional note about the invoice input (message, photo, PDF, or table)')
      }
    },
    ({ sourceDescription }) =>
      userPromptResult([
        `Add an accounting Purchase Invoice into the clinic ERP from ${sourceDescription ?? 'the provided invoice details'}.`,
        'Follow these exact steps:',
        '1. Extract supplier name, paper invoice number, invoice date, and every line (name/code, quantity, exact unit price printed on paper, VAT % or discount % if any).',
        '2. Call ihc_search_suppliers to find the exact ERP supplierId. Never invent IDs.',
        '3. Call ihc_search_items to find each exact ERP itemId (default unit and requiresExpiryDate are auto-filled by preview/create). If any item is ambiguous or returns 0 matches, try shorter words or ask me.',
        '4. Omit optional defaults (invoiceSeries=1, warehouseId=144 Main Store, currency=DZ, Cash) unless I ask to override them. Never touch warehouse stock.',
        '5. Call ihc_preview_purchase_invoice (or ihc_preview_purchase_invoices_batch for multiple invoices in chronological order) and show a clear markdown table of headers, lines, net totals, duplicates, and warnings.',
        '6. STOP and wait for my explicit approval before calling ihc_create_purchase_invoice (or ihc_create_purchase_invoices_batch for batches) with confirm=true and the exact previewToken(s).',
        '7. After saving, offer to download the official PDF via ihc_download_invoice_pdf (defaults to ar; pass invoiceIds for one merged PDF across a batch).'
      ])
  )
}
