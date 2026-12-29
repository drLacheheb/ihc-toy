import { buildStorePasswordHint } from './host-registry'
import type { SshHostProfile } from './types'

export interface SshHostStatus {
  readonly alias: string
  readonly host: string
  readonly port: number
  readonly username: string
  readonly keychainReady: boolean
  readonly storeHint?: string | undefined
  readonly description?: string | undefined
}

async function buildSingleHostStatus(
  profile: SshHostProfile,
  hasKeychainSecret: (profile: SshHostProfile) => Promise<boolean>,
  cliName?: string
): Promise<SshHostStatus> {
  const keychainReady = await hasKeychainSecret(profile)
  const storeHint = keychainReady ? undefined : buildStorePasswordHint(profile, cliName)

  return {
    alias: profile.alias,
    host: profile.host,
    port: profile.port,
    username: profile.username,
    keychainReady,
    ...(storeHint !== undefined ? { storeHint } : {}),
    ...(profile.description !== undefined ? { description: profile.description } : {})
  }
}

export function checkHostsKeychainStatus(
  hosts: readonly SshHostProfile[],
  hasKeychainSecret: (profile: SshHostProfile) => Promise<boolean>,
  cliName?: string
): Promise<readonly SshHostStatus[]> {
  return Promise.all(
    hosts.map((profile) => buildSingleHostStatus(profile, hasKeychainSecret, cliName))
  )
}
