import { z } from 'zod'

import {
  createLineInputSchema,
  invoiceHeaderInputSchema,
  previewInvoiceOutput,
  validationIssueOutput
} from './invoice-schemas'

export const previewBatchEntrySchema = z.object({
  ...invoiceHeaderInputSchema,
  lines: z.array(createLineInputSchema).min(1).describe('One or more invoice line items')
})

export const createBatchEntrySchema = z.object({
  ...invoiceHeaderInputSchema,
  lines: z.array(createLineInputSchema).min(1).describe('One or more invoice line items'),
  previewToken: z
    .string()
    .trim()
    .min(1)
    .describe('Exact previewToken returned by preview for this invoice'),
  allowShortShelfLife: z
    .boolean()
    .optional()
    .describe('Set true only after user explicitly approves a short shelf-life warning')
})

export const previewBatchOutput = z.object({
  allValid: z.boolean(),
  totalCount: z.number().int().nonnegative(),
  validCount: z.number().int().nonnegative(),
  invalidCount: z.number().int().nonnegative(),
  totalLines: z.number().int().nonnegative(),
  grandNetTotal: z.number(),
  batchErrors: z.array(validationIssueOutput),
  batchWarnings: z.array(validationIssueOutput),
  items: z.array(previewInvoiceOutput.extend({ index: z.number().int().nonnegative() })),
  nextAction: z.string()
})

const batchCreatedItemOutput = z.object({
  index: z.number().int().nonnegative(),
  supplierInvoiceNumber: z.string(),
  invoiceDate: z.string(),
  invoiceId: z.number().int().nullable(),
  invoiceNumber: z.number().int().nullable(),
  netTotal: z.number(),
  message: z.string()
})

const batchFailureOutput = z.object({
  index: z.number().int().nonnegative(),
  supplierInvoiceNumber: z.string(),
  needsShortShelfLifeApproval: z.boolean(),
  message: z.string()
})

export const createBatchOutput = z.object({
  completed: z.boolean(),
  dryRun: z.boolean(),
  totalCount: z.number().int().nonnegative(),
  submittedCount: z.number().int().nonnegative(),
  remainingCount: z.number().int().nonnegative(),
  invoiceIds: z.array(z.number().int()),
  invoiceNumbers: z.array(z.number().int()),
  grandNetTotal: z.number(),
  created: z.array(batchCreatedItemOutput),
  failedAt: batchFailureOutput.nullable(),
  nextAction: z.string()
})
