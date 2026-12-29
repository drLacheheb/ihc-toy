import { once } from 'node:events'

import { McpDomainError } from '@ihc/erp-core'
import type { ISecretStore } from '@ihc/keychain'
import { Client, type ClientChannel } from 'ssh2'

import { buildSecretLookup, buildStorePasswordHint } from './host-registry'
import { redactSecrets, truncateOutput } from './redact'
import type { ISshTransport, SshExecOptions, SshExecResult, SshHostProfile } from './types'

export interface Ssh2TransportOptions {
  readonly secrets: ISecretStore
  readonly cliName?: string | undefined
  readonly connectTimeoutMs?: number | undefined
  readonly defaultExecTimeoutMs?: number | undefined
  readonly defaultMaxOutputBytes?: number | undefined
}

interface RawExecOutcome {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

function collectStream(
  stream: ClientChannel,
  maxBytes: number,
  timeoutMs: number
): Promise<RawExecOutcome> {
  const outChunks: Buffer[] = []
  const errChunks: Buffer[] = []
  let outLen = 0
  let errLen = 0
  const cap = maxBytes + 1024

  stream.on('data', (chunk: Buffer) => {
    if (outLen < cap) {
      outChunks.push(chunk)
      outLen += chunk.byteLength
    }
  })
  stream.stderr.on('data', (chunk: Buffer) => {
    if (errLen < cap) {
      errChunks.push(chunk)
      errLen += chunk.byteLength
    }
  })

  const signal = AbortSignal.timeout(timeoutMs)
  return once(stream, 'close', { signal }).then(
    ([code]: unknown[]) => ({
      exitCode: typeof code === 'number' ? code : 0,
      stdout: Buffer.concat(outChunks).toString('utf8'),
      stderr: Buffer.concat(errChunks).toString('utf8')
    }),
    (err: unknown) => {
      stream.close()
      if (signal.aborted) {
        throw new McpDomainError('NETWORK', `SSH command timed out after ${String(timeoutMs)}ms.`)
      }
      throw err
    }
  )
}

function execOnClient(
  client: Client,
  options: SshExecOptions,
  limits: { readonly maxBytes: number; readonly timeoutMs: number }
): Promise<RawExecOutcome> {
  return new Promise((resolve, reject) => {
    client.exec(options.command, (err, stream) => {
      if (err) {
        reject(err)
        return
      }
      const outcome = collectStream(stream, limits.maxBytes, limits.timeoutMs)
      if (options.stdin !== undefined) {
        stream.end(options.stdin, 'utf8')
      }
      outcome.then(resolve, reject)
    })
  })
}

function mapSshError(error: unknown, profile: SshHostProfile, cliName?: string): McpDomainError {
  if (error instanceof McpDomainError) {
    return error
  }
  const message = error instanceof Error ? error.message : String(error)
  if (/authentication|all configured authentication methods failed/i.test(message)) {
    return new McpDomainError(
      'AUTHENTICATION',
      `SSH authentication failed for ${profile.username}@${profile.host}.`,
      `Verify the stored keychain password. ${buildStorePasswordHint(profile, cliName)}`
    )
  }
  return new McpDomainError(
    'NETWORK',
    `SSH error on ${profile.alias} (${profile.host}:${String(profile.port)}): ${message}`
  )
}

export class Ssh2Transport implements ISshTransport {
  readonly #secrets: ISecretStore
  readonly #cliName: string | undefined
  readonly #connectTimeoutMs: number
  readonly #defaultExecTimeoutMs: number
  readonly #defaultMaxOutputBytes: number

  constructor(options: Ssh2TransportOptions) {
    this.#secrets = options.secrets
    this.#cliName = options.cliName
    this.#connectTimeoutMs = options.connectTimeoutMs ?? 10_000
    this.#defaultExecTimeoutMs = options.defaultExecTimeoutMs ?? 30_000
    this.#defaultMaxOutputBytes = options.defaultMaxOutputBytes ?? 64 * 1024
  }

  async exec(profile: SshHostProfile, options: SshExecOptions): Promise<SshExecResult> {
    const password = await this.#secrets.getSecret(buildSecretLookup(profile))
    if (!password) {
      throw new McpDomainError(
        'AUTHENTICATION',
        `No SSH password found in OS keychain for host "${profile.alias}" (user "${profile.username}").`,
        buildStorePasswordHint(profile, this.#cliName)
      )
    }

    const startedAt = Date.now()
    const client = new Client()
    const maxBytes = options.maxOutputBytes ?? this.#defaultMaxOutputBytes
    const timeoutMs = options.timeoutMs ?? this.#defaultExecTimeoutMs

    try {
      const ready = once(client, 'ready')
      client.connect({
        host: profile.host,
        port: profile.port,
        username: profile.username,
        password,
        readyTimeout: this.#connectTimeoutMs
      })
      await ready

      const raw = await execOnClient(client, options, { maxBytes, timeoutMs })
      const cleanOut = truncateOutput(redactSecrets(raw.stdout, [password]), maxBytes)
      const cleanErr = truncateOutput(redactSecrets(raw.stderr, [password]), maxBytes)
      return {
        hostAlias: profile.alias,
        exitCode: raw.exitCode,
        stdout: cleanOut.text,
        stderr: cleanErr.text,
        durationMs: Date.now() - startedAt,
        truncated: cleanOut.truncated || cleanErr.truncated
      }
    } catch (error: unknown) {
      throw mapSshError(error, profile, this.#cliName)
    } finally {
      client.end()
    }
  }
}
