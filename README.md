# IHC Power-User Toys

Multi-app **pnpm workspace monorepo** of stateless [Model Context Protocol (MCP)](https://modelcontextprotocol.io) power-user tools built around **Clean Architecture**, **Clean Code**, **OS keychain credentials**, and **MCP Tool Design**.

## Workspace Layout

```text
ihc-toy/
├── apps/
│   ├── bash-ssh-mcp/         # AST-guarded Bash over SSH MCP (bash-ssh-mcp)
│   ├── powershell-ssh-mcp/   # AST-guarded PowerShell over SSH MCP (powershell-ssh-mcp)
│   └── purchase-mcp/         # Purchase Invoices MCP (ihc-purchase-mcp)
├── packages/
│   ├── bash-core/            # @ihc/bash-core: tree-sitter-bash WASM AST validator + SSH runner
│   ├── erp-core/             # @ihc/erp-core: dates, errors, nested forms, ErpHttpSession
│   ├── keychain/             # @ihc/keychain: cross-platform OS keychain (@napi-rs/keyring)
│   ├── mcp-kit/              # @ihc/mcp-kit: tool wrappers, annotations, version, esbuild helper
│   ├── powershell-core/      # @ihc/powershell-core: tree-sitter-pwsh WASM AST validator + SSH runner
│   └── ssh-core/             # @ihc/ssh-core: ssh2 transport, keychain host CLI, secret redactor
├── docs/                     # Engineering references (Clean Architecture, Clean Code, MCP, Testing, Git)
├── scripts/release/          # Multi-app GitHub Release + local .tgz pack automation
├── .github/workflows/        # CI verification + GitHub Release asset publisher
├── eslint.config.ts          # Enforces Clean Code + Clean Architecture boundaries across all apps/*
├── test-length.config.ts     # Enforces 40-line helper / 60-line test limits
├── pnpm-workspace.yaml
└── package.json
```

## Quick Start

```bash
pnpm install
pnpm check
```

See [apps/purchase-mcp/README.md](apps/purchase-mcp/README.md), [apps/powershell-ssh-mcp/README.md](apps/powershell-ssh-mcp/README.md), and [apps/bash-ssh-mcp/README.md](apps/bash-ssh-mcp/README.md) for OS keychain setup and zero-secret `mcp_config.json` examples.

## Workspace Commands

| Command                             | Purpose                                                                    |
| :---------------------------------- | :------------------------------------------------------------------------- |
| `pnpm format` / `pnpm format:check` | Format or verify Prettier style across the monorepo                        |
| `pnpm typecheck`                    | Run `tsc --noEmit` in every package/app + root ESLint (`--max-warnings=0`) |
| `pnpm lint`                         | Run ESLint with Clean Code and Clean Architecture boundary enforcement     |
| `pnpm test`                         | Run Vitest suites across all `packages/*` and `apps/*` + release tests     |
| `pnpm test:automation`              | Run `node:test` suites for `scripts/release/`                              |
| `pnpm test:coverage`                | Run Vitest suites with V8 code coverage reports                            |
| `pnpm build`                        | Build standalone `dist/index.js` bundles for every app                     |
| `pnpm release:pack`                 | Build and pack `release/<app>.tgz` + `.sha256` locally for every app       |
| `pnpm check`                        | Full verification gate (`format:check`, `typecheck`, `test`, `build`)      |

## Adding a New MCP App

1. Create `apps/<name>-mcp/` with `package.json` depending on the workspace packages you need (`@ihc/mcp-kit`, `@ihc/keychain`, `@ihc/erp-core`, `@ihc/ssh-core`, `@ihc/powershell-core`).
2. Keep `src/domain/`, `src/application/`, `src/presentation/`, `src/infrastructure/`, and `src/container.ts` aligned with the ESLint Clean Architecture rules.
3. Add a `build.ts` calling `buildMcpBundle` from `@ihc/mcp-kit/build` (mark `@napi-rs/keyring` external if used).
4. Root `pnpm check` automatically enforces strict TypeScript, Clean Architecture import boundaries, Clean Code complexity/length limits, Vitest tests, and bundling for your new app.
