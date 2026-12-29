import { McpDomainError } from '@ihc/erp-core'
import { describe, expect, it } from 'vitest'

import { readRuntimeConfig } from '../../src/infrastructure/config'

describe('powershell-ssh-mcp runtime config', () => {
  it('starts with an empty host allowlist when no host config is provided', () => {
    const config = readRuntimeConfig({})
    expect(config.hosts).toEqual([])
  })

  it('loads Windows hosts from SSH_HOSTS_JSON without storing any secrets', () => {
    const config = readRuntimeConfig({
      SSH_KEYCHAIN_SERVICE: 'custom-ssh',
      SSH_HOSTS_JSON: JSON.stringify([
        { alias: 'APP-01', host: '192.0.2.10', username: 'ops' },
        { alias: 'linux-01', host: '192.0.2.20', username: 'ops', os: 'linux' }
      ])
    })
    expect(config.hosts.map((h) => h.alias)).toEqual(['app-01'])
    expect(config.hosts[0]?.keychainService).toBe('custom-ssh')
  })

  it('rejects malformed SSH_HOSTS_JSON', () => {
    expect(() => readRuntimeConfig({ SSH_HOSTS_JSON: 'not-json' })).toThrow(McpDomainError)
  })
})
