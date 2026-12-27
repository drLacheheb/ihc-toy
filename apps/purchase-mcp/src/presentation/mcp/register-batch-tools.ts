import { executeTool, READ_ONLY_ANNOTATIONS, WRITE_ANNOTATIONS } from '@ihc/mcp-kit'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import type { InvoiceUseCases } from '../../application'
import {
  createBatchEntrySchema,
  createBatchOutput,
  previewBatchEntrySchema,
  previewBatchOutput
} from './batch-schemas'

function registerPreviewBatch(server: McpServer, invoices: InvoiceUseCases): void {
  server.registerTool(
    'ihc_preview_purchase_invoices_batch',
    {
      title: 'Validate and Preview Purchase Invoice Batch',
      description: [
        'Read-only batch preview for 1–100 invoices in chronological order: applies clinic defaults, auto-fills item units/names, checks live ERP duplicates, >25% price anomalies, AND intra-batch duplicates (blocks duplicate supplier+invoiceNumber; warns on same supplier+date+total).',
        'Returns one previewToken per valid invoice. Always show the chronological summary table and STOP for user approval before calling ihc_create_purchase_invoices_batch.'
      ].join(' '),
      inputSchema: {
        invoices: z
          .array(previewBatchEntrySchema)
          .min(1)
          .max(100)
          .describe('Ordered list of 1–100 purchase invoices (chronological order recommended)')
      },
      outputSchema: previewBatchOutput,
      annotations: READ_ONLY_ANNOTATIONS
    },
    executeTool((args) => invoices.previewBatch(args))
  )
}

function registerCreateBatch(server: McpServer, invoices: InvoiceUseCases): void {
  server.registerTool(
    'ihc_create_purchase_invoices_batch',
    {
      title: 'Create Accounting Purchase Invoices Batch (Sequential)',
      description: [
        'Create 1–100 accounting Purchase Invoices strictly one-by-one in order on the server so ERP invoiceNumbers stay sequential (does NOT touch warehouse stock).',
        'Pre-validates EVERY invoice and previewToken before submitting invoice #1, stops immediately on any ERP rejection, and returns all created invoiceIds (ready for ihc_download_invoice_pdf).',
        'ALWAYS preview first and get explicit user approval before calling with confirm=true.'
      ].join(' '),
      inputSchema: {
        invoices: z
          .array(createBatchEntrySchema)
          .min(1)
          .max(100)
          .describe('Approved invoices in chronological order, each with its exact previewToken'),
        confirm: z
          .boolean()
          .describe(
            'Must be true ONLY after showing the batch preview and getting explicit approval'
          )
      },
      outputSchema: createBatchOutput,
      annotations: WRITE_ANNOTATIONS
    },
    executeTool((args) => invoices.createBatch(args))
  )
}

export function registerBatchTools(server: McpServer, invoices: InvoiceUseCases): void {
  registerPreviewBatch(server, invoices)
  registerCreateBatch(server, invoices)
}
