import { DEFAULT_KEYCHAIN_SERVICE, type SshHostProfile } from '@ihc/ssh-core'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'

import { buildBashSshMcpServer } from '../../src/container'
import { FakeBashGateway } from '../mocks/FakeBashGateway'

const TEST_HOSTS: readonly SshHostProfile[] = [
  {
    alias: 'linux-01',
    host: '192.0.2.20',
    port: 22,
    username: 'ops',
    os: 'linux',
    keychainService: DEFAULT_KEYCHAIN_SERVICE
  }
]

async function connectInMemoryMcp() {
  const gateway = new FakeBashGateway()
  const server = buildBashSshMcpServer(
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

describe('Bash SSH MCP protocol surface', () => {
  it('registers bash_list_hosts, bash_run_readonly, and bash_run_write with annotations and outputSchema', async () => {
    const { client, server } = await connectInMemoryMcp()
    try {
      const { tools } = await client.listTools()
      expect(tools.map((tool) => tool.name).sort()).toEqual([
        'bash_list_hosts',
        'bash_run_readonly',
        'bash_run_write'
      ])
      expect(tools.every((tool) => Boolean(tool.outputSchema))).toBe(true)

      const writeTool = tools.find((tool) => tool.name === 'bash_run_write')
      expect(writeTool?.annotations?.destructiveHint).toBe(true)
      expect(writeTool?.annotations?.readOnlyHint).toBe(false)
    } finally {
      await Promise.all([client.close(), server.close()])
    }
  })

  it('reports keychain readiness and store hint from bash_list_hosts', async () => {
    const { client, server, gateway } = await connectInMemoryMcp()
    gateway.keychainReady = false
    try {
      const result = await client.callTool({ name: 'bash_list_hosts', arguments: {} })
      expect(result.isError).not.toBe(true)
      const structured = result.structuredContent as {
        readonly hosts: readonly {
          readonly alias: string
          readonly keychainReady: boolean
          readonly storeHint?: string
        }[]
      }
      expect(structured.hosts).toHaveLength(1)
      expect(structured.hosts[0]?.alias).toBe('linux-01')
      expect(structured.hosts[0]?.keychainReady).toBe(false)
      expect(structured.hosts[0]?.storeHint).toContain('bash-ssh-mcp --set-password linux-01')
    } finally {
      await Promise.all([client.close(), server.close()])
    }
  })

  it('validates read-only scripts locally with tree-sitter-bash and forwards sudo flag', async () => {
    const { client, server, gateway } = await connectInMemoryMcp()
    try {
      const ok = await client.callTool({
        name: 'bash_run_readonly',
        arguments: { host: 'linux-01', script: 'docker ps && uptime', sudo: true }
      })
      expect(ok.isError).not.toBe(true)
      expect(gateway.executions).toHaveLength(1)
      expect(gateway.executions[0]?.options.sudo).toBe(true)

      const blocked = await client.callTool({
        name: 'bash_run_readonly',
        arguments: { host: 'linux-01', script: 'rm -rf /tmp/demo' }
      })
      expect(blocked.isError).toBe(true)
      expect(gateway.executions).toHaveLength(1)
    } finally {
      await Promise.all([client.close(), server.close()])
    }
  })

  it('requires confirm=true for bash_run_write and checks syntax before executing', async () => {
    const { client, server, gateway } = await connectInMemoryMcp()
    try {
      const unconfirmed = await client.callTool({
        name: 'bash_run_write',
        arguments: { host: 'linux-01', script: 'systemctl restart nginx', confirm: false }
      })
      expect(unconfirmed.isError).toBe(true)
      expect(gateway.executions).toHaveLength(0)

      const confirmed = await client.callTool({
        name: 'bash_run_write',
        arguments: {
          host: 'linux-01',
          script: 'systemctl restart nginx',
          sudo: true,
          confirm: true
        }
      })
      expect(confirmed.isError).not.toBe(true)
      expect(gateway.executions).toHaveLength(1)
      expect(gateway.executions[0]?.validatedScript).toBe('systemctl restart nginx')
      expect(gateway.executions[0]?.options.sudo).toBe(true)
    } finally {
      await Promise.all([client.close(), server.close()])
    }
  })

  it('blocks hosts outside the configured allowlist', async () => {
    const { client, server, gateway } = await connectInMemoryMcp()
    try {
      const res = await client.callTool({
        name: 'bash_run_readonly',
        arguments: { host: 'other-host', script: 'uptime' }
      })
      expect(res.isError).toBe(true)
      expect(gateway.executions).toHaveLength(0)
    } finally {
      await Promise.all([client.close(), server.close()])
    }
  })
})
