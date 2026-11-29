import { randomUUID } from "node:crypto"

const base = process.env.N8N_BASE_URL.replace(/\/$/, "")
const path = "/api/v1/workflows/R0bTgnf4bcPX41tG"
async function request(body) {
  const response = await fetch(base + path, {
    method: body ? "PUT" : "GET",
    headers: { "X-N8N-API-KEY": process.env.N8N_API_KEY, "content-type": "application/json" },
    body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new Error("n8n HTTP " + response.status)
  return response.json()
}
const prepare = "Priprav idempotentné zápisy"
const write = "Sheets — vykonaj príkaz"
const complete = "Convex — potvrď príkaz"
const check = "Vyžaduje zápis do registra?"
const acknowledge = "Convex — doklad už bol uhradený"
const workflow = await request()
const source = workflow.nodes.find(node => node.name === prepare)
const callback = workflow.nodes.find(node => node.name === complete)
const code = source?.parameters.jsCode
const guard = "throw new Error(`Príkaz ${command.commandId}: doklad je už uhradený`);"
if (!workflow.active || !code?.includes(guard) || !callback || workflow.connections[prepare]?.main?.[0]?.[0]?.node !== write ||
    workflow.nodes.some(node => [check, acknowledge].includes(node.name))) throw new Error("Unexpected production workflow layout")
const revised = code.replace(guard, "continue;")
const plan = new Function("$", "$json", revised)
const paid = Array(37).fill("")
Object.assign(paid,{0:"TEST-PAID",18:10,20:"Uhradené",35:10})
const open = Array(37).fill("")
Object.assign(open,{0:"TEST-OPEN",15:"EUR",18:10,20:"Neoverené"})
const command = (id,documentIds) => ({commandId:id,attempts:1,type:"MARK_PAID",payload:{documentIds,paymentDate:"2026-11-27"}})
const claims = [command("CMD-PAID",["TEST-PAID"]),command("CMD-OPEN",["TEST-OPEN"])]
const result = plan(()=>({first:()=>({json:{rows:claims}})}),{values:[["Doklad ID"],paid,open]})
if (result.length!==2 || result[0].json.body.data.length!==0 || result[1].json.body.data[0]?.range!=="Doklady!U3:AK3") {
  throw new Error("Paid no-op / unpaid write regression")
}
source.parameters.jsCode = revised
const edge = node => ({node,type:"main",index:0})
const noop = structuredClone(callback)
noop.id = randomUUID()
noop.name = acknowledge
noop.position = [callback.position[0],callback.position[1]+160]
noop.parameters.jsonBody = "={{ JSON.stringify({commandId:$json.commandId,attempt:$json.attempt,ok:true,message:'Doklad už bol uhradený. Register ostal bez zmeny.'}) }}"
workflow.nodes.push(noop,{
  id:randomUUID(),name:check,type:"n8n-nodes-base.if",typeVersion:2.2,
  position:[source.position[0]+180,source.position[1]],
  parameters:{options:{},conditions:{options:{caseSensitive:true,typeValidation:"strict",version:2},combinator:"and",
    conditions:[{id:randomUUID(),leftValue:"={{ $json.body.data.length > 0 }}",rightValue:true,operator:{type:"boolean",operation:"true",singleValue:true}}]}},
})
workflow.connections[prepare] = {main:[[edge(check)]]}
workflow.connections[check] = {main:[[edge(write)],[edge(acknowledge)]]}
if (process.argv.includes("--apply")) {
  const {name,nodes,connections,settings} = workflow
  await request({name,nodes,connections,settings})
  const saved = await request()
  console.log(JSON.stringify({active:saved.active,versionMatches:saved.activeVersionId===saved.versionId,hasNoop:saved.nodes.some(n=>n.name===acknowledge)}))
} else console.log("Synthetic checks passed; production was not updated")
