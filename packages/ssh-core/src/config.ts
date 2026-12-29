import { readFileSync } from 'node:fs'

import { McpDomainError } from '@ihc/erp-core'
import { z } from 'zod'

import { DEFAULT_KEYCHAIN_SERVICE, filterHostsByOs } from './host-registry'
import type { SshHostProfile, SshTargetOs } from './types'

export interface SshRuntimeConfig {
  readonly hosts: readonly SshHostProfile[]
  readonly connectTimeoutMs: number
  readonly maxOutputBytes: number
}

export interface ReadSshRuntimeConfigOptions {
  readonly os: SshTargetOs
  readonly hostsEnvVar?: string | undefined
  readonly hostsFileEnvVar?: string | undefined
}

const PositiveIntEnvSchema = z.coerce.number().int().positive()
const NonEmptyStringSchema = z.string().trim().min(1)
const HostEntrySchema = z.object({
  alias: NonEmptyStringSchema,
  host: NonEmptyStringSchema,
  username: NonEmptyStringSchema,
  port: z.number().int().positive().default(22),
  os: z.enum(['windows', 'linux']).optional(),
  keychainService: NonEmptyStringSchema.optional(),
  description: NonEmptyStringSchema.optional()
})
const HostListSchema = z.array(HostEntrySchema)

function parseEnvInt(raw: string | undefined, fallback: number): number {
  const parsed = PositiveIntEnvSchema.safeParse(raw)
  return parsed.success ? parsed.data : fallback
}

function readRawHostsJson(
  env: NodeJS.ProcessEnv,
  hostsEnvVar: string,
  hostsFileEnvVar: string
): { readonly source: string; readonly raw: string } | undefined {
  const inline = NonEmptyStringSchema.safeParse(env[hostsEnvVar])
  if (inline.success) {
    return { source: hostsEnvVar, raw: inline.data }
  }
  const filePath = NonEmptyStringSchema.safeParse(env[hostsFileEnvVar])
  if (!filePath.success) {
    return undefined
  }
  try {
    return { source: filePath.data, raw: readFileSync(filePath.data, 'utf8') }
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error)
    throw new McpDomainError(
      'VALIDATION',
      `Failed to read ${hostsFileEnvVar} (${filePath.data}): ${msg}`
    )
  }
}

function parseHostsJson(input: {
  readonly source: string
  readonly raw: string
  readonly os: SshTargetOs
  readonly defaultService: string
}): readonly SshHostProfile[] {
  let decoded: unknown
  try {
    decoded = JSON.parse(input.raw)
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error)
    throw new McpDomainError('VALIDATION', `Invalid SSH hosts JSON in ${input.source}: ${msg}`)
  }
  const parsed = HostListSchema.safeParse(decoded)
  if (!parsed.success) {
    throw new McpDomainError(
      'VALIDATION',
      `Invalid SSH hosts JSON in ${input.source}: ${parsed.error.issues[0]?.message ?? 'expected host array'}`
    )
  }
  const profiles: SshHostProfile[] = parsed.data.map((item) => ({
    alias: item.alias.toLowerCase(),
    host: item.host,
    port: item.port,
    username: item.username,
    os: item.os ?? input.os,
    keychainService: item.keychainService ?? input.defaultService,
    ...(item.description !== undefined ? { description: item.description } : {})
  }))
  return filterHostsByOs(profiles, input.os)
}

export function readSshRuntimeConfig(
  env: NodeJS.ProcessEnv,
  options: ReadSshRuntimeConfigOptions
): SshRuntimeConfig {
  const serviceParsed = NonEmptyStringSchema.safeParse(env.SSH_KEYCHAIN_SERVICE)
  const defaultService = serviceParsed.success ? serviceParsed.data : DEFAULT_KEYCHAIN_SERVICE
  const rawSource = readRawHostsJson(
    env,
    options.hostsEnvVar ?? 'SSH_HOSTS_JSON',
    options.hostsFileEnvVar ?? 'SSH_HOSTS_FILE'
  )
  const hosts = rawSource ? parseHostsJson({ ...rawSource, os: options.os, defaultService }) : []

  return {
    hosts,
    connectTimeoutMs: parseEnvInt(env.SSH_CONNECT_TIMEOUT_MS, 10_000),
    maxOutputBytes: parseEnvInt(env.SSH_MAX_OUTPUT_BYTES, 64 * 1024)
  }
}
