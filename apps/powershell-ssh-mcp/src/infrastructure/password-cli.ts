import type { ISecretStore } from '@ihc/keychain'
import { KeyringSecretStore, readSecretFromTerminal } from '@ihc/keychain/keyring'
import { buildSecretLookup, resolveAllowedHost, type SshHostProfile } from '@ihc/ssh-core'

export interface PasswordCliDeps {
  readonly store?: ISecretStore | undefined
  readonly readPassword?: ((prompt: string) => Promise<string>) | undefined
}

function requireAlias(args: readonly string[], flag: string): string {
  const alias = args[1]?.trim()
  if (!alias) {
    throw new Error(`Missing host alias. Usage: powershell-ssh-mcp ${flag} <alias>`)
  }
  return alias
}

export async function handlePasswordCli(
  args: readonly string[],
  hosts: readonly SshHostProfile[],
  deps: PasswordCliDeps = {}
): Promise<boolean> {
  const flag = args[0]
  if (flag !== '--set-password' && flag !== '--delete-password') {
    return false
  }
  const profile = resolveAllowedHost(hosts, requireAlias(args, flag))
  const lookup = buildSecretLookup(profile)
  const store = deps.store ?? new KeyringSecretStore()

  if (flag === '--set-password') {
    const reader = deps.readPassword ?? readSecretFromTerminal
    const password = await reader(
      `Enter SSH password for ${profile.username}@${profile.alias} (${profile.host}): `
    )
    await store.setSecret(lookup, password)
    console.info(
      `Stored SSH password in OS keychain (service "${lookup.service}", account "${lookup.account}").`
    )
    return true
  }

  const deleted = await store.deleteSecret(lookup)
  console.info(
    deleted
      ? `Deleted SSH password from OS keychain (service "${lookup.service}", account "${lookup.account}").`
      : `No stored SSH password found for service "${lookup.service}", account "${lookup.account}".`
  )
  return true
}
