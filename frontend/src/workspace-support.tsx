import { useData, type Incident } from './workspace-operations.tsx'
import { SlaTime, useTicketSync } from './support-sync.tsx'
import { Headset, Inbox, Clock3, CircleCheck, Layers, Mail, ChevronRight, Search, Plus, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Badge, Empty, Heading, Panel } from './ui.tsx'
import { href } from './navigation.ts'
import { workspaceApi, WorkspaceError } from './workspace-api.ts'
import { type Option, type Queue, type Detail, type Session } from './features/support/types.ts'
import { failure, options } from './features/support/shared.tsx'
import { RequesterFields, encodeTicketFile, TicketFiles, routeFields } from './features/support/composer.tsx'
import { scopeQuery, ProductLines, TicketOverview } from './features/support/dashboard.tsx'
import { TicketTimeline } from './features/support/timeline.tsx'

function Priority({ value }: { value: string }) {
  const tone = /critical|urgent|p1/i.test(value) ? 'red' : /high|p2/i.test(value) ? 'orange'
    : /normal|medium|p3/i.test(value) ? 'blue' : 'slate'
  return <span className={'badge ' + tone}><i />{value || '—'}</span>
}

export function TicketCenter({ service, selected, onExpired, incidentId }: Session & { service: boolean; selected?: string; incidentId?:string }) {
  const {data:source,error:linkError}=useData<Incident>(incidentId?'/incidents/'+encodeURIComponent(incidentId):'',0,onExpired)
  const [files,setFiles] = useState<File[]>([])
  const [data, setData] = useState<Queue>()
  const [detail, setDetail] = useState<Detail>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [groupFilter,setGroupFilter] = useState('')
  const [tag,setTag] = useState('')
  const [lines,setLines] = useState<Option[]>([])
  const [refresh,setRefresh] = useState(0)
  const [priorityFilter,setPriorityFilter] = useState('')
  const [from,setFrom] = useState('')
  const [until,setUntil] = useState('')
  const [unmapped, setUnmapped] = useState(false)
  const [filter, setFilter] = useState('')
  const [state, setState] = useState('active')
  const [states,setStates] = useState<Option[]>([])
  const [customerNames,setCustomerNames] = useState<Record<string,string>>({})
  useEffect(() => {
    if (!service) return
    const controller = new AbortController()
    workspaceApi<{slug:string;name:string}[]>('/tenants',{signal:controller.signal})
      .then(rows => setCustomerNames(Object.fromEntries(rows.map(r => [r.slug,r.name]))))
      .catch(reason => {if(!controller.signal.aborted) setError(failure(reason,onExpired))})
    return () => controller.abort()
  },[service,onExpired])
  const [organization, setOrganization] = useState('')
  function changeScope(next: string, org: string) {
    setPage(1)
    setFilter('')
    setPriorityFilter('')
    setFrom('')
    setUntil('')
    setNotice('')
    setOrganization(org)
    setState(next)
    setData(undefined)
    setDetail(undefined)
    setRevision(value => value + 1)
    location.hash = href('support')
  }
  const [loading,setLoading] = useState(false)
  const [drafts,setDrafts] = useState<Record<string,string>>({})
  const [replyFiles,setReplyFiles] = useState<Record<string,File[]>>({})
  const [unconfirmed,setUnconfirmed] = useState<Record<string,boolean>>({})
  const reload = useCallback(()=>{setRefresh(v=>v+1);setRevision(v=>v+1)},[])
  const creating = selected === 'new'
  useEffect(()=>{if(!creating)setFiles([])},[creating])
  const id = selected && /^\d+$/.test(selected) ? selected : ''
  useEffect(()=>{setReplyFiles({})},[id])
  const drafting = ['public','internal'].some(channel=>drafts[id+channel] || replyFiles[id+channel]?.length)
  const syncLabel = useTicketSync(creating || busy || loading || (!!id && drafting),reload,onExpired)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    const request = { signal: controller.signal }
    Promise.all([workspaceApi<Queue>('/support/tickets?page=' + page + '&state=' + state + '&' + scopeQuery(organization,groupFilter,tag), request),
      id ? workspaceApi<Detail>('/support/tickets/' + id, request) : undefined]).then(([queue, thread]) => {
      if (controller.signal.aborted) return
      setLines(old=>JSON.stringify(old)===JSON.stringify(queue.lines)?old:queue.lines??[])
      setStates(queue.states)
      setData(queue)
      setDetail(thread)
      setError('')
    }).catch(reason => {
      if (controller.signal.aborted) return
      setData(undefined)
      setDetail(undefined)
      setError(failure(reason, onExpired))
    }).finally(()=>{if(!controller.signal.aborted)setLoading(false)})
    return () => controller.abort()
  }, [page, id, revision, state, organization, groupFilter, tag, onExpired])

  async function submit(event: FormEvent<HTMLFormElement>, action: 'new' | 'reply') {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const formData = new FormData(form)
    const fields = Object.fromEntries(formData)
    const mode = form.dataset.channel
    const key = id + mode
    const internal = mode === 'internal'
    const email = service && action === 'reply' && !internal
    if (action === 'reply' && String(detail?.ticket.id) !== id) return
    if (email && (!detail?.recipient || mode !== 'public')) return
    if (action === 'reply' && unconfirmed[key] &&
      !window.confirm('The last reply may already be in Zammad. Have you refreshed and confirmed it is missing? Send again?')) return
    const notifyIncident = action==='new' && incidentId ? Number(incidentId) : undefined
    if(notifyIncident && !window.confirm('Send a customer email to '+fields.email+' and create a separate public ticket?'))return
    const payload = action === 'reply' ? { body: fields.body, internal, cc: !internal ? formData.getAll('cc') : undefined, recipient: email ? detail?.recipient : undefined }
      : { ...fields, notifyIncident, group: Number(fields.group), priority: Number(fields.priority) }
    setBusy(true)
    setError('')
    setNotice('')
    let dispatched = false
    try {
      const selectedFiles = action === 'new' ? files : replyFiles[key] ?? []
      const attachments = await Promise.all(selectedFiles.map(encodeTicketFile))
      const path = action === 'new' ? '' : '/' + id + '/reply'
      dispatched = true
      const result = await workspaceApi<{ id: number; warning?: string }>('/support/tickets' + path, {
        method: 'POST', body: JSON.stringify({...payload,attachments}),
      })
      if (action==='new' && incidentId && source){
        try{
          await workspaceApi('/incidents/'+source.id,{method:'PUT',body:JSON.stringify({
            revision:source.revision,status:source.status,ticket:result.id,note:'Created linked ticket'
          })})
        }catch{
          result.warning='Ticket created. Link ticket ID '+result.id+' to INC-'+source.id+' manually. Do not resend.'
          window.alert(result.warning)
        }
      }
      if (action === 'new') setFiles([])
      if (action === 'reply') {
        setDrafts(old=>({...old,[key]:''}))
        setReplyFiles(old=>({...old,[key]:[]}))
        setUnconfirmed(old=>({...old,[key]:false}))
      }
      if (action === 'new') location.hash = href('support/' + result.id)
      setRefresh(v=>v+1)
      setNotice(result.warning || (action === 'new' ? 'Ticket created.' : email ? 'Email submitted to Zammad.' : internal ? 'Internal note saved.' : 'Reply posted.'))
      setRevision(value => value + 1)
      return true
    } catch (reason) {
      const unknown = action === 'reply' && dispatched &&
        (!(reason instanceof WorkspaceError) || reason.status >= 500 || reason.status === 408)
      if (unknown) setUnconfirmed(old=>({...old,[key]:true}))
      const message = !dispatched && reason instanceof Error ? reason.message : failure(reason, onExpired)
      setError(unknown ? message + ' Delivery unconfirmed. Refresh and check the conversation before resending.' : message)
    }
    finally { setBusy(false) }
  }

  const linked = new Map(Object.entries(data?.mappings ?? {}).map(([slug, org]) => [org,slug]))
  const visible = data?.tickets.filter(ticket => {
    const date = ticket.created_at?.slice(0,10)
    if (service && unmapped && linked.has(ticket.organization_id ?? 0)) return false
    if (groupFilter && ticket.group_id !== Number(groupFilter)) return false
    if (priorityFilter && ticket.priority_id !== Number(priorityFilter)) return false
    if ((from && (!date || date < from)) || (until && (!date || date > until))) return false
    return [ticket.id,ticket.title,ticket.organization,ticket.number,ticket.group,ticket.priority,ticket.state]
      .join(' ').toLowerCase().includes(filter.trim().toLowerCase())
  }) ?? []
  const ticket = detail?.ticket
  return <>
    <Heading title="Support Ticket Center" subtitle={service ? 'Ticket queues by customer and Zammad state.' : 'Tickets for your organization.'}
      action={<div className="actions">
        {!creating && <small className="muted">{id && drafting?'Auto refresh paused while editing':syncLabel}</small>}
        <button className="button secondary" disabled={busy || loading} onClick={reload}><RefreshCw size={15} />Refresh</button>
        {data && !creating && <a className="button primary" href="#/support/new"><Plus size={16} />New ticket</a>}
      </div>} />
    {error && <p role="alert" className="notice">{error} {service && <a className="text-link" href="#/settings/zammad">Open Settings</a>} <a className="text-link" href="#/support">Queue</a></p>}
    {notice && <p role="status" className="notice">{notice}</p>}
    {!data && !error && <p role="status">Loading tickets…</p>}
    {data && creating && incidentId && (!source?.tenant || !data.customers.includes(source.tenant) || source.ticket) &&
      <p className="notice">{linkError || (source?'Check the Zammad customer mapping or existing ticket link.':'Loading incident…')}</p>}
    {data && creating && (!incidentId || (source?.tenant && data.customers.includes(source.tenant) && !source.ticket)) &&
      <Panel className="new-ticket-panel" title={incidentId?'Notify customer · INC-'+incidentId:'New ticket'} description="Describe the issue and attach screenshots or logs.">
      <form className="panel-content form-stack support-fields" onSubmit={event => void submit(event, 'new')}>
        {incidentId && <p className="notice">This sends a new public email. Internal notes and monitoring data stay private. Review all attachments.</p>}
        {service && <RequesterFields locked={incidentId?source?.tenant??undefined:undefined} customers={data.customers} names={customerNames}/>}
        {!data.groups.length && <p role="alert">No available product lines. {service?<a className="text-link" href="#/settings/zammad">Configure Zammad groups</a>:'Please contact CSC.'}</p>}
        {routeFields(data)}
        <label>Subject<input name="title" placeholder={incidentId?'Enter a customer-safe subject':undefined} required maxLength={180} /></label>
        <label>Description<textarea name="body" required maxLength={16000} rows={6} /></label>
        <TicketFiles files={files} update={setFiles} busy={busy}/>
        <div className="actions"><button disabled={busy || !data.groups.length} className="button primary"><Plus size={16}/>{incidentId?'Send email and create ticket':'Create ticket'}</button><a href="#/support">Cancel</a></div>
      </form>
    </Panel>}
    {!creating && !id && <TicketOverview key={scopeQuery(organization,groupFilter,tag)+'-'+refresh}
      query={scopeQuery(organization,groupFilter,tag)}
      states={states} onExpired={onExpired} select={key=>{setUnmapped(false);changeScope(key,organization)}}
      scopeLabel={[!service?'Your customer account':organization?customerNames[linked.get(Number(organization)) ?? ''] ?? 'Selected customer':'All customers',
        lines.find(line=>String(line.id)===groupFilter)?.name,tag && '#'+tag].filter(Boolean).join(' · ')} />}
    {service && !creating && !id && (lines.length>0 || groupFilter || tag) &&
      <ProductLines key={organization+'-'+refresh+'-'+tag} lines={lines} organization={organization}
        group={groupFilter} tag={tag} onExpired={onExpired} choose={(line,nextTag)=>{
          setUnmapped(false);setGroupFilter(line);setTag(nextTag);changeScope('active',organization)
        }}/>}
    {id && <button className="button secondary" onClick={()=>{location.hash=href('support')}}>Back to overview</button>}
    {!creating && <div className="queue-controls">
      <div className="state-panels" aria-label="Zammad ticket states">
        <button aria-pressed={state==='active'} onClick={()=>changeScope('active',organization)}><Inbox size={17}/>Active</button>
        {[...states,{id:0,name:'All'}].map(item => {
          const key = item.id ? String(item.id) : 'all'
          const name = item.name.toLowerCase()
          const Icon = !item.id ? Layers : name === 'processing' ? Inbox : name === 'new' ? Mail
            : name.includes('pending') ? Clock3 : name.includes('clos') ? CircleCheck : Headset
          const active = key === (data?.selectedState ?? state)
          return <button key={key} disabled={busy} aria-pressed={active}
            data-tone={name.split(' ')[0]} onClick={() => changeScope(key,organization)}>
            <Icon size={17}/>{item.name}
          </button>
        })}
      </div>
      {service && <label>Customer<select disabled={busy || !data}
        value={unmapped ? ':unmapped' : linked.get(Number(organization)) ?? ''}
        onChange={e => {
          const value = e.target.value
          setUnmapped(value === ':unmapped')
          changeScope(state, value && value !== ':unmapped' ? String(data?.mappings[value]) : '')
        }}>
        <option value="">All customers</option>
        <option value=":unmapped">Unmapped tickets on this page</option>
        {data?.customers.map(slug => <option key={slug} value={slug}>{customerNames[slug] ?? slug}</option>)}
      </select></label>}
    </div>}
    {data && !creating && <div className={id && service ? "thread-workspace" : id ? "split-layout ticket-detail" : "inbox-wide"}>
      <Panel className="queue-panel" title={lines.find(line=>String(line.id)===groupFilter)?.name ?? 'Ticket queue'} description={visible.length + ' on this page · Page ' + page}>
        <details className="panel-content support-fields"><summary>Filter current page</summary>
          <div className="actions">
            <label>Priority<select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)}>
              <option value="">All priorities</option>{options(data.priorities)}</select></label>
            <label>Created from (UTC)<input type="date" value={from} onChange={e => setFrom(e.target.value)}/></label>
            <label>Through (UTC)<input type="date" value={until} onChange={e => setUntil(e.target.value)}/></label>
            <button className="button secondary" onClick={() => {setPriorityFilter('');setFrom('');setUntil('');setFilter('')}}>Reset filters</button>
          </div>
        </details>
        <div className="queue-search"><Search size={16}/><input aria-label="Filter current page" placeholder="Filter this page by product, priority…" value={filter} onChange={event => setFilter(event.target.value)} /></div>
        <div className="ticket-list">{visible.map(row => <a key={row.id} className={String(row.id) === id ? 'active' : ''} href={href('support/' + row.id)}>
          <span className="ticket-ref">#{row.number}</span>
          <div className="ticket-subject"><strong>{row.title}</strong><small>{service && (linked.get(row.organization_id ?? 0) ?? 'Unmapped')}{service && ' · '}{row.organization || 'Unassigned'} · {row.group}</small></div>
          <Priority value={row.priority} />
          <span className="ticket-state">{row.state}
            {service && row.customerReplied && <b className="followup-flag">Customer replied</b>}
            {service && <SlaTime deadline={row.escalationAt}/>}</span>
          <time>{row.updated_at && new Date(row.updated_at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}</time>
          <ChevronRight size={16} aria-hidden="true" /></a>)}</div>
        {!visible.length && <Empty message="No matching tickets on this page." />}
        <div className="panel-content actions">
          <button className="button secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
          <button className="button secondary" disabled={data.tickets.length < 30} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </Panel>
      {id && (ticket && String(ticket.id) === id ? <Panel title={'#' + ticket.number + ' · ' + ticket.title} description={[ticket.organization, ticket.state].filter(Boolean).join(' · ')}>
        <div className="panel-content form-stack support-fields" key={id}>
          <small>{ticket.group} · Created {new Date(ticket.created_at).toLocaleString()} · Updated {new Date(ticket.updated_at).toLocaleString()}</small>
          {service && data.server && <a className="text-link" target="_blank" rel="noreferrer" href={data.server + '/#ticket/zoom/' + ticket.id}>Open in Zammad</a>}
          <div className="actions"><Priority value={ticket.priority} />{ticket.state && <Badge>{ticket.state}</Badge>}</div>
          {service && <div className="actions">
            {ticket.customerReplied && <b className="followup-flag">Customer replied</b>}
            <SlaTime deadline={ticket.escalationAt}/>
          </div>}
          <TicketTimeline key={JSON.stringify([id,detail.recipient,detail.cc])} detail={detail} service={service} busy={busy} drafts={drafts}
            files={replyFiles} updateFiles={(key,next)=>setReplyFiles(old=>({...old,[key]:next}))}
            edit={(key,text)=>setDrafts(old=>({...old,[key]:text}))} submit={async event=>!!(await submit(event,'reply'))}/>
        </div>
      </Panel> : <Panel title="Conversation"><Empty message={id ? 'Loading conversation…' : 'Select a ticket to read the conversation.'} /></Panel>)}
    </div>}
  </>
}
