import { McpDomainError } from '@ihc/erp-core'
import {
  type IPowerShellGateway,
  validatePowerShellReadOnly,
  validatePowerShellSyntax
} from '@ihc/powershell-core'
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
  readonly timeoutSeconds?: number | undefined
}

export interface RunWriteInput extends RunReadOnlyInput {
  readonly confirm: boolean
}

export interface RunPowerShellOutput {
  readonly host: string
  readonly mode: 'read' | 'write'
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
  readonly durationMs: number
  readonly truncated: boolean
}

export interface PowerShellSshUseCases {
  listHosts(): Promise<ListHostsOutput>
  runReadOnly(input: RunReadOnlyInput): Promise<RunPowerShellOutput>
  runWrite(input: RunWriteInput): Promise<RunPowerShellOutput>
}

export interface PowerShellSshUseCasesDeps {
  readonly hosts: readonly SshHostProfile[]
  readonly gateway: IPowerShellGateway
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
  deps: PowerShellSshUseCasesDeps,
  input: RunReadOnlyInput,
  mode: 'read' | 'write'
): Promise<RunPowerShellOutput> {
  const profile = resolveAllowedHost(deps.hosts, input.host)
  const timeoutMs = resolveTimeoutMs(input.timeoutSeconds)
  const validatedScript =
    mode === 'read'
      ? await validatePowerShellReadOnly(input.script)
      : await validatePowerShellSyntax(input.script)
  const result = await deps.gateway.executeScript(profile, validatedScript, timeoutMs)

  return {
    host: profile.alias,
    mode,
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
    durationMs: result.durationMs,
    truncated: result.truncated
  }
}

export function createPowerShellSshUseCases(
  deps: PowerShellSshUseCasesDeps
): PowerShellSshUseCases {
  return {
    async listHosts(): Promise<ListHostsOutput> {
      const hosts = await checkHostsKeychainStatus(
        deps.hosts,
        (profile) => deps.gateway.hasKeychainPassword(profile),
        'powershell-ssh-mcp'
      )
      return { hosts }
    },

    runReadOnly(input: RunReadOnlyInput): Promise<RunPowerShellOutput> {
      return runValidatedScript(deps, input, 'read')
    },

    runWrite(input: RunWriteInput): Promise<RunPowerShellOutput> {
      if (!input.confirm) {
        throw new McpDomainError(
          'VALIDATION',
          'Write execution requires confirm=true.',
          'Review the PowerShell script with the user and retry pwsh_run_write with confirm=true.'
        )
      }
      return runValidatedScript(deps, input, 'write')
    }
  }
}
