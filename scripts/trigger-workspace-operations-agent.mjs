import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { auditIntegrations } from '../.agents/skills/chief-of-staff-operations/audit.mjs'

export function buildOperationsTrigger(inventory) {
  const summary = auditIntegrations(inventory, { summaryOnly: true })
  const evidence = JSON.stringify(summary)
  const idempotencyKey = 'chief-of-staff-ops-v1-' + createHash('sha256').update(evidence).digest('hex')
  const input = [
    'Prepare a short operations briefing in Slovak for NORA, SARA and VERA using only these aggregate counts.',
    'Use the export timestamp. A saved error is historical evidence, and missing success may mean retention is off.',
    'Suggest a read-only next check for each affected assistant. Do not make changes or use connected apps.',
    evidence,
  ].join('\n')
  return { idempotencyKey, body: { input } }
}

export async function triggerOperationsAgent(inventory, { triggerId, accessToken, request = fetch }) {
  if (typeof triggerId !== 'string' || !/^agtch_[A-Za-z0-9_-]+$/.test(triggerId) ||
      typeof accessToken !== 'string' || !/^[!-~]+$/.test(accessToken)) {
    throw new Error('Set WORKSPACE_AGENT_TRIGGER_ID and WORKSPACE_AGENT_ACCESS_TOKEN')
  }
  const { idempotencyKey, body } = buildOperationsTrigger(inventory)
  const response = await request(`https://api.chatgpt.com/v1/workspace_agents/${triggerId}/trigger`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  if (response.status !== 202) throw new Error(`Workspace Agent rejected the trigger (HTTP ${response.status})`)
  const receipt = await response.json()
  const url = new URL(receipt.conversation_url)
  if (url.origin !== 'https://chatgpt.com' || url.username || url.password || !/^\/c\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) {
    throw new Error('Workspace Agent accepted the trigger but sent an unexpected conversation URL')
  }
  return { status: 'accepted', conversationUrl: url.origin + url.pathname, idempotencyKey }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , file, mode, ...extra] = process.argv
  try {
    if (!file || extra.length || (mode && mode !== '--send')) {
      throw new Error('Usage: node scripts/trigger-workspace-operations-agent.mjs <integration-status.json> [--send]')
    }
    const inventory = JSON.parse(await readFile(file, 'utf8'))
    const result = mode === '--send'
      ? await triggerOperationsAgent(inventory, {
          triggerId: process.env.WORKSPACE_AGENT_TRIGGER_ID,
          accessToken: process.env.WORKSPACE_AGENT_ACCESS_TOKEN,
        })
      : { status: 'preview', ...buildOperationsTrigger(inventory) }
    console.log(JSON.stringify(result, null, 2))
  } catch (error) {
    console.error(error instanceof SyntaxError ? 'Invalid JSON in inventory or Workspace Agent response' : error.message)
    process.exitCode = 1
  }
}
