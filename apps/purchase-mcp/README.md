# IHC Purchase Invoice MCP Server (`ihc-purchase-mcp`)

Stateless [Model Context Protocol (MCP)](https://modelcontextprotocol.io) stdio server inside the `ihc-toy` monorepo connecting AI assistants (Antigravity, Claude Desktop, Claude Code, Cursor) to the ERP to look up suppliers and items, validate totals, create, update, or delete **Purchase Invoices**, and download official invoice and inventory receipt **PDFs** (`fr`, `ar`, `en`).

- **Zero credentials in `.env` or `mcp_config.json`:** ERP base URL, username, and password are stored in your OS secure keychain via `@ihc/keychain` (`@napi-rs/keyring`: Windows Credential Manager, macOS Keychain, or Linux Secret Service such as KDE Wallet or GNOME Keyring).

## 1. Install & Update (GitHub Releases)

Every stable per-app GitHub Release (`ihc-purchase-mcp@MAJOR.MINOR.PATCH`) attaches `ihc-purchase-mcp.tgz` and its `ihc-purchase-mcp.tgz.sha256` checksum.

Requires **Node.js `>= 22`** on Linux, macOS, or Windows. Install or update to a specific release tag:

```bash
npm install -g https://github.com/drLacheheb/ihc-toy/releases/download/ihc-purchase-mcp@0.1.0/ihc-purchase-mcp.tgz
```

## 2. Store ERP Credentials Once in Your OS Keychain

Works identically on Linux, macOS, and Windows (prompts for base URL, username, and hidden password):

```bash
ihc-purchase-mcp --set-credentials
```

To inspect or remove stored credentials later:

```bash
ihc-purchase-mcp --status
ihc-purchase-mcp --delete-credentials
ihc-purchase-mcp --help
```

You can optionally manage multiple profiles using `ERP_KEYCHAIN_ACCOUNT` (default `default`) and `ERP_KEYCHAIN_SERVICE` (default `ihc-erp`).

## 3. MCP Client Configuration (Zero Secrets)

Add `ihc-purchase` to your AI client's MCP config (`~/.gemini/config/mcp_config.json` on Linux/macOS, `%USERPROFILE%\.gemini\config\mcp_config.json` on Windows, `claude_desktop_config.json`, or `.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "ihc-purchase": {
      "command": "ihc-purchase-mcp",
      "env": {
        "ERP_DRY_RUN": "true"
      }
    }
  }
}
```

> **Start with `ERP_DRY_RUN="true"`**: live lookups, PDF downloads, and `ihc_preview_purchase_invoice` run normally while create, update, and delete tools verify payloads without modifying live ERP. Switch to `"false"` once verified.

## Local Offline Pack & Dev Link

Pack `release/ihc-purchase-mcp.tgz` and `.sha256` locally from the monorepo root:

```bash
pnpm release:pack
npm install -g ./release/ihc-purchase-mcp.tgz
```

Or link your local dev bundle directly onto `$PATH`:

```bash
pnpm --filter ihc-purchase-mcp build
ln -sf "$(pwd)/apps/purchase-mcp/dist/index.js" ~/.local/bin/ihc-purchase-mcp
```

### Interactive Debugging with MCP Inspector

```bash
ERP_DRY_RUN=true npx @modelcontextprotocol/inspector ihc-purchase-mcp
```

## Cutting a Release

`.github/workflows/publish-mcp.yml` runs on every published stable per-app GitHub Release (`<package-name>@MAJOR.MINOR.PATCH`). It verifies `pnpm check`, stamps the release version onto the matching app, packs `<app>.tgz` and `<app>.tgz.sha256`, and attaches them to the release using `GITHUB_TOKEN`:

```bash
git tag ihc-purchase-mcp@0.2.0
git push origin main ihc-purchase-mcp@0.2.0
gh release create ihc-purchase-mcp@0.2.0 --title ihc-purchase-mcp@0.2.0 --notes "Release summary"
```

## MCP Surface

### Tools (12 namespaced `ihc_*` tools with `outputSchema` & `structuredContent`)

- **Live Lookups (Read-Only):** `ihc_check_connection`, `ihc_search_suppliers` (substring + Arabic `أ/ا`, `ة/ه`, `ى/ي` variants), `ihc_search_items` (substring + Arabic variants), `ihc_lookup_reference_data`, `ihc_inspect_invoices` (paginated summaries and line details with `itemId`, `itemCode`, `unitId`, `lineId`)
- **Validation & Guarded Accounting Mutations:** `ihc_preview_purchase_invoice` and `ihc_preview_purchase_invoices_batch` (`readOnlyHint: true`, auto-hydrates defaults, runs parallel price checks, detects intra-batch duplicates, issues `previewToken`s), `ihc_create_purchase_invoice` and `ihc_create_purchase_invoices_batch` (strictly sequential server-side submission with atomic pre-flight checks, `previewToken` + `confirm=true`, accounting-only), `ihc_update_purchase_invoice`, `ihc_delete_purchase_invoice` (`destructiveHint: true`)
- **PDF Downloads (`ar` default / `fr` / `en`):** `ihc_download_invoice_pdf` (pass `invoiceId` for one PDF or `invoiceIds` for a single natively merged multi-page PDF from ERP, zero external PDF tools needed)

### Resource

- `ihc://defaults`: Active ERP base URL, dry-run flag, and default reference IDs (zero credentials).

### Prompt

- `add_purchase_invoice`: Guided workflow to resolve live ERP supplier and item IDs, preview exact totals and warnings, create a Purchase Invoice only after explicit confirmation, and optionally download its PDFs.
