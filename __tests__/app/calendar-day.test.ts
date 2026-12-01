import { describe, expect, it } from 'vitest'
import { calendarEventOccursOn } from '../../src/lib/calendar-day'

describe('Bratislava calendar day', () => {
  it('shows a one-day event only on its date', () => {
    const event = { start: '2026-12-04', end: '2026-12-05', allDay: true }
    expect(calendarEventOccursOn(event, '2026-12-04')).toBe(true)
    expect(calendarEventOccursOn(event, '2026-12-05')).toBe(false)
  })

  it('includes every covered date of a multi-day event across daylight saving time', () => {
    const event = { start: '2026-03-28', end: '2026-03-31', allDay: true }
    expect(['2026-03-27', '2026-03-28', '2026-03-29', '2026-03-30', '2026-03-31']
      .map(day => calendarEventOccursOn(event, day))).toEqual([false, true, true, true, false])
  })

  it('excludes a timed event from the next day when it ends exactly at local midnight', () => {
    const event = { start: '2026-07-14T20:00:00Z', end: '2026-07-14T22:00:00Z', allDay: false }
    expect(calendarEventOccursOn(event, '2026-07-14')).toBe(true)
    expect(calendarEventOccursOn(event, '2026-07-15')).toBe(false)
    expect(calendarEventOccursOn({ ...event, end: '2026-07-14T22:00:01Z' }, '2026-07-15')).toBe(true)
  })

  it('uses the start day for events with a missing end and hides events with an invalid start', () => {
    expect(calendarEventOccursOn({ start: '2026-12-04', end: '', allDay: true }, '2026-12-04')).toBe(true)
    expect(calendarEventOccursOn({ start: '2026-12-03T23:15:00Z', end: '', allDay: false }, '2026-12-04')).toBe(true)
    expect(calendarEventOccursOn({ start: '', end: '', allDay: true }, '2026-12-04')).toBe(false)
  })
})
