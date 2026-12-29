import type { SshExecResult, SshHostProfile } from '@ihc/ssh-core'

export interface IPowerShellGateway {
  executeScript(
    profile: SshHostProfile,
    validatedScript: string,
    timeoutMs: number
  ): Promise<SshExecResult>
  hasKeychainPassword(profile: SshHostProfile): Promise<boolean>
}
