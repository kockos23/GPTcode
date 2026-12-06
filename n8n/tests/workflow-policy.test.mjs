import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { isEventInstant } from '../../scripts/nora-photo-date-validation.mjs'
import { selectRpmPlan } from '../../scripts/upgrade-rpm-selection.mjs'
import { renderRpmCard } from '../../scripts/rpm-card-renderer.mjs'
import { buildCalendarEvent } from '../../scripts/calendar-command-payload.mjs'

test('approved calendar event has a stable provider ID and rejects ambiguous Bratislava times', () => {
  const event = (start,end) => buildCalendarEvent({commandId:'CMD123456',contextId:JSON.stringify({title:'Review',start,end})})
  const winter = event('2026-12-01T09:00','2026-12-01T10:00')
  const summer = event('2026-07-01T09:00','2026-07-01T10:00')
  assert.equal(winter.id,summer.id)
  assert.match(winter.id,/^[0-9a-v]{5,1024}$/)
  assert.equal(winter.start.dateTime,'2026-12-01T08:00:00.000Z')
  assert.equal(summer.start.dateTime,'2026-07-01T07:00:00.000Z')
  assert.throws(()=>event('2026-10-25T02:30','2026-10-25T04:00'))
  assert.throws(()=>event('2026-03-29T02:30','2026-03-29T04:00'))
})

test('NORA photo requires a real calendar date and an explicit offset', () => {
  assert.equal(isEventInstant('2028-02-29T10:00+01:00'), true)
  for (const invalid of ['2026-02-29T10:00+01:00', '2026-04-31T10:00Z', '2026-11-29T24:00Z', '2026-11-29T10:00', null]) {
    assert.equal(isEventInstant(invalid), false, String(invalid))
  }
})

test('RPM skips completed tasks, chooses one outcome and detects real overlaps', () => {
  const day = '2026-11-29'
  const first = { title:'Planning', start:day+'T09:00Z', end:day+'T10:00Z' }
  const calendar = [first, {...first, calendarId:'duplicate'}, {title:'Review',start:day+'T09:30Z',end:day+'T10:30Z'},
    {title:'Next',start:day+'T10:30Z',end:day+'T11:00Z'}]
  const snapshot = {
    calendar,
    tasks:[{title:'Completed',deadline:day,status:'HOTOVO'}, {title:'Due today',deadline:'29. 11. 2026',status:'NOVÉ'}],
    commands:[{command:'Confirm draft',status:'WAITING_APPROVAL'}],
  }
  const plan = () => selectRpmPlan(snapshot,day,d=>d.toISOString().slice(0,10),d=>d.toISOString().slice(11,16))
  assert.equal(plan().outcome[0], 'Due today')
  assert.equal(plan().events.length, 3)
  assert.equal(plan().conflicts.length, 1)
  snapshot.tasks.pop()
  assert.equal(plan().outcome[0], 'Confirm draft')
})

test('RPM renders an indexed PNG within Telegram image dimensions', () => {
  const png = renderRpmCard('Dobré ráno\nNORA · 2026-11-29\n\nDnešné výsledky\nVýsledok: Plán\n\nDnes v kalendári\n10:30 – 11:00', {})
  assert.equal(png.subarray(1,4).toString(), 'PNG')
  assert.equal(png.readUInt32BE(16), 840)
  assert.ok(png.readUInt32BE(20) > 400 && png.readUInt32BE(20) < 2000)
})

test('RPM respects the exclusive end of all-day events and timed events at Bratislava midnight', () => {
  const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Bratislava', dateStyle: 'short' })
  const calendar = [
    { title: 'Holiday', start: '2026-03-29', end: '2026-03-30', allDay: true },
    { title: 'Trip', start: '2026-03-28', end: '2026-03-31', allDay: true },
    { title: 'Evening', start: '2026-03-29T20:00:00Z', end: '2026-03-29T22:00:00Z' },
  ]
  const titles = day => selectRpmPlan({ calendar }, day, date => localDay.format(date), () => '').events.map(event => event.title)
  assert.deepEqual(titles('2026-03-29'), ['Trip', 'Holiday', 'Evening'])
  assert.deepEqual(titles('2026-03-30'), ['Trip'])
  assert.deepEqual(titles('2026-03-31'), [])
})

const workflow = JSON.parse(
  fs.readFileSync(new URL('../workflows/sara-v2-direct-google.pilot.json', import.meta.url), 'utf8'),
)
const nodes = new Map(workflow.nodes.map((node) => [node.name, node]))
const serialized = JSON.stringify(workflow)
const bankCsvWorkflow = JSON.parse(
  fs.readFileSync(new URL('../workflows/sara-v2-bank-csv-direct.pilot.json', import.meta.url), 'utf8'),
)
const bankCsvNodes = new Map(bankCsvWorkflow.nodes.map((node) => [node.name, node]))
const bankCsvSerialized = JSON.stringify(bankCsvWorkflow)
const noraMonitorWorkflow = JSON.parse(
  fs.readFileSync(new URL('../workflows/nora-error-monitoring.pilot.json', import.meta.url), 'utf8'),
)
const noraMonitorSerialized = JSON.stringify(noraMonitorWorkflow)
const saraMonitorWorkflow = JSON.parse(
  fs.readFileSync(new URL('../workflows/sara-error-monitoring.pilot.json', import.meta.url), 'utf8'),
)
const saraMonitorSerialized = JSON.stringify(saraMonitorWorkflow)
const reviewWorkflow = JSON.parse(
  fs.readFileSync(new URL('../workflows/sara-v2-review-resolution.pilot.json', import.meta.url), 'utf8'),
)
const reviewNodes = new Map(reviewWorkflow.nodes.map((node) => [node.name, node]))
const reviewSerialized = JSON.stringify(reviewWorkflow)
const registerSyncWorkflow = JSON.parse(
  fs.readFileSync(new URL('../workflows/sara-v2-finance-register-sync.pilot.json', import.meta.url), 'utf8'),
)
const registerSyncSerialized = JSON.stringify(registerSyncWorkflow)
const commandWorkflow = JSON.parse(
  fs.readFileSync(new URL('../workflows/sara-v2-finance-command-processor.pilot.json', import.meta.url), 'utf8'),
)
const commandNodes = new Map(commandWorkflow.nodes.map((node) => [node.name, node]))
const commandSerialized = JSON.stringify(commandWorkflow)
const billduProbeWorkflow = JSON.parse(
  fs.readFileSync(new URL('../workflows/sara-v2-billdu-readonly-probe.pilot.json', import.meta.url), 'utf8'),
)
const billduProbeNodes = new Map(billduProbeWorkflow.nodes.map((node) => [node.name, node]))
const billduProbeSerialized = JSON.stringify(billduProbeWorkflow)
const healthWorkflow = JSON.parse(
  fs.readFileSync(new URL('../workflows/sara-finance-health-monitor.pilot.json', import.meta.url), 'utf8'),
)
const healthNodes = new Map(healthWorkflow.nodes.map((node) => [node.name, node]))
const healthSerialized = JSON.stringify(healthWorkflow)
const liveAuditScript = fs.readFileSync(
  new URL('../../scripts/finance-live-audit.sh', import.meta.url),
  'utf8',
)
const billduProvisionScript = fs.readFileSync(
  new URL('../../scripts/provision-billdu-workflow.mjs', import.meta.url),
  'utf8',
)

test('export contains no tenant credential bindings or Composio calls', () => {
  assert.equal(workflow.nodes.some((node) => Object.hasOwn(node, 'credentials')), false)
  assert.equal(/composio/i.test(serialized), false)
  assert.equal(/spreadsheets\/1[A-Za-z0-9_-]{20,}\//.test(serialized), false)
})

test('Gmail intake polls every minute and accepts only bounded finance attachments', () => {
  const trigger = nodes.get('Gmail — WOF finance intake')
  assert.ok(trigger)
  assert.match(trigger.parameters.filters.q, /from:tomas\.kocner@wofexpo\.com/)
  assert.match(trigger.parameters.filters.q, /label:WOF_FINANCE_INTAKE/)
  assert.match(trigger.parameters.filters.q, /to:finance@wofevents\.com/)
  assert.match(trigger.parameters.filters.q, /has:attachment/)
  assert.match(trigger.parameters.filters.q, /newer_than:7d/)
  assert.equal(trigger.parameters.pollTimes.item[0].mode, 'everyMinute')
  assert.equal(workflow.settings.errorWorkflow, 'cmGxWnoZh613XRWTF7o09')
  assert.equal(workflow.settings.saveDataSuccessExecution, 'none')
  assert.equal(workflow.settings.saveDataErrorExecution, 'all')
  assert.equal(workflow.settings.saveExecutionProgress, false)
  assert.equal(workflow.settings.executionTimeout, 900)
})

test('Gmail source attachment identity avoids transient n8n file IDs', () => {
  const split = nodes.get('Rozdeľ podporované prílohy')
  assert.ok(split)
  assert.match(split.parameters.jsCode, /attachmentId = String\(key\)/)
  assert.doesNotMatch(split.parameters.jsCode, /file\.id|file\.attachmentId/)
  assert.match(split.parameters.jsCode, /'gmail:' \+ messageId \+ ':' \+ attachmentId/)
})

test('Gmail skips matching signature images and keeps separately attached receipts', async () => {
  const code = nodes.get('Rozdeľ podporované prílohy').parameters.jsCode
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
  const split = new AsyncFunction('$input', code)
  const logo = Buffer.from('synthetic logo')
  const photo = Buffer.from('synthetic receipt')
  const image = { mimeType: 'image/png', fileName: 'image001.png' }
  const pdf = { mimeType: 'application/pdf', fileName: 'invoice.pdf' }
  const html = '<img src="data:image/png;base64,' + logo.toString('base64') + '">'
  const messages = [
    { json: { id: 'mixed', html }, binary: { attachment_0: image, attachment_1: pdf, attachment_2: image } },
    { json: { id: 'photo-only', html }, binary: { attachment_0: image } },
  ]
  const seen = []
  const output = await split.call({ helpers: { getBinaryDataBuffer(index, key) {
    seen.push([index, key])
    return key === 'attachment_0' ? logo : photo
  } } }, { all: () => messages })
  assert.deepEqual(seen, [[0, 'attachment_0'], [0, 'attachment_2']])
  assert.deepEqual(output.map(item => [item.json.sourceMessageId, item.json.attachmentId, item.pairedItem.item]), [
    ['mixed', 'attachment_1', 0], ['mixed', 'attachment_2', 0], ['photo-only', 'attachment_0', 1],
  ])
})

test('content SHA-256 becomes the persistent document identity before dedupe', () => {
  const hash = nodes.get('SHA-256 obsahu prílohy')
  const merge = nodes.get('Spoj hash a prílohu')
  const identity = nodes.get('Nastav identitu podľa SHA-256')
  const executionDedupe = nodes.get('Deduplikácia Gmail prílohy')
  const validate = nodes.get('Validuj a zaraď podľa dodania')
  assert.ok(hash)
  assert.ok(merge)
  assert.ok(identity)
  assert.ok(validate)
  assert.equal(hash.type, 'n8n-nodes-base.crypto')
  assert.equal(hash.parameters.type, 'SHA256')
  assert.equal(hash.parameters.binaryData, true)
  assert.match(identity.parameters.jsCode, /documentKey = 'sha256:' \+ sha256/)
  assert.match(identity.parameters.jsCode, /documentId = 'WOF-' \+ documentKey/)
  assert.match(validate.parameters.jsCode, /sha256:clean\(meta\.sha256\)/)
  assert.equal(workflow.connections['Rozdeľ podporované prílohy'].main[0][0].node, hash.name)
  assert.equal(workflow.connections['Rozdeľ podporované prílohy'].main[0][1].node, merge.name)
  assert.equal(workflow.connections['Rozdeľ podporované prílohy'].main[0][1].index, 1)
  assert.equal(workflow.connections[hash.name].main[0][0].node, merge.name)
  assert.equal(workflow.connections[hash.name].main[0][0].index, 0)
  assert.equal(workflow.connections[merge.name].main[0][0].node, identity.name)
  assert.equal(workflow.connections[identity.name].main[0][0].node, 'Deduplikácia Gmail prílohy')
  assert.equal(executionDedupe.parameters.operation, 'removeDuplicateInputItems')
  assert.equal(executionDedupe.parameters.compare, 'selectedFields')
  assert.equal(executionDedupe.parameters.fieldsToCompare, 'documentKey')
  assert.equal(Object.hasOwn(executionDedupe.parameters, 'dedupeValue'), false)
})

test('routing uses delivery, invoice issue date or explicit report-period end', () => {
  const parser = nodes.get('Validuj a zaraď podľa dodania')
  assert.ok(parser)
  assert.match(parser.parameters.jsCode, /deliveryDate/)
  assert.match(parser.parameters.jsCode, /periodEndDate/)
  assert.match(parser.parameters.jsCode, /targetFolderId/)
  assert.equal(/:'1[A-Za-z0-9_-]{20,}'/.test(parser.parameters.jsCode), false)
  assert.equal(/00_INBOX/.test(serialized), false)
  const validate = new Function('$input', '$execution', parser.parameters.jsCode)
  const base = {
    docType: 'faktura', destination: 'Doklady', docDate: '2026-10-02', deliveryDate: null,
    supplier: 'Test supplier', totalAmount: 10, currency: 'EUR', confidence: 90,
  }
  const cases = [
    [{ deliveryDate: '2026-09-30' }, ['2026-09', true, '2026-09-30', false]],
    [{}, ['2026-10', true, '', true]],
    [{ deliveryDate: '2026-09-31' }, ['', false, '', false]],
    [{ docDate: null, dueDate: '2026-10-14' }, ['', false, '', false]],
    [{ docType: 'blocek' }, ['', false, '', false]],
    [{ confidence: 79 }, ['2026-10', false, '', true]],
    [{ destination: 'Stripe', periodEndDate: '2026-11-30' }, ['2026-11', true, '', false]],
    [{ destination: 'Vypisy' }, ['', false, '', false]],
  ]
  const items = cases.map(([fields]) => ({
    json: { output_text: JSON.stringify({ ...base, ...fields }), meta: { documentKey: 'test-key' } },
  }))
  const result = validate({ all: () => items }, { id: 'test' })
  assert.deepEqual(result.map(({ json }) => [
    json.accountingPeriod, json.routeReady, json.deliveryDate, json.usesIssueDate,
  ]), cases.map(([, expected]) => expected))
})

test('all twelve 2026 months have four sanitized Drive destinations', () => {
  const parser = nodes.get('Validuj a zaraď podľa dodania')
  const entries = [...parser.parameters.jsCode.matchAll(
    /'(2026-\d{2})': \{Doklady:'(REPLACE_[^']+)',Stripe:'(REPLACE_[^']+)',Vystavene_FA:'(REPLACE_[^']+)',Vypisy:'(REPLACE_[^']+)'\}/g,
  )]
  assert.deepEqual(
    entries.map((entry) => entry[1]),
    Array.from({ length: 12 }, (_, index) => `2026-${String(index + 1).padStart(2, '0')}`),
  )
  assert.equal(entries.flatMap((entry) => entry.slice(2)).length, 48)
})

test('OpenAI extraction is schema constrained and preserves output budget', () => {
  const prepare = nodes.get('Priprav extrakciu dokladu v2')
  assert.ok(prepare)
  assert.match(prepare.parameters.jsCode, /type:'json_schema'/)
  assert.match(prepare.parameters.jsCode, /strict:true/)
  assert.match(prepare.parameters.jsCode, /confidence:\{type:'integer',minimum:0,maximum:100\}/)
  assert.match(prepare.parameters.jsCode, /max_output_tokens:4096/)
  assert.match(prepare.parameters.jsCode, /reasoning:\{effort:'low'\}/)
})

test('unsafe documents branch to review while safe documents upload monthly', () => {
  const branch = workflow.connections['Je bezpečné automaticky zaradiť?']?.main
  assert.equal(branch?.[0]?.[0]?.node, 'Nahraj do mesačného priečinka')
  assert.equal(branch?.[1]?.[0]?.node, 'Zapíš doklad do review registra')
  assert.ok(nodes.has('Zapíš zaradený doklad do registra'))
})

test('routing preserves the actual intake channel and requires invoice currency', () => {
  const validate = nodes.get('Validuj a zaraď podľa dodania')
  assert.ok(validate)
  assert.match(validate.parameters.jsCode, /source:clean\(meta\.source\)\|\|'unknown'/)
  assert.doesNotMatch(validate.parameters.jsCode, /source:'gmail'/)
  assert.match(validate.parameters.jsCode, /Chýba alebo je neplatná mena/)
  assert.match(validate.parameters.jsCode, /destination==='Doklady'\|\|destination==='Vystavene_FA'/)
})

test('review rows retain a direct link to the original Drive file', () => {
  const review = nodes.get('Zapíš doklad do review registra')
  assert.ok(review)
  assert.match(review.parameters.columns.value['Originál Drive ID'], /sourceMessageId/)
  assert.match(review.parameters.columns.value['Originál \/ link'], /drive\.google\.com\/file\/d\//)
  assert.match(review.parameters.columns.value.Poznámka, /Zdroj ID:/)
  assert.doesNotMatch(review.parameters.columns.value.Poznámka, /Gmail message:/)
})

test('persistent register dedupe runs before OpenAI extraction', () => {
  const lookup = nodes.get('Načítaj existujúce Doklad ID')
  const check = nodes.get('Skontroluj trvalú deduplikáciu')
  const branch = nodes.get('Doklad ešte nie je v registri?')
  assert.ok(lookup)
  assert.ok(check)
  assert.ok(branch)
  assert.match(lookup.parameters.url, /sheets\.googleapis\.com/)
  assert.match(lookup.parameters.url, /Doklady%21A%3AA/)
  assert.match(lookup.parameters.url, /REPLACE_WITH_WOF_FINANCE_SHEET_ID/)
  assert.equal(
    workflow.connections['Doklad ešte nie je v registri?'].main[0][0].node,
    'Priprav extrakciu dokladu v2',
  )
})

function runArchiveGate(code, { attachments, routed, review, input }) {
  const available = {
    'Skontroluj trvalú deduplikáciu': attachments,
    'Zapíš zaradený doklad do registra': routed,
    'Zapíš doklad do review registra': review,
  }
  const $ = (name) => ({
    all() {
      if (!Object.hasOwn(available, name) || available[name] === undefined) {
        throw new Error(`Node '${name}' hasn't been executed`)
      }
      return available[name]
    },
  })
  return new Function('$', '$input', code)($, { all: () => input })
}

test('Gmail is archived only after every attachment of the message is settled', () => {
  const routedArchive = nodes.get('Gmail — archivuj zaradenú správu')
  const reviewArchive = nodes.get('Gmail — archivuj správu v review')
  const duplicateArchive = nodes.get('Gmail — archivuj už evidovanú správu')
  const gates = [
    ['Zapíš zaradený doklad do registra', 'Over kompletnosť zaradenej správy', routedArchive],
    ['Zapíš doklad do review registra', 'Over kompletnosť správy v review', reviewArchive],
    ['Doklad ešte nie je v registri?', 'Over kompletnosť už evidovanej správy', duplicateArchive],
  ]
  const codes = gates.map(([, gateName]) => nodes.get(gateName)?.parameters.jsCode)
  for (const archive of [routedArchive, reviewArchive, duplicateArchive]) {
    assert.ok(archive)
    assert.equal(archive.parameters.method, 'POST')
    assert.match(archive.parameters.url, /\$json\.sourceMessageId/)
    assert.doesNotMatch(archive.parameters.url, /Validuj a zaraď podľa dodania/)
    assert.match(archive.parameters.jsonBody, /REPLACE_WITH_WOF_FINANCE_LABEL_ID/)
    assert.match(archive.parameters.jsonBody, /removeLabelIds:\['INBOX'\]/)
  }
  for (const [source, gateName, archive] of gates) {
    const gate = nodes.get(gateName)
    assert.equal(gate?.parameters.mode, 'runOnceForAllItems')
    const outputIndex = source === 'Doklad ešte nie je v registri?' ? 1 : 0
    assert.equal(workflow.connections[source].main[outputIndex][0].node, gateName)
    assert.equal(workflow.connections[gateName].main[0][0].node, archive.name)
  }
  assert.equal(new Set(codes).size, 1)
  const code = codes[0]
  const oldFile = { json: { sourceMessageId: 'm1', documentId: 'WOF-old', alreadyRegistered: true } }
  const newFile = { json: { sourceMessageId: 'm1', documentId: 'WOF-new', alreadyRegistered: false } }
  const otherNew = { json: { sourceMessageId: 'm1', documentId: 'WOF-other', alreadyRegistered: false } }
  const storedNew = { json: { 'Doklad ID': 'WOF-new', 'Zdrojová správa ID': 'm1' } }

  assert.deepEqual(
    runArchiveGate(code, { attachments: [oldFile, newFile], routed: undefined, review: undefined, input: [oldFile] }),
    [],
  )
  assert.deepEqual(
    runArchiveGate(code, { attachments: [oldFile, newFile], routed: [storedNew], review: undefined, input: [storedNew] }),
    [{ json: { sourceMessageId: 'm1' } }],
  )
  assert.deepEqual(
    runArchiveGate(code, { attachments: [newFile, otherNew], routed: [storedNew], review: undefined, input: [storedNew] }),
    [],
  )
  assert.deepEqual(
    runArchiveGate(code, {
      attachments: [newFile, otherNew],
      routed: [storedNew],
      review: [{ json: { 'Doklad ID': 'WOF-other', 'Zdrojová správa ID': 'm1' } }],
      input: [{ json: { 'Doklad ID': 'WOF-other', 'Zdrojová správa ID': 'm1' } }],
    }),
    [{ json: { sourceMessageId: 'm1' } }],
  )
  assert.deepEqual(
    runArchiveGate(code, { attachments: [oldFile, { ...oldFile, json: { ...oldFile.json, documentId: 'WOF-old-2' } }], routed: undefined, review: undefined, input: [oldFile, oldFile] }),
    [{ json: { sourceMessageId: 'm1' } }],
  )
})

test('bank CSV export is direct, sanitized and inert before Convex cutover', () => {
  assert.equal(bankCsvWorkflow.nodes.some((node) => Object.hasOwn(node, 'credentials')), false)
  assert.equal(/composio|openai/i.test(bankCsvSerialized), false)
  assert.equal(/1[A-Za-z0-9_-]{20,}/.test(bankCsvSerialized), false)
  assert.equal((bankCsvSerialized.match(/REPLACE_WITH_2026_\d{2}_VYPISY_FOLDER_ID/g) ?? []).length, 12)
  assert.equal(bankCsvNodes.get('Convex — import bank statement')?.disabled, true)
  const listing = bankCsvNodes.get('Drive — list monthly bank files').parameters
  assert.equal(listing.returnAll, true)
  assert.match(listing.queryString, /trashed = false/)
  assert.doesNotMatch(listing.queryString, /name\s+contains/)
  assert.match(bankCsvNodes.get('CSV — pair with PDF')?.parameters.jsCode, /pdfFileId/)
  assert.match(bankCsvNodes.get('CSV — pair with PDF')?.parameters.jsCode, /parent\(item\).*stem\(name\)/s)
  assert.match(bankCsvNodes.get('CSV — prepare Convex payload')?.parameters.jsCode, /pdfFileName/)
  assert.equal(
    bankCsvWorkflow.connections['Bank CSV — twice daily']?.main?.[0]?.[0]?.node,
    'Drive — list monthly bank files',
  )
  assert.equal(
    bankCsvNodes.get('Bank CSV — twice daily')?.parameters.rule.interval[0].expression,
    '30 7,17 * * *',
  )
})

test('bank discovery recognizes suffixes and links only unambiguous PDFs from the same folder', () => {
  const file = (id, name, folder, modifiedTime = '2026-11-17T12:30:02.733Z') => ({
    json: { id, name, parents: folder ? [folder] : [], modifiedTime },
  })
  const items = [
    file('pdf-other-folder', 'Statement.pdf', 'other'),
    file('text', 'readme.txt', 'month'),
    file('csv', 'Statement.CSV', 'month'),
    file('pdf', 'statement.PDF', 'month', '2026-11-15T00:00:00Z'),
    file('ambiguous', 'Second.csv', 'month'),
    file('pdf-one', 'second.pdf', 'month'),
    file('pdf-two', 'Second.PDF', 'month'),
    file('unscoped', 'Third.csv'),
    file('unscoped-pdf', 'Third.pdf'),
    file('older', 'Older.csv', 'month', '2026-11-17T12:30:02.731Z'),
    file('equal', 'Equal.csv', 'month', '2026-11-17T12:30:02.732Z'),
    file('unknown', 'Unknown.csv', 'month', ''),
  ]
  const pair = new Function('$input', bankCsvNodes.get('CSV — pair with PDF').parameters.jsCode)
  const results = pair({ all: () => items })
  assert.deepEqual(results.map(item => item.json.sourceFileId), ['csv', 'ambiguous', 'unscoped'])
  assert.deepEqual(results.map(item => item.json.pdfFileId), ['pdf', undefined, undefined])
  assert.deepEqual(results.map(item => item.pairedItem.item), [2, 4, 7])
})

test('NORA monitoring export is isolated and sanitized', () => {
  assert.equal(noraMonitorWorkflow.nodes.some((node) => Object.hasOwn(node, 'credentials')), false)
  assert.match(noraMonitorSerialized, /REPLACE_WITH_NORA_WORKFLOW_ID/)
  assert.match(noraMonitorSerialized, /REPLACE_WITH_OWNER_CHAT_ID/)
  assert.match(noraMonitorSerialized, /NORA Telegram Bot|NORA Chief of Staff|NORA workflow error/)
  assert.doesNotMatch(noraMonitorSerialized, /SARA|ajAP0czttC0c9syg|JcLXUmhJ0Kevytvi|9Ynr2a9IaT5m0UJy|Rog0Z5TIQ6qSpzFX/)
})

test('SARA monitoring covers every finance workflow and remains isolated from NORA', () => {
  assert.equal(saraMonitorWorkflow.nodes.some((node) => Object.hasOwn(node, 'credentials')), false)
  assert.equal((saraMonitorSerialized.match(/REPLACE_[A-Z_]+_WORKFLOW_ID/g) ?? []).length, 9)
  assert.match(saraMonitorSerialized, /REPLACE_WITH_OWNER_CHAT_ID/)
  assert.match(saraMonitorSerialized, /SARA Finance|SARA finance/)
  assert.doesNotMatch(saraMonitorSerialized, /NORA|976VfstjatIijTZx|NORA Telegram Bot/)
})

test('finance review resolution updates the original file and register row', () => {
  assert.equal(reviewWorkflow.nodes.some((node) => Object.hasOwn(node, 'credentials')), false)
  assert.equal(/composio/i.test(reviewSerialized), false)
  assert.equal(/["']1[A-Za-z0-9_-]{20,}["']/.test(reviewSerialized), false)
  assert.equal((reviewSerialized.match(/REPLACE_WITH_2026_\d{2}_[A-Z_]+_FOLDER_ID/g) ?? []).length, 48)
  assert.match(reviewNodes.get('Drive — presuň existujúci originál')?.parameters.url, /removeParents=REPLACE_WITH_DRIVE_INTAKE_FOLDER_ID/)
  assert.match(reviewNodes.get('Priprav aktualizáciu existujúceho riadku')?.parameters.jsCode, /Doklad ID|documentId/)
  const targets = name => reviewWorkflow.connections[name].main.map(output => output[0].node)
  assert.deepEqual(targets('Validuj review rozhodnutie'), ['Sheets — načítaj register'])
  assert.deepEqual(targets('Má doklad jediný riadok?'), ['Drive — presuň existujúci originál', 'Convex — zaznamenaj chybu dokladu'])
  assert.deepEqual(targets('Bol presun potvrdený?'), ['Sheets — aktualizuj existujúci riadok', 'Drive — over aktuálny stav originálu'])
  const recovery = reviewNodes.get('Drive — over aktuálny stav originálu')
  assert.equal(recovery.parameters.method ?? 'GET', 'GET')
  assert.match(recovery.parameters.url, /targetFileId.*fields=id,name,parents,trashed/)
  assert.deepEqual(targets(recovery.name), ['Over už presunutý originál'])
  assert.deepEqual(targets('Over už presunutý originál'), ['Je originál v cieli?'])
  assert.deepEqual(targets('Je originál v cieli?'), ['Sheets — aktualizuj existujúci riadok', 'Convex — zaznamenaj chybu dokladu'])
  assert.equal(reviewNodes.get('Drive — presuň existujúci originál')?.onError, 'continueRegularOutput')
  assert.equal(reviewNodes.get('Sheets — aktualizuj existujúci riadok')?.onError, 'continueRegularOutput')
  assert.doesNotMatch(reviewSerialized, /append/i)
  assert.equal(
    reviewNodes.get('Review — twice daily')?.parameters.rule.interval[0].expression,
    '22 7,17 * * *',
  )
})

test('SARA keeps finance review state linked to each item through mixed outcomes', () => {
  const run = (name, previous, incoming) => {
    const jsCode = reviewNodes.get(name).parameters.jsCode
    return new Function('$', '$input', jsCode)(source => ({ itemMatching: index => ({ json: previous(index, source) }) }),
      { all: () => incoming.map(json => ({ json })) })
  }
  const decision = documentId => ({ documentId, sourceFileId: 'file-' + documentId,
    targetFolderId: 'folder-fixture', fileName: documentId + '.pdf', period: '2026-11',
    currency: 'EUR', deliveryDate: '2026-11-30' })
  const rows = [['Doklad ID'], ['doc-a'], ['doc-b'], ['duplicate'], ['duplicate'], ['doc-c']]
  const decisions = ['doc-a', 'missing', 'doc-b', 'duplicate', 'doc-c'].map(decision)
  const prepared = run('Priprav aktualizáciu existujúceho riadku', index => decisions[index], Array(5).fill({ values: rows }))
  assert.deepEqual(prepared.map(item => item.pairedItem.item), [0, 1, 2, 3, 4])
  assert.match(prepared[1].json.error, /neobsahuje/)
  assert.match(prepared[3].json.error, /duplicitné/)
  const ready = prepared.map(item => item.json).filter(item => item.error === '')
  assert.deepEqual(ready.map(item => item.body.data[0].range), ['Doklady!C2', 'Doklady!C3', 'Doklady!C6'])
  const driveResponse = item => ({ id: item.targetFileId, name: item.fileName, parents: [item.targetFolderId] })
  const moves = run('Over presun dokladu', index => ready[index], [driveResponse(ready[0]), { error: 'Drive failure' }, driveResponse(ready[2])])
  assert.equal(moves[1].json.documentId, 'doc-b')
  assert.match(moves[1].json.error, /Drive/)
  const moved = moves.map(item => item.json).filter(item => item.error === '')
  const sheetResponse = item => ({ responses: item.body.data.map(entry => ({ updatedRange: entry.range })) })
  const complete = run('Over zápis a priprav potvrdenie', index => moved[index], [{ error: 'Sheets failure' }, sheetResponse(moved[1])])
  assert.deepEqual(complete.map(item => item.pairedItem.item), [0, 1])
  assert.deepEqual(complete.map(item => [item.json.documentId, item.json.ok]), [['doc-a', false], ['doc-c', true]])
  assert.equal(complete[1].json.targetFileId, 'file-doc-c')
  const wrongMove = run('Over presun dokladu', () => ready[0], [{ ...driveResponse(ready[0]), id: 'other-file' }])
  assert.match(wrongMove[0].json.error, /Drive/)
  const wrongRow = run('Over zápis a priprav potvrdenie', () => moved[1], [sheetResponse(moved[0])])
  assert.equal(wrongRow[0].json.ok, false)

  // The fallback's item zero came from item one of the prepared batch.
  const linkedRecovery = (index, source) => {
    assert.equal(index, 0)
    assert.equal(source, 'Priprav aktualizáciu existujúceho riadku')
    return ready[1]
  }
  const original = { ...driveResponse(ready[1]), trashed: false }
  const recovered = run('Over už presunutý originál', linkedRecovery, [original])
  assert.equal(recovered[0].json.documentId, 'doc-b')
  assert.equal(recovered[0].json.error, '')
  const result = run('Over zápis a priprav potvrdenie', linkedRecovery, [sheetResponse(recovered[0].json)])
  assert.deepEqual(result[0].json, { documentId: 'doc-b', ok: true, targetFileId: 'file-doc-b', targetFileUrl: 'https://drive.google.com/file/d/file-doc-b/view' })
  for (const mismatch of [{ trashed: true }, { parents: ['wrong-folder'] }, { id: 'wrong-file' }, { name: 'wrong-name.pdf' }, { error: 'read failed' }]) {
    const [rejected] = run('Over už presunutý originál', linkedRecovery, [{ ...original, ...mismatch }])
    assert.match(rejected.json.error, /Drive/)
  }
})

test('finance register sync is direct, bounded and sanitized', () => {
  assert.equal(registerSyncWorkflow.nodes.some((node) => Object.hasOwn(node, 'credentials')), false)
  assert.equal(/composio/i.test(registerSyncSerialized), false)
  assert.match(registerSyncSerialized, /REPLACE_WITH_WOF_FINANCE_SHEET_ID/)
  assert.match(registerSyncSerialized, /N8N_INTEGRATION_SECRET/)
  assert.match(registerSyncSerialized, /5000 riadkov/)
  assert.match(registerSyncSerialized, /Doklad ID/)
})

test('finance command processor is direct, idempotent and ordered before register sync', () => {
  assert.equal(commandWorkflow.nodes.some((node) => Object.hasOwn(node, 'credentials')), false)
  assert.equal(/composio/i.test(commandSerialized), false)
  assert.match(commandSerialized, /REPLACE_WITH_WOF_FINANCE_SHEET_ID/)
  assert.match(commandSerialized, /N8N_INTEGRATION_SECRET/)
  assert.match(commandNodes.get('Priprav idempotentné zápisy')?.parameters.jsCode, /history\.includes\(command\.commandId\)/)
  assert.match(commandNodes.get('Priprav idempotentné zápisy')?.parameters.jsCode, /attempt:command\.attempts/)
  assert.match(commandNodes.get('Priprav idempotentné zápisy')?.parameters.jsCode, /existing>=1/)
  assert.equal(commandNodes.get('Convex — načítaj príkazy')?.parameters.method, 'POST')
  assert.match(commandSerialized, /attempt.*Priprav idempotentné zápisy/)
  assert.equal(commandNodes.get('Finance commands — twice daily')?.parameters.rule.interval[0].expression, '18 7,17 * * *')
  assert.equal(registerSyncWorkflow.nodes[0].parameters.rule.interval[0].expression, '27 7,17 * * *')
  assert.equal(commandWorkflow.connections['Priprav idempotentné zápisy'].main[0][0].node, 'Kontrola príkazu zlyhala?')
  assert.equal(commandWorkflow.connections['Kontrola príkazu zlyhala?'].main[0][0].node, 'Convex — príkaz sa nedá zapísať')
  assert.equal(commandWorkflow.connections['Kontrola príkazu zlyhala?'].main[1][0].node, 'Vyžaduje zápis do registra?')
  assert.match(commandNodes.get('Convex — príkaz sa nedá zapísať')?.parameters.jsonBody, /ok:false/)
})

test('one rejected payment does not discard the rest of the finance command batch', () => {
  const code = commandNodes.get('Priprav idempotentné zápisy')?.parameters.jsCode
  const prepare = new Function('$', '$json', code)
  const invoice = (id, amount, paidAmount, status = 'Neoverené') => {
    const row = Array(37).fill('')
    Object.assign(row, { 0: id, 15: 'EUR', 18: amount, 19: 'Bankový prevod', 20: status, 35: paidAmount })
    return row
  }
  const pay = (commandId, amount) => ({
    commandId, attempts: 1, type: 'MARK_PAID', createdAt: Date.parse('2026-12-06T08:00:00Z'),
    payload: { documentIds: ['INV-1'], paymentDate: '2026-12-06', amount, reference: commandId },
  })
  const add = {
    commandId: 'WOF-M-1', attempts: 1, type: 'ADD_PAYABLE', createdAt: Date.parse('2026-12-06T08:00:00Z'),
    payload: { supplier: 'Dodávateľ', purpose: 'Služba', dueDate: '2026-12-20', amount: 12, currency: 'EUR', paymentMethod: 'Bankový prevod', deliveryDate: '2026-12-06' },
  }
  const run = commands => prepare(
    () => ({ first: () => ({ json: { rows: commands } }) }),
    { values: [['Doklad ID'], invoice('INV-1', 100, 0)] },
  )
  const split = run([pay('PAY-A', 60), pay('PAY-B', 60), add])
  assert.equal(split.length, 3)
  assert.equal(split[0].json.failed, undefined)
  assert.equal(split[0].json.body.data.length, 1)
  assert.equal(split[0].json.body.data[0].values[0][15], '60.00')
  assert.equal(split[1].json.failed, true)
  assert.match(split[1].json.error, /neplatná suma úhrady/)
  assert.equal(split[1].json.body, undefined)
  assert.equal(split[2].json.commandId, 'WOF-M-1')
  assert.equal(split[2].json.body.data.length, 1)

  const sequential = run([pay('PAY-C', 40), pay('PAY-D', 50)])
  assert.deepEqual(sequential.map(item => item.json.failed), [undefined, undefined])
  assert.equal(sequential[0].json.body.data[0].values[0][15], '40.00')
  assert.equal(sequential[1].json.body.data[0].values[0][15], '90.00')

  const missing = run([pay('PAY-E', 60), { ...pay('PAY-F', 10), payload: { ...pay('PAY-F', 10).payload, documentIds: ['MISSING'] } }])
  assert.equal(missing[0].json.body.data.length, 1)
  assert.match(missing[1].json.error, /niektorý doklad chýba/)

  const alreadyPaid = prepare(
    () => ({ first: () => ({ json: { rows: [pay('PAY-G', 100)] } }) }),
    { values: [['Doklad ID'], invoice('INV-1', 100, 100, 'Uhradené')] },
  )
  assert.equal(alreadyPaid[0].json.failed, undefined)
  assert.equal(alreadyPaid[0].json.body.data.length, 0)
  assert.throws(() => prepare(() => ({ first: () => ({ json: { rows: [] } }) }), { values: [['Iná hlavička']] }))
})

test('Billdu pilot is read-only, bounded and manual until the response schema is verified', () => {
  assert.equal(billduProbeWorkflow.nodes.some((node) => Object.hasOwn(node, 'credentials')), false)
  assert.equal(billduProbeWorkflow.nodes[0].type, 'n8n-nodes-base.manualTrigger')
  assert.equal(/googleDrive|googleSheets|append|upload/i.test(billduProbeSerialized), false)
  assert.match(billduProbeNodes.get('Convex — Billdu zoznam 10 dokladov')?.parameters.jsonBody, /limit: 10/)
  assert.match(billduProbeNodes.get('Skontroluj schému bez účtovného zápisu')?.parameters.jsCode, /documentKeys/)
  assert.match(billduProbeNodes.get('Skontroluj schému bez účtovného zápisu')?.parameters.jsCode, /_embedded\?\.items/)
  assert.match(billduProbeSerialized, /httpHeaderAuth/)
})

test('Billdu production provisioning filters every claim result independently', () => {
  assert.match(billduProvisionScript, /items\.find\(item=>item\.json\.ok!==true\)/)
  assert.match(billduProvisionScript, /items\.filter\(item=>item\.json\.status==='CLAIMED'\)/)
  assert.doesNotMatch(billduProvisionScript, /if\(\$json\.status!=='CLAIMED'\)return \[\]/)
  assert.match(billduProvisionScript, /JSON\.parse\(value\)/)
  assert.match(billduProvisionScript, /value\?\.company\|\|value\?\.company_name\|\|value\?\.name\|\|value\?\.fullname/)
  assert.match(billduProvisionScript, /customer=clientName\(row\.client\)/)
  assert.doesNotMatch(billduProvisionScript, /customer=clean\(row\.client\)/)
})

test('finance health monitor is direct, credential-safe and runs after all cutover jobs', () => {
  assert.equal(healthWorkflow.nodes.some((node) => Object.hasOwn(node, 'credentials')), false)
  assert.equal(/composio|telegram/i.test(healthSerialized), false)
  assert.match(healthSerialized, /httpHeaderAuth/)
  assert.equal(healthNodes.get('Health check — twice daily')?.parameters.rule.interval[0].expression, '35 7,17 * * *')
  assert.match(healthNodes.get('Potvrď zdravý stav')?.parameters.jsCode, /Finance health nie je v poriadku/)
})

test('future production finance workflows minimize successful execution retention', () => {
  for (const candidate of [bankCsvWorkflow, reviewWorkflow, registerSyncWorkflow, commandWorkflow, healthWorkflow]) {
    assert.equal(candidate.settings.saveDataSuccessExecution, 'none')
    assert.equal(candidate.settings.saveDataErrorExecution, 'all')
    assert.equal(candidate.settings.saveExecutionProgress, false)
    assert.equal(candidate.settings.executionTimeout, 900)
  }
  assert.equal(billduProbeWorkflow.settings.saveDataSuccessExecution, 'all')
})

test('live audit reports grouped error metadata without requesting execution payloads', () => {
  assert.match(liveAuditScript, /includeData=false/)
  assert.match(liveAuditScript, /group_by\(\.workflowId\)/)
  assert.match(liveAuditScript, /can poison retries with cross-execution transient dedupe/)
  assert.match(liveAuditScript, /first=/)
  assert.match(liveAuditScript, /last=/)
  assert.doesNotMatch(liveAuditScript, /includeData=true/)
})

