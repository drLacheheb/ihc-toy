import type { SshExecResult, SshHostProfile } from '@ihc/ssh-core'

export interface BashExecOptions {
  readonly timeoutMs: number
  readonly sudo?: boolean | undefined
}

export interface IBashGateway {
  executeScript(
    profile: SshHostProfile,
    validatedScript: string,
    options: BashExecOptions
  ): Promise<SshExecResult>
  hasKeychainPassword(profile: SshHostProfile): Promise<boolean>
}
