export function selectRpmPlan(snapshot, today, localDay, clock) {
  const clean = value => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 125)
  const status = value => clean(value).normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase()
  const terminal = value => /^(HOTOVO|HOTOVE|ZRUSEN|DOKONCEN|DONE|CANCEL|FAILED|ARCHIV|ZAMIETN)/.test(status(value))
  const deadline = value => {
    const text = clean(value)
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text
    const parts = /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/.exec(text)
    return parts ? [parts[3], parts[2].padStart(2,"0"), parts[1].padStart(2,"0")].join("-") : ""
  }
  const rank = value => ({P0:0,P1:1,TERAZ:0,DOLEZITE:1}[status(value)] ?? 2)
  const tasks = (snapshot.tasks ?? []).filter(item => clean(item.title) && !terminal(item.status))
    .map(item => ({...item, due:deadline(item.deadline)}))
    .filter(item => item.due && item.due <= today)
    .sort((a,b) => Number(a.due !== today)-Number(b.due !== today) || rank(a.priority)-rank(b.priority) || a.due.localeCompare(b.due))
  const portfolioDecision = (snapshot.decisions ?? []).filter(item=>clean(item.command))
    .sort((a,b)=>(deadline(a.deadline)||"9999-12-31").localeCompare(deadline(b.deadline)||"9999-12-31"))[0]
  const decision = (snapshot.commands ?? []).find(item => clean(item.command) &&
    /^(WAITING_APPROVAL|CAKA NA SCHVALENIE|CAKA NA ROZHODNUTIE)$/.test(status(item.status)))
  const project = (snapshot.workQueue ?? []).filter(item => item.projectId && clean(item.title) && rank(item.priority)<2 &&
    !terminal(item.status) && /^(READY|NOVE|NEW|ROZPRACOVANE|RUNNING|PLANNED)$/.test(status(item.status)))
    .sort((a,b) => rank(a.priority)-rank(b.priority))[0]
  const seen = new Set()
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/
  const events = (snapshot.calendar ?? []).map(event => ({...event, from:Date.parse(event.start), to:Date.parse(event.end)}))
    .filter(event => {
      if (!Number.isFinite(event.from)) return false
      if (event.allDay && dateOnly.test(event.start)) {
        // Google Calendar uses an exclusive end date for all-day events.
        if (!dateOnly.test(event.end) || !Number.isFinite(event.to) || event.to <= event.from) return today === event.start
        return event.start <= today && today < event.end
      }
      const last = Number.isFinite(event.to) && event.to > event.from ? event.to - 1 : event.from
      return localDay(new Date(event.from)) <= today && today <= localDay(new Date(last))
    })
    .filter(event => {
      const key = JSON.stringify([clean(event.title).toLowerCase(),event.from,event.to])
      if (seen.has(key)) return false
      seen.add(key)
      return true
    }).sort((a,b) => Number(b.allDay)-Number(a.allDay) || a.from-b.from)
  const timedEvents = events.filter(event => !event.allDay)
  const timed = timedEvents[0]
  const conflicts = []
  for (let i=0; i<timedEvents.length && conflicts.length<2; i++) {
    const a = timedEvents[i]
    for (const b of timedEvents.slice(i+1)) {
      if (b.from >= a.to) break
      if (b.to > b.from && a.to > a.from) {
        conflicts.push("Prekrytie o "+clock(new Date(b.from))+" · "+clean(a.title,35)+" / "+clean(b.title,35))
        break
      }
    }
  }
  const task = tasks[0]
  let outcome = []
  if (task?.due === today) outcome = [clean(task.title),"Splniť dnešný termín.","Otvor úlohu a vyhraď si čas na dokončenie."]
  else if (portfolioDecision) outcome = [clean(portfolioDecision.command),"Projekt čaká na tvoje rozhodnutie.","Otvor Rozhodnutia a vyber ďalší postup."]
  else if (decision) outcome = [clean(decision.command),"Ďalší krok čaká na tvoje schválenie.","Otvor Command Center a rozhodni o návrhu."]
  else if (task) outcome = [clean(task.title),"Termín "+task.due+" už uplynul.","Otvor úlohu a urči najbližší krok."]
  else if (project) outcome = [clean(project.title),"Je to otvorený krok prioritného projektu.","Otvor projekt a začni týmto krokom."]
  else if (timed) outcome = ["Pripraviť sa na "+clean(timed.title),"Stretnutie má pevný čas o "+clock(new Date(timed.from))+".","Spíš jeden výsledok, ktorý chceš zo stretnutia."]
  return {events,timed,conflicts,outcome}
}

if (process.argv.includes("--apply") || process.argv.includes("--check-live")) {
  const base = process.env.N8N_BASE_URL.replace(/\/$/, "")
  async function request(body) {
    const response = await fetch(base+"/api/v1/workflows/ZSLQjHV7ofqoCPhb",{
      method:body?"PUT":"GET",headers:{"X-N8N-API-KEY":process.env.N8N_API_KEY,"content-type":"application/json"},
      body:body&&JSON.stringify(body),signal:AbortSignal.timeout(15000),
    })
    if (!response.ok) throw new Error("n8n HTTP "+response.status)
    return response.json()
  }
  const workflow = await request()
  const node = workflow.nodes.find(n=>n.name==="RPM — zostav ranný briefing")
  const sync = workflow.nodes.find(n=>n.name==="Convex — synchronizuj Chief of Staff")
  const code = node?.parameters.jsCode ?? ""
  const start = [code.indexOf("const {events,timed,conflicts,outcome} ="),code.indexOf("const events = snapshot.calendar")]
    .filter(index=>index>=0).sort((a,b)=>a-b)[0] ?? -1
  const end = code.indexOf("state.rpmSentDate = today;")
  if (!workflow.active || start<0 || end<=start || !code.includes("const picture = (") ||
      !String(sync?.parameters.url).endsWith("/integrations/n8n/chief-of-staff/snapshot")) throw new Error("Unexpected RPM workflow layout")
  sync.parameters.url += "?rpm=1"
  node.parameters.jsCode = code.slice(0,start)+`
const rpm = $json.rpm || {};
const planning = {calendar:snapshot.calendar,tasks:rpm.tasks,commands:rpm.approvals,decisions:rpm.decisions,workQueue:rpm.projects};
const {events,timed,conflicts,outcome} = (${selectRpmPlan.toString()})(planning,today,d=>dateFormat.format(d),d=>clock.format(d));
const lines = ['Dobré ráno, Tomáš','NORA · '+today,'','Dnešné výsledky'];
if (outcome.length) lines.push('Výsledok: '+outcome[0],'Dôvod: '+outcome[1],'Akcia: '+outcome[2]);
else lines.push('Vyber si jeden konkrétny výsledok na dnes.');
if (!$json.rpm) lines.push('Aktuálne úlohy a rozhodnutia sa nepodarilo načítať.');
lines.push('','Dnes v kalendári',...conflicts);
for (const event of events.slice(0,5)) {
  const time = event.allDay ? 'Celý deň' : clock.format(new Date(event.from))+
    (event.to>event.from ? ' – '+clock.format(new Date(event.to)) : '');
  lines.push('• '+time+' · '+clip(event.title,70));
}
if (!events.length) lines.push('Dnes nemáš v načítaných kalendároch žiadne udalosti.');
if (events.length>5) lines.push('Ďalšie udalosti: '+(events.length-5));
`+code.slice(end)
  new Function(node.parameters.jsCode)
  if (process.argv.includes("--apply")) {
    const {name,nodes,connections,settings} = workflow
    await request({name,nodes,connections,settings})
    const live = await request()
    console.log(JSON.stringify({active:live.active,versionMatches:live.activeVersionId===live.versionId,
      installed:live.nodes.find(n=>n.name===node.name)?.parameters.jsCode.includes("function selectRpmPlan")}))
  } else console.log("Live formatter validated")
}
