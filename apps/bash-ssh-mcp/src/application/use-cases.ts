import { type IBashGateway, validateBashReadOnly, validateBashSyntax } from '@ihc/bash-core'
import { McpDomainError } from '@ihc/erp-core'
import {
  checkHostsKeychainStatus,
  resolveAllowedHost,
  type SshHostProfile,
  type SshHostStatus
} from '@ihc/ssh-core'

const DEFAULT_TIMEOUT_SECONDS = 30
const MIN_TIMEOUT_SECONDS = 5
const MAX_TIMEOUT_SECONDS = 90

export interface ListHostsOutput {
  readonly hosts: readonly SshHostStatus[]
}

export interface RunReadOnlyInput {
  readonly host: string
  readonly script: string
  readonly sudo?: boolean | undefined
  readonly timeoutSeconds?: number | undefined
}

export interface RunWriteInput extends RunReadOnlyInput {
  readonly confirm: boolean
}

export interface RunBashOutput {
  readonly host: string
  readonly mode: 'read' | 'write'
  readonly sudo: boolean
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
  readonly durationMs: number
  readonly truncated: boolean
}

export interface BashSshUseCases {
  listHosts(): Promise<ListHostsOutput>
  runReadOnly(input: RunReadOnlyInput): Promise<RunBashOutput>
  runWrite(input: RunWriteInput): Promise<RunBashOutput>
}

export interface BashSshUseCasesDeps {
  readonly hosts: readonly SshHostProfile[]
  readonly gateway: IBashGateway
}

function resolveTimeoutMs(timeoutSeconds: number | undefined): number {
  const seconds = timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS
  if (seconds < MIN_TIMEOUT_SECONDS || seconds > MAX_TIMEOUT_SECONDS) {
    throw new McpDomainError(
      'VALIDATION',
      `timeoutSeconds must be between ${String(MIN_TIMEOUT_SECONDS)} and ${String(MAX_TIMEOUT_SECONDS)}.`
    )
  }
  return seconds * 1000
}

async function runValidatedScript(
  deps: BashSshUseCasesDeps,
  input: RunReadOnlyInput,
  mode: 'read' | 'write'
): Promise<RunBashOutput> {
  const profile = resolveAllowedHost(deps.hosts, input.host)
  const timeoutMs = resolveTimeoutMs(input.timeoutSeconds)
  const useSudo = input.sudo ?? false
  const validatedScript =
    mode === 'read'
      ? await validateBashReadOnly(input.script)
      : await validateBashSyntax(input.script)
  const result = await deps.gateway.executeScript(profile, validatedScript, {
    timeoutMs,
    sudo: useSudo
  })

  return {
    host: profile.alias,
    mode,
    sudo: useSudo,
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
    durationMs: result.durationMs,
    truncated: result.truncated
  }
}

export function createBashSshUseCases(deps: BashSshUseCasesDeps): BashSshUseCases {
  return {
    async listHosts(): Promise<ListHostsOutput> {
      const hosts = await checkHostsKeychainStatus(
        deps.hosts,
        (profile) => deps.gateway.hasKeychainPassword(profile),
        'bash-ssh-mcp'
      )
      return { hosts }
    },

    runReadOnly(input: RunReadOnlyInput): Promise<RunBashOutput> {
      return runValidatedScript(deps, input, 'read')
    },

    runWrite(input: RunWriteInput): Promise<RunBashOutput> {
      if (!input.confirm) {
        throw new McpDomainError(
          'VALIDATION',
          'Write execution requires confirm=true.',
          'Review the Bash script with the user and retry bash_run_write with confirm=true.'
        )
      }
      return runValidatedScript(deps, input, 'write')
    }
  }
}
