import { executeTool, READ_ONLY_ANNOTATIONS } from '@ihc/mcp-kit'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import type { LookupUseCases } from '../../application'
import {
  checkConnectionOutput,
  inspectInvoicesOutput,
  lookupItemsOutput,
  lookupReferenceDataOutput,
  lookupSuppliersOutput,
  referenceKindSchema
} from './schemas'

function registerCheckConnection(server: McpServer, useCases: LookupUseCases): void {
  server.registerTool(
    'ihc_check_connection',
    {
      title: 'Check ERP Connection',
      description:
        'Verify ERP reachability, login session health, available branches, dry-run mode, and clinic default IDs without exposing credentials.',
      inputSchema: {},
      outputSchema: checkConnectionOutput,
      annotations: READ_ONLY_ANNOTATIONS
    },
    executeTool(() => useCases.checkConnection())
  )
}

function registerSearchSuppliers(server: McpServer, useCases: LookupUseCases): void {
  server.registerTool(
    'ihc_search_suppliers',
    {
      title: 'Search ERP Suppliers',
      description: [
        'Search active ERP suppliers by substring (Latin, Arabic, or code) or exact supplierId.',
        'If 0 matches are returned, try a shorter keyword or alternate spelling — never invent a supplierId.'
      ].join(' '),
      inputSchema: {
        query: z.string().trim().optional().describe('Supplier name or code search text'),
        supplierId: z.number().int().positive().optional().describe('Exact ERP supplier ID'),
        includeSupplierDefaults: z
          .boolean()
          .optional()
          .describe(
            'Also fetch the supplier default payment term, currency, and accounting link from ERP'
          ),
        branchId: z.number().int().positive().optional().describe('Branch ID override')
      },
      outputSchema: lookupSuppliersOutput,
      annotations: READ_ONLY_ANNOTATIONS
    },
    executeTool((args) => useCases.lookupSuppliers(args))
  )
}

function registerSearchItems(server: McpServer, useCases: LookupUseCases): void {
  server.registerTool(
    'ihc_search_items',
    {
      title: 'Search ERP Purchasable Items',
      description: [
        'Search active purchasable ERP items by substring (Latin, Arabic, or code) or exact itemId.',
        'Returns defaultUnitId and requiresExpiryDate. If 0 matches are returned, try a shorter keyword — never invent an itemId.'
      ].join(' '),
      inputSchema: {
        query: z.string().trim().optional().describe('Item code or name search text'),
        itemId: z.number().int().positive().optional().describe('Exact ERP item ID'),
        warehouseId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('Optional warehouse ID filter'),
        onlyServiceItems: z.boolean().optional().describe('Restrict to service items'),
        onlyInventoryItems: z.boolean().optional().describe('Restrict to stock/inventory items'),
        includeUnitsAndPrice: z
          .boolean()
          .optional()
          .describe('Fetch active units and last purchase unit price for the matched item'),
        unitId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('Unit ID to check last purchase unit price for')
      },
      outputSchema: lookupItemsOutput,
      annotations: READ_ONLY_ANNOTATIONS
    },
    executeTool((args) => useCases.lookupItems(args))
  )
}

function registerLookupReferenceData(server: McpServer, useCases: LookupUseCases): void {
  server.registerTool(
    'ihc_lookup_reference_data',
    {
      title: 'Lookup ERP Reference Data',
      description:
        'Fetch live ERP lookup lists for branches, warehouses, recipients, departments, currencies, payment terms, accounting links, purchase agents, invoice series, or invoice type defaults.',
      inputSchema: {
        kind: referenceKindSchema.describe('Reference dataset to fetch'),
        query: z.string().trim().optional().describe('Optional search filter text'),
        branchId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('Branch ID (defaults to clinic branch)'),
        departmentId: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe('Department ID filter for recipients'),
        invoiceTypeId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('Invoice type ID for defaults')
      },
      outputSchema: lookupReferenceDataOutput,
      annotations: READ_ONLY_ANNOTATIONS
    },
    executeTool((args) => useCases.lookupReferenceData(args))
  )
}

const inspectInvoicesInputSchema = {
  mode: z.enum(['list', 'detail', 'duplicate_check']).describe('Inspection mode'),
  supplierId: z
    .number()
    .int()
    .positive()
    .optional()
    .describe('Supplier ID filter or duplicate check'),
  supplierInvoiceNumber: z.string().trim().optional().describe('Paper supplier invoice number'),
  invoiceSeries: z
    .number()
    .int()
    .positive()
    .optional()
    .describe('Invoice numbering series filter (رقم الملف)'),
  invoiceId: z.number().int().positive().optional().describe('Existing ERP invoice ID'),
  notes: z.string().trim().optional().describe('Notes text filter'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe('Max invoices to return in mode="list" (default 20, max 100)')
}

function registerInspectInvoices(server: McpServer, useCases: LookupUseCases): void {
  server.registerTool(
    'ihc_inspect_invoices',
    {
      title: 'Inspect ERP Purchase Invoices',
      description: [
        'Inspect existing ERP purchase invoices in clean summary format:',
        'mode="list" returns up to limit (default 20) recent matching invoices;',
        'mode="detail" with invoiceId returns line items with lineId for editing;',
        'mode="duplicate_check" with supplierId + supplierInvoiceNumber checks whether a paper invoice number already exists.'
      ].join(' '),
      inputSchema: inspectInvoicesInputSchema,
      outputSchema: inspectInvoicesOutput,
      annotations: READ_ONLY_ANNOTATIONS
    },
    executeTool((args) => useCases.inspectInvoices(args))
  )
}

export function registerLookupTools(server: McpServer, useCases: LookupUseCases): void {
  registerCheckConnection(server, useCases)
  registerSearchSuppliers(server, useCases)
  registerSearchItems(server, useCases)
  registerLookupReferenceData(server, useCases)
  registerInspectInvoices(server, useCases)
}
