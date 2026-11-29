import { execFileSync } from "node:child_process"
import { renderRpmCard } from "./rpm-card-renderer.mjs"

const atlas = {}
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 áäčďéíĺľňóôŕšťúýžÁÄČĎÉÍĹĽŇÓÔŔŠŤÚÝŽ.,:;!?/–—·•„“()-+@%&"
for (const character of new Set(alphabet)) {
  const glyph = execFileSync("magick", ["-size","14x26","xc:black","-font","DejaVu-Sans-Mono",
    "-pointsize","21","-fill","white","-gravity","center","-annotate","+0+0",character,"-depth","8","gray:-"])
  if (glyph.length !== 14 * 26) throw new Error("Invalid glyph dimensions")
  atlas[character] = glyph.toString("base64")
}

const base = process.env.N8N_BASE_URL.replace(/\/$/, "")
const url = base + "/api/v1/workflows/ZSLQjHV7ofqoCPhb"
async function request(body) {
  const response = await fetch(url,{method:body?"PUT":"GET",
    headers:{"X-N8N-API-KEY":process.env.N8N_API_KEY,"content-type":"application/json"},
    body:body&&JSON.stringify(body),signal:AbortSignal.timeout(20000)})
  if (!response.ok) throw new Error("n8n HTTP " + response.status)
  return response.json()
}
const current = await request()
const render = current.nodes.find(node=>node.name==="RPM — zostav ranný briefing")
const send = current.nodes.find(node=>node.name==="Telegram — ranný RPM briefing")
const original = "return [{json:{text:lines.join('\\n')}}];"
const photoStart = render?.parameters.jsCode.indexOf("\nconst picture = (") ?? -1
if (!current.active || (!render?.parameters.jsCode.includes(original) && photoStart === -1) || !send?.credentials?.telegramApi) {
  throw new Error("Unexpected production briefing layout")
}
const formatter = photoStart === -1 ? render.parameters.jsCode : render.parameters.jsCode.slice(0,photoStart) + original
render.parameters.jsCode = formatter.replace(original, `
const picture = (${renderRpmCard.toString()})(lines.join('\\n'), ${JSON.stringify(atlas)});
return [{json:{caption:'Ranný RPM briefing · '+today+'\\n'+
  (timed ? 'Prvá udalosť o '+clock.format(new Date(timed.start)) : 'Dnešné priority a kalendár')+
  '\\nhttps://kockos23.github.io/GPTcode/'},
  binary:{data:{data:picture.toString('base64'),mimeType:'image/png',fileExtension:'png',fileName:'nora-rpm.png'}}}];
`)
send.parameters = {resource:"message",operation:"sendPhoto",chatId:send.parameters.chatId,
  binaryData:true,binaryPropertyName:"data",additionalFields:{caption:"={{ $json.caption }}",appendAttribution:false}}
const {name,nodes,connections,settings} = current
await request({name,nodes,connections,settings})
const saved = await request()
console.log(JSON.stringify({active:saved.active,photo:saved.nodes.find(node=>node.name===send.name)?.parameters.operation==="sendPhoto",
  versionMatches:saved.activeVersionId===saved.versionId}))
