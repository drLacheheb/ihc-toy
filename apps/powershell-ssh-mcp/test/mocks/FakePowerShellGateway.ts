import type { IPowerShellGateway } from '@ihc/powershell-core'
import type { SshExecResult, SshHostProfile } from '@ihc/ssh-core'

export interface RecordedExecution {
  readonly profile: SshHostProfile
  readonly validatedScript: string
  readonly timeoutMs: number
}

export class FakePowerShellGateway implements IPowerShellGateway {
  readonly executions: RecordedExecution[] = []
  keychainReady = true
  nextResult: Partial<SshExecResult> = {}

  executeScript(
    profile: SshHostProfile,
    validatedScript: string,
    timeoutMs: number
  ): Promise<SshExecResult> {
    this.executions.push({ profile, validatedScript, timeoutMs })
    return Promise.resolve({
      hostAlias: profile.alias,
      exitCode: this.nextResult.exitCode ?? 0,
      stdout: this.nextResult.stdout ?? 'WIN-01\n',
      stderr: this.nextResult.stderr ?? '',
      durationMs: this.nextResult.durationMs ?? 12,
      truncated: this.nextResult.truncated ?? false
    })
  }

  hasKeychainPassword(_profile: SshHostProfile): Promise<boolean> {
    return Promise.resolve(this.keychainReady)
  }
}
