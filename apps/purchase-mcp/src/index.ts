import process from 'node:process'

import { readPackageVersion } from '@ihc/mcp-kit/version'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'

import { buildIhcPurchaseMcpServer } from './container'
import { handleCredentialsCli, loadErpCredentials, readRuntimeConfig } from './infrastructure'

async function main(): Promise<void> {
  const baseConfig = readRuntimeConfig(process.env)
  const version = readPackageVersion(new URL('../package.json', import.meta.url))
  if (await handleCredentialsCli(process.argv.slice(2), baseConfig, { version })) {
    return
  }
  const credentials = await loadErpCredentials(baseConfig)
  const server = buildIhcPurchaseMcpServer({ ...baseConfig, ...credentials })
  const transport = new StdioServerTransport()
  await server.connect(transport)
}

main().catch((error: unknown) => {
  console.error('ERP Purchase MCP server failed:', error)
  process.exit(1)
})
