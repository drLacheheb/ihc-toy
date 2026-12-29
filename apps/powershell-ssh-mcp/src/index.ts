import process from 'node:process'

import { KeyringSecretStore } from '@ihc/keychain/keyring'
import { handleSshHostCli } from '@ihc/ssh-core/cli'
import { resolveRuntimeHosts } from '@ihc/ssh-core/config'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'

import { buildPowerShellSshMcpServer } from './container'
import { readRuntimeConfig } from './infrastructure/config'

async function main(): Promise<void> {
  const baseConfig = readRuntimeConfig(process.env)
  if (
    await handleSshHostCli(process.argv.slice(2), {
      config: baseConfig,
      os: 'windows',
      cliName: 'powershell-ssh-mcp'
    })
  ) {
    return
  }
  const hosts = await resolveRuntimeHosts(baseConfig, new KeyringSecretStore(), 'windows')
  const server = buildPowerShellSshMcpServer({ ...baseConfig, hosts })
  const transport = new StdioServerTransport()
  await server.connect(transport)
}

main().catch((error: unknown) => {
  console.error('PowerShell SSH MCP server failed:', error)
  process.exit(1)
})
