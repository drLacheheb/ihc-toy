import { McpDomainError } from '@ihc/erp-core'
import type { ISecretStore } from '@ihc/keychain'
import {
  KeyringSecretStore,
  readLineFromTerminal,
  readSecretFromTerminal
} from '@ihc/keychain/keyring'
import { z } from 'zod'

import {
  loadAllKeychainHosts,
  resolveRuntimeHosts,
  saveKeychainHosts,
  type SshRuntimeConfig
} from './config'
import { buildSecretLookup, normalizeAlias, resolveAllowedHost } from './host-registry'
import type { SshHostProfile, SshTargetOs } from './types'

export interface SshHostCliContext {
  readonly config: SshRuntimeConfig
  readonly os: SshTargetOs
  readonly cliName: string
}

export interface SshHostCliDeps {
  readonly store?: ISecretStore | undefined
  readonly readLine?: ((prompt: string) => Promise<string>) | undefined
  readonly readSecret?: ((prompt: string) => Promise<string>) | undefined
}

const HostInputSchema = z.object({
  alias: z
    .string()
    .trim()
    .min(1)
    .transform((value) => normalizeAlias(value)),
  host: z.string().trim().min(1),
  port: z.coerce.number().int().min(1).max(65_535),
  username: z.string().trim().min(1),
  description: z.string().trim().optional(),
  password: z.string().min(1)
})

const EditHostSchema = HostInputSchema.omit({ alias: true, password: true })

function requireAlias(args: readonly string[], ctx: SshHostCliContext, flag: string): string {
  const alias = args[1]?.trim()
  if (!alias) {
    throw new McpDomainError(
      'VALIDATION',
      `Missing host alias. Usage: ${ctx.cliName} ${flag} <alias>`
    )
  }
  return alias
}

function keepOrReplace(raw: string, fallback: string): string {
  return raw.length > 0 ? raw : fallback
}

function resolveEditedDescription(raw: string, current: string | undefined): string | undefined {
  if (raw === '-') {
    return undefined
  }
  return raw.length > 0 ? raw : current
}

async function promptHostInput(deps: SshHostCliDeps) {
  const readLine = deps.readLine ?? readLineFromTerminal
  const readSecret = deps.readSecret ?? readSecretFromTerminal
  const alias = await readLine('Host alias (for example app-01): ')
  const host = await readLine('Hostname or IP: ')
  const portRaw = await readLine('SSH port [22]: ')
  const username = await readLine('SSH username: ')
  const descriptionRaw = await readLine('Description (optional): ')
  const password = await readSecret('SSH password: ')

  const parsed = HostInputSchema.safeParse({
    alias,
    host,
    port: portRaw.length > 0 ? portRaw : 22,
    username,
    description: descriptionRaw.length > 0 ? descriptionRaw : undefined,
    password
  })
  if (!parsed.success) {
    const issue = parsed.error.issues[0]?.message ?? 'Invalid host details.'
    throw new McpDomainError('VALIDATION', `Invalid SSH host entry: ${issue}`)
  }
  return parsed.data
}

async function promptEditInput(current: SshHostProfile, deps: SshHostCliDeps) {
  const readLine = deps.readLine ?? readLineFromTerminal
  const readSecret = deps.readSecret ?? readSecretFromTerminal
  const hostRaw = await readLine(`Hostname or IP [${current.host}]: `)
  const portRaw = await readLine(`SSH port [${String(current.port)}]: `)
  const userRaw = await readLine(`SSH username [${current.username}]: `)
  const descRaw = await readLine(
    `Description [${current.description ?? 'none'}] (enter "-" to clear): `
  )
  const newPassword = await readSecret('New SSH password (leave blank to keep current): ')

  const parsed = EditHostSchema.safeParse({
    host: keepOrReplace(hostRaw, current.host),
    port: keepOrReplace(portRaw, String(current.port)),
    username: keepOrReplace(userRaw, current.username),
    description: resolveEditedDescription(descRaw, current.description)
  })
  if (!parsed.success) {
    const issue = parsed.error.issues[0]?.message ?? 'Invalid host details.'
    throw new McpDomainError('VALIDATION', `Invalid SSH host entry: ${issue}`)
  }
  const updated: SshHostProfile = {
    alias: current.alias,
    host: parsed.data.host,
    port: parsed.data.port,
    username: parsed.data.username,
    os: current.os,
    keychainService: current.keychainService,
    ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {})
  }
  return { updated, newPassword }
}

async function syncEditedPassword(
  store: ISecretStore,
  change: {
    readonly previous: SshHostProfile
    readonly updated: SshHostProfile
    readonly newPassword: string
  }
): Promise<void> {
  const oldLookup = buildSecretLookup(change.previous)
  const newLookup = buildSecretLookup(change.updated)
  const userChanged = change.previous.username !== change.updated.username
  if (change.newPassword.length > 0) {
    await store.setSecret(newLookup, change.newPassword)
    if (userChanged) {
      await store.deleteSecret(oldLookup)
    }
    return
  }
  if (userChanged) {
    const existingSecret = await store.getSecret(oldLookup)
    if (existingSecret !== undefined) {
      await store.setSecret(newLookup, existingSecret)
      await store.deleteSecret(oldLookup)
    }
  }
}

async function runAddHost(
  ctx: SshHostCliContext,
  store: ISecretStore,
  deps: SshHostCliDeps
): Promise<void> {
  const input = await promptHostInput(deps)
  const profile: SshHostProfile = {
    alias: input.alias,
    host: input.host,
    port: input.port,
    username: input.username,
    os: ctx.os,
    keychainService: ctx.config.keychainService,
    ...(input.description !== undefined ? { description: input.description } : {})
  }
  const existing = await loadAllKeychainHosts(store, ctx.os, ctx.config.keychainService)
  const previous = existing.find((item) => normalizeAlias(item.alias) === profile.alias)
  const updated = [
    ...existing.filter((item) => normalizeAlias(item.alias) !== profile.alias),
    profile
  ]
  await saveKeychainHosts(store, updated, ctx.config.keychainService)
  if (previous && previous.username !== profile.username) {
    await store.deleteSecret(buildSecretLookup(previous))
  }
  await store.setSecret(buildSecretLookup(profile), input.password)
  console.info(
    `Saved SSH host "${profile.alias}" (${profile.username}@${profile.host}:${String(profile.port)}) and password in OS keychain.`
  )
}

async function runEditHost(
  input: { readonly alias: string; readonly ctx: SshHostCliContext },
  store: ISecretStore,
  deps: SshHostCliDeps
): Promise<void> {
  const { ctx } = input
  const existing = await loadAllKeychainHosts(store, ctx.os, ctx.config.keychainService)
  const osHosts = existing.filter((item) => item.os === ctx.os)
  const current = resolveAllowedHost(osHosts, input.alias)
  const { updated, newPassword } = await promptEditInput(current, deps)
  const nextHosts = existing.map((item) =>
    normalizeAlias(item.alias) === normalizeAlias(current.alias) ? updated : item
  )
  await saveKeychainHosts(store, nextHosts, ctx.config.keychainService)
  await syncEditedPassword(store, { previous: current, updated, newPassword })
  console.info(
    `Updated SSH host "${updated.alias}" (${updated.username}@${updated.host}:${String(updated.port)}) in OS keychain.`
  )
}

async function runListHosts(ctx: SshHostCliContext, store: ISecretStore): Promise<void> {
  const hosts = await resolveRuntimeHosts(ctx.config, store, ctx.os)
  if (hosts.length === 0) {
    console.info(`No ${ctx.os} SSH hosts configured. Add one with: ${ctx.cliName} --add-host`)
    return
  }
  for (const host of hosts) {
    const ready = await store.hasSecret(buildSecretLookup(host))
    const desc = host.description ? ` (${host.description})` : ''
    console.info(
      `${host.alias}: ${host.username}@${host.host}:${String(host.port)} [keychain: ${ready ? 'ready' : 'missing'}]${desc}`
    )
  }
}

async function runSetPassword(
  input: { readonly alias: string; readonly ctx: SshHostCliContext },
  store: ISecretStore,
  deps: SshHostCliDeps
): Promise<void> {
  const hosts = await resolveRuntimeHosts(input.ctx.config, store, input.ctx.os)
  const profile = resolveAllowedHost(hosts, input.alias)
  const lookup = buildSecretLookup(profile)
  const reader = deps.readSecret ?? readSecretFromTerminal
  const password = await reader(
    `Enter SSH password for ${profile.username}@${profile.alias} (${profile.host}): `
  )
  await store.setSecret(lookup, password)
  console.info(
    `Stored SSH password in OS keychain (service "${lookup.service}", account "${lookup.account}").`
  )
}

async function runRemoveHost(
  alias: string,
  ctx: SshHostCliContext,
  store: ISecretStore
): Promise<void> {
  const existing = await loadAllKeychainHosts(store, ctx.os, ctx.config.keychainService)
  const target = resolveAllowedHost(
    existing.filter((item) => item.os === ctx.os),
    alias
  )
  const remaining = existing.filter(
    (item) => normalizeAlias(item.alias) !== normalizeAlias(target.alias)
  )
  await saveKeychainHosts(store, remaining, ctx.config.keychainService)
  await store.deleteSecret(buildSecretLookup(target))
  console.info(`Removed SSH host "${target.alias}" and its password from OS keychain.`)
}

async function runDeletePassword(
  alias: string,
  ctx: SshHostCliContext,
  store: ISecretStore
): Promise<void> {
  const hosts = await resolveRuntimeHosts(ctx.config, store, ctx.os)
  const profile = resolveAllowedHost(hosts, alias)
  const lookup = buildSecretLookup(profile)
  const deleted = await store.deleteSecret(lookup)
  console.info(
    deleted
      ? `Deleted SSH password from OS keychain (service "${lookup.service}", account "${lookup.account}").`
      : `No stored SSH password found for service "${lookup.service}", account "${lookup.account}".`
  )
}

export async function handleSshHostCli(
  args: readonly string[],
  ctx: SshHostCliContext,
  deps: SshHostCliDeps = {}
): Promise<boolean> {
  const flag = args[0]
  if (!flag) {
    return false
  }
  const store = deps.store ?? new KeyringSecretStore()
  switch (flag) {
    case '--add-host':
      await runAddHost(ctx, store, deps)
      return true
    case '--edit-host':
      await runEditHost({ alias: requireAlias(args, ctx, flag), ctx }, store, deps)
      return true
    case '--list-hosts':
      await runListHosts(ctx, store)
      return true
    case '--set-password':
      await runSetPassword({ alias: requireAlias(args, ctx, flag), ctx }, store, deps)
      return true
    case '--remove-host':
      await runRemoveHost(requireAlias(args, ctx, flag), ctx, store)
      return true
    case '--delete-password':
      await runDeletePassword(requireAlias(args, ctx, flag), ctx, store)
      return true
    default:
      return false
  }
}
