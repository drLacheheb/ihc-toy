import type { ISecretStore } from '@ihc/keychain'
import {
  buildSecretLookup,
  type ISshTransport,
  type SshExecResult,
  type SshHostProfile
} from '@ihc/ssh-core'

import type { IPowerShellGateway } from './types'

const POWERSHELL_STDIN_COMMAND = 'powershell.exe -NoProfile -NonInteractive -Command -'

export interface SshPowerShellRunnerOptions {
  readonly transport: ISshTransport
  readonly secrets: ISecretStore
  readonly maxOutputBytes: number
}

function wrapUtf8Session(script: string): string {
  return [
    "$ErrorActionPreference = 'Stop'",
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
    script
  ].join('\n')
}

export class SshPowerShellRunner implements IPowerShellGateway {
  readonly #transport: ISshTransport
  readonly #secrets: ISecretStore
  readonly #maxOutputBytes: number

  constructor(options: SshPowerShellRunnerOptions) {
    this.#transport = options.transport
    this.#secrets = options.secrets
    this.#maxOutputBytes = options.maxOutputBytes
  }

  executeScript(
    profile: SshHostProfile,
    validatedScript: string,
    timeoutMs: number
  ): Promise<SshExecResult> {
    return this.#transport.exec(profile, {
      command: POWERSHELL_STDIN_COMMAND,
      stdin: `${wrapUtf8Session(validatedScript)}\n`,
      timeoutMs,
      maxOutputBytes: this.#maxOutputBytes
    })
  }

  hasKeychainPassword(profile: SshHostProfile): Promise<boolean> {
    return this.#secrets.hasSecret(buildSecretLookup(profile))
  }
}
