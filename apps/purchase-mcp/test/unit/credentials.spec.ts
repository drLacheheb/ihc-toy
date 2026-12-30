import { McpDomainError } from '@ihc/erp-core'
import { readBaseErpConfig } from '@ihc/erp-core/config'
import type { ISecretStore, SecretLookup } from '@ihc/keychain'
import { describe, expect, it, vi } from 'vitest'

import { handleCredentialsCli, loadErpCredentials } from '../../src/infrastructure'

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

describe('purchase-mcp OS keychain credentials', () => {
  it('never reads ERP URL, username, or password from env vars', () => {
    const config = readBaseErpConfig({
      ERP_BASE_URL: 'http://erp.example.local:800',
      ERP_USERNAME: 'buyer1',
      ERP_PASSWORD: 'plaintext-secret',
      ERP_KEYCHAIN_SERVICE: 'custom-erp',
      ERP_KEYCHAIN_ACCOUNT: 'staging',
      ERP_DRY_RUN: 'true'
    })
    expect(config.baseUrl).toBe('')
    expect(config.username).toBe('')
    expect(config.password).toBe('')
    expect(config.keychainService).toBe('custom-erp')
    expect(config.keychainAccount).toBe('staging')
    expect(config.dryRun).toBe(true)
  })

  it('stores, loads, and deletes credentials via --set-credentials and --delete-credentials', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined)
    const { store } = createFakeStore()
    const config = readBaseErpConfig({})
    try {
      await expect(loadErpCredentials(config, store)).resolves.toEqual({
        baseUrl: '',
        username: '',
        password: ''
      })
      await expect(handleCredentialsCli([], config, { store })).resolves.toBe(false)

      const answers = ['http://erp.example.local:800/', 'buyer1']
      const setHandled = await handleCredentialsCli(['--set-credentials'], config, {
        store,
        readLine: () => Promise.resolve(answers.shift() ?? ''),
        readSecret: () => Promise.resolve('demo-secret')
      })
      expect(setHandled).toBe(true)

      await expect(loadErpCredentials(config, store)).resolves.toEqual({
        baseUrl: 'http://erp.example.local:800',
        username: 'buyer1',
        password: 'demo-secret'
      })

      const deleted = await handleCredentialsCli(['--delete-credentials'], config, { store })
      expect(deleted).toBe(true)
      await expect(loadErpCredentials(config, store)).resolves.toEqual({
        baseUrl: '',
        username: '',
        password: ''
      })
    } finally {
      infoSpy.mockRestore()
    }
  })

  it('rejects invalid URL input and corrupt keychain entries', async () => {
    const { store, map } = createFakeStore()
    const config = readBaseErpConfig({})

    const badAnswers = ['not-a-url', 'buyer1']
    await expect(
      handleCredentialsCli(['--set-credentials'], config, {
        store,
        readLine: () => Promise.resolve(badAnswers.shift() ?? ''),
        readSecret: () => Promise.resolve('demo-secret')
      })
    ).rejects.toThrow(McpDomainError)

    map.set('ihc-erp:default', 'not-json')
    await expect(loadErpCredentials(config, store)).rejects.toThrow(McpDomainError)
  })

  it('prints --help, --version, and --status without exposing password', async () => {
    const logged: string[] = []
    const infoSpy = vi.spyOn(console, 'info').mockImplementation((msg: unknown) => {
      logged.push(String(msg))
    })
    const { store } = createFakeStore()
    const config = readBaseErpConfig({})
    try {
      await expect(handleCredentialsCli(['--help'], config, { store })).resolves.toBe(true)
      await expect(
        handleCredentialsCli(['--version'], config, { store, version: '0.2.1' })
      ).resolves.toBe(true)
      await expect(handleCredentialsCli(['--status'], config, { store })).resolves.toBe(true)

      const answers = ['http://erp.example.local:800', 'buyer1']
      await handleCredentialsCli(['--set-credentials'], config, {
        store,
        readLine: () => Promise.resolve(answers.shift() ?? ''),
        readSecret: () => Promise.resolve('never-print-this-password')
      })
      await expect(handleCredentialsCli(['--status'], config, { store })).resolves.toBe(true)

      expect(logged[0]).toContain('--set-credentials')
      expect(logged[1]).toBe('ihc-purchase-mcp 0.2.1')
      expect(logged[2]).toContain('Not configured')
      expect(logged[4]).toContain('Base URL: http://erp.example.local:800')
      expect(logged[4]).toContain('Username: buyer1')
      expect(logged.join('\n')).not.toContain('never-print-this-password')
    } finally {
      infoSpy.mockRestore()
    }
  })
})
