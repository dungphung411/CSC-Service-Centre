import { useEffect, useState, type FormEvent } from 'react'
import { Activity, ArrowRight, CheckCircle2, CircleAlert, Plus, RefreshCw, UserPlus, Link2, Zap } from 'lucide-react'
import { Badge, Empty, Heading, Panel, Table } from './ui.tsx'
import { workspaceApi, WorkspaceError, workspaceError } from './workspace-api.ts'

type Tenant = {slug:string; name:string; endpoint?:string}
type Account = {email:string; role:string; tenant:string|null; support_admin:boolean}
type Props = {onExpired:()=>void}
const stages = ['New','Investigating','Resolved']
const severity = ['Not classified','Information','Warning','Average','High','Disaster']
type Problem = {eventid:string; name:string; severity:string; clock:string}
type Row = {internal_ticket?:number; auto_state?:string; recovery_at?:string; id:number; tenant:string|null; customer:string; title:string; severity:number; status:string; event:string|null; ticket:number|null; revision:number; updated_at:string}
export type Incident = Row & {history:{at:string;actor:string;status:string;note:string;ticket:number|null}[]}

function handle(reason:unknown,expire:()=>void) {
  if(reason instanceof WorkspaceError && reason.status===401)expire()
  return workspaceError(reason)
}
export function useData<T>(path:string,version:number,onExpired:()=>void){
  const [data,setData]=useState<T>()
  const [error,setError]=useState('')
  useEffect(()=>{
    const c=new AbortController()
    setError('')
    setData(undefined)
    if(path)workspaceApi<T>(path,{signal:c.signal}).then(value=>{
      if(!c.signal.aborted)setData(value)
    }).catch(reason=>{if(!c.signal.aborted)setError(handle(reason,onExpired))})
    return ()=>c.abort()
  },[path,version,onExpired])
  return {data,error}
}

export function Incidents({selected,onExpired}:Props & {selected?:string}){
  const [version,reload]=useState(0)
  const [tenant,choose]=useState(selected??'')
  const [search,filter]=useState('')
  const [stage,show]=useState('')
  const [current,open]=useState<number>()
  const [creating,create]=useState(false)
  const [problem,pick]=useState<Problem>()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [live,load]=useState(false)
  const tenants=useData<Tenant[]>('/tenants',version,onExpired)
  const rows=useData<Row[]>('/incidents',version,onExpired)
  const details=useData<Incident>(current?'/incidents/'+current:'',version,onExpired)
  const alerts=useData<Problem[]>(live && tenant?'/incidents/problems/'+encodeURIComponent(tenant):'',version,onExpired)
  const customer=tenants.data?.find(t=>t.slug===tenant)
  const scoped=rows.data?.filter(r=>!tenant || r.tenant===tenant)??[]
  const visible=scoped.filter(r=>(!stage || r.status===stage) && ('INC-'+r.id+' '+r.customer+' '+r.title).toLowerCase().includes(search.toLowerCase()))
  const item=details.data?.id===current?details.data:undefined
  const issue=error||tenants.error||rows.error||details.error||alerts.error
  const close=()=>{create(false);open(undefined);pick(undefined);setError('')}
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(busy)return
    const fields=Object.fromEntries(new FormData(e.currentTarget))
    const payload=creating?{tenant,title:fields.title,note:fields.note,severity:Number(problem?.severity??fields.severity),event:problem?.eventid}:
      {status:fields.status,note:fields.note,ticket:fields.ticket?Number(fields.ticket):null,revision:item?.revision}
    setBusy(true);setError('')
    try{
      const result=await workspaceApi<{id:number}>(creating?'/incidents':'/incidents/'+current,{method:creating?'POST':'PUT',body:JSON.stringify(payload)})
      close();open(result.id);reload(n=>n+1);show('');filter('')
    }catch(reason){setError(handle(reason,onExpired))}finally{setBusy(false)}
  }
  return <div className="ops">
    <Heading title="Incidents" subtitle="Track infrastructure issues from detection to resolution." action={<div className="actions">
      <button className="button secondary" disabled={busy} onClick={()=>{setError('');reload(n=>n+1)}}><RefreshCw size={16}/>Refresh</button>
      <button className="button primary" disabled={busy} onClick={()=>{close();create(true)}}><Plus size={16}/>New incident</button>
    </div>}/>
    <div className="actions ops-tools">
      <label>Customer<select disabled={busy} value={tenant} onChange={e=>{close();choose(e.target.value);load(false)}}>
        <option value="">All customers</option>{tenants.data?.map(t=><option key={t.slug} value={t.slug}>{t.name}</option>)}
      </select></label>
      {tenant && <a className="text-link" href={'#/monitoring/'+tenant}>Monitoring</a>}
      <button className="button secondary" disabled={!customer?.endpoint || busy} aria-pressed={live} onClick={()=>load(!live)}><Zap size={15}/>{live?'Hide problems':'Zabbix problems'}</button>
      {!customer?.endpoint && <small>Select a connected customer to view Zabbix problems.</small>}
    </div>
    {issue && <p role="alert" className="notice">{issue}</p>}
    <div className="ticket-kpis">{stages.map((name,i)=>{
      const Icon=[CircleAlert,Activity,CheckCircle2][i]
      return <button key={name} className={'ticket-stat '+['new','processing','closed'][i]} aria-pressed={stage===name} onClick={()=>show(stage===name?'':name)}>
        <span className="ticket-stat-icon"><Icon size={22}/></span><span><b>{name}</b><strong>{rows.data?scoped.filter(r=>r.status===name).length:'…'}</strong></span><ArrowRight size={16}/>
      </button>
    })}</div>
    {live && <Panel title="Zabbix problems" description="Latest 100 unresolved events · Importing leaves Zabbix unchanged">
      {!alerts.data?.length?<Empty message={alerts.error||(!alerts.data?'Loading…':'No active problems')}/>:
        <Table columns={['Event','Severity','Problem','Detected','Incident']}>{alerts.data.map(p=>{
          const existing=scoped.find(r=>r.event===p.eventid)
          return <tr key={p.eventid}><td>{p.eventid}</td><td>{severity[Number(p.severity)]}</td><td>{p.name}</td><td>{new Date(Number(p.clock)*1000).toLocaleString()}</td>
            <td><button className="text-link" disabled={busy} onClick={()=>{close();if(existing)open(existing.id);else{pick(p);create(true)}}}>{existing?'INC-'+existing.id:'Create incident'}</button></td></tr>
        })}</Table>}
    </Panel>}
    {creating && <Panel title={problem?'Zabbix event #'+problem.eventid:'New incident'} description="Internal to CSC · No customer email">
      <form key={problem?.eventid??'manual'} className="panel-content form-stack" onSubmit={save}>
        <div className="actions"><label>Customer<select required value={tenant} disabled={!!problem} onChange={e=>{choose(e.target.value);load(false)}}>
          <option value="">Select customer</option>{tenants.data?.map(t=><option key={t.slug} value={t.slug}>{t.name}</option>)}
        </select></label><label>Severity<select name="severity" disabled={!!problem} defaultValue={problem?.severity??'3'}>{severity.map((s,i)=><option key={s} value={i}>{s}</option>)}</select></label></div>
        <label>Incident title<input required name="title" maxLength={255} defaultValue={problem?.name.slice(0,255)}/></label>
        <label>Impact and initial findings<textarea name="note" maxLength={4000} rows={3}/></label>
        <div className="actions"><button className="button primary" disabled={busy}>Create incident</button><button type="button" className="button secondary" disabled={busy} onClick={close}>Cancel</button></div>
      </form>
    </Panel>}
    {item && <Panel title={'INC-'+item.id+' · '+item.title} description={item.customer+' · '+severity[item.severity]} action={<button className="button secondary" disabled={busy} onClick={close}>Back to list</button>}>
      <div className="ops-detail panel-content">
        <form key={item.id+'-'+item.revision} className="form-stack" onSubmit={save}>
          <label>Status<select name="status" defaultValue={item.status}>{stages.map(s=><option key={s}>{s}</option>)}</select></label>
          <label>Internal update or resolution<textarea name="note" rows={4} maxLength={4000}/></label>
          {item.auto_state && <div className="automation-status">
            <b>{item.recovery_at && item.status!=='Resolved'?'Recovery pending':item.auto_state==='Pending'?'Zabbix automation':item.auto_state}</b>
            {item.internal_ticket && <a className="text-link" href={'#/support/'+item.internal_ticket}>Internal ticket · ID {item.internal_ticket}</a>}
          </div>}
          <label>Customer ticket ID (from the ticket URL)<input type="number" min="1" name="ticket" defaultValue={item.ticket??''}/></label>
          <div className="actions"><button disabled={busy} className="button primary">Save update</button>
            {item.ticket?<a className="text-link" href={'#/support/'+item.ticket}>Open ticket</a>:item.tenant && <a className="text-link" href={'#/support/new/'+item.id}><Link2 size={14}/> Notify customer</a>}</div>
        </form>
        <div className="ops-history">{item.history.slice().reverse().map((h,i)=><article key={i}><b>{h.status}</b> · {new Date(h.at).toLocaleString()}<small>{h.actor}{h.ticket?' · Ticket ID '+h.ticket:''}</small><p>{h.note}</p></article>)}</div>
      </div>
    </Panel>}
    <Panel title="Incident register" description={stage||'All stages'} action={<input type="search" placeholder="Search incidents…" value={search} onChange={e=>filter(e.target.value)}/>}>
      {!visible.length?<Empty message={rows.error||(!rows.data?'Loading…':'No matching incidents')}/>:
      <Table columns={['Incident','Customer','Severity','Status','Source','Updated']}>{visible.map(r=><tr key={r.id}>
        <td><button disabled={busy} className="text-link" onClick={()=>{close();open(r.id)}}>INC-{r.id} · {r.title}</button></td><td>{r.customer}</td>
        <td><span className={'badge '+(r.severity>=4?'red':r.severity===3?'orange':'blue')}>{severity[r.severity]}</span></td>
        <td><Badge>{r.status}</Badge></td><td>{r.event?'Zabbix #'+r.event:'Manual'}{r.internal_ticket && <a className="text-link" href={'#/support/'+r.internal_ticket}> · Internal ticket</a>}</td><td>{new Date(r.updated_at).toLocaleString()}</td>
      </tr>)}</Table>}
    </Panel>
  </div>
}

export function UserDirectory({onExpired,changed}:Props & {changed:()=>void}){
  const [version,reload]=useState(0)
  const [role,select]=useState('service')
  const [adding,show]=useState(false)
  const [busy,setBusy]=useState(false)
  const [message,notify]=useState('')
  const users=useData<Account[]>('/users',version,onExpired)
  const customers=useData<Tenant[]>('/tenants',version,onExpired)
  const available=customers.data?.filter(t=>!users.data?.some(u=>u.tenant===t.slug))
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(busy)return
    const data=Object.fromEntries(new FormData(e.currentTarget))
    if(data.password!==data.confirm){notify('Passwords do not match.');return}
    setBusy(true);notify('')
    try{
      const result=await workspaceApi<{email:string}>('/users',{method:'POST',body:JSON.stringify({role,email:data.email,password:data.password,tenant:data.tenant})})
      notify('Created '+result.email);show(false);reload(n=>n+1);changed()
    }catch(reason){notify(handle(reason,onExpired))}finally{setBusy(false)}
  }
  return <Panel title="User management" description="CSC Service and Customer Portal accounts" action={<button disabled={!users.data || busy} className="button primary" onClick={()=>{show(!adding);notify('')}}><UserPlus size={16}/>{adding?'Cancel':'Add user'}</button>}>
    {(message||users.error||customers.error) && <p className="notice" role="status">{message||users.error||customers.error}</p>}
    {adding && <form className="panel-content form-stack ops-user" onSubmit={save}>
      <div className="actions"><label>Portal<select value={role} onChange={e=>select(e.target.value)}><option value="service">CSC Service</option><option value="customer">Customer</option></select></label>
      {role==='customer' && <label>Customer<select name="tenant" required><option value="">Select customer without a login</option>
        {available?.map(t=><option key={t.slug} value={t.slug}>{t.name}</option>)}</select></label>}
      <label>Email<input type="email" autoComplete="off" required maxLength={254} name="email"/></label></div>
      <div className="actions">{['password','confirm'].map(name=><label key={name}>{name==='password'?'Password':'Confirm password'}<input autoComplete="new-password" name={name} type="password" required minLength={8} maxLength={128}/></label>)}</div>
      <small>{role==='customer'?'One login per customer. Manage existing logins under Customers.':'Service users can access all customers. Admin rights are granted separately.'}</small>
      <div><button className="button primary" disabled={busy || (role==='customer'&&!available?.length)}>Create user</button></div>
    </form>}
    {users.data && <Table columns={['Email','Portal','Customer','Access']}>{users.data.map(u=><tr key={u.email}><td>{u.email}</td><td>{u.role==='service'?'CSC Service':'Customer'}</td><td>{customers.data?.find(t=>t.slug===u.tenant)?.name??u.tenant??'—'}</td><td><Badge>{u.support_admin?'Admin':u.role==='service'?'Service':'Customer'}</Badge></td></tr>)}</Table>}
  </Panel>
}

type Policy = {
  enabled:boolean; minimum:number; tickets:boolean; threshold:number; requester:string
  reviewed:boolean; resolve:boolean; minutes:number; close:boolean
}
type Rule = {policy:Policy;last_run?:string;result?:string}

export function Automation({onExpired}:Props){
  const tenants=useData<Tenant[]>('/tenants',0,onExpired)
  const [tenant,choose]=useState('')
  return <Panel title="Incident automation" description="Zabbix → CSC Incidents → Internal Zammad tickets">
    <div className="panel-content form-stack">
      {tenants.error && <p role="alert">{tenants.error}</p>}
      <label>Customer<select value={tenant} onChange={e=>choose(e.target.value)}>
        <option value="">Select customer</option>
        {tenants.data?.map(t=><option value={t.slug} key={t.slug}>{t.name}{!t.endpoint?' · Zabbix disconnected':''}</option>)}
      </select></label>
      {tenant && <AutomationRule key={tenant} tenant={tenant} onExpired={onExpired}/>}
    </div>
  </Panel>
}

function AutomationRule({tenant,onExpired}:Props & {tenant:string}){
  const path='/automation/'+encodeURIComponent(tenant)
  const [version,reload]=useState(0)
  const {data,error}=useData<Rule>(path,version,onExpired)
  const [busy,setBusy]=useState(false)
  const [notice,notify]=useState('')
  const [draft,setDraft]=useState<Policy>()
  const rule=draft??data?.policy
  if(!rule)return <p role="status">{error||'Loading…'}</p>
  const change=(patch:Partial<Policy>)=>{setDraft({...rule,...patch});notify('')}
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(busy || !rule)return
    if(rule.enabled && !window.confirm('Start polling this customer? Existing active problems above the threshold are included.'))return
    setBusy(true)
    try{
      await workspaceApi(path,{method:'PUT',body:JSON.stringify(rule)})
      setDraft(undefined);reload(n=>n+1);notify('Saved.')
    }catch(reason){notify(handle(reason,onExpired))}finally{setBusy(false)}
  }
  const levels=severity.map((label,i)=><option key={label} value={i}>{label}</option>)
  return <form className="form-stack" onSubmit={save}>
    <div className="actions">
      <Badge>{data?.policy.enabled?'Running':'Off'}</Badge>
      <small>{data?.last_run?new Date(data.last_run).toLocaleString():'No run yet'} · {data?.result??'Polling interval 60s'}</small>
      <button type="button" className="button secondary" disabled={busy} onClick={()=>reload(n=>n+1)}><RefreshCw size={15}/>Check status</button>
    </div>
    <fieldset disabled={busy} className="automation-options">
      <legend>01 · Zabbix</legend>
      <label><input type="checkbox" checked={rule.enabled} onChange={e=>change({enabled:e.target.checked})}/>Automatically create incidents</label>
      <label>Minimum severity<select value={rule.minimum} onChange={e=>change({minimum:+e.target.value,threshold:Math.max(+e.target.value,rule.threshold)})}>{levels}</select></label>
      <small>Active problems only. Suppressed events are skipped. Existing manual incidents are left unchanged.</small>
    </fieldset>
    <fieldset disabled={!rule.enabled||busy} className="automation-options">
      <legend>02 · CSC internal only</legend>
      <label><input type="checkbox" checked={rule.tickets} onChange={e=>change({tickets:e.target.checked,reviewed:false,close:false})}/>Create internal tickets in Zammad</label>
      {rule.tickets && <>
        <label>Minimum ticket severity<select value={rule.threshold} onChange={e=>change({threshold:+e.target.value})}>{levels}</select></label>
        <label>Dedicated CSC requester<input type="email" required value={rule.requester} onChange={e=>change({requester:e.target.value,reviewed:false})} placeholder="monitoring@csc.vn"/></label>
        <small>Group: CSC Internal Monitoring · Requester must have no organization. Exclude this group from all customer email rules before enabling.</small>
        <label><input type="checkbox" required checked={rule.reviewed} onChange={e=>change({reviewed:e.target.checked})}/>I verified the internal mailbox, group and Zammad trigger exclusions.</label>
      </>}
    </fieldset>
    <fieldset disabled={!rule.enabled||busy} className="automation-options">
      <legend>03 · Recovery</legend>
      <label><input type="checkbox" checked={rule.resolve} onChange={e=>change({resolve:e.target.checked,close:false})}/>Resolve incidents after confirmed recovery</label>
      {rule.resolve && <>
        <label>Stable for (minutes)<input type="number" min={1} max={1440} required value={rule.minutes||''} onChange={e=>change({minutes:+e.target.value})}/></label>
        {rule.tickets && <label><input type="checkbox" checked={rule.close} onChange={e=>change({close:e.target.checked})}/>Close the internal ticket with a private recovery note</label>}
        <small>Customer tickets are never closed automatically. Internal ticket updates require ticket automation to remain enabled.</small>
      </>}
    </fieldset>
    <div className="actions"><button className="button primary" disabled={busy}>Save automation</button>
      <a className="text-link" href={'#/incidents/'+tenant}>View incidents</a>
      {notice && <span role="status">{notice}</span>}</div>
  </form>
}
