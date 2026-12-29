# `bash-ssh-mcp`

AST-guarded Bash over SSH MCP server backed by `@ihc/bash-core`, `@ihc/ssh-core` (`ssh2`), and `@ihc/keychain` (`@napi-rs/keyring`, wrapping Rust `keyring-rs`).

- **Zero config files or secrets in `mcp_config.json`:** SSH host profiles and passwords are stored in your OS secure keychain (Windows Credential Manager, macOS Keychain, or Linux Secret Service such as KDE Wallet or GNOME Keyring).
- **Read-only, confirmed write, and optional `sudo`:** `bash_run_readonly` validates scripts locally with `tree-sitter-bash` before SSH connects; `bash_run_write` checks syntax locally, carries `destructiveHint: true`, and requires `confirm: true`. Both support optional `sudo: true` (feeding the stored keychain password strictly over stdin to `sudo -S`).

## 1. Install (GitHub Releases)

Requires **Node.js `>= 22`** on Linux, macOS, or Windows:

```bash
npm install -g https://github.com/drLacheheb/ihc-toy/releases/download/bash-ssh-mcp@0.1.0/bash-ssh-mcp.tgz
```

## 2. Add a Linux Host Once in Your OS Keychain

Works identically on Linux, macOS, and Windows (prompts for alias, host, port, username, optional description, and hidden password):

```bash
bash-ssh-mcp --add-host
```

Manage stored hosts and passwords anytime:

```bash
bash-ssh-mcp --list-hosts
bash-ssh-mcp --edit-host <alias>
bash-ssh-mcp --set-password <alias>
bash-ssh-mcp --remove-host <alias>
```

## 3. MCP Client Configuration (Zero Env Vars or Secrets)

```json
{
  "mcpServers": {
    "bash-ssh": {
      "command": "bash-ssh-mcp"
    }
  }
}
```

> Optional automation override: if `SSH_HOSTS_FILE` or `SSH_HOSTS_JSON` is set in `env`, it overrides the keychain host list while passwords are still read from the OS keychain.

## Tools

| Tool                | Mode      | Description                                                                       |
| :------------------ | :-------- | :-------------------------------------------------------------------------------- |
| `bash_list_hosts`   | Read-only | Lists configured Linux SSH hosts and checks OS keychain readiness.                |
| `bash_run_readonly` | Read-only | Validates a Bash script locally as read-only via `tree-sitter-bash` and executes. |
| `bash_run_write`    | Write     | Validates Bash syntax locally and executes state-changing scripts when confirmed. |

## Local Build & Release

```bash
pnpm --filter bash-ssh-mcp build
```

Publish a new independent release of `bash-ssh-mcp`:

```bash
git tag bash-ssh-mcp@0.1.0
git push origin main bash-ssh-mcp@0.1.0
gh release create bash-ssh-mcp@0.1.0 --title bash-ssh-mcp@0.1.0 --notes "Release summary"
```
