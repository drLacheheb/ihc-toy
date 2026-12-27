import {
  differenceInCalendarDays,
  differenceInCalendarMonths,
  differenceInCalendarYears,
  format,
  isValid,
  parse
} from 'date-fns'

import { McpDomainError } from './errors'

const INPUT_FORMATS: readonly { readonly pattern: RegExp; readonly formatStr: string }[] = [
  { pattern: /^\d{4}-\d{2}-\d{2}$/, formatStr: 'yyyy-MM-dd' },
  { pattern: /^\d{1,2}\/\d{1,2}\/\d{4}$/, formatStr: 'd/M/yyyy' },
  { pattern: /^\d{1,2}-\d{1,2}-\d{4}$/, formatStr: 'd-M-yyyy' }
]

const REFERENCE_DAY = new Date(2000, 0, 1)

function toUtcCalendarDate(date: Date): Date {
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
}

function parseStrictIso(iso: string): Date {
  return parse(iso, 'yyyy-MM-dd', REFERENCE_DAY)
}

export function normalizeIsoDate(raw: string | Date | null | undefined): string | null {
  if (raw === null || raw === undefined) {
    return null
  }
  if (raw instanceof Date) {
    if (!isValid(raw)) {
      throw new McpDomainError('VALIDATION', 'Received an invalid Date object.')
    }
    return format(toUtcCalendarDate(raw), 'yyyy-MM-dd')
  }
  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    return null
  }
  for (const spec of INPUT_FORMATS) {
    if (!spec.pattern.test(trimmed)) {
      continue
    }
    const parsed = parse(trimmed, spec.formatStr, REFERENCE_DAY)
    if (!isValid(parsed)) {
      throw new McpDomainError(
        'VALIDATION',
        `Invalid calendar date: ${trimmed}.`,
        'Provide a real date in YYYY-MM-DD or dd/MM/yyyy format (for example, 2026-12-24).'
      )
    }
    return format(parsed, 'yyyy-MM-dd')
  }
  throw new McpDomainError(
    'VALIDATION',
    `Invalid date "${trimmed}". Expected YYYY-MM-DD or dd/MM/yyyy.`,
    'Format dates like 2026-12-24 or 24/12/2026.'
  )
}

export function todayIsoDate(referenceDate: Date = new Date()): string {
  return format(toUtcCalendarDate(referenceDate), 'yyyy-MM-dd')
}

export function isoToDmy(isoDate: string | null | undefined): string {
  const normalized = normalizeIsoDate(isoDate)
  return normalized ? format(parseStrictIso(normalized), 'dd/MM/yyyy') : ''
}

export interface ShelfLifeInput {
  readonly invoiceDateIso: string
  readonly expiryDateIso: string
  readonly period: number | null
  readonly category: string | null
}

export function isBelowMinimumShelfLife(input: ShelfLifeInput): boolean {
  if (!input.period || !input.category) {
    return false
  }
  const inv = parseStrictIso(input.invoiceDateIso)
  const exp = parseStrictIso(input.expiryDateIso)
  const cat = input.category.trim()
  if (cat === 'Day') {
    return differenceInCalendarDays(exp, inv) < input.period
  }
  if (cat === 'Month') {
    return differenceInCalendarMonths(exp, inv) < input.period
  }
  if (cat === 'Year') {
    return differenceInCalendarYears(exp, inv) < input.period
  }
  return false
}
