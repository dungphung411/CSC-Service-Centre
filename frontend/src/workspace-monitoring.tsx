import { Database, RefreshCw, Server, Waves } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { WorkspaceError, workspaceApi, workspaceError, type WorkspaceUser } from './workspace.tsx'
import { MonitoringHistoryChart } from './monitoring-chart.tsx'
import { Badge, Empty, Heading, Kpi, Panel, Table } from './ui.tsx'

interface Tenant { slug: string; name: string; endpoint: string | null; groupId: string | null }
interface Host { id: string; name: string; hostname: string; status: string }
interface Item { id: string; name: string; key: string; units: string; lastClock: number; lastValue: string }
interface Preview { version: string; hosts: Host[] }
interface History { item: Item; points: { clock: number; value: number }[]; limited: boolean }

export function WorkspaceMonitoring({ user, onExpired }: { user: WorkspaceUser; onExpired: () => void }) {
  const service = user.role === 'service'
  const [tenants, setTenants] = useState<Tenant[]>([])
  const [tenant, setTenant] = useState(user.tenant ?? '')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(service)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (!service) return
    const controller = new AbortController()
    workspaceApi<Tenant[]>('/tenants', { signal: controller.signal }).then(result => {
      setTenants(result)
      setTenant(current => result.some(item => item.slug === current) ? current : result[0]?.slug ?? '')
      setLoading(false)
    }).catch(reason => {
      if (controller.signal.aborted) return
      setLoading(false)
      if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
      else setError(workspaceError(reason))
    })
    return () => controller.abort()
  }, [service, revision, onExpired])

  const active = tenants.find(item => item.slug === tenant)
  return <>
    <Heading title="Infrastructure Monitoring" subtitle="Zabbix hosts, agent availability and metric history." />
    {service && <Panel title="Zabbix connection" description="Use the endpoint and host group approved for this customer.">
      <div className="panel-content form-stack">
        {loading && <p role="status">Loading tenants…</p>}
        {error && <p role="alert" className="notice">{error}</p>}
        {!loading && !error && !tenants.length && <Empty message="Add a tenant using the workspace management command." />}
        {!!tenants.length && <label>Customer<select value={tenant} onChange={event => setTenant(event.target.value)}>
          {tenants.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}
        </select></label>}
        {active && <ConnectionForm key={active.slug} tenant={active} onExpired={onExpired}
          onSave={() => setRevision(value => value + 1)} />}
      </div>
    </Panel>}
    {tenant && (!service || active?.endpoint) && <LiveInventory key={tenant + ':' + revision} tenant={tenant} onExpired={onExpired} />}
  </>
}

function ConnectionForm({ tenant, onSave, onExpired }: {
  tenant: Tenant; onSave: () => void; onExpired: () => void
}) {
  const [endpoint, setEndpoint] = useState(tenant.endpoint ?? '')
  const [group, setGroup] = useState(tenant.groupId ?? '')
  const [preview, setPreview] = useState<Preview>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pending, setPending] = useState(false)

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const save = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'save'
    setPending(true)
    setError('')
    setNotice('')
    try {
      const result = await workspaceApi<Preview>(save ? '/connections' : '/connections/test', {
        method: save ? 'PUT' : 'POST',
        body: JSON.stringify({ tenant: tenant.slug, endpoint: endpoint.trim(), groupId: group.trim() }),
      })
      setPreview(result)
      if (save) { setNotice('Connection saved.'); onSave() }
    } catch (reason) {
      setPreview(undefined)
      if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
      else setError(workspaceError(reason))
    } finally { setPending(false) }
  }

  return <form className="form-stack" onSubmit={run}>
    <div className="pilot-fields"><label>Zabbix API URL<input type="url" required maxLength={512} value={endpoint}
      placeholder="https://zabbix.example/api_jsonrpc.php" disabled={pending} onChange={event => { setEndpoint(event.target.value); setPreview(undefined); setNotice('') }} /></label>
    <label>Host group ID<input required inputMode="numeric" pattern="[0-9]{1,20}" value={group} disabled={pending}
      onChange={event => { setGroup(event.target.value); setPreview(undefined); setNotice('') }} /></label></div>
    <div className="actions"><button className="button secondary" type="submit" value="test" disabled={pending}><Waves size={17} />Test Connection</button>
      <button className="button primary" type="submit" value="save" disabled={pending || !preview}><Database size={17} />Save Connection</button></div>
    {pending && <p role="status">Reading the configured Zabbix host group…</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {preview && <><p>Zabbix {preview.version} · {preview.hosts.length} visible {preview.hosts.length === 1 ? 'host' : 'hosts'}</p>
      <Table columns={['Hostname', 'Zabbix agent']}>{preview.hosts.map(host =>
        <tr key={host.id}><td>{host.hostname}</td><td><Badge>{host.status}</Badge></td></tr>)}</Table></>}
  </form>
}

function LiveInventory({ tenant, onExpired }: { tenant: string; onExpired: () => void }) {
  const [hosts, setHosts] = useState<Host[]>([])
  const [hostId, setHostId] = useState('')
  const [itemId, setItemId] = useState('')
  const [items, setItems] = useState<Item[]>([])
  const [itemsLimited, setItemsLimited] = useState(false)
  const [history, setHistory] = useState<History>()
  const [hours, setHours] = useState('1')
  const [refresh, setRefresh] = useState(0)
  const [hostsStatus, setHostsStatus] = useState('Loading hosts…')
  const [itemsStatus, setItemsStatus] = useState('')
  const [historyStatus, setHistoryStatus] = useState('')
  const base = '/monitoring/' + encodeURIComponent(tenant)

  useEffect(() => {
    const controller = new AbortController()
    const read = () => {
      workspaceApi<Host[]>(base + '/hosts', { signal: controller.signal }).then(result => {
        setHosts(result)
        setHostId(current => result.some(host => host.id === current) ? current : result[0]?.id ?? '')
        setHostsStatus(result.length ? 'Refreshed ' + new Date().toLocaleTimeString() : 'No hosts available.')
      }).catch(reason => {
        if (controller.signal.aborted) return
        if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
        else setHostsStatus(workspaceError(reason) + ' Displayed data may be stale.')
      })
    }
    read()
    const timer = window.setInterval(() => { if (!document.hidden) read() }, 60000)
    return () => { clearInterval(timer); controller.abort() }
  }, [base, refresh, onExpired])

  useEffect(() => {
    if (!hostId) return
    const controller = new AbortController()
    workspaceApi<{ items: Item[]; limited: boolean }>(base + '/hosts/' + hostId + '/items', { signal: controller.signal }).then(result => {
      setItems(result.items)
      setItemsLimited(result.limited)
      setItemId(current => result.items.some(item => item.id === current) ? current : result.items[0]?.id ?? '')
      setItemsStatus(result.items.length ? '' : 'This host has no enabled numeric items.')
    }).catch(reason => {
      if (controller.signal.aborted) return
      if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
      else setItemsStatus(workspaceError(reason))
    })
    return () => controller.abort()
  }, [base, hostId, refresh, onExpired])

  useEffect(() => {
    if (!hostId || !itemId) return
    const controller = new AbortController()
    const read = () => {
      workspaceApi<History>(base + '/hosts/' + hostId + '/items/' + itemId + '/history?hours=' + hours,
        { signal: controller.signal }).then(result => {
        setHistory(result)
        setHistoryStatus(result.points.length ? '' : 'No history points in this period.')
      }).catch(reason => {
        if (controller.signal.aborted) return
        if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
        else setHistoryStatus(workspaceError(reason) + ' Displayed data may be stale.')
      })
    }
    read()
    const timer = window.setInterval(() => { if (!document.hidden) read() }, 60000)
    return () => { clearInterval(timer); controller.abort() }
  }, [base, hostId, itemId, hours, refresh, onExpired])

  function chooseHost(id: string) {
    setHostId(id); setItemId(''); setItems([]); setItemsStatus('Loading metrics…'); setHistory(undefined); setHistoryStatus('')
  }
  const currentHistory = history?.item.id === itemId ? history : undefined
  const metric = currentHistory?.item ?? items.find(item => item.id === itemId)

  return <>
    <section className="kpi-grid three" aria-label="Live inventory summary">
      <Kpi label="Hosts" value={hosts.length} detail="Configured host group" icon={Server} color="blue" />
      <Kpi label="Agent available" value={hosts.filter(host => host.status === 'Available').length}
        detail="Primary Zabbix agent interface" icon={Waves} color="teal" />
      <Kpi label="Agent unavailable" value={hosts.filter(host => host.status === 'Unavailable').length}
        detail="Primary Zabbix agent interface" icon={Waves} color="orange" />
    </section>
    <Panel title="Hosts" description={hostsStatus} action={<button className="button secondary" onClick={() => setRefresh(value => value + 1)}><RefreshCw size={15} />Refresh</button>}>
      <Table columns={['Host', 'Hostname', 'Zabbix agent']}>{hosts.map(host => <tr key={host.id}>
        <td><button className="text-link" onClick={() => chooseHost(host.id)}>{host.name}</button></td><td>{host.hostname}</td><td><Badge>{host.status}</Badge></td>
      </tr>)}</Table>
    </Panel>
    {hostId && <Panel title="Metric history" description="Zabbix numeric items · latest 500 samples in the selected period">
      <div className="filters">
        <label>Host<select value={hostId} onChange={event => chooseHost(event.target.value)}>{hosts.map(host =>
          <option key={host.id} value={host.id}>{host.name}</option>)}</select></label>
        <label>Metric<select value={itemId} onChange={event => { setItemId(event.target.value); setHistory(undefined); setHistoryStatus('Loading history…') }}>
          {!items.length && <option value="">Choose a metric</option>}{items.map(item =>
            <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Period<select value={hours} onChange={event => { setHours(event.target.value); setHistory(undefined); setHistoryStatus('Loading history…') }}>
          <option value="1">1 hour</option><option value="6">6 hours</option><option value="24">24 hours</option>
        </select></label>
      </div>
      <div className="panel-content form-stack">
        {metric && <p>Latest source sample: {metric.lastClock ? new Date(metric.lastClock * 1000).toLocaleString() + ' · ' + metric.lastValue + ' ' + metric.units : 'No sample'}</p>}
        {(itemsStatus || historyStatus) && <p role="status">{itemsStatus || historyStatus}</p>}
        {itemsLimited && <p className="muted">Showing the first 200 numeric items for this host.</p>}
        {currentHistory?.limited && <p className="muted">The chart shows the latest 500 points in this range.</p>}
        {!!currentHistory?.points.length && <MonitoringHistoryChart name={currentHistory.item.name} units={currentHistory.item.units} points={currentHistory.points} />}
      </div>
    </Panel>}
  </>
}
