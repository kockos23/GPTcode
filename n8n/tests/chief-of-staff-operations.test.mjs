import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { auditIntegrations, formatOperationsBriefing } from '../../.agents/skills/chief-of-staff-operations/audit.mjs'
import { refreshOperationsSummary } from '../../scripts/refresh-operations-summary.mjs'
import { buildOperationsTrigger, getOperationsRunStatus, triggerOperationsAgent } from '../../scripts/trigger-workspace-operations-agent.mjs'

const capturedAt = '2026-11-30T07:36:46.099Z'
const workflow = (id, name, properties = {}) => ({ id, name, active: true, versionMatches: true, ...properties })
const execution = startedAt => ({ startedAt })
const inventory = {
  capturedAt,
  workflows: [
    workflow('one', 'NORA — private title', {
      lastSavedError: execution('2026-11-26T10:00:00Z'), saveSuccess: 'none',
    }),
    workflow('two', 'SARA — private title', {
      lastSavedError: execution('2026-11-27T10:00:00Z'), lastSavedSuccess: execution('2026-11-29T10:00:00Z'),
    }),
    workflow('three', 'VERA — private title', { versionMatches: false }),
    workflow('four', 'ARCHIVED — NORA pilot', { active: false }),
  ],
}

test('inventory distinguishes historical errors, missing evidence and version drift', () => {
  const report = auditIntegrations(inventory)
  assert.equal(report.domains.NORA.recentErrorsWithoutNewerSavedSuccess, 1)
  assert.equal(report.domains.NORA.activeWithoutSavedSuccess, 1)
  assert.equal(report.domains.NORA.inactive, 1)
  assert.equal(report.domains.SARA.recentErrorsWithoutNewerSavedSuccess, 0)
  assert.equal(report.domains.VERA.versionDrift, 1)
  assert.equal(report.findings.length, 2)
  assert.throws(() => auditIntegrations({ ...inventory, workflows: [inventory.workflows[0], inventory.workflows[0]] }), /duplicate/)
})

test('local briefing reports aggregate counts and omits source workflow names', () => {
  const summary = auditIntegrations(inventory, { summaryOnly: true })
  const brief = formatOperationsBriefing({ ...summary, findings: [{ workflow: 'private title' }] })
  assert.match(brief, /2026-11-30T07:36:46\.099Z/)
  assert.match(brief, /\| NORA \| 1 \| 1 \| 0 \| 1 \| 1 \| 0 \|/)
  assert.match(brief, /\| VERA \| 1 \| 0 \| 1 \| 0 \| 1 \| 0 \|/)
  assert.doesNotMatch(brief, /private title/)
  assert.throws(() => formatOperationsBriefing({ ...summary, domains: {} }), /valid aggregate/)
})

test('live refresh reads scoped workflows and execution metadata and returns only counts', async () => {
  const reads = []
  const request = async (url, options) => {
    assert.equal(url.origin, 'https://n8n.example.test')
    assert.equal(options.method, 'GET')
    assert.equal(options.headers['X-N8N-API-KEY'], 'fixture-key')
    assert.equal(options.redirect, 'error')
    reads.push(url.pathname + url.search)
    if (url.pathname === '/api/v1/workflows/w1') {
      return Response.json({ id: 'w1', name: 'NORA — private fixture', active: true, versionId: 'v1', activeVersionId: 'v1' })
    }
    if (url.pathname === '/api/v1/workflows/w2') {
      return Response.json({ id: 'w2', name: 'SARA — private fixture', active: false })
    }
    assert.equal(url.pathname, '/api/v1/executions')
    assert.equal(url.searchParams.get('workflowId'), 'w1')
    assert.equal(url.searchParams.get('includeData'), 'false')
    assert.equal(url.searchParams.get('limit'), '1')
    const status = url.searchParams.get('status')
    assert.ok(['success', 'error'].includes(status))
    return Response.json({ data: status === 'error' ? [{ startedAt: new Date(Date.now() - 60_000).toISOString() }] : [] })
  }
  const options = { baseUrl: 'https://n8n.example.test', apiKey: 'fixture-key', request }
  const result = await refreshOperationsSummary({ workflows: [{ id: 'w1' }, { id: 'w2' }] }, options)
  assert.equal(reads.length, 4)
  assert.ok(reads.some(url => url.includes('status=success')))
  assert.ok(reads.some(url => url.includes('status=error')))
  assert.equal(result.domains.NORA.recentErrorsWithoutNewerSavedSuccess, 1)
  assert.equal(result.domains.NORA.activeWithoutSavedSuccess, 1)
  assert.equal(result.domains.SARA.inactive, 1)
  assert.doesNotMatch(JSON.stringify(result), /private fixture|fixture-key/)
  await assert.rejects(refreshOperationsSummary({ workflows: [{ id: 'w1' }, { id: 'w1' }] }, options), /unique workflow IDs/)
  assert.equal(reads.length, 4)
})

test('Workspace Agents receive stable, aggregate-only submissions', async () => {
  const preview = buildOperationsTrigger(inventory)
  assert.doesNotMatch(preview.body.input, /private title|n8n\.example|payload/)
  assert.equal(preview.idempotencyKey, buildOperationsTrigger({
    ...inventory, workflows: [...inventory.workflows].reverse(),
  }).idempotencyKey)
  const summary = auditIntegrations(inventory, { summaryOnly: true })
  assert.deepEqual(buildOperationsTrigger({
    ...summary, privateNote: 'Do not forward',
    domains: { ...summary.domains, NORA: { ...summary.domains.NORA, privateNote: 'Do not forward' } },
  }), preview)
  assert.throws(() => buildOperationsTrigger({ ...summary, domains: {} }), /valid aggregate/)
  const options = {
    triggerId: 'agtch_fixture',
    accessToken: 'test-fixture-token',
    request: async (url, request) => {
      assert.equal(url, 'https://api.chatgpt.com/v1/workspace_agents/agtch_fixture/trigger')
      assert.equal(request.method, 'POST')
      assert.equal(request.redirect, 'error')
      assert.equal(request.headers.Authorization, 'Bearer test-fixture-token')
      assert.equal(request.headers['Idempotency-Key'], preview.idempotencyKey)
      assert.equal(request.headers['OpenAI-Beta'], 'workspace_agent_runs=v1')
      assert.deepEqual(JSON.parse(request.body), preview.body)
      return Response.json({ conversation_url: 'https://chatgpt.com/c/test-run', agent_trigger_run_id: 'apirun_fixture' }, { status: 202 })
    },
  }
  assert.deepEqual(await triggerOperationsAgent(inventory, options), {
    status: 'accepted', conversationUrl: 'https://chatgpt.com/c/test-run', idempotencyKey: preview.idempotencyKey, runId: 'apirun_fixture',
  })
  assert.deepEqual(await triggerOperationsAgent(inventory, {
    ...options, request: async () => Response.json({ conversation_url: null, agent_trigger_run_id: 'apirun_fixture' }, { status: 202 }),
  }), { status: 'accepted', conversationUrl: null, idempotencyKey: preview.idempotencyKey, runId: 'apirun_fixture' })
  await assert.rejects(triggerOperationsAgent(inventory, {
    ...options, request: async () => new Response('private upstream diagnostic', { status: 403 }),
  }), { message: 'Workspace Agent rejected the trigger (HTTP 403)' })
  await assert.rejects(triggerOperationsAgent(inventory, {
    ...options, request: async () => new Response('private upstream diagnostic', {
      status: 409, headers: { 'x-request-id': 'request-fixture' },
    }),
  }), { message: 'Workspace Agent rejected the trigger (HTTP 409) [request ID request-fixture] Check the agent activity before retrying.' })
  for (const [code, detail] of [
    ['insufficient_workspace_credits', ' [code insufficient_workspace_credits] Ask a workspace admin to review credits and spending settings.'],
    ['invalid_request_error', ' [code invalid_request_error] Check the agent activity before retrying.'],
    ['private_unrecognized_code', ' Check the agent activity before retrying.'],
  ]) {
    await assert.rejects(triggerOperationsAgent(inventory, {
      ...options, request: async () => Response.json({ error: { code, message: 'private upstream message' } }, { status: 409 }),
    }), { message: `Workspace Agent rejected the trigger (HTTP 409)${detail}` })
  }
  await assert.rejects(triggerOperationsAgent(inventory, {
    ...options, request: async () => Response.json({ conversation_url: 'https://chatgpt.com.evil.test/c/run' }, { status: 202 }),
  }), /unexpected conversation URL/)
  await assert.rejects(triggerOperationsAgent(inventory, { ...options, triggerId: 'agtch_../bad' }), /Set WORKSPACE/)
})

test('Workspace Agent status checks only read the specified run and expose a bounded error category', async () => {
  const run = { id: 'apirun_fixture', api_trigger_id: 'agtch_fixture', status: 'failed', error: { code: 'internal_error', message: 'Private diagnostic' } }
  const options = {
    triggerId: run.api_trigger_id,
    accessToken: 'test-fixture-token',
    request: async (url, request) => {
      assert.equal(url, 'https://api.chatgpt.com/v1/workspace_agents/agtch_fixture/runs/apirun_fixture')
      assert.equal(request.method, 'GET')
      assert.equal(request.headers.Authorization, 'Bearer test-fixture-token')
      assert.equal(request.redirect, 'error')
      assert.equal(request.body, undefined)
      return Response.json(run)
    },
  }
  assert.deepEqual(await getOperationsRunStatus(run.id, options), {
    runId: run.id, status: 'failed', errorCode: 'internal_error',
  })
  await assert.rejects(getOperationsRunStatus('apirun_../bad', options), /Expected a Workspace Agent run ID/)
  await assert.rejects(getOperationsRunStatus(run.id, {
    ...options, request: async () => Response.json({ ...run, api_trigger_id: 'agtch_different' }),
  }), /unexpected run status/)
})

test('SARA completes a paid no-op and still plans other commands in the same batch', () => {
  const exported = JSON.parse(readFileSync(new URL('../workflows/sara-v2-finance-command-processor.pilot.json', import.meta.url), 'utf8'))
  const prepare = exported.nodes.find(node => node.name === 'Priprav idempotentné zápisy')
  const run = new Function('$', '$json', prepare.parameters.jsCode)
  const paid = Array(37).fill('')
  const open = Array(37).fill('')
  Object.assign(paid, { 0: 'paid', 18: 10, 20: 'Uhradené', 35: 10 })
  Object.assign(open, { 0: 'open', 15: 'EUR', 18: 10, 20: 'Neoverené' })
  const claim = (commandId, documentIds) => ({
    commandId, attempts: 1, type: 'MARK_PAID', payload: { documentIds, paymentDate: '2026-11-30' },
  })
  const outputs = run(() => ({ first: () => ({ json: { rows: [claim('first', ['paid']), claim('second', ['open'])] } }) }),
    { values: [['Doklad ID'], paid, open] })
  assert.deepEqual(outputs[0].json.body.data, [])
  assert.equal(outputs[1].json.body.data[0].range, 'Doklady!U3:AK3')
  assert.equal(exported.connections['Priprav idempotentné zápisy'].main[0][0].node, 'Kontrola príkazu zlyhala?')
  assert.equal(exported.connections['Kontrola príkazu zlyhala?'].main[0][0].node, 'Convex — príkaz sa nedá zapísať')
  assert.equal(exported.connections['Kontrola príkazu zlyhala?'].main[1][0].node, 'Vyžaduje zápis do registra?')
  assert.equal(exported.connections['Vyžaduje zápis do registra?'].main[1][0].node, 'Convex — doklad už bol uhradený')
})

test('SARA refuses a second bank payment after the invoice is already paid', () => {
  const exported = JSON.parse(readFileSync(new URL('../workflows/sara-v2-finance-command-processor.pilot.json', import.meta.url), 'utf8'))
  const prepare = exported.nodes.find(node => node.name === 'Priprav idempotentné zápisy')
  const run = new Function('$', '$json', prepare.parameters.jsCode)
  const open = Array(37).fill('')
  Object.assign(open, { 0: 'doc-1', 15: 'EUR', 18: 120, 20: 'Neoverené' })
  const claim = (commandId, bankTransactionId) => ({
    commandId, attempts: 1, type: 'MARK_PAID',
    payload: { documentIds: ['doc-1'], paymentDate: '2026-10-05', amount: 120, bankTransactionId },
  })
  const outputs = run(() => ({ first: () => ({ json: { rows: [claim('PAY-1', 'tx-1'), claim('PAY-2', 'tx-2')] } }) }),
    { values: [['Doklad ID'], open] })
  assert.equal(outputs[0].json.body.data[0].range, 'Doklady!U2:AK2')
  assert.equal(outputs[1].json.failed, true)
  assert.match(outputs[1].json.error, /uhradený inou platbou/)
  assert.equal(outputs[1].json.body, undefined)
})

test('NORA verifies mixed-label Gmail restores and never sends an Archive UID from INBOX', () => {
  const script = readFileSync(new URL('../../scripts/provision-command-worker.mjs', import.meta.url), 'utf8')
  const code = name => new Function('$', '$json', script.split('const ' + name + '=`')[1].split('`')[0])
  const linked = json => () => ({ item: { json } })
  const verifyGmail = code('verifyGmailTriageCode')
  const restore = linked({ state: 'INBOX' })
  assert.equal(verifyGmail(restore, { messages: [{ labelIds: ['INBOX'] }, { labelIds: ['DRAFT'] }] })
    [0].json.verifiedTriageState, 'INBOX')
  assert.throws(() => verifyGmail(restore, { messages: [{ labelIds: ['SENT'] }] }), /návrat/)
  const prepareImap = code('prepareImapMoveCode')
  assert.ok(prepareImap(restore, { email: { providerUid: '1500' } })[0].json.error)
  const archive = prepareImap(linked({ state: 'ARCHIVED' }), { email: { providerUid: '1500' } })[0].json
  assert.equal(archive.error, '')
  assert.equal(archive.sourceMailbox, 'INBOX')
  assert.equal(archive.targetMailbox, 'Archive')
  assert.ok(script.split('\n').find(line => line.includes('"Is IMAP move safe?":'))
    ?.includes('"Complete — unsafe IMAP move"'))
})

test('NORA builds the Gmail prompt and a draft with a valid MIME body separator', () => {
  const script = readFileSync(new URL('../../scripts/provision-command-worker.mjs', import.meta.url), 'utf8')
  const template = name => script.split('const ' + name + '=')[1].split('\x60')[1]
  const code = name => {
    const rendered = new Function('return \x60' + template(name) + '\x60')()
    return new Function('$', '$json', rendered)
  }
  const linked = json => () => ({ item: { json } })
  const prepared = code('prepareDraftCode')(linked({ command: 'Priprav odpoveď' }), {
    payload: {
      headers: [
        { name: 'From', value: 'Example <reply@example.test>' },
        { name: 'Subject', value: 'Stretnutie' },
        { name: 'Message-ID', value: '<reply-1@example.test>' },
      ],
      parts: [{ body: { data: Buffer.from('<p>O 10:00</p>').toString('base64url') } }],
    },
  })[0].json
  assert.match(prepared.requestBody.input[0].content[0].text, /O 10:00/)
  const draft = code('prepareGmailCode')(linked(prepared), { output_text: 'Ďakujem.\nPlatí.' })[0].json
  const mime = Buffer.from(draft.raw, 'base64url').toString()
  assert.match(mime, /^To: reply@example\.test\r\nSubject: Re: Stretnutie/)
  assert.match(mime, /In-Reply-To: <reply-1@example\.test>\r\n\r\nĎakujem\.\r\nPlatí\.$/)
  const createDraft = script.split('\n').find(line => line.includes('http("Gmail — create draft"'))
  const expression = createDraft?.match(/jsonBody:"=\{\{(.*?)\}\}"/)?.[1]
  assert.ok(expression)
  assert.doesNotMatch(expression, /\}\}/, 'Adjacent braces in the body close the n8n expression prematurely')
  const body = new Function('$json', 'return ' + expression)(draft)
  assert.deepEqual(JSON.parse(body), { message: { raw: draft.raw } })
})
