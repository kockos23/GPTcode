import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

test('NORA snapshot starts at Bratislava midnight and spans fourteen local days', () => {
  const provisioner = readFileSync(new URL('../../scripts/provision-chief-of-staff-sync.mjs', import.meta.url), 'utf8')
  const code = provisioner.match(/const prepareCalendarsCode = `([^\x60]+)`/)?.[1]
  assert.ok(code)
  const day = {
    toUTC: () => ({ toISO: () => '2026-03-28T23:00:00.000Z' }),
    plus: ({ days }) => {
      assert.equal(days, 14)
      return { toUTC: () => ({ toISO: () => '2026-04-11T22:00:00.000Z' }) }
    },
  }
  const clock = {
    setZone: zone => {
      assert.equal(zone, 'Europe/Bratislava')
      return { startOf: unit => {
        assert.equal(unit, 'day')
        return day
      } }
    },
  }
  const input = { first: () => ({ json: { items: [{ id: 'primary', accessRole: 'owner' }] } }) }
  const [{ json }] = new Function('$input', '$now', code)(input, clock)
  const url = new URL(json.requestUrl)
  assert.equal(url.searchParams.get('timeMin'), '2026-03-28T23:00:00.000Z')
  assert.equal(url.searchParams.get('timeMax'), '2026-04-11T22:00:00.000Z')
})
