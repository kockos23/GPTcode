import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { buildCalendarCompletion } from '../../scripts/calendar-command-payload.mjs'

const source = fs.readFileSync(new URL('../../scripts/build-nora-calendar-workflow.mjs', import.meta.url), 'utf8')

test('NORA calendar writes are owner-approved and primary-only', () => {
  assert.match(source, /ownerChat/)
  assert.match(source, /calendarPending/)
  assert.match(source, /CONFIRM/)
  assert.match(source, /Odpovedz ÁNO alebo ZRUŠ/)
  assert.doesNotMatch(source, /calendars\/\{\{/)
  assert.equal((source.match(/calendars\/primary/g) || []).length, 3)
})

test('calendar payloads are prepared before HTTP execution', () => {
  assert.match(source, /Prepare Calendar Create Body/)
  assert.match(source, /Prepare Calendar Find Request/)
  assert.match(source, /Prepare Calendar Move Body/)
  assert.equal((source.match(/body: '=\{\{ \$json\.requestBody \}\}'/g) || []).length, 2)
})

test('nested photo request schema does not close the n8n expression prematurely', () => {
  const photoSource = fs.readFileSync(new URL('../../scripts/add-nora-calendar-photo.mjs', import.meta.url), 'utf8')
  const template = photoSource.match(/^const photoRequestExpression = (`[^`]+`)$/m)?.[1]
  assert.ok(template)
  const body = { text: { format: { schema: { properties: { title: { type: 'string' } } } } } }
  const expression = new Function('body', `return ${template}`)(body)
  assert.doesNotMatch(expression.slice(0, -2), /\}\}/)
  const image = 'data:image/png;base64,TEST'
  const request = JSON.parse(new Function('$json', `return ${expression.slice(3, -2)}`)({ image }))
  assert.match(photoSource, /request\.parameters\.jsonBody = photoRequestExpression/)
  assert.match(photoSource, /jsonBody: photoRequestExpression/)
  assert.deepEqual(request.text, body.text)
  assert.equal(request.input[0].content[0].image_url, image)
})

test('calendar completion reports success without an error and rejects unrelated or cancelled events', () => {
  const command = { commandId: 'nora-fixture', attempt: 2 }
  const event = {
    extendedProperties: { private: { noraCommandId: command.commandId } },
    status: 'confirmed', htmlLink: 'https://calendar.google.com/calendar/event?eid=fixture',
  }
  const payload = JSON.parse(JSON.stringify(buildCalendarCompletion(command, event)))
  assert.deepEqual(payload, {
    commandId: command.commandId, attempt: 2, worker: 'NORA_COMMAND_WORKER',
    outcome: 'DONE', result: 'Udalosť je v kalendári: ' + event.htmlLink,
  })
  for (const failedEvent of [{ ...event, extendedProperties: {} }, { ...event, status: 'cancelled' }]) {
    const failed = buildCalendarCompletion(command, failedEvent)
    assert.equal(failed.outcome, 'FAILED')
    assert.equal(failed.result, undefined)
    assert.match(failed.error, /nepotvrdil/)
  }
})

test('relative dates receive a live Bratislava clock and moves preserve duration', () => {
  assert.match(source, /CURRENT_DATETIME_EUROPE_BRATISLAVA/)
  assert.match(source, /setZone\("Europe\/Bratislava"\)/)
  assert.match(source, /oldEnd-oldStart/)
  assert.match(source, /rows\.length!==1/)
})

test('one approval can create multiple rich events', () => {
  assert.match(source, /calendarEvents/)
  assert.match(source, /events\.map\(event/)
  assert.match(source, /description:event\.description/)
  assert.match(source, /location:event\.location/)
  assert.match(source, /slice\(0,8000\)/)
  assert.match(source, /Calendar Event Extractor/)
  assert.match(source, /Extract EVERY distinct event/)
  assert.match(source, /expectedDates/)
})

test('short Slovak voice confirmations tolerate STT variants', () => {
  assert.match(source, /language: 'sk'/)
  assert.match(source, /isShortVoice/)
  assert.match(source, /ah nao/)
  assert.match(source, /voiceConfirm/)
})

test('explicit time ranges override model-default durations', () => {
  assert.match(source, /const ranges=/)
  assert.match(source, /endMinutes-startMinutes/)
  assert.match(source, /events\[index\]\.end=/)
})
