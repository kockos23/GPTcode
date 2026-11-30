export function buildCalendarEvent(command) {
  const input = JSON.parse(command.contextId)
  const title = typeof input?.title === "string" ? input.title.trim() : ""
  if (!title || title.length > 300) throw new Error("Neplatný názov udalosti.")
  const format = new Intl.DateTimeFormat("sv-SE",{
    timeZone:"Europe/Bratislava",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23",
  })
  const localToIso = value => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error("Doplň platný dátum a čas.")
    const nominal = Date.parse(value+"Z")
    const matches = [60,120].map(offset=>new Date(nominal-offset*60000))
      .filter(date=>Number.isFinite(date.getTime()) && format.format(date).replace(" ","T")===value)
    if (matches.length!==1) throw new Error("Čas je neplatný alebo nejednoznačný po zmene času.")
    return matches[0].toISOString()
  }
  const start = localToIso(input.start)
  const end = localToIso(input.end)
  if (end<=start) throw new Error("Koniec udalosti musí byť po začiatku.")
  const commandId = String(command.commandId)
  if (!/^[a-zA-Z0-9_-]{5,100}$/.test(commandId)) throw new Error("Neplatné ID príkazu.")
  return {
    id:"nora"+Array.from(commandId,character=>character.charCodeAt(0).toString(16).padStart(2,"0")).join(""),
    summary:title,
    start:{dateTime:start,timeZone:"Europe/Bratislava"},
    end:{dateTime:end,timeZone:"Europe/Bratislava"},
    extendedProperties:{private:{noraCommandId:commandId}},
  }
}

export function buildCalendarCompletion(command, event) {
  const verified = event.extendedProperties?.private?.noraCommandId === command.commandId && event.status !== "cancelled"
  return {
    commandId: command.commandId,
    worker: "NORA_COMMAND_WORKER",
    attempt: command.attempt,
    outcome: verified ? "DONE" : "FAILED",
    result: verified && event.htmlLink ? "Udalosť je v kalendári: " + event.htmlLink : undefined,
    error: verified ? undefined : "Google Kalendár nepotvrdil vytvorenie udalosti.",
  }
}
