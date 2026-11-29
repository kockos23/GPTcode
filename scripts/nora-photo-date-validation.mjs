export function isEventInstant(value) {
  if (typeof value !== "string") return false
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})$/.exec(value)
  if (!match || !Number.isFinite(Date.parse(value))) return false
  const [, year, month, day, hour, minute, seconds] = match
  const date = new Date(year + "-" + month + "-" + day + "T00:00:00Z")
  return date.getUTCFullYear() === Number(year) && date.getUTCMonth() + 1 === Number(month) &&
    date.getUTCDate() === Number(day) && Number(hour) < 24 && Number(minute) < 60 && Number(seconds ?? 0) < 60
}
