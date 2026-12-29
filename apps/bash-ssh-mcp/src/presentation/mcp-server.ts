import { DESTRUCTIVE_ANNOTATIONS, executeTool, READ_ONLY_ANNOTATIONS } from '@ihc/mcp-kit'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import type { BashSshUseCases } from '../application/use-cases'

export interface BashSshMcpDependencies {
  readonly serverVersion?: string | undefined
  readonly useCases: BashSshUseCases
}

const SERVER_INSTRUCTIONS = [
  'Bash over SSH MCP server using OS keychain credentials (no .env or config passwords).',
  '1. Call bash_list_hosts to inspect allowed Linux host aliases and keychain readiness.',
  '2. Prefer bash_run_readonly for diagnostics. Scripts are parsed locally with tree-sitter-bash and restricted to read-only inspection commands. Pass sudo=true instead of writing sudo inside the script.',
  '3. Use bash_run_write only for explicit state-changing tasks after confirming intent with the user (requires confirm=true).'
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
    .describe('Allowlisted host alias (call bash_list_hosts to see configured aliases).'),
  script: z.string().min(1).max(8_000).describe('Bash script to execute on the target host.'),
  sudo: z
    .boolean()
    .optional()
    .describe('Run via sudo -S using the stored OS keychain password over stdin (default false).'),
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
    .describe('Must be true to execute a state-changing Bash script on the target host.')
}

const RunBashOutputSchema = {
  host: z.string(),
  mode: z.enum(['read', 'write']),
  sudo: z.boolean(),
  exitCode: z.number(),
  stdout: z.string(),
  stderr: z.string(),
  durationMs: z.number(),
  truncated: z.boolean()
}

function registerRunTools(server: McpServer, useCases: BashSshUseCases): void {
  server.registerTool(
    'bash_run_readonly',
    {
      title: 'Run Read-Only Bash (AST-Guarded)',
      description:
        'Validate a Bash script locally with tree-sitter-bash as strictly read-only, then execute it over SSH.',
      inputSchema: BaseRunInputSchema,
      outputSchema: RunBashOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS
    },
    executeTool((args) => useCases.runReadOnly(args))
  )

  server.registerTool(
    'bash_run_write',
    {
      title: 'Run Write Bash (Confirmed)',
      description:
        'Validate Bash syntax locally with tree-sitter-bash and execute a state-changing Bash script over SSH when confirm=true.',
      inputSchema: RunWriteInputSchema,
      outputSchema: RunBashOutputSchema,
      annotations: DESTRUCTIVE_ANNOTATIONS
    },
    executeTool((args) => useCases.runWrite(args))
  )
}

export function createBashSshMcpServer(deps: BashSshMcpDependencies): McpServer {
  const server = new McpServer(
    { name: 'bash-ssh', version: deps.serverVersion ?? '0.1.0' },
    { instructions: SERVER_INSTRUCTIONS }
  )

  server.registerTool(
    'bash_list_hosts',
    {
      title: 'List Configured Bash SSH Hosts',
      description:
        'List configured Linux SSH hosts and check whether each host has its password stored in the OS secure keychain.',
      inputSchema: {},
      outputSchema: ListHostsOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS
    },
    executeTool(() => deps.useCases.listHosts())
  )

  registerRunTools(server, deps.useCases)

  return server
}
