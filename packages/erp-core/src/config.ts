export const DEFAULT_ERP_KEYCHAIN_SERVICE = 'ihc-erp'
export const DEFAULT_ERP_KEYCHAIN_ACCOUNT = 'default'

export interface BaseErpConfig {
  readonly baseUrl: string
  readonly username: string
  readonly password: string
  readonly keychainService?: string | undefined
  readonly keychainAccount?: string | undefined
  readonly timeoutMs: number
  readonly dryRun: boolean
}

export function envBool(env: NodeJS.ProcessEnv, name: string, fallback: boolean): boolean {
  const raw = env[name]?.trim().toLowerCase()
  if (!raw) {
    return fallback
  }
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on'
}

export function envInt(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name]?.trim()
  if (!raw) {
    return fallback
  }
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) ? parsed : fallback
}

export function envFloat(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name]?.trim()
  if (!raw) {
    return fallback
  }
  const parsed = Number.parseFloat(raw)
  return Number.isFinite(parsed) ? parsed : fallback
}

function envString(env: NodeJS.ProcessEnv, name: string, fallback: string): string {
  const raw = env[name]?.trim()
  if (!raw) {
    return fallback
  }
  return raw
}

export function readBaseErpConfig(env: NodeJS.ProcessEnv = process.env): BaseErpConfig {
  const timeoutSec = envFloat(env, 'ERP_TIMEOUT_SECONDS', 30)
  return {
    baseUrl: '',
    username: '',
    password: '',
    keychainService: envString(env, 'ERP_KEYCHAIN_SERVICE', DEFAULT_ERP_KEYCHAIN_SERVICE),
    keychainAccount: envString(env, 'ERP_KEYCHAIN_ACCOUNT', DEFAULT_ERP_KEYCHAIN_ACCOUNT),
    timeoutMs: Math.max(1000, Math.round(timeoutSec * 1000)),
    dryRun: envBool(env, 'ERP_DRY_RUN', false)
  }
}
