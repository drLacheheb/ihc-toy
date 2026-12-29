import { DESTRUCTIVE_ANNOTATIONS, executeTool, READ_ONLY_ANNOTATIONS } from '@ihc/mcp-kit'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import type { PowerShellSshUseCases } from '../application/use-cases'

export interface PowerShellSshMcpDependencies {
  readonly serverVersion?: string | undefined
  readonly useCases: PowerShellSshUseCases
}

const SERVER_INSTRUCTIONS = [
  'PowerShell over SSH MCP server using OS keychain credentials (no .env or config passwords).',
  '1. Call pwsh_list_hosts to inspect allowed host aliases and keychain readiness.',
  '2. Prefer pwsh_run_readonly for diagnostics. Scripts are parsed locally with tree-sitter-pwsh and restricted to canonical read-only PowerShell cmdlets and allowed read-only native tools.',
  '3. Use pwsh_run_write only for explicit state-changing tasks after confirming intent with the user (requires confirm=true).'
].join('\n')

const ListHostsOutputSchema = {
  hosts: z.array(
    z.object({
      alias: z.string(),
      host: z.string(),
      port: z.number(),
      username: z.string(),
      keychainReady: z.boolean(),
      storeHint: z.string().optional(),
      description: z.string().optional()
    })
  )
}

const BaseRunInputSchema = {
  host: z
    .string()
    .min(1)
    .describe('Allowlisted host alias (call pwsh_list_hosts to see configured aliases).'),
  script: z.string().min(1).max(8_000).describe('PowerShell script to execute on the target host.'),
  timeoutSeconds: z
    .number()
    .int()
    .min(5)
    .max(90)
    .optional()
    .describe('Execution timeout in seconds (default 30, range 5 to 90).')
}

const RunWriteInputSchema = {
  ...BaseRunInputSchema,
  confirm: z
    .boolean()
    .describe('Must be true to execute a state-changing PowerShell script on the target host.')
}

const RunPowerShellOutputSchema = {
  host: z.string(),
  mode: z.enum(['read', 'write']),
  exitCode: z.number(),
  stdout: z.string(),
  stderr: z.string(),
  durationMs: z.number(),
  truncated: z.boolean()
}

function registerRunTools(server: McpServer, useCases: PowerShellSshUseCases): void {
  server.registerTool(
    'pwsh_run_readonly',
    {
      title: 'Run Read-Only PowerShell (AST-Guarded)',
      description:
        'Validate a PowerShell script locally with tree-sitter-pwsh as strictly read-only, then execute it over SSH.',
      inputSchema: BaseRunInputSchema,
      outputSchema: RunPowerShellOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS
    },
    executeTool((args) => useCases.runReadOnly(args))
  )

  server.registerTool(
    'pwsh_run_write',
    {
      title: 'Run Write PowerShell (Confirmed)',
      description:
        'Validate PowerShell syntax locally with tree-sitter-pwsh and execute a state-changing PowerShell script over SSH when confirm=true.',
      inputSchema: RunWriteInputSchema,
      outputSchema: RunPowerShellOutputSchema,
      annotations: DESTRUCTIVE_ANNOTATIONS
    },
    executeTool((args) => useCases.runWrite(args))
  )
}

export function createPowerShellSshMcpServer(deps: PowerShellSshMcpDependencies): McpServer {
  const server = new McpServer(
    { name: 'powershell-ssh', version: deps.serverVersion ?? '0.1.0' },
    { instructions: SERVER_INSTRUCTIONS }
  )

  server.registerTool(
    'pwsh_list_hosts',
    {
      title: 'List Configured PowerShell SSH Hosts',
      description:
        'List configured Windows SSH hosts and check whether each host has its password stored in the OS secure keychain.',
      inputSchema: {},
      outputSchema: ListHostsOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS
    },
    executeTool(() => deps.useCases.listHosts())
  )

  registerRunTools(server, deps.useCases)

  return server
}
