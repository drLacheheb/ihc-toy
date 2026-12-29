# `powershell-ssh-mcp`

AST-guarded PowerShell over SSH MCP server backed by `@ihc/powershell-core`, `@ihc/ssh-core` (`ssh2`), and `@ihc/keychain` (`@napi-rs/keyring`, wrapping Rust `keyring-rs`).

- **Zero config files or secrets in `mcp_config.json`:** SSH host profiles and passwords are stored in your OS secure keychain (Windows Credential Manager, macOS Keychain, or Linux Secret Service such as KDE Wallet or GNOME Keyring).
- **Read-only and write separation:** `pwsh_run_readonly` validates scripts locally with `tree-sitter-pwsh` before SSH connects; `pwsh_run_write` checks syntax locally, carries `destructiveHint: true`, and requires `confirm: true`.

## 1. Install (GitHub Releases)

Requires **Node.js `>= 22`** on Linux, macOS, or Windows:

```bash
npm install -g https://github.com/drLacheheb/ihc-toy/releases/download/powershell-ssh-mcp@0.1.3/powershell-ssh-mcp.tgz
```

## 2. Add a Host Once in Your OS Keychain

Works identically on Linux, macOS, and Windows (prompts for alias, host, port, username, optional description, and hidden password):

```bash
powershell-ssh-mcp --add-host
```

Manage stored hosts and passwords anytime:

```bash
powershell-ssh-mcp --list-hosts
powershell-ssh-mcp --edit-host <alias>
powershell-ssh-mcp --set-password <alias>
powershell-ssh-mcp --remove-host <alias>
```

## 3. MCP Client Configuration (Zero Env Vars or Secrets)

```json
{
  "mcpServers": {
    "powershell-ssh": {
      "command": "powershell-ssh-mcp"
    }
  }
}
```

> Optional automation override: if `SSH_HOSTS_FILE` or `SSH_HOSTS_JSON` is set in `env`, it overrides the keychain host list while passwords are still read from the OS keychain.

## Tools

| Tool                | Mode      | Description                                                                             |
| :------------------ | :-------- | :-------------------------------------------------------------------------------------- |
| `pwsh_list_hosts`   | Read-only | Lists configured Windows SSH hosts and checks OS keychain readiness.                    |
| `pwsh_run_readonly` | Read-only | Validates a PowerShell script locally as read-only via `tree-sitter-pwsh` and executes. |
| `pwsh_run_write`    | Write     | Validates PowerShell syntax locally and executes state-changing scripts when confirmed. |

## Local Build & Release

```bash
pnpm --filter powershell-ssh-mcp build
```

Publish a new independent release of `powershell-ssh-mcp`:

```bash
git tag powershell-ssh-mcp@0.1.3
git push origin main powershell-ssh-mcp@0.1.3
gh release create powershell-ssh-mcp@0.1.3 --title powershell-ssh-mcp@0.1.3 --notes "Release summary"
```
