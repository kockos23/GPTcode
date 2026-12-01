import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { auditIntegrations, normalizeOperationsSummary } from '../.agents/skills/chief-of-staff-operations/audit.mjs'

const runsBeta = 'workspace_agent_runs=v1'
const runIdPattern = /^apirun_[A-Za-z0-9_-]+$/
const runStates = ['queued', 'in_progress', 'suspended', 'completed', 'failed']

export function buildOperationsTrigger(inputData) {
  const summary = Array.isArray(inputData?.workflows)
    ? auditIntegrations(inputData, { summaryOnly: true })
    : normalizeOperationsSummary(inputData)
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

function agentEndpoint(triggerId, accessToken) {
  if (typeof triggerId !== 'string' || !/^agtch_[A-Za-z0-9_-]+$/.test(triggerId) ||
      typeof accessToken !== 'string' || !/^[!-~]+$/.test(accessToken)) {
    throw new Error('Set WORKSPACE_AGENT_TRIGGER_ID and WORKSPACE_AGENT_ACCESS_TOKEN')
  }
  return `https://api.chatgpt.com/v1/workspace_agents/${triggerId}`
}

export async function triggerOperationsAgent(inventory, { triggerId, accessToken, request = fetch }) {
  const endpoint = agentEndpoint(triggerId, accessToken)
  const { idempotencyKey, body } = buildOperationsTrigger(inventory)
  const response = await request(`${endpoint}/trigger`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
      'OpenAI-Beta': runsBeta,
    },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  if (response.status !== 202) {
    const requestId = response.headers.get('x-request-id')
    const reference = requestId && /^[A-Za-z0-9_-]{6,120}$/.test(requestId) ? ` [request ID ${requestId}]` : ''
    let detail = ''
    if (response.status === 409) {
      const problem = await response.json().catch(() => null)
      const code = problem?.error?.code
      if (code === 'insufficient_workspace_credits') {
        detail = ' [code insufficient_workspace_credits] Ask a workspace admin to review credits and spending settings.'
      } else {
        detail = code === 'invalid_request_error' ? ' [code invalid_request_error]' : ''
        detail += ' Check the agent activity before retrying.'
      }
    }
    throw new Error(`Workspace Agent rejected the trigger (HTTP ${response.status})${reference}${detail}`)
  }
  const receipt = await response.json()
  let conversationUrl = null
  if (receipt.conversation_url !== null) {
    const address = receipt.conversation_url
    const url = typeof address === 'string' && URL.canParse(address) ? new URL(address) : null
    if (!url || url.origin !== 'https://chatgpt.com' || url.username || url.password || !/^\/c\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) {
      throw new Error('Workspace Agent accepted the trigger but sent an unexpected conversation URL')
    }
    conversationUrl = url.origin + url.pathname
  }
  const result = { status: 'accepted', conversationUrl, idempotencyKey }
  if (typeof receipt.agent_trigger_run_id === 'string' && runIdPattern.test(receipt.agent_trigger_run_id)) {
    result.runId = receipt.agent_trigger_run_id
  }
  return result
}

export async function getOperationsRunStatus(runId, { triggerId, accessToken, request = fetch }) {
  const endpoint = agentEndpoint(triggerId, accessToken)
  if (typeof runId !== 'string' || !runIdPattern.test(runId)) {
    throw new Error('Expected a Workspace Agent run ID starting with apirun_')
  }
  const response = await request(`${endpoint}/runs/${runId}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}`, 'OpenAI-Beta': runsBeta },
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  if (response.status !== 200) throw new Error(`Workspace Agent run status unavailable (HTTP ${response.status})`)
  const run = await response.json()
  if (run?.id !== runId || run.api_trigger_id !== triggerId || !runStates.includes(run.status)) {
    throw new Error('Workspace Agent returned an unexpected run status')
  }
  const result = { runId, status: run.status }
  const code = run.error?.code
  if (run.status === 'failed' && typeof code === 'string' && /^[a-z0-9_]{1,80}$/i.test(code)) {
    result.errorCode = code
  }
  return result
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , target, mode, ...extra] = process.argv
  try {
    const options = {
      triggerId: process.env.WORKSPACE_AGENT_TRIGGER_ID,
      accessToken: process.env.WORKSPACE_AGENT_ACCESS_TOKEN,
    }
    let result
    if (target === '--status' && mode && !extra.length) {
      result = await getOperationsRunStatus(mode, options)
    } else if (target && !target.startsWith('--') && !extra.length && (!mode || mode === '--send')) {
      const inventory = JSON.parse(await readFile(target, 'utf8'))
      result = mode === '--send'
        ? await triggerOperationsAgent(inventory, options)
        : { status: 'preview', ...buildOperationsTrigger(inventory) }
    } else {
      throw new Error('Usage: node scripts/trigger-workspace-operations-agent.mjs <integration-status.json> [--send] | --status <apirun_id>')
    }
    console.log(JSON.stringify(result, null, 2))
  } catch (error) {
    console.error(error instanceof SyntaxError ? 'Invalid JSON in inventory or Workspace Agent response' : error.message)
    process.exitCode = 1
  }
}
