# Chief of Staff HQ / SARA WOF Finance

Macaly project with a TanStack/React frontend and Convex backend. Macaly remains the product workspace and UI. The target production integration architecture uses n8n with native Google OAuth nodes for routine Gmail, Drive, Sheets, and Calendar operations; Composio is reserved for exceptional capabilities without a suitable direct connector.

Legacy Macaly/Composio helpers remain disabled for compatibility, while the finance dashboard read/write path is prepared for direct n8n + Google + Convex operation. Keep the legacy finance email cron disabled until the n8n cutover gates in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) pass.

## AI agent onboarding

Claude Code, Cursor, Codex, and other coding agents must start with [`AGENTS.md`](AGENTS.md). It contains the canonical architecture, security, live-system safety, workflow, and validation rules. [`CLAUDE.md`](CLAUDE.md) and [`.cursor/rules/project.mdc`](.cursor/rules/project.mdc) load the same policy for their respective tools; do not maintain competing copies of project rules in those adapters.

Cross-agent tasks use the audited handoff contract in [`docs/AGENT_COLLABORATION.md`](docs/AGENT_COLLABORATION.md). GitHub remains the source of code; the Convex Agent Handoff Bus carries bounded task state, results and artifact links.

The standalone Grok Bot participates as `GROK_BOT` through the restricted remote MCP handoff connector. Grok selected as a model inside Cursor may separately identify as `CURSOR_GROK`.

## Local validation

```bash
npm ci
npm test
npx tsc --noEmit
npm run build
```

Run the complete required gate with `npm run verify`. While Macaly remains the live frontend workspace, follow [`docs/DEVELOPMENT_WORKFLOW.md`](docs/DEVELOPMENT_WORKFLOW.md) so Macaly and GitHub do not drift and no `.env.local` file enters the repository.

The production build does not prove that live Gmail, Drive, Sheets, Convex authentication, or scheduled jobs work. Validate those integrations in the Macaly pilot environment using `docs/OPERATIONS.md`.

## Runtime configuration

Macaly/Convex already manage the secret values used by the project. Never commit their values. The code expects these variable names:

- `VITE_CONVEX_URL`
- `CONVEX_SITE_URL`
- `OWNER_EMAIL`
- `MACALY_BASE_URL`
- `MACALY_API_TOKEN`
- `MACALY_CHAT_ID`
- `MACALY_BYPASS_HEADER` (optional)
- `OTP_ENDPOINT`, `CHAT_ID`, `APP_NAME`, `SECRET_KEY`
- `WOF_FINANCE_GMAIL_QUERY` (optional; defaults to the `WOF_FINANCE_INTAKE` Gmail label)
- `WOF_FINANCE_EMAIL_CRON_ENABLED` (keep `false`; the target scheduler lives in n8n)

## Finance routing rules

- Invoices are filed by the delivery/tax-point date read from the document. If it is absent, the explicit invoice issue date determines the month and the delivery date stays empty.
- The email receipt date, file name, and subject never determine the accounting month.
- Bank and Stripe reports use the end of their explicit report period.
- Documents without trustworthy text or dates remain in the review queue and are not silently filed.
- Bank matches are proposals only. A payable is marked paid only after user confirmation.

## VERA · Idea Vault

Osobná kurátorka nápadov (Telegram bot → n8n → Convex `/ideas/*` → sekcia **VERA** v dashboarde). Convex potrebuje `IDEA_VAULT_INGEST_TOKEN_SHA256`. Detail a postup: [`docs/IDEA_VAULT.md`](docs/IDEA_VAULT.md).

**Pozor:** do produkčného Convexu nasadzujte iba kód, ktorý obsahuje `convex/ideaVault.ts` a jeho routy v `convex/http.ts`. Inak VERA prestane ukladať nápady.
