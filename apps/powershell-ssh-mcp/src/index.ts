import process from 'node:process'

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'

import { buildPowerShellSshMcpServer } from './container'
import { readRuntimeConfig } from './infrastructure/config'
import { handlePasswordCli } from './infrastructure/password-cli'

async function main(): Promise<void> {
  const config = readRuntimeConfig(process.env)
  if (await handlePasswordCli(process.argv.slice(2), config.hosts)) {
    return
  }
  const server = buildPowerShellSshMcpServer(config)
  const transport = new StdioServerTransport()
  await server.connect(transport)
}

main().catch((error: unknown) => {
  console.error('PowerShell SSH MCP server failed:', error)
  process.exit(1)
})
