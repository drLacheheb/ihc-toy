import { writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { McpDomainError } from '@ihc/erp-core'
import { describe, expect, it } from 'vitest'

import { checkHostsKeychainStatus, DEFAULT_KEYCHAIN_SERVICE, type SshHostProfile } from '../../src'
import { readSshRuntimeConfig } from '../../src/config'

const SAMPLE_HOSTS: readonly SshHostProfile[] = [
  {
    alias: 'win-01',
    host: '192.0.2.10',
    port: 22,
    username: 'ops',
    os: 'windows',
    keychainService: DEFAULT_KEYCHAIN_SERVICE
  }
]

describe('ssh-core config and host status', () => {
  it('returns an empty allowlist when neither SSH_HOSTS_JSON nor SSH_HOSTS_FILE is configured', () => {
    const config = readSshRuntimeConfig({}, { os: 'windows' })
    expect(config.hosts).toEqual([])
  })

  it('parses SSH_HOSTS_JSON filtered by target OS and rejects invalid JSON', () => {
    const config = readSshRuntimeConfig(
      {
        SSH_KEYCHAIN_SERVICE: 'custom-ssh',
        SSH_HOSTS_JSON: JSON.stringify([
          { alias: 'WIN-01', host: '192.0.2.10', username: 'ops', os: 'windows' },
          { alias: 'linux-01', host: '192.0.2.20', username: 'ops', os: 'linux' }
        ])
      },
      { os: 'windows' }
    )
    expect(config.hosts.map((h) => h.alias)).toEqual(['win-01'])
    expect(config.hosts[0]?.keychainService).toBe('custom-ssh')

    expect(() => readSshRuntimeConfig({ SSH_HOSTS_JSON: 'not-json' }, { os: 'windows' })).toThrow(
      McpDomainError
    )
  })

  it('loads hosts from SSH_HOSTS_FILE and checks keychain readiness', async () => {
    const file = path.join(os.tmpdir(), `ssh-hosts-${String(Date.now())}.json`)
    writeFileSync(
      file,
      JSON.stringify([{ alias: 'app-01', host: '192.0.2.15', username: 'ops' }]),
      'utf8'
    )
    const config = readSshRuntimeConfig({ SSH_HOSTS_FILE: file }, { os: 'windows' })
    expect(config.hosts.map((h) => h.alias)).toEqual(['app-01'])

    const statuses = await checkHostsKeychainStatus(
      SAMPLE_HOSTS,
      () => Promise.resolve(false),
      'powershell-ssh-mcp'
    )
    expect(statuses[0]?.keychainReady).toBe(false)
    expect(statuses[0]?.storeHint).toContain('powershell-ssh-mcp --set-password win-01')
  })
})
