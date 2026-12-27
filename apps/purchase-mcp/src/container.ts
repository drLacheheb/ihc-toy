import { readFileSync } from 'node:fs'

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

import {
  createInvoiceUseCases,
  createLookupUseCases,
  createPdfUseCases,
  type IErpGateway,
  type ILocalFileGateway
} from './application'
import { HttpErpGateway, NodeLocalFileGateway, type RuntimeConfig } from './infrastructure'
import { createIhcPurchaseMcpServer } from './presentation/mcp'

export interface ContainerOverrides {
  readonly erp?: IErpGateway | undefined
  readonly files?: ILocalFileGateway | undefined
}

function readPackageVersion(): string {
  try {
    const raw = readFileSync(new URL('../package.json', import.meta.url), 'utf8')
    const parsed = JSON.parse(raw) as { readonly version?: unknown }
    return typeof parsed.version === 'string' && parsed.version.length > 0
      ? parsed.version
      : '0.1.0'
  } catch {
    return '0.1.0'
  }
}

export function buildIhcPurchaseMcpServer(
  config: RuntimeConfig,
  overrides: ContainerOverrides = {}
): McpServer {
  const erp =
    overrides.erp ??
    new HttpErpGateway({
      baseUrl: config.baseUrl,
      username: config.username,
      password: config.password,
      dryRun: config.dryRun,
      timeoutMs: config.timeoutMs
    })
  const files = overrides.files ?? new NodeLocalFileGateway()

  return createIhcPurchaseMcpServer({
    serverVersion: readPackageVersion(),
    lookups: createLookupUseCases({ erp, defaults: config.defaults }),
    invoices: createInvoiceUseCases({ erp, defaults: config.defaults }),
    pdfs: createPdfUseCases({
      erp,
      files,
      defaultLanguage: config.defaultReportLanguage
    })
  })
}
