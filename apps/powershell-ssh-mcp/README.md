# `powershell-ssh-mcp`

AST-guarded PowerShell over SSH MCP server backed by `@ihc/powershell-core`, `@ihc/ssh-core` (`ssh2`), and `@ihc/keychain` (`@napi-rs/keyring`, wrapping Rust `keyring-rs`).

- **Cross-platform OS keychain (zero `.env` or `mcp_config.json` passwords):** SSH passwords are read in memory at connection time from Windows Credential Manager, macOS Keychain, or Linux Secret Service (KDE Wallet or GNOME Keyring).
- **No hardcoded hosts:** configured hosts are loaded strictly from `SSH_HOSTS_FILE` or `SSH_HOSTS_JSON`.
- **Read-only and write separation:** `pwsh_run_readonly` validates scripts locally with `tree-sitter-pwsh` before SSH connects; `pwsh_run_write` checks syntax locally, carries `destructiveHint: true`, and requires `confirm: true`.

## 1. Define Your Local Hosts File (Outside Git)

Example `~/.config/ssh-mcp/hosts.json`:

```json
[
  {
    "alias": "app-01",
    "host": "192.0.2.10",
    "port": 22,
    "username": "ops",
    "os": "windows",
    "description": "Primary application server"
  }
]
```

## 2. Build

```bash
pnpm --filter powershell-ssh-mcp build
```

## 3. Store the SSH Password Once in Your OS Keychain

Works identically on Linux, macOS, and Windows (prompts without echoing):

```bash
SSH_HOSTS_FILE=~/.config/ssh-mcp/hosts.json node apps/powershell-ssh-mcp/dist/index.js --set-password app-01
```

To remove a stored password later:

```bash
SSH_HOSTS_FILE=~/.config/ssh-mcp/hosts.json node apps/powershell-ssh-mcp/dist/index.js --delete-password app-01
```

## 4. MCP Client Configuration (Zero Secrets)

```json
{
  "mcpServers": {
    "powershell-ssh": {
      "command": "node",
      "args": ["/path/to/ihc-toy/apps/powershell-ssh-mcp/dist/index.js"],
      "env": {
        "SSH_HOSTS_FILE": "/home/youruser/.config/ssh-mcp/hosts.json"
      }
    }
  }
}
```

## Tools

| Tool                | Mode      | Description                                                                             |
| :------------------ | :-------- | :-------------------------------------------------------------------------------------- |
| `pwsh_list_hosts`   | Read-only | Lists configured Windows SSH hosts and checks OS keychain readiness.                    |
| `pwsh_run_readonly` | Read-only | Validates a PowerShell script locally as read-only via `tree-sitter-pwsh` and executes. |
| `pwsh_run_write`    | Write     | Validates PowerShell syntax locally and executes state-changing scripts when confirmed. |

## Install & Release (GitHub Releases)

Install a specific per-app release tag:

```bash
npm install -g https://github.com/drLacheheb/ihc-toy/releases/download/powershell-ssh-mcp@0.1.0/powershell-ssh-mcp.tgz
```

Publish a new independent release of `powershell-ssh-mcp`:

```bash
git tag powershell-ssh-mcp@0.1.0
git push origin main powershell-ssh-mcp@0.1.0
gh release create powershell-ssh-mcp@0.1.0 --title "powershell-ssh-mcp@0.1.0" --generate-notes
```
