const DAY = /^\d{4}-\d{2}-\d{2}$/
const bratislavaDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Bratislava", year: "numeric", month: "2-digit", day: "2-digit",
})

function nextDay(day) {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

export function eventCoversBratislavaDay(event, day) {
  if (!DAY.test(day)) return false
  const start = String(event?.start ?? "")
  const end = String(event?.end ?? "")
  if (event?.allDay || (DAY.test(start) && (end === "" || DAY.test(end)))) {
    if (!DAY.test(start)) return false
    const exclusiveEnd = DAY.test(end) && end > start ? end : nextDay(start)
    return start <= day && day < exclusiveEnd
  }
  const startMs = Date.parse(start)
  if (!Number.isFinite(startMs)) return false
  const endMs = Date.parse(end)
  const last = new Date(Number.isFinite(endMs) ? Math.max(startMs, endMs - 1) : startMs)
  return bratislavaDay.format(new Date(startMs)) <= day && bratislavaDay.format(last) >= day
}
