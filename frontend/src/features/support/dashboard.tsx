import { Tag, Network, Server, Database, Cloud, Headset, Inbox, Clock3, CircleCheck, Layers, Mail, ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Panel } from '../../ui.tsx'
import { WorkspaceError, workspaceApi } from '../../workspace-api.ts'
import { type Option, type Session } from './types.ts'
import { failure } from './shared.tsx'

type Totals = {open:number|null; closed:number|null; new:number|null; processing:number|null}

export function scopeQuery(org:string,group:string,tag:string) {
  const params = new URLSearchParams()
  if (org) params.set('organization',org)
  if (group) params.set('group',group)
  if (tag) params.set('tag',tag)
  return params.toString()
}

export function ProductLines({lines,organization,group,tag,choose,onExpired}:Session & {
  lines:Option[]; organization:string; group:string; tag:string
  choose:(id:string,tag:string)=>void
}) {
  const [page,setPage] = useState(()=>Math.max(0,Math.floor(lines.findIndex(l=>String(l.id)===group)/4)))
  const [totals,setTotals] = useState<Record<number,Totals|null>>({})
  const [draft,setDraft] = useState(tag)
  const last = Math.max(0,Math.ceil(lines.length/4)-1)
  const start = Math.min(page,last)*4
  useEffect(()=>{
    const controller = new AbortController()
    const pending = lines.slice(start,start+4)
    if (!pending.length) return
    const groups = pending.map(line=>line.id).join(',')
    const path = '/support/overview/lines?groups='+groups+'&'+scopeQuery(organization,'',tag)
    workspaceApi<Record<number,Totals|null>>(path,{signal:controller.signal})
      .then(result=>{
        if (!controller.signal.aborted) setTotals(old=>({...old,...result}))
      }).catch(reason=>{
        if (controller.signal.aborted) return
        if (reason instanceof WorkspaceError && reason.status===401) return onExpired()
        setTotals(old=>({...old,...Object.fromEntries(pending.map(line=>[line.id,null]))}))
      })
    return ()=>controller.abort()
  },[lines,organization,start,tag,onExpired])
  return <Panel title="Product lines" className="product-panel" description="Active tickets by Zammad group"
    action={<button className={'button '+(group?'secondary':'primary')} onClick={()=>choose('','')}><Layers size={15}/>All lines</button>}>
    <div className="line-body">
      <div className="line-grid">
        {lines.slice(start,start+4).map((line,i)=>{
          const icons:Record<string,typeof Server>={server:Server,desk:Headset,cloud:Cloud,storage:Database,network:Network}
          const Icon = icons[line.icon??'auto'] ?? (/desk|support/i.test(line.name)?Headset:/cloud/i.test(line.name)?Cloud:
            /storage|backup/i.test(line.name)?Database:/network/i.test(line.name)?Network:Server)
          const values = totals[line.id]
          const total = values?.new!=null && values.open!=null ? values.new+values.open : null
          const missing = values===undefined?'…':'—'
          return <button key={line.id} className={'line-card tone-'+(line.color?line.color-1:i)} aria-pressed={String(line.id)===group}
            onClick={()=>choose(String(line.id),tag)}>
            <span className="line-title"><Icon size={18}/><b>{line.name}</b><ChevronRight size={15}/></span>
            <span className="line-count"><strong>{total?.toLocaleString() ?? missing}</strong>{values===null?'Count unavailable':'Active'}</span>
            <span className="line-meter"><span style={{width:(total?100*(values?.new??0)/total:0)+'%'}}/>
              <span style={{width:(total?100*(values?.processing??0)/total:0)+'%'}}/></span>
            <span className="line-values"><span>New <b>{values?.new??missing}</b></span><span>Waiting <b>{values?.open!=null && values.processing!=null?Math.max(0,values.open-values.processing):missing}</b></span><span>Processing <b>{values?.processing??missing}</b></span></span>
          </button>
        })}
      </div>
      <div className="actions">
        <form className="actions line-tags" onSubmit={e=>{e.preventDefault();choose(group,draft.trim())}}>
          <Tag size={16}/><input aria-label="Zammad tag" placeholder="Filter by Zammad tag" value={draft}
            maxLength={64} onChange={e=>setDraft(e.target.value)}/>
          <button className="button secondary">Apply</button>
          {tag && <button type="button" className="button secondary" onClick={()=>choose(group,'')}>Clear tag</button>}
        </form>
        {last>0 && <><button className="button secondary" disabled={!start} onClick={()=>setPage(page-1)}>Previous</button>
          {start/4+1} / {last+1}
          <button className="button secondary" disabled={page>=last} onClick={()=>setPage(page+1)}>Next</button></>}
      </div>
    </div>
  </Panel>
}

export function TicketOverview({query,states,select,onExpired,scopeLabel}:Session & {
  query:string; states:Option[]; select:(id:string)=>void; scopeLabel:string
}) {
  const [counts,setCounts] = useState<Totals>()
  const [error,setError] = useState('')
  const [updated,setUpdated] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    workspaceApi<Totals>('/support/overview?'+query,{signal:controller.signal})
      .then(result => {
        if (controller.signal.aborted) return
        setCounts(result)
        setUpdated(new Date().toLocaleTimeString())
      }).catch(reason => {
        if (!controller.signal.aborted) setError(failure(reason,onExpired))
      })
    return () => controller.abort()
  },[query,onExpired])
  const waiting = counts?.open!=null && counts.processing!=null ? Math.max(0,counts.open-counts.processing) : 0
  return <Panel className="support-overview" title="Ticket overview"
    description={scopeLabel+' · Zammad'+(updated?' · '+updated:'')}>
    {error ? <p role="alert" className="notice">{error}</p> :
    <div className="ticket-kpis" aria-busy={!counts}>
      {(['new','processing','closed'] as const).map(key=>{
        const [label,hint,Icon] = {
          new:['New','Not opened yet',Mail],
          processing:['Processing','Open with a first reply',Inbox],
          closed:['Closed','Tickets closed',CircleCheck],
        }[key] as [string,string,typeof Mail]
        const option = states.find(row=>row.name.toLowerCase()===key)
        const count = counts?.[key]
        return <button key={key} className={'ticket-stat '+key} disabled={!option}
          onClick={()=>{if(option) select(String(option.id))}}>
          <span className="ticket-stat-icon"><Icon size={21}/></span>
          <span><b>{label}</b><strong>{count?.toLocaleString() ?? (counts?'—':'…')}</strong></span>
          <small>{count===null?'Unavailable':hint}</small>
          <ChevronRight size={16}/>
        </button>
      })}
    </div>}
    {waiting>0 && <button className="waiting-link" onClick={()=>select('active')}><Clock3 size={15}/>{waiting} open awaiting a first reply · View active tickets <ChevronRight size={14}/></button>}
  </Panel>
}
