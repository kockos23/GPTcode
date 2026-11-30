---
name: chief-of-staff-operations
description: Review an exported Chief of Staff integration-status.json and produce a Slovak NORA, SARA and VERA operations briefing. Use for workflow health, recent failures and cutover tracking.
---

Run `node .agents/skills/chief-of-staff-operations/audit.mjs <integration-status.json> --briefing` from the project root, or run `audit.mjs` directly from this skill bundle. The command prints a Slovak Markdown briefing from an inventory or a schema-version-1 aggregate summary. If given a ZIP, extract only `integration-status.json` into a temporary directory. Use `--summary` for aggregate JSON. Both options omit workflow names from the source data.

Report the export timestamp, recent saved errors, and any active workflow version differences. Identify which source needs a read-only check. Treat the result as export evidence. An unset success timestamp can reflect execution retention, and a historical error alone does not establish a current outage.

Keep the assistant roles separate. NORA covers planning, inbox and calendar. SARA covers finance review and reconciliation. VERA covers idea capture and digests. Preserve approvals in the existing system. Keep workflow payloads, credentials, email content, financial records and idea originals out of the brief. Use this skill in read-only mode. Leave live changes and external delivery to an explicitly requested task.
