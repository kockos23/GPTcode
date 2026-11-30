import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const week = 7 * 24 * 60 * 60 * 1000
const domains = ['NORA', 'SARA', 'VERA', 'SHARED']

function workflowDomain(name) {
  const prefix = /^(?:ARCHIVED\s+—\s+)?(NORA|SARA|VERA)\b/.exec(name)?.[1]
  return prefix ?? 'SHARED'
}

function executionTime(entry) {
  return typeof entry?.startedAt === 'string' ? Date.parse(entry.startedAt) : NaN
}

export function auditIntegrations(inventory, { summaryOnly = false } = {}) {
  const timestamp = Date.parse(inventory?.capturedAt)
  if (!Number.isFinite(timestamp) || !Array.isArray(inventory?.workflows) || inventory.workflows.length === 0) {
    throw new Error('Expected integration-status.json with capturedAt and workflow metadata')
  }

  const counters = Object.fromEntries(domains.map(domain => [domain, {
    active: 0, inactive: 0, versionDrift: 0, recentErrorsWithoutNewerSavedSuccess: 0,
    activeWithoutSavedSuccess: 0, activeWithoutVersionEvidence: 0,
  }]))
  const findings = []
  const identities = new Set()
  for (const workflow of inventory.workflows) {
    if (typeof workflow?.name !== 'string' || !workflow.name.trim() || typeof workflow.active !== 'boolean' ||
        typeof workflow.id !== 'string' || !workflow.id || identities.has(workflow.id)) {
      throw new Error('Invalid or duplicate workflow entry in integration-status.json')
    }
    identities.add(workflow.id)
    const domain = workflowDomain(workflow.name)
    const totals = counters[domain]
    if (!workflow.active) {
      totals.inactive++
      continue
    }

    totals.active++
    const success = executionTime(workflow.lastSavedSuccess)
    const error = executionTime(workflow.lastSavedError)
    if (!Number.isFinite(success)) totals.activeWithoutSavedSuccess++
    if (workflow.versionMatches == null) totals.activeWithoutVersionEvidence++
    const record = (kind, details = {}) => {
      totals[kind]++
      if (!summaryOnly) findings.push({ domain, workflow: workflow.name, kind, ...details })
    }
    if (workflow.versionMatches === false) record('versionDrift')
    if (error >= timestamp - week && error <= timestamp && !(success > error && success <= timestamp)) {
      record('recentErrorsWithoutNewerSavedSuccess', { lastSavedErrorAt: new Date(error).toISOString() })
    }
  }
  const report = { schemaVersion: 1, capturedAt: new Date(timestamp).toISOString(), domains: counters }
  return summaryOnly ? report : { ...report, findings }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , input, option, ...extra] = process.argv
  try {
    if (!input || extra.length || (option && option !== '--summary')) {
      throw new Error('Usage: node audit.mjs <integration-status.json> [--summary]')
    }
    const inventory = JSON.parse(await readFile(input, 'utf8'))
    console.log(JSON.stringify(auditIntegrations(inventory, { summaryOnly: option === '--summary' }), null, 2))
  } catch (error) {
    console.error(error instanceof SyntaxError ? 'Invalid JSON in integration-status.json' : error.message)
    process.exitCode = 1
  }
}
