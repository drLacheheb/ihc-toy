import { McpDomainError } from '@ihc/erp-core'
import type { ISecretStore, SecretLookup } from '@ihc/keychain'
import { DEFAULT_KEYCHAIN_SERVICE } from '@ihc/ssh-core'
import { readSshRuntimeConfig, resolveRuntimeHosts } from '@ihc/ssh-core/config'
import { describe, expect, it, vi } from 'vitest'

import { handleHostCli } from '../../src/infrastructure/host-cli'

function createFakeStore(): { readonly store: ISecretStore; readonly map: Map<string, string> } {
  const map = new Map<string, string>()
  const key = (lookup: SecretLookup) => `${lookup.service}:${lookup.account}`
  return {
    map,
    store: {
      getSecret: (lookup) => Promise.resolve(map.get(key(lookup))),
      hasSecret: (lookup) => Promise.resolve(map.has(key(lookup))),
      setSecret: (lookup, secret) => {
        map.set(key(lookup), secret)
        return Promise.resolve()
      },
      deleteSecret: (lookup) => Promise.resolve(map.delete(key(lookup)))
    }
  }
}

describe('handleHostCli', () => {
  it('returns false when no host CLI flag is provided', async () => {
    const { store } = createFakeStore()
    const config = readSshRuntimeConfig({}, { os: 'windows' })
    await expect(handleHostCli([], config, { store })).resolves.toBe(false)
  })

  it('adds, lists, updates password, and removes a host purely in the OS keychain', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined)
    const { store, map } = createFakeStore()
    const config = readSshRuntimeConfig({}, { os: 'windows' })
    try {
      const answers = ['WIN-01', '192.0.2.10', '', 'ops', 'Primary app host']
      await expect(
        handleHostCli(['--add-host'], config, {
          store,
          readLine: () => Promise.resolve(answers.shift() ?? ''),
          readSecret: () => Promise.resolve('initial-pass')
        })
      ).resolves.toBe(true)

      const hosts = await resolveRuntimeHosts(config, store, 'windows')
      expect(hosts).toEqual([
        {
          alias: 'win-01',
          host: '192.0.2.10',
          port: 22,
          username: 'ops',
          os: 'windows',
          keychainService: DEFAULT_KEYCHAIN_SERVICE,
          description: 'Primary app host'
        }
      ])
      expect(map.get('ssh-mcp:ops@win-01')).toBe('initial-pass')

      await expect(handleHostCli(['--list-hosts'], config, { store })).resolves.toBe(true)
      await expect(
        handleHostCli(['--set-password', 'WIN-01'], config, {
          store,
          readSecret: () => Promise.resolve('rotated-pass')
        })
      ).resolves.toBe(true)
      expect(map.get('ssh-mcp:ops@win-01')).toBe('rotated-pass')

      await expect(handleHostCli(['--remove-host', 'win-01'], config, { store })).resolves.toBe(
        true
      )
      expect(map.size).toBe(0)
    } finally {
      infoSpy.mockRestore()
    }
  })

  it('deletes only the password via --delete-password and rejects missing alias', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined)
    const { store, map } = createFakeStore()
    const config = readSshRuntimeConfig(
      {
        SSH_HOSTS_JSON: JSON.stringify([{ alias: 'win-01', host: '192.0.2.10', username: 'ops' }])
      },
      { os: 'windows' }
    )
    map.set('ssh-mcp:ops@win-01', 'demo-pass')
    try {
      await expect(handleHostCli(['--delete-password', 'win-01'], config, { store })).resolves.toBe(
        true
      )
      expect(map.has('ssh-mcp:ops@win-01')).toBe(false)

      await expect(handleHostCli(['--set-password'], config, { store })).rejects.toThrow(
        McpDomainError
      )
      await expect(handleHostCli(['--remove-host', 'unknown'], config, { store })).rejects.toThrow(
        McpDomainError
      )
    } finally {
      infoSpy.mockRestore()
    }
  })

  it('edits host IP without re-entering password and migrates password if username changes', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined)
    const { store, map } = createFakeStore()
    const config = readSshRuntimeConfig({}, { os: 'windows' })
    try {
      const addAnswers = ['win-01', '192.0.2.10', '', 'ops', 'App server']
      await handleHostCli(['--add-host'], config, {
        store,
        readLine: () => Promise.resolve(addAnswers.shift() ?? ''),
        readSecret: () => Promise.resolve('keep-me')
      })

      const editIpAnswers = ['192.0.2.99', '', '', '']
      await expect(
        handleHostCli(['--edit-host', 'win-01'], config, {
          store,
          readLine: () => Promise.resolve(editIpAnswers.shift() ?? ''),
          readSecret: () => Promise.resolve('')
        })
      ).resolves.toBe(true)

      const afterIpEdit = await resolveRuntimeHosts(config, store, 'windows')
      expect(afterIpEdit[0]?.host).toBe('192.0.2.99')
      expect(afterIpEdit[0]?.description).toBe('App server')
      expect(map.get('ssh-mcp:ops@win-01')).toBe('keep-me')

      const editUserAnswers = ['', '2222', 'admin', '-']
      await expect(
        handleHostCli(['--edit-host', 'win-01'], config, {
          store,
          readLine: () => Promise.resolve(editUserAnswers.shift() ?? ''),
          readSecret: () => Promise.resolve('')
        })
      ).resolves.toBe(true)

      const afterUserEdit = await resolveRuntimeHosts(config, store, 'windows')
      expect(afterUserEdit[0]).toMatchObject({
        alias: 'win-01',
        host: '192.0.2.99',
        port: 2222,
        username: 'admin'
      })
      expect(afterUserEdit[0]?.description).toBeUndefined()
      expect(map.has('ssh-mcp:ops@win-01')).toBe(false)
      expect(map.get('ssh-mcp:admin@win-01')).toBe('keep-me')
    } finally {
      infoSpy.mockRestore()
    }
  })
})
