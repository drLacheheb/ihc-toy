import type { BashExecOptions, IBashGateway } from '@ihc/bash-core'
import type { SshExecResult, SshHostProfile } from '@ihc/ssh-core'

export interface RecordedBashExecution {
  readonly profile: SshHostProfile
  readonly validatedScript: string
  readonly options: BashExecOptions
}

export class FakeBashGateway implements IBashGateway {
  readonly executions: RecordedBashExecution[] = []
  keychainReady = true
  nextResult: Partial<SshExecResult> = {}

  executeScript(
    profile: SshHostProfile,
    validatedScript: string,
    options: BashExecOptions
  ): Promise<SshExecResult> {
    this.executions.push({ profile, validatedScript, options })
    return Promise.resolve({
      hostAlias: profile.alias,
      exitCode: this.nextResult.exitCode ?? 0,
      stdout: this.nextResult.stdout ?? 'linux-01\n',
      stderr: this.nextResult.stderr ?? '',
      durationMs: this.nextResult.durationMs ?? 12,
      truncated: this.nextResult.truncated ?? false
    })
  }

  hasKeychainPassword(_profile: SshHostProfile): Promise<boolean> {
    return Promise.resolve(this.keychainReady)
  }
}
