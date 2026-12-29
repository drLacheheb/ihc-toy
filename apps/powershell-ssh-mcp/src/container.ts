import { KeyringSecretStore } from '@ihc/keychain/keyring'
import { readPackageVersion } from '@ihc/mcp-kit/version'
import type { IPowerShellGateway } from '@ihc/powershell-core'
import { SshPowerShellRunner } from '@ihc/powershell-core/ssh'
import type { SshRuntimeConfig } from '@ihc/ssh-core/config'
import { Ssh2Transport } from '@ihc/ssh-core/ssh'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

import { createPowerShellSshUseCases } from './application/use-cases'
import { createPowerShellSshMcpServer } from './presentation/mcp-server'

export interface PowerShellSshContainerOverrides {
  readonly gateway?: IPowerShellGateway | undefined
}

function buildDefaultGateway(config: SshRuntimeConfig): IPowerShellGateway {
  const secrets = new KeyringSecretStore()
  const transport = new Ssh2Transport({
    secrets,
    cliName: 'powershell-ssh-mcp',
    connectTimeoutMs: config.connectTimeoutMs,
    defaultMaxOutputBytes: config.maxOutputBytes
  })
  return new SshPowerShellRunner({
    transport,
    secrets,
    maxOutputBytes: config.maxOutputBytes
  })
}

export function buildPowerShellSshMcpServer(
  config: SshRuntimeConfig,
  overrides: PowerShellSshContainerOverrides = {}
): McpServer {
  const gateway = overrides.gateway ?? buildDefaultGateway(config)

  return createPowerShellSshMcpServer({
    serverVersion: readPackageVersion(new URL('../package.json', import.meta.url)),
    useCases: createPowerShellSshUseCases({ hosts: config.hosts, gateway })
  })
}
