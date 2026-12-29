import { McpDomainError } from '@ihc/erp-core'
import {
  type BaseErpConfig,
  DEFAULT_ERP_KEYCHAIN_ACCOUNT,
  DEFAULT_ERP_KEYCHAIN_SERVICE
} from '@ihc/erp-core/config'
import type { ISecretStore, SecretLookup } from '@ihc/keychain'
import {
  KeyringSecretStore,
  readLineFromTerminal,
  readSecretFromTerminal
} from '@ihc/keychain/keyring'
import { z } from 'zod'

const ErpCredentialsSchema = z.object({
  baseUrl: z.url().transform((value) => value.replace(/\/+$/, '')),
  username: z.string().trim().min(1),
  password: z.string().min(1)
})

export type ErpCredentials = z.infer<typeof ErpCredentialsSchema>

export interface CredentialsCliDeps {
  readonly store?: ISecretStore | undefined
  readonly readLine?: ((prompt: string) => Promise<string>) | undefined
  readonly readSecret?: ((prompt: string) => Promise<string>) | undefined
}

const EMPTY_CREDENTIALS: ErpCredentials = {
  baseUrl: '',
  username: '',
  password: ''
}

export function buildErpSecretLookup(config: BaseErpConfig): SecretLookup {
  return {
    service: config.keychainService ?? DEFAULT_ERP_KEYCHAIN_SERVICE,
    account: config.keychainAccount ?? DEFAULT_ERP_KEYCHAIN_ACCOUNT
  }
}

function parseStoredCredentials(raw: string): ErpCredentials {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    throw new McpDomainError(
      'AUTHENTICATION',
      'Stored ERP keychain entry is not valid JSON.',
      'Re-store your ERP credentials by running: ihc-purchase-mcp --set-credentials'
    )
  }
  const checked = ErpCredentialsSchema.safeParse(parsed)
  if (!checked.success) {
    throw new McpDomainError(
      'AUTHENTICATION',
      'Stored ERP keychain entry is missing required fields (baseUrl, username, password).',
      'Re-store your ERP credentials by running: ihc-purchase-mcp --set-credentials'
    )
  }
  return checked.data
}

export async function loadErpCredentials(
  config: BaseErpConfig,
  store: ISecretStore = new KeyringSecretStore()
): Promise<ErpCredentials> {
  const raw = await store.getSecret(buildErpSecretLookup(config))
  if (!raw) {
    return EMPTY_CREDENTIALS
  }
  return parseStoredCredentials(raw)
}

async function promptErpCredentials(deps: CredentialsCliDeps): Promise<ErpCredentials> {
  const readLine = deps.readLine ?? readLineFromTerminal
  const readSecret = deps.readSecret ?? readSecretFromTerminal
  const baseUrl = await readLine('ERP Base URL (for example http://erp.example.local:800): ')
  const username = await readLine('ERP Username: ')
  const password = await readSecret('ERP Password: ')

  const checked = ErpCredentialsSchema.safeParse({ baseUrl, username, password })
  if (!checked.success) {
    const issue = checked.error.issues[0]?.message ?? 'Invalid ERP credentials.'
    throw new McpDomainError(
      'VALIDATION',
      `Invalid ERP credentials: ${issue}`,
      'Provide a valid http(s) ERP base URL, non-empty username, and non-empty password.'
    )
  }
  return checked.data
}

export async function handleCredentialsCli(
  args: readonly string[],
  config: BaseErpConfig,
  deps: CredentialsCliDeps = {}
): Promise<boolean> {
  const flag = args[0]
  if (flag !== '--set-credentials' && flag !== '--delete-credentials') {
    return false
  }
  const lookup = buildErpSecretLookup(config)
  const store = deps.store ?? new KeyringSecretStore()

  if (flag === '--set-credentials') {
    const credentials = await promptErpCredentials(deps)
    await store.setSecret(lookup, JSON.stringify(credentials))
    console.info(
      `Stored ERP credentials in OS keychain (service "${lookup.service}", account "${lookup.account}").`
    )
    return true
  }

  const deleted = await store.deleteSecret(lookup)
  console.info(
    deleted
      ? `Deleted ERP credentials from OS keychain (service "${lookup.service}", account "${lookup.account}").`
      : `No stored ERP credentials found for service "${lookup.service}", account "${lookup.account}".`
  )
  return true
}
