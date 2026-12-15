import { ArrowRight, Headset, RefreshCw, Server, Waves } from 'lucide-react'
import { useEffect, useState } from 'react'
import { href } from './navigation.ts'
import { Back, Badge, Empty, Heading, Kpi, Panel, Table } from './ui.tsx'
import { WorkspaceError, workspaceApi, workspaceError } from './workspace.tsx'
import { LiveInventory, type Host } from './workspace-monitoring.tsx'
import type { WorkspaceTenant } from './workspace-overview.tsx'

type Session = { onExpired: () => void }
type Snapshot = { hosts?: Host[]; error?: string; time?: string }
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
          const hosts = await workspaceApi<Host[]>('/monitoring/' + slug + '/hosts', { signal: controller.signal })
          const time = new Date().toLocaleTimeString()
          if (!controller.signal.aborted) setResults(previous => ({ ...previous, [slug]: { hosts, time } }))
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
  const hosts = snapshot?.hosts
  const up = hosts?.filter(host => host.status === 'Available').length
  const down = hosts?.filter(host => host.status === 'Unavailable').length
  const status = !connected(customer) ? 'Setup required' : snapshot?.error ? 'Read failed'
    : !hosts ? 'Loading…' : !hosts.length ? 'No hosts' : down ? 'Warning'
    : up === hosts.length ? 'Available' : 'Unknown'
  return { up, down, status, total: hosts?.length }
}

export function CustomerDirectory({ tenants, onExpired }: Session & { tenants: WorkspaceTenant[] }) {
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
        {['Available','Warning','Unknown','No hosts','Setup required','Read failed'].map(label => <option key={label}>{label}</option>)}
      </select></label>
    </div>
    <div className="customer-grid panel-content">{matches.map(customer => {
      const { slug, name } = customer
      const { up, down, status, total } = metrics(customer, results[slug])
      const initials = name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()
      return <article key={slug} className="customer-card workspace-card">
        <div className="card-top"><span className={'company-avatar ' + ['blue','teal','violet'][slug.charCodeAt(0) % 3]}>{initials}</span>
          <Badge>{status}</Badge></div>
        <h3><a href={profile(slug)}>{name}</a></h3><p>{slug}</p>
        <dl>
          <div><dt>Hosts</dt><dd>{total ?? '—'}</dd></div>
          <div><dt>Agents available</dt><dd>{up ?? '—'}</dd></div>
          <div><dt>Agents unavailable</dt><dd>{down ?? '—'}</dd></div>
          <div><dt>Last checked</dt><dd>{results[slug]?.time ?? '—'}</dd></div>
        </dl>
        <footer><span className="muted">View details →</span><a className="text-link" href={href('monitoring/' + slug)}>Open monitoring <ArrowRight size={14} /></a></footer>
      </article>
    })}</div>
    {!matches.length && <Empty message="No customers match the filters." />}
  </Panel>
}

export function CustomerProfile({ customer, section = 'overview', onExpired }: Session & { customer: WorkspaceTenant; section?: string }) {
  const { slug } = customer
  const [customers] = useState([customer])
  const { results, refresh } = useSnapshots(customers, onExpired)
  const snapshot = results[slug]
  const { up, down, total, status } = metrics(customer, snapshot)
  const [tickets, setTickets] = useState<Ticket[]>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    workspaceApi<Ticket[]>('/support/customers/' + slug + '/tickets', { signal: controller.signal }).then(setTickets).catch(reason => {
      if (controller.signal.aborted) return
      if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
      else setError(workspaceError(reason))
    })
    return () => controller.abort()
  }, [slug, onExpired])
  const tabs = ['Overview','Infrastructure','Tickets','Assets','Tenant Management','Documents']
  const tab = tabs.some(name => name.toLowerCase().replace(' ', '-') === section) ? section : 'overview'
  return <>
    <Back to="customers">Customers</Back>
    <Heading title={customer.name} subtitle={slug + (customer.groupId ? ' · Zabbix group #' + customer.groupId : '')}
      action={<a className="button primary" href={href((connected(customer) ? 'monitoring/' : 'settings/zabbix/') + slug)}>{connected(customer) ? 'Open monitoring' : 'Set up monitoring'}<ArrowRight size={15} /></a>} />
    <nav className="tabs" aria-label="Customer sections">{tabs.map(name => <a key={name} href={profile(slug, name.toLowerCase().replace(' ', '-'))}
      aria-current={name.toLowerCase().replace(' ', '-') === tab ? 'page' : undefined}>{name}</a>)}</nav>
    {tab === 'overview' && <div className="kpi-grid three">
      <Kpi label="Hosts" value={total ?? '—'} detail="Zabbix inventory" color="blue" icon={Server} to={'customers/' + slug + '/assets'} />
      <Kpi label="Agents available" value={up ?? '—'} detail={down === undefined ? status : down + ' unavailable'} color="teal" icon={Waves} to={'customers/' + slug + '/infrastructure'} />
      <Kpi label="Recent tickets" value={tickets?.length ?? '—'} detail="Latest 30 · Zammad" color="violet" icon={Headset} to={'customers/' + slug + '/tickets'} />
    </div>}
    {tab === 'infrastructure' && (connected(customer) ? <LiveInventory tenant={slug} onExpired={onExpired} /> : <Empty message="Set up monitoring to view infrastructure." />)}
    {(tab === 'overview' || tab === 'assets') && <Panel title="Host inventory" description={snapshot?.time ? 'Checked ' + snapshot.time : status}
      action={connected(customer) && <button className="button secondary" onClick={refresh}><RefreshCw size={15} />Refresh</button>}>
      {snapshot?.hosts?.length ? <Table columns={['Host','Hostname','IP / DNS','Agent']}>{snapshot.hosts.map(host =>
        <tr key={host.id}><td>{host.name}</td><td>{host.hostname}</td><td>{host.addresses?.join(', ') || '—'}</td><td><Badge>{host.status}</Badge></td></tr>)}</Table>
        : <Empty message={snapshot?.error || status} />}
    </Panel>}
    {(tab === 'overview' || tab === 'tickets') && <Panel title="Customer requests" description="Latest 30 tickets by update time">
      {tickets?.length ? <Table columns={['Ticket','Subject','Product','Priority','Status']}>{tickets.slice(0, tab === 'overview' ? 5 : 30).map(ticket =>
        <tr key={ticket.id}><td><a className="text-link" href={href('support/' + ticket.id)}>#{ticket.number}</a></td><td>{ticket.title}</td><td>{ticket.group}</td><td>{ticket.priority}</td><td><Badge>{ticket.state}</Badge></td></tr>)}</Table>
        : <Empty message={error || (tickets ? 'No tickets for this organization.' : 'Loading tickets…')} />}
    </Panel>}
    {tab === 'tenant-management' && <TenantManagement slug={slug} onExpired={onExpired} />}
    {tab === 'documents' && <Panel title="Customer documents"><Empty message="Document management is scheduled for a later release." /></Panel>}
  </>
}

function TenantManagement({ slug, onExpired }: Session & { slug: string }) {
  const [accounts, setAccounts] = useState<{ email: string }[]>()
  const [selected, setSelected] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    workspaceApi<{ email: string }[]>('/tenants/' + slug + '/accounts', { signal: controller.signal })
      .then(setAccounts).catch(reason => {
        if (controller.signal.aborted) return
        if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
        else setNotice(workspaceError(reason))
      })
    return () => controller.abort()
  }, [slug, onExpired])
  return <Panel title="Tenant Management" description={'Customer Portal · ' + slug}
    action={<a href="#/login/customer" target="_blank" rel="noreferrer" className="text-link">Customer login</a>}>
    <div className="panel-content form-stack">
      {notice && <p className="notice" role="status">{notice}</p>}
      {accounts?.length === 0 && <Empty message="No portal accounts for this customer." />}
      {accounts?.map(({ email }) => <div className="actions" key={email}><strong>{email}</strong>
        <button className="button secondary" onClick={() => { setSelected(email); setNotice('') }} disabled={busy}>Reset password</button></div>)}
      {selected && <form key={selected} className="form-stack" onSubmit={async event => {
        event.preventDefault()
        const fields = new FormData(event.currentTarget)
        if (fields.get('password') !== fields.get('confirm')) return setNotice('Passwords must match.')
        setBusy(true)
        try {
          await workspaceApi('/tenants/' + slug + '/password', { method: 'PUT',
            body: JSON.stringify({ email: selected, password: fields.get('password') }) })
          setSelected('')
          setNotice('Password updated. Existing sessions revoked.')
        } catch (reason) {
          if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
          else setNotice(workspaceError(reason))
        } finally { setBusy(false) }
      }}>
        <p>Updating {selected} will sign this account out on all devices.</p>
        <label>New password<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
        <label>Confirm password<input name="confirm" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
        <div className="actions"><button className="button primary" disabled={busy}>Save password</button>
          <button type="button" className="button secondary" disabled={busy} onClick={() => setSelected('')}>Cancel</button></div>
      </form>}
    </div>
  </Panel>
}
