import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const week = 7 * 24 * 60 * 60 * 1000
const domains = ['NORA', 'SARA', 'VERA', 'SHARED']
const counterKeys = [
  'active', 'inactive', 'versionDrift', 'recentErrorsWithoutNewerSavedSuccess',
  'activeWithoutSavedSuccess', 'activeWithoutVersionEvidence',
]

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

export function normalizeOperationsSummary(summary) {
  const timestamp = Date.parse(summary?.capturedAt)
  if (summary?.schemaVersion !== 1 || !Number.isFinite(timestamp) || !domains.every(domain =>
    counterKeys.every(key => {
      const value = summary.domains?.[domain]?.[key]
      return Number.isSafeInteger(value) && value >= 0
    }))) {
    throw new Error('Expected a valid aggregate operations summary with schemaVersion 1')
  }
  return {
    schemaVersion: 1,
    capturedAt: new Date(timestamp).toISOString(),
    domains: Object.fromEntries(domains.map(domain => [domain,
      Object.fromEntries(counterKeys.map(key => [key, summary.domains[domain][key]])),
    ])),
  }
}

export function formatOperationsBriefing(input) {
  const summary = normalizeOperationsSummary(input)
  const exportTime = new Intl.DateTimeFormat('sk-SK', {
    timeZone: 'Europe/Bratislava', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short',
  }).format(new Date(summary.capturedAt))
  const rows = domains.map(domain => {
    const counters = summary.domains[domain]
    const label = domain === 'SHARED' ? 'Ostatné' : domain
    return `| ${label} | ${counterKeys.map(key => counters[key]).join(' | ')} |`
  })
  return [
    '# Prevádzkový prehľad Chief of Staff', '',
    `Export n8n z ${exportTime} (${summary.capturedAt}).`, '',
    '| Oblasť | Aktívne | Neaktívne | Rozdiel verzií | Nedávna chyba bez novšieho uloženého úspechu | Aktívne bez uloženého úspechu | Aktívne bez dôkazu o verzii |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...rows, '',
    'Stĺpec s nedávnou chybou počíta aktívne workflowy s uloženou chybou za posledných sedem dní. Chýbajúci uložený úspech môže súvisieť s nastavením uchovávania behov. Aktuálny stav je bez ďalšej kontroly neoverený.', '',
    '## Kontroly v režime čítania', '',
    '- **NORA.** Porovnaj čas posledného snapshotu s plánom a skontroluj najnovší stav behov snapshotu a health monitora.',
    '- **SARA.** Porovnaj posledné úspechy a chyby pri príjme dokladov, synchronizácii registra a importe bankových výpisov. Over, či je zapnuté ukladanie úspechov.',
    '- **VERA.** Skontroluj, či posledný úspešný príjem a digest zodpovedajú plánovaným termínom.',
  ].join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , input, option, ...extra] = process.argv
  try {
    if (!input || extra.length || (option && !['--summary', '--briefing'].includes(option))) {
      throw new Error('Usage: node audit.mjs <integration-status.json> [--summary | --briefing]; --briefing also accepts an aggregate summary')
    }
    const inventory = JSON.parse(await readFile(input, 'utf8'))
    if (option === '--briefing') {
      const summary = Array.isArray(inventory?.workflows) ? auditIntegrations(inventory, { summaryOnly: true }) : inventory
      console.log(formatOperationsBriefing(summary))
    } else {
      console.log(JSON.stringify(auditIntegrations(inventory, { summaryOnly: option === '--summary' }), null, 2))
    }
  } catch (error) {
    console.error(error instanceof SyntaxError ? 'Invalid JSON in integration-status.json' : error.message)
    process.exitCode = 1
  }
}
