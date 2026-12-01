import { makeFunctionReference } from 'convex/server'
import { useMutation,useQuery } from 'convex/react'
import { AlertCircle,Archive,Check,ChevronDown,ChevronUp,Clock3,History,LoaderCircle,RefreshCw,X } from 'lucide-react'
import { useEffect,useMemo,useState } from 'react'

type Event={fromStatus:string;toStatus:string;actor:string;note:string;createdAt:number}
type Command={id:string;command:string;intent:string;targetApp:string;approval:string;status:string;agent:string;result:string;error:string;attempt:number;createdAt:number;updatedAt:number;startedAt?:number;completedAt?:number;archivedAt?:number;events:Event[]}
const api={overview:makeFunctionReference<'query',{limit?:number},Command[]>('commandLifecycle:overview'),decide:makeFunctionReference<'mutation',{commandId:string;decision:'APPROVE'|'CANCEL'|'RETRY'},{ok:boolean;status:string}>('commandLifecycle:decide'),archive:makeFunctionReference<'mutation',{commandId:string},{ok:boolean}>('commandLifecycle:archive')}
const labels:Record<string,string>={NEW:'Nové',PLANNED:'Naplánované',RUNNING:'Spracúva sa',WAITING_APPROVAL:'Čaká na schválenie',DONE:'Hotovo',FAILED:'Zlyhalo',CANCELLED:'Zrušené'}
const icons:Record<string,typeof Clock3>={NEW:Clock3,PLANNED:Clock3,RUNNING:LoaderCircle,WAITING_APPROVAL:AlertCircle,DONE:Check,FAILED:AlertCircle,CANCELLED:X}
const terminal=(status:string)=>['DONE','FAILED','CANCELLED'].includes(status)

function CommandResult({command}:{command:Command}) {
  const prefix='Udalosť je v kalendári: '
  const url=command.result.startsWith(prefix) ? command.result.slice(prefix.length) : ''
  if(command.intent==='CREATE_CALENDAR_EVENT'&&command.status==='DONE'&&/^https:\/\/(calendar|www)\.google\.com\/(?:calendar\/)?event\?/.test(url)){
    return <a href={url} target="_blank" rel="noreferrer">Otvoriť vytvorenú udalosť v Kalendári</a>
  }
  return command.result
}

export function CommandActivity({highlightId,onlyHighlighted=false}:{highlightId?:string;onlyHighlighted?:boolean}){
  const commands=useQuery(api.overview,{limit:20})
  const decide=useMutation(api.decide)
  const archive=useMutation(api.archive)
  const [busy,setBusy]=useState('')
  const [expanded,setExpanded]=useState(false)
  const [history,setHistory]=useState(false)
  const [error,setError]=useState('')
  const current=useMemo(()=>commands?.find(item=>item.id===highlightId&&!item.archivedAt)
    ?? (onlyHighlighted?undefined:commands?.find(item=>!item.archivedAt)),[commands,highlightId,onlyHighlighted])
  const close=()=>{setExpanded(false);setHistory(false)}
  useEffect(()=>{
    if(!history&&!expanded) return
    const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape') close()}
    window.addEventListener('keydown',onKey)
    return()=>window.removeEventListener('keydown',onKey)
  },[history,expanded])
  const act=async(id:string,decision:'APPROVE'|'CANCEL'|'RETRY')=>{
    setBusy(id);setError('')
    try{if(!(await decide({commandId:id,decision})).ok) setError('Stav príkazu sa zmenil. Skontroluj aktuálny detail.')}
    catch{setError('Akciu sa nepodarilo uložiť. Skús znova.')}
    finally{setBusy('')}
  }
  const hide=async(id:string)=>{
    setBusy(id);setError('')
    try{if((await archive({commandId:id})).ok) close();else setError('Príkaz sa nepodarilo archivovať.')}
    catch{setError('Príkaz sa nepodarilo archivovať. Skús znova.')}
    finally{setBusy('')}
  }
  if(!commands?.length||(onlyHighlighted&&!current))return null
  const CurrentIcon=(current&&icons[current.status])??Clock3
  const visible=history?commands:expanded&&current?[current]:[]
  return <section className="command-activity">
    {current ? <div className="command-activity-summary"><span className={'command-status '+current.status.toLowerCase()}><CurrentIcon className={current.status==='RUNNING'?'spin':''} size={13}/>{labels[current.status]??current.status}</span><strong>{current.command}</strong><small>{current.result||'Stav sa aktualizuje z vykonávacej fronty.'}</small><button type="button" onClick={()=>{setHistory(false);setExpanded(value=>!value)}}>{expanded?<ChevronUp size={14}/>:<ChevronDown size={14}/>} Detail</button><button type="button" onClick={()=>{setHistory(value=>!value);setExpanded(false)}}><History size={14}/> História</button>{terminal(current.status)&&<button className="command-archive" type="button" title="Archivovať a skryť" disabled={Boolean(busy)} onClick={()=>void hide(current.id)}><Archive size={14}/>Archivovať</button>}</div> : <button className="text-link" type="button" onClick={()=>setHistory(true)}><History size={14}/> História príkazov</button>}
    {error&&<p className="command-feedback error" role="alert">{error}</p>}
    {visible.length>0&&<div className="command-modal-backdrop" onClick={()=>{setExpanded(false);setHistory(false)}}><div className="command-modal" role="dialog" aria-modal="true" aria-label={history?"História príkazov":"Detail príkazu"} onClick={event=>event.stopPropagation()}><div className="command-history-heading"><div><small>Command Center</small><strong>{history?'História príkazov':'Detail príkazu'}</strong></div><button type="button" onClick={()=>{setExpanded(false);setHistory(false)}} autoFocus><X size={16}/>Zavrieť</button></div>{error&&<p className="command-feedback error" role="alert">{error}</p>}<div className="command-activity-list">{visible.map(command=>{const Icon=icons[command.status]??Clock3;return <article key={command.id} className={highlightId===command.id?'highlighted':''}><div className="command-activity-top"><span className={'command-status '+command.status.toLowerCase()}><Icon className={command.status==='RUNNING'?'spin':''} size={13}/>{labels[command.status]??command.status}</span><small>{command.id}{command.archivedAt?' · archivovaný':''}{command.attempt>0?' · pokus '+command.attempt+'/3':''}</small></div><strong>{command.command}</strong><p>{command.targetApp} · {command.agent}</p>{command.result&&<div className="command-result"><CommandResult command={command}/></div>}{command.error&&<div className="task-error">{command.error}</div>}<div className="command-timeline">{command.events.slice(-5).map((event,index)=><span key={event.createdAt+'-'+index}><i/>{labels[event.toStatus]??event.toStatus}<small>{new Date(event.createdAt).toLocaleTimeString('sk-SK',{hour:'2-digit',minute:'2-digit'})}</small></span>)}</div><div className="command-decision-actions">{command.status==='WAITING_APPROVAL'&&<button className="button-primary" disabled={busy===command.id} onClick={()=>void act(command.id,'APPROVE')}><Check size={13}/>Schváliť vykonanie</button>}{command.status==='FAILED'&&command.attempt<3&&<button className="button-secondary" disabled={busy===command.id} onClick={()=>void act(command.id,'RETRY')}><RefreshCw size={13}/>Skúsiť znova</button>}{!['DONE','CANCELLED'].includes(command.status)&&<button className="text-link" disabled={busy===command.id} onClick={()=>void act(command.id,'CANCEL')}><X size={13}/>Zrušiť</button>}</div></article>})}</div></div></div>}
  </section>
}
