import type { ISecretStore, SecretLookup } from '@ihc/keychain'
import { DEFAULT_KEYCHAIN_SERVICE, type SshHostProfile } from '@ihc/ssh-core'
import { describe, expect, it, vi } from 'vitest'

import { handlePasswordCli } from '../../src/infrastructure/password-cli'

const HOSTS: readonly SshHostProfile[] = [
  {
    alias: 'win-01',
    host: '192.0.2.10',
    port: 22,
    username: 'ops',
    os: 'windows',
    keychainService: DEFAULT_KEYCHAIN_SERVICE
  }
]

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

describe('handlePasswordCli', () => {
  it('returns false when no password CLI flag is provided', async () => {
    const { store } = createFakeStore()
    await expect(handlePasswordCli([], HOSTS, { store })).resolves.toBe(false)
  })

  it('stores and deletes a host password by alias', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined)
    const { store, map } = createFakeStore()
    try {
      const setHandled = await handlePasswordCli(['--set-password', 'WIN-01'], HOSTS, {
        store,
        readPassword: () => Promise.resolve('demo-pass')
      })
      expect(setHandled).toBe(true)
      expect(map.get('ssh-mcp:ops@win-01')).toBe('demo-pass')

      const deleteHandled = await handlePasswordCli(['--delete-password', 'win-01'], HOSTS, {
        store
      })
      expect(deleteHandled).toBe(true)
      expect(map.has('ssh-mcp:ops@win-01')).toBe(false)
    } finally {
      infoSpy.mockRestore()
    }
  })

  it('rejects missing alias or unknown host', async () => {
    const { store } = createFakeStore()
    await expect(handlePasswordCli(['--set-password'], HOSTS, { store })).rejects.toThrow(
      /Missing host alias/
    )
    await expect(
      handlePasswordCli(['--delete-password', 'unknown'], HOSTS, { store })
    ).rejects.toThrow(/not in the configured SSH host allowlist/)
  })
})
