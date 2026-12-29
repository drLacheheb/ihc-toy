import process from 'node:process'

import { KeyringSecretStore } from '@ihc/keychain/keyring'
import { resolveRuntimeHosts } from '@ihc/ssh-core/config'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'

import { buildPowerShellSshMcpServer } from './container'
import { readRuntimeConfig } from './infrastructure/config'
import { handleHostCli } from './infrastructure/host-cli'

async function main(): Promise<void> {
  const baseConfig = readRuntimeConfig(process.env)
  if (await handleHostCli(process.argv.slice(2), baseConfig)) {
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
