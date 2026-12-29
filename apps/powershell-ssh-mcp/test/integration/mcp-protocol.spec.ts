import { DEFAULT_KEYCHAIN_SERVICE, type SshHostProfile } from '@ihc/ssh-core'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'

import { buildPowerShellSshMcpServer } from '../../src/container'
import { FakePowerShellGateway } from '../mocks/FakePowerShellGateway'

const TEST_HOSTS: readonly SshHostProfile[] = [
  {
    alias: 'win-01',
    host: '192.0.2.10',
    port: 22,
    username: 'ops',
    os: 'windows',
    keychainService: DEFAULT_KEYCHAIN_SERVICE
  }
]

async function connectInMemoryMcp() {
  const gateway = new FakePowerShellGateway()
  const server = buildPowerShellSshMcpServer(
    {
      hosts: TEST_HOSTS,
      keychainService: DEFAULT_KEYCHAIN_SERVICE,
      connectTimeoutMs: 5_000,
      maxOutputBytes: 64 * 1024
    },
    { gateway }
  )
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test-client', version: '1.0.0' })
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
  return { client, server, gateway }
}

describe('PowerShell SSH MCP protocol surface', () => {
  it('registers pwsh_list_hosts, pwsh_run_readonly, and pwsh_run_write with annotations and outputSchema', async () => {
    const { client, server } = await connectInMemoryMcp()
    try {
      const { tools } = await client.listTools()
      expect(tools.map((tool) => tool.name).sort()).toEqual([
        'pwsh_list_hosts',
        'pwsh_run_readonly',
        'pwsh_run_write'
      ])
      expect(tools.every((tool) => Boolean(tool.outputSchema))).toBe(true)

      const writeTool = tools.find((tool) => tool.name === 'pwsh_run_write')
      expect(writeTool?.annotations?.destructiveHint).toBe(true)
      expect(writeTool?.annotations?.readOnlyHint).toBe(false)
    } finally {
      await Promise.all([client.close(), server.close()])
    }
  })

  it('reports keychain readiness and store hint from pwsh_list_hosts', async () => {
    const { client, server, gateway } = await connectInMemoryMcp()
    gateway.keychainReady = false
    try {
      const result = await client.callTool({ name: 'pwsh_list_hosts', arguments: {} })
      expect(result.isError).not.toBe(true)
      const structured = result.structuredContent as {
        readonly hosts: readonly {
          readonly alias: string
          readonly keychainReady: boolean
          readonly storeHint?: string
        }[]
      }
      expect(structured.hosts).toHaveLength(1)
      expect(structured.hosts[0]?.alias).toBe('win-01')
      expect(structured.hosts[0]?.keychainReady).toBe(false)
      expect(structured.hosts[0]?.storeHint).toContain('powershell-ssh-mcp --set-password win-01')
    } finally {
      await Promise.all([client.close(), server.close()])
    }
  })

  it('validates read-only scripts locally with tree-sitter-pwsh before SSH', async () => {
    const { client, server, gateway } = await connectInMemoryMcp()
    try {
      const ok = await client.callTool({
        name: 'pwsh_run_readonly',
        arguments: { host: 'win-01', script: 'Get-Service W3SVC | Select-Object Name, Status' }
      })
      expect(ok.isError).not.toBe(true)
      expect(gateway.executions).toHaveLength(1)

      const blocked = await client.callTool({
        name: 'pwsh_run_readonly',
        arguments: { host: 'win-01', script: 'Stop-Service Spooler' }
      })
      expect(blocked.isError).toBe(true)
      expect(gateway.executions).toHaveLength(1)
    } finally {
      await Promise.all([client.close(), server.close()])
    }
  })

  it('requires confirm=true for pwsh_run_write and checks syntax before executing', async () => {
    const { client, server, gateway } = await connectInMemoryMcp()
    try {
      const unconfirmed = await client.callTool({
        name: 'pwsh_run_write',
        arguments: { host: 'win-01', script: 'Restart-Service Spooler', confirm: false }
      })
      expect(unconfirmed.isError).toBe(true)
      expect(gateway.executions).toHaveLength(0)

      const confirmed = await client.callTool({
        name: 'pwsh_run_write',
        arguments: { host: 'win-01', script: 'Restart-Service Spooler', confirm: true }
      })
      expect(confirmed.isError).not.toBe(true)
      expect(gateway.executions).toHaveLength(1)
      expect(gateway.executions[0]?.validatedScript).toBe('Restart-Service Spooler')
    } finally {
      await Promise.all([client.close(), server.close()])
    }
  })

  it('blocks hosts outside the configured allowlist', async () => {
    const { client, server, gateway } = await connectInMemoryMcp()
    try {
      const res = await client.callTool({
        name: 'pwsh_run_readonly',
        arguments: { host: 'other-host', script: 'Get-Date' }
      })
      expect(res.isError).toBe(true)
      expect(gateway.executions).toHaveLength(0)
    } finally {
      await Promise.all([client.close(), server.close()])
    }
  })
})
