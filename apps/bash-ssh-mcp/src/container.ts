import type { IBashGateway } from '@ihc/bash-core'
import { SshBashRunner } from '@ihc/bash-core/ssh'
import { KeyringSecretStore } from '@ihc/keychain/keyring'
import { readPackageVersion } from '@ihc/mcp-kit/version'
import type { SshRuntimeConfig } from '@ihc/ssh-core/config'
import { Ssh2Transport } from '@ihc/ssh-core/ssh'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

import { createBashSshUseCases } from './application/use-cases'
import { createBashSshMcpServer } from './presentation/mcp-server'

export interface BashSshContainerOverrides {
  readonly gateway?: IBashGateway | undefined
}

function buildDefaultGateway(config: SshRuntimeConfig): IBashGateway {
  const secrets = new KeyringSecretStore()
  const transport = new Ssh2Transport({
    secrets,
    cliName: 'bash-ssh-mcp',
    connectTimeoutMs: config.connectTimeoutMs,
    defaultMaxOutputBytes: config.maxOutputBytes
  })
  return new SshBashRunner({
    transport,
    secrets,
    maxOutputBytes: config.maxOutputBytes,
    cliName: 'bash-ssh-mcp'
  })
}

export function buildBashSshMcpServer(
  config: SshRuntimeConfig,
  overrides: BashSshContainerOverrides = {}
): McpServer {
  const gateway = overrides.gateway ?? buildDefaultGateway(config)

  return createBashSshMcpServer({
    serverVersion: readPackageVersion(new URL('../package.json', import.meta.url)),
    useCases: createBashSshUseCases({ hosts: config.hosts, gateway })
  })
}
