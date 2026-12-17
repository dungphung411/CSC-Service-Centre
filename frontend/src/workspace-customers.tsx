import { CustomerLogo } from './customer-logo.tsx'
import { ArrowRight, Headset, RefreshCw, Server, Waves, Network, Pencil, Trash2, KeyRound, Save, ShieldCheck, Boxes, FileText, LayoutDashboard } from 'lucide-react'
import { useEffect, useState } from 'react'
import { href } from './navigation.ts'
import { Back, Badge, Empty, Heading, Kpi, Panel, Table } from './ui.tsx'
import { WorkspaceError, workspaceApi, workspaceError } from './workspace-api.ts'
import { LiveInventory, type Host } from './workspace-monitoring.tsx'
import type { WorkspaceTenant } from './workspace-overview.tsx'

type Session = { onExpired: () => void }
type Snapshot = { hosts?: (Host & {hasAgent:boolean})[]; clusters?:number; nodes?:number|null; error?: string; time?: string }
type Ticket = { id: number; number: string; title: string; state: string; group: string; priority: string }
const connected = (customer: WorkspaceTenant) => !!(customer.endpoint && customer.groupId)
const profile = (slug: string, tab = 'overview') => href('customers/' + slug + '/' + tab)

function useSnapshots(customers: WorkspaceTenant[], onExpired: () => void) {
  const [results, setResults] = useState<Record<string, Snapshot>>({})
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const queue = customers.filter(connected)
    async function worker() {
      while (queue.length && !controller.signal.aborted) {
        const customer = queue.shift()
        if (!customer) return
        const slug = customer.slug
        try {
          const inventory = await workspaceApi<Snapshot>('/monitoring/' + slug + '/inventory', { signal: controller.signal })
          const time = new Date().toLocaleTimeString()
          if (!controller.signal.aborted) setResults(previous => ({ ...previous, [slug]: { ...inventory, time } }))
        } catch (error) {
          if (controller.signal.aborted) return
          if (error instanceof WorkspaceError && error.status === 401) return onExpired()
          setResults(previous => ({ ...previous, [slug]: { error: workspaceError(error) } }))
        }
      }
    }
    for (let i = 0; i < 3; i++) void worker()
    return () => controller.abort()
  }, [customers, revision, onExpired])
  return { results, refresh: () => { setResults({}); setRevision(value => value + 1) } }
}

function metrics(customer: WorkspaceTenant, snapshot?: Snapshot) {
  const hosts = snapshot?.hosts?.filter(host => host.hasAgent)
  const up = hosts?.filter(host => host.status === 'Available').length
  const down = hosts?.filter(host => host.status === 'Unavailable').length
  const status = !connected(customer) ? 'Setup required' : snapshot?.error ? 'Read failed'
    : !hosts ? 'Loading…' : !hosts.length ? 'No agents' : down ? 'Warning'
    : up === hosts.length ? 'Available' : 'Unknown'
  return { up, down, status, total: hosts?.length }
}

export function CustomerDirectory({ tenants, onExpired, logoChanged }: Session & { logoChanged:(slug:string,hasLogo:boolean)=>void; tenants: WorkspaceTenant[] }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const { results, refresh } = useSnapshots(tenants, onExpired)
  const matches = tenants.filter(row => (row.name + ' ' + row.slug).toLowerCase().includes(query.trim().toLowerCase())
    && (!filter || metrics(row, results[row.slug]).status === filter))
  return <Panel title="Customer directory" description={matches.length + ' of ' + tenants.length + ' organizations · Zabbix agent availability'}
    action={<button className="button secondary" onClick={refresh}><RefreshCw size={15} />Refresh</button>}>
    <div className="filters">
      <label>Search customers<input type="search" placeholder="Name or customer ID" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <label>Agent status<select value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="">All states</option>
        {['Available','Warning','Unknown','No agents','Setup required','Read failed'].map(label => <option key={label}>{label}</option>)}
      </select></label>
    </div>
    <div className="customer-grid panel-content">{matches.map(customer => {
      const { slug, name } = customer
      const { up, status, total } = metrics(customer, results[slug])
      return <article key={slug} className="customer-card workspace-card">
        <div className="card-top"><CustomerLogo customer={customer} name={name} onExpired={onExpired} changed={logo=>logoChanged(slug,!!logo)}/>
          <Badge>{status}</Badge></div>
        <h3><a href={profile(slug)}>{name}</a></h3><p>{slug}</p>
        <dl>
          <div><dt><Network size={14}/> Clusters</dt><dd>{results[slug]?.clusters ?? '—'}</dd></div>
          <div><dt><Server size={14}/> Nodes</dt><dd>{results[slug]?.nodes ?? '—'}</dd></div>
          <div><dt><Waves size={14}/> Agents up</dt><dd>{up === undefined ? '—' : up + '/' + total}</dd></div>
          <div><dt>Last checked</dt><dd>{results[slug]?.time ?? '—'}</dd></div>
        </dl>
        <footer><span className="muted">View details →</span><a className="text-link" href={href('monitoring/' + slug)}>Open monitoring <ArrowRight size={14} /></a></footer>
      </article>
    })}</div>
    {!matches.length && <Empty message="No customers match the filters." />}
  </Panel>
}

export function CustomerProfile({ customer, logoChanged, changed, section = 'overview', onExpired }: Session & { logoChanged:(slug:string,hasLogo:boolean)=>void; changed:(name?:string)=>void; customer: WorkspaceTenant; section?: string }) {
  const { slug } = customer
  const [customers] = useState([customer])
  const { results, refresh } = useSnapshots(customers, onExpired)
  const snapshot = results[slug]
  const { up, down, total, status } = metrics(customer, snapshot)
  const [integration,setIntegration] = useState<{status:string; name?:string; organizationId?:number; organization?:string}>()
  const [tickets, setTickets] = useState<Ticket[]>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    workspaceApi<NonNullable<typeof integration>>('/support/customers/' + slug + '/integration', {signal:controller.signal})
      .then(result => {if (!controller.signal.aborted) setIntegration(result)})
      .catch(() => {if (!controller.signal.aborted) setIntegration({status:'Connection error'})})
    workspaceApi<Ticket[]>('/support/customers/' + slug + '/tickets', { signal: controller.signal }).then(setTickets).catch(reason => {
      if (controller.signal.aborted) return
      if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
      else setError(workspaceError(reason))
    })
    return () => controller.abort()
  }, [slug, onExpired])
  const tabs = ['Overview','Infrastructure','Tickets','Assets','User Login Management','Documents']
  const icons = [LayoutDashboard,Network,Headset,Boxes,KeyRound,FileText]
  const tab = section === 'tenant-management' ? 'user-login-management' : section
  const [editing,setEditing] = useState<'edit'|'delete'>()
  const [pending,setPending] = useState(false)
  const [problem,setProblem] = useState('')
  async function changeCustomer(form:HTMLFormElement) {
    const value = String(new FormData(form).get('value') ?? '').trim()
    if (editing === 'delete' && value !== slug) return setProblem('Enter the exact customer ID.')
    if (!value) return setProblem('Enter a customer name.')
    setPending(true)
    setProblem('')
    try {
      await workspaceApi('/tenants/'+slug,editing === 'delete' ? {method:'DELETE'} :
        {method:'PUT',body:JSON.stringify({name:value})})
      changed(editing === 'delete' ? undefined : value)
      setEditing(undefined)
    } catch(reason) {
      if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
      else setProblem(workspaceError(reason))
    } finally {setPending(false)}
  }
  return <>
    <Back to="customers">Customers</Back>
    <div className="customer-heading">
    <CustomerLogo customer={customer} name={customer.name} onExpired={onExpired} changed={logo=>logoChanged(slug,!!logo)} disabled={pending}/>
    <Heading title={customer.name} subtitle={slug + (customer.groupId ? ' · Zabbix group #' + customer.groupId : '')}
      action={<div className="actions">
        <button className="button secondary" disabled={pending} onClick={() => {setProblem('');setEditing('edit')}}><Pencil size={15}/>Edit customer</button>
        <button className="button secondary customer-delete" disabled={pending} onClick={() => {setProblem('');setEditing('delete')}}><Trash2 size={15}/>Delete</button>
        <a className="button primary" href={href((connected(customer) ? 'monitoring/' : 'settings/zabbix/') + slug)}>{connected(customer) ? 'Open monitoring' : 'Set up monitoring'}<ArrowRight size={15} /></a></div>} />
    </div>
    {editing && <Panel title={editing === 'edit' ? 'Edit customer' : 'Delete '+customer.name+'?'}>
      <form key={editing} className="panel-content form-stack support-fields" onSubmit={e => {e.preventDefault();void changeCustomer(e.currentTarget)}}>
        {editing === 'delete' ? <>
          <p>This permanently removes the CSC customer, portal logins, sessions, monitoring connection and ticket mapping. Zabbix hosts and Zammad tickets remain unchanged.</p>
          <label>Type {slug} to confirm<input required name="value" autoComplete="off"/></label>
        </> : <label>Customer name<input required name="value" maxLength={120} defaultValue={customer.name}/></label>}
        {problem && <p role="alert">{problem}</p>}
        <div className="actions"><button className={'button '+(editing === 'edit'?'primary':'customer-danger')} disabled={pending}>{editing === 'edit'?'Save changes':'Permanently delete'}</button>
          <button className="button secondary" type="button" disabled={pending} onClick={() => setEditing(undefined)}>Cancel</button></div>
      </form>
    </Panel>}
    <nav className="tabs customer-tabs" aria-label="Customer sections">{tabs.map((name,i) => {
      const Icon = icons[i]
      const key = name.toLowerCase().replaceAll(' ', '-')
      return <a key={key} href={profile(slug,key)} aria-current={key===tab?'page':undefined}><Icon size={16}/>{name}</a>
    })}</nav>
    {tab === 'overview' && <div className="kpi-grid customer-kpis">
      <Kpi label="Clusters" value={snapshot?.clusters ?? '—'} detail="Proxmox cluster sources" color="blue" icon={Network} to={'customers/'+slug+'/infrastructure'} />
      <Kpi label="Nodes" value={snapshot?.nodes ?? '—'} detail="Discovered Proxmox nodes" color="orange" icon={Server} to={'customers/'+slug+'/infrastructure'} />
      <Kpi label="Agents" value={total ?? '—'} detail={down === undefined ? status : up+' available · '+down+' unavailable'} color="teal" icon={Waves} to={'customers/'+slug+'/assets'} />
      <Kpi label="Recent tickets" value={tickets?.length ?? '—'} detail="Latest 30 · Zammad" color="violet" icon={Headset} to={'customers/' + slug + '/tickets'} />
    </div>}
    {tab === 'infrastructure' && (connected(customer) ? <LiveInventory tenant={slug} onExpired={onExpired} /> : <Empty message="Set up monitoring to view infrastructure." />)}
    {(tab === 'overview' || tab === 'assets') && <Panel title="Host inventory" description={snapshot?.time ? 'Checked ' + snapshot.time : status}
      action={connected(customer) && <button className="button secondary" onClick={refresh}><RefreshCw size={15} />Refresh</button>}>
      {snapshot?.hosts?.length ? <Table columns={['Host','Hostname','IP / DNS','Agent']}>{snapshot.hosts.map(host =>
        <tr key={host.id}><td>{host.name}</td><td>{host.hostname}</td><td>{host.addresses?.join(', ') || '—'}</td><td><Badge>{host.hasAgent ? host.status : 'No agent'}</Badge></td></tr>)}</Table>
        : <Empty message={snapshot?.error || status} />}
    </Panel>}
    {(tab === 'overview' || tab === 'tickets') && <Panel title="Support Integration"
      action={<a className="text-link" href={href('settings/zammad/'+slug)}>Manage Mapping</a>}>
      <div className="panel-content actions">
        <Badge>{integration?.status ?? 'Loading…'}</Badge>
        {integration?.name} {integration?.organizationId && <strong>#{integration.organizationId} {integration.organization}</strong>}
        <a className="text-link" href={href('customers/'+slug+'/tickets')}>View Tickets</a>
      </div>
    </Panel>}
    {(tab === 'overview' || tab === 'tickets') && <Panel title="Customer requests" description="Latest 30 tickets by update time">
      {tickets?.length ? <Table columns={['Ticket','Subject','Product','Priority','Status']}>{tickets.slice(0, tab === 'overview' ? 5 : 30).map(ticket =>
        <tr key={ticket.id}><td><a className="text-link" href={href('support/' + ticket.id)}>#{ticket.number}</a></td><td>{ticket.title}</td><td>{ticket.group}</td><td>{ticket.priority}</td><td><Badge>{ticket.state}</Badge></td></tr>)}</Table>
        : <Empty message={error || (tickets ? 'No tickets for this organization.' : 'Loading tickets…')} />}
    </Panel>}
    {tab === 'user-login-management' && <LoginManagement slug={slug} onExpired={onExpired} />}
    {tab === 'documents' && <Panel title="Customer documents"><Empty message="Document management is scheduled for a later release." /></Panel>}
  </>
}

function LoginManagement({slug,onExpired}:Session & {slug:string}) {
  const [accounts,setAccounts] = useState<{email:string}[]>()
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    workspaceApi<{email:string}[]>('/tenants/'+slug+'/accounts',{signal:controller.signal})
      .then(setAccounts).catch(reason => {
        if (controller.signal.aborted) return
        if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
        else setError(workspaceError(reason))
      })
    return () => controller.abort()
  },[slug,onExpired])

  async function save(form:HTMLFormElement) {
    if (!accounts || busy) return
    const fields = new FormData(form)
    const email = String(fields.get('email')).trim()
    const password = fields.get('password')
    setNotice('')
    setError('')
    if (password !== fields.get('confirm')) return setError('Passwords do not match.')
    if (accounts.length && !window.confirm('Replace the current CSC login and sign out existing sessions?')) return
    setBusy(true)
    try {
      const result = await workspaceApi<{email:string}>('/tenants/'+slug+'/login',{
        method:'PUT',body:JSON.stringify({email,password,previous:accounts.map(a=>a.email)}),
      })
      form.reset()
      setAccounts([result])
      setNotice('Login saved. The customer can sign in with the new credentials.')
    } catch(reason) {
      if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
      else setError(workspaceError(reason))
    } finally {setBusy(false)}
  }
  return <Panel title="User Login Management" description="One login per customer · CSC Customer Portal">
    <div className="panel-content form-stack support-fields login-editor">
      {accounts && <><div className="actions"><ShieldCheck size={19}/><strong>Current login</strong>
        {accounts.length ? accounts.map(a=><Badge key={a.email}>{a.email}</Badge>) : 'Not configured'}</div>
        {accounts.length>1 && <p role="alert">Saving will replace all listed legacy logins with one account.</p>}
        <form className="form-stack" key={accounts[0]?.email} onSubmit={e=>{e.preventDefault();void save(e.currentTarget)}}>
          <label>Login email<input name="email" type="email" required maxLength={254} defaultValue={accounts.length===1?accounts[0].email:''}/></label>
          <small>Use the same email as the Zammad customer to create tickets. This only changes CSC credentials.</small>
          <div className="login-pair">{['password','confirm'].map((key,i)=><label key={key}>{i?'Confirm password':'New password'}
            <input type="password" name={key} required minLength={8} maxLength={128} autoComplete="new-password"/></label>)}</div>
          <div><button className="button primary" disabled={busy}><Save size={16}/>{accounts.length?'Update login':'Create login'}</button></div>
        </form></>}
      {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    </div>
  </Panel>
}
