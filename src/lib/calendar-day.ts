export const bratislavaDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Bratislava',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const dateOnly = /^\d{4}-\d{2}-\d{2}$/

export function calendarEventOccursOn(event: { start: string; end: string; allDay: boolean }, day: string) {
  const start = Date.parse(event.start)
  const end = Date.parse(event.end)
  if (!Number.isFinite(start)) return false

  if (event.allDay && dateOnly.test(event.start)) {
    // Google stores all-day events as local dates with an exclusive end date.
    if (!dateOnly.test(event.end) || !Number.isFinite(end) || end <= start) return day === event.start
    return event.start <= day && day < event.end
  }

  const lastInstant = Number.isFinite(end) && end > start ? end - 1 : start
  return bratislavaDay.format(start) <= day && day <= bratislavaDay.format(lastInstant)
}
