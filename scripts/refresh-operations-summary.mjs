import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { auditIntegrations, formatOperationsBriefing } from '../.agents/skills/chief-of-staff-operations/audit.mjs'

export async function refreshOperationsSummary(inventory, { baseUrl, apiKey, request = fetch }) {
  const origin = typeof baseUrl === 'string' && URL.canParse(baseUrl) ? new URL(baseUrl) : null
  if (!origin || origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
    throw new Error('Set N8N_BASE_URL to an HTTPS origin')
  }
  if (typeof apiKey !== 'string' || !/^[!-~]+$/.test(apiKey)) throw new Error('Set N8N_API_KEY')

  const ids = Array.isArray(inventory?.workflows) ? inventory.workflows.map(workflow => workflow?.id) : []
  if (!ids.length || ids.some(id => typeof id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(id)) || new Set(ids).size !== ids.length) {
    throw new Error('Expected integration-status.json with unique workflow IDs')
  }

  async function get(url, label) {
    const response = await request(url, {
      method: 'GET', headers: { 'X-N8N-API-KEY': apiKey }, redirect: 'error', signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) throw new Error(`n8n ${label} read failed (HTTP ${response.status})`)
    return response.json()
  }

  async function lastSavedExecution(id, status) {
    const url = new URL('/api/v1/executions', origin)
    url.search = new URLSearchParams({ workflowId: id, status, limit: '1', includeData: 'false' })
    const response = await get(url, 'execution metadata')
    if (!Array.isArray(response?.data)) throw new Error('Unexpected n8n execution metadata response')
    if (!response.data.length) return undefined
    const { startedAt } = response.data[0] ?? {}
    if (typeof startedAt !== 'string' || !Number.isFinite(Date.parse(startedAt))) {
      throw new Error('Unexpected n8n execution timestamp')
    }
    return { startedAt }
  }

  async function readWorkflow(id) {
    const workflow = await get(new URL(`/api/v1/workflows/${id}`, origin), 'workflow')
    if (workflow?.id !== id || typeof workflow.name !== 'string' || !workflow.name.trim() || typeof workflow.active !== 'boolean') {
      throw new Error('Unexpected n8n workflow response')
    }
    const { name, active, versionId, activeVersionId } = workflow
    if (!active) return { id, name, active }
    const [lastSavedSuccess, lastSavedError] = await Promise.all([
      lastSavedExecution(id, 'success'), lastSavedExecution(id, 'error'),
    ])
    const versionMatches = versionId && activeVersionId ? versionId === activeVersionId : null
    return { id, name, active, versionMatches, lastSavedSuccess, lastSavedError }
  }

  const workflows = []
  for (let offset = 0; offset < ids.length; offset += 3) {
    workflows.push(...await Promise.all(ids.slice(offset, offset + 3).map(readWorkflow)))
  }
  return auditIntegrations({ capturedAt: new Date().toISOString(), workflows }, { summaryOnly: true })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , file, option, ...extra] = process.argv
  try {
    if (!file || extra.length || (option && option !== '--json')) {
      throw new Error('Usage: node scripts/refresh-operations-summary.mjs <integration-status.json> [--json]')
    }
    const inventory = JSON.parse(await readFile(file, 'utf8'))
    const report = await refreshOperationsSummary(inventory, {
      baseUrl: process.env.N8N_BASE_URL, apiKey: process.env.N8N_API_KEY,
    })
    console.log(option === '--json' ? JSON.stringify(report, null, 2) : formatOperationsBriefing(report))
  } catch (error) {
    console.error(error instanceof SyntaxError ? 'Invalid inventory or n8n response JSON' : error.message)
    process.exitCode = 1
  }
}
