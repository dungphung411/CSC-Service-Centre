import { useContext } from 'react'
import { PreferencesContext } from './preferences.ts'
import { Database, RefreshCw, Waves } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { WorkspaceError, workspaceApi, workspaceError, type WorkspaceUser } from './workspace.tsx'
import type { WorkspaceTenant } from './workspace-overview.tsx'
import { MonitoringHistoryChart } from './monitoring-chart.tsx'
import { HostSummary, type Item } from './host-summary.tsx'
import { Badge, Heading, Panel, Table } from './ui.tsx'

export interface Host { id: string; name: string; hostname: string; status: string; addresses?: string[] }
interface Preview { version: string; hosts: Host[] }
interface History { item: Item; points: { clock: number; value: number }[]; limited: boolean }

export function WorkspaceMonitoring({ user, onExpired, selected, settings = false }: { settings?: boolean; user: WorkspaceUser; onExpired: () => void; selected?: string }) {
  const service = user.role === 'service'
  const [tenants, setTenants] = useState<WorkspaceTenant[]>([])
  const [tenant, setTenant] = useState(user.tenant ?? selected ?? '')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(service)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (!service) return
    const controller = new AbortController()
    workspaceApi<WorkspaceTenant[]>('/tenants', { signal: controller.signal }).then(result => {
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
    {!settings && <Heading title="Infrastructure Monitoring" subtitle="Compute, capacity and workloads · Zabbix" />}
    {service && <Panel title={settings ? "Zabbix connection" : "Monitoring scope"} description={settings ? "Use a read-only token for each customer." : undefined} action={active && <a className="text-link" href={settings ? "#/monitoring/" + tenant : "#/settings/zabbix/" + tenant}>{settings ? "Open monitoring" : "Configure Zabbix"}</a>}>
      <div className="panel-content form-stack">
        {loading && <p role="status">Loading tenants…</p>}
        {error && <p role="alert" className="notice">{error}</p>}
        {!loading && !error && !tenants.length && <a className="button primary" href="#/customers/add">Add Customer</a>}
        {!!tenants.length && <label>Customer<select value={tenant} onChange={event => { location.hash = (settings ? "#/settings/zabbix/" : "#/monitoring/") + event.target.value }}>
          {tenants.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}
        </select></label>}
        {!settings && active && <a className="button secondary" href={'#/incidents/'+tenant}>View incidents</a>}
        {!settings && active && !active.endpoint && <p>Connect this customer in Settings → Zabbix to start monitoring.</p>}
        {settings && active && <ConnectionForm key={active.slug} tenant={active} onExpired={onExpired}
          onSave={() => setRevision(value => value + 1)} />}
      </div>
    </Panel>}
    {!settings && tenant && (!service || active?.endpoint) && <LiveInventory key={tenant + ':' + revision} tenant={tenant} onExpired={onExpired} />}
  </>
}

function ConnectionForm({ tenant, onSave, onExpired }: {
  tenant: WorkspaceTenant; onSave: () => void; onExpired: () => void
}) {
  const [endpoint, setEndpoint] = useState(tenant.endpoint ?? '')
  const [group, setGroup] = useState(tenant.groupId ?? '')
  const [token, setToken] = useState('')
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([])
  const [allowHttp, setAllowHttp] = useState(false)
  const http = endpoint.trim().startsWith('http://') && !!token.trim()
  const [preview, setPreview] = useState<Preview>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pending, setPending] = useState(false)

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')
    const save = action === 'save'
    const source = { tenant: tenant.slug, endpoint: endpoint.trim(),
      ...(token.trim() && { token: token.trim(), allowHttp }) }
    setPending(true)
    setError('')
    setNotice('')
    try {
      if (action === 'groups') {
        setPreview(undefined)
        setGroups([])
        setGroup('')
        const rows = await workspaceApi<typeof groups>('/connections/groups', {
          method: 'POST', body: JSON.stringify(source),
        })
        setGroups(rows)
        if (!rows.length) setError('No visible host groups. Check the token permissions.')
        if (rows.length === 1) setGroup(rows[0].id)
        return
      }
      const result = await workspaceApi<Preview>(save ? '/connections' : '/connections/test', {
        method: save ? 'PUT' : 'POST',
        body: JSON.stringify({ ...source, groupId: group.trim() }),
      })
      setPreview(result)
      if (save) {
        setToken('')
        setGroups([])
        setAllowHttp(false)
        setNotice('Connection saved.')
        onSave()
      }
    } catch (reason) {
      setPreview(undefined)
      if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
      else setError(workspaceError(reason))
    } finally { setPending(false) }
  }

  function resetSource() {
    setGroups([])
    setGroup('')
    setPreview(undefined)
    setNotice('')
    setError('')
  }

  const blocked = pending || (http && !allowHttp)
  return <form className="form-stack" onSubmit={run}>
    <label>Zabbix API URL<input type="url" required maxLength={512} value={endpoint}
      placeholder="https://192.168.1.10/zabbix/api_jsonrpc.php" disabled={pending} onChange={event => {
        setEndpoint(event.target.value)
        setToken('')
        setAllowHttp(false)
        resetSource()
      }} /></label>
    <label>API Token<input type="password" autoComplete="new-password" maxLength={512} value={token}
      placeholder={tenant.endpoint ? 'Leave blank to reuse the saved connection' : 'Read-only Zabbix API token'}
      disabled={pending} onChange={event => { setToken(event.target.value); resetSource() }} /></label>
    {http && <label className="notice"><input style={{ width: 'auto' }} type="checkbox" checked={allowHttp}
      disabled={pending} onChange={event => setAllowHttp(event.target.checked)} />
      I trust this private network. HTTP sends the token without encryption.</label>}
    <div className="actions">
      <button className="button secondary" type="submit" value="groups" disabled={blocked || !token.trim()}>Load Host Groups</button>
      {groups.length ? <label>Host group<select value={group} disabled={pending}
        onChange={event => { setGroup(event.target.value); setPreview(undefined) }}>
        <option value="">Select a group</option>
        {groups.map(row => <option key={row.id} value={row.id}>{row.name} (#{row.id})</option>)}
      </select></label> : <label>Host group ID<input inputMode="numeric" pattern="[0-9]{1,20}" value={group} disabled={pending}
        onChange={event => { setGroup(event.target.value); setPreview(undefined); setNotice('') }} /></label>}
    </div>
    <div className="actions"><button className="button secondary" type="submit" value="test" disabled={blocked || !group}><Waves size={17} />Test Connection</button>
      <button className="button primary" type="submit" value="save" disabled={blocked || !preview}><Database size={17} />Save Connection</button></div>
    {pending && <p role="status">Reading the configured Zabbix host group…</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {preview && <><p>Zabbix {preview.version} · {preview.hosts.length} visible {preview.hosts.length === 1 ? 'host' : 'hosts'}</p>
      <Table columns={['Hostname', 'Zabbix agent']}>{preview.hosts.map(host =>
        <tr key={host.id}><td>{host.hostname}</td><td><Badge>{host.status}</Badge></td></tr>)}</Table></>}
  </form>
}

export function LiveInventory({ tenant, onExpired }: { tenant: string; onExpired: () => void }) {
  const [clusters, setClusters] = useState<string[]>()
  const [hosts, setHosts] = useState<Host[]>([])
  const [hostId, setHostId] = useState('')
  const [itemId, setItemId] = useState('')
  const [items, setItems] = useState<Item[]>([])
  const [vms, setVms] = useState<Item[]>([])
  const [vmLimited, setVmLimited] = useState(false)
  const [itemsHost, setItemsHost] = useState('')
  const [addresses, setAddresses] = useState<Record<string, string>>({})
  const [itemsLimited, setItemsLimited] = useState(false)
  const [history, setHistory] = useState<History>()
  const preferences = useContext(PreferencesContext)
  const interval = Number(preferences.interval) * 1000
  const [hours, setHours] = useState(preferences.hours)
  const [refresh, setRefresh] = useState(0)
  const [hostsStatus, setHostsStatus] = useState('Loading hosts…')
  const [itemsStatus, setItemsStatus] = useState('')
  const [historyStatus, setHistoryStatus] = useState('')
  const base = '/monitoring/' + encodeURIComponent(tenant)

  useEffect(() => {
    const controller = new AbortController()
    const read = () => {
      const request = { signal: controller.signal }
      Promise.all([
        workspaceApi<Host[]>(base + '/hosts', request),
        workspaceApi<string[]>(base + '/clusters', request).catch(reason => {
          if (reason instanceof WorkspaceError && reason.status === 401) throw reason
          return undefined
        }),
      ]).then(([result, ids]) => {
        if (controller.signal.aborted) return
        setClusters(ids)
        setHosts(result)
        setHostId(current => result.some(host => host.id === current) ? current : result.find(host => ids?.includes(host.id))?.id ?? result[0]?.id ?? '')
        setHostsStatus(result.length ? 'Refreshed ' + new Date().toLocaleTimeString() : 'No hosts available.')
      }).catch(reason => {
        if (controller.signal.aborted) return
        if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
        else setHostsStatus(workspaceError(reason) + ' Displayed data may be stale.')
      })
    }
    read()
    const timer = window.setInterval(() => { if (!document.hidden) read() }, interval)
    return () => { clearInterval(timer); controller.abort() }
  }, [base, refresh, interval, onExpired])

  useEffect(() => {
    if (!hostId) return
    const controller = new AbortController()
    const read = () => workspaceApi<{ items: Item[]; vms?: Item[]; vmLimited?: boolean; limited: boolean; nodeAddresses?: Record<string, string> }>(base + '/hosts/' + hostId + '/items', { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return
      setItemsHost(hostId)
      setAddresses(result.nodeAddresses ?? {})
      setItems(result.items)
      setVms(result.vms ?? [])
      setVmLimited(!!result.vmLimited)
      setItemsLimited(result.limited)
      setItemId(current => result.items.some(item => item.id === current) ? current : result.items.find(item => ['proxmox_ve.cluster.cpu.utilization','system.cpu.util'].includes(item.key))?.id ?? result.items[0]?.id ?? '')
      setItemsStatus(result.items.length ? '' : 'This host has no enabled numeric items.')
    }).catch(reason => {
      if (controller.signal.aborted) return
      if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
      else {
        setItems([])
        setItemsStatus(workspaceError(reason))
      }
    })
    read()
    const timer = window.setInterval(() => { if (!document.hidden) read() }, interval)
    return () => { clearInterval(timer); controller.abort() }
  }, [base, hostId, refresh, interval, onExpired])

  useEffect(() => {
    if (!hostId || !itemId || hostId !== itemsHost) return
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
    const timer = window.setInterval(() => { if (!document.hidden) read() }, interval)
    return () => { clearInterval(timer); controller.abort() }
  }, [base, hostId, itemsHost, itemId, hours, refresh, interval, onExpired])

  function chooseHost(id: string) {
    setHostId(id); setItemId(''); setItems([]); setItemsStatus('Loading metrics…'); setHistory(undefined); setHistoryStatus('')
  }
  const currentHistory = itemsHost === hostId && history?.item.id === itemId ? history : undefined
  const metric = currentHistory?.item ?? (itemsHost === hostId ? items.find(item => item.id === itemId) : undefined)
  const suggested = [
    ['CPU', /^(proxmox_ve\.cluster\.cpu\.utilization|system\.cpu\.util)$/],
    ['RAM', /^(proxmox_ve\.cluster\.memory\.utilization|vm\.memory\.utilization)$/],
    ['Storage', /^(proxmox_ve\.cluster\.storage\.utilization|vfs\.fs\.size\[\/,pused\])$/],
    ['Running VMs', /cluster\.vms\.running$/], ['Inbound', /^net\.if\.in\[/], ['Outbound', /^net\.if\.out\[/],
    ['RAM used', /memory\.used$|memory\.size\[used\]/], ['Disk used', /storage\.used$|fs\.size\[\/,used\]/],
    ['Stopped VMs', /cluster\.vms\.stopped$/], ['Containers', /cluster\.lxc\.running$/],
    ['Online nodes', /cluster\.nodes\.online$/], ['Quorum', /cluster\.quorum\.status$/],
    ['CPU load', /system\.cpu\.load/], ['Uptime', /system\.uptime/],
  ] as const
  const shortcuts = suggested.flatMap(([label, pattern]) => {
    const item = items.find(row => pattern.test(row.key) && !row.unsupported && row.lastClock)
    return item ? [{ label, item }] : []
  })
  const selectedHost = hosts.find(host => host.id === hostId)

  return <>
    <div className="scope-strip">
      <label>Cluster / Host<select value={hostId} onChange={event => chooseHost(event.target.value)}>
        {hosts.map(host => <option key={host.id} value={host.id}>{clusters?.includes(host.id) ? 'Cluster · ' : ''}{host.name}</option>)}
      </select></label>
      <span title="Hosts with enabled Proxmox cluster items">Clusters<strong>{clusters?.length ?? '—'}</strong></span>
      <span>Hosts<strong>{hosts.length || (hostsStatus === 'No hosts available.' ? 0 : '—')}</strong></span>
      <span>Agent available<strong>{hosts.length ? hosts.filter(host => host.status === 'Available').length : '—'}</strong></span>
      <span>Agent unavailable<strong>{hosts.length ? hosts.filter(host => host.status === 'Unavailable').length : '—'}</strong></span>
      <button className="button secondary" onClick={() => setRefresh(value => value + 1)}><RefreshCw size={15} />Refresh</button>
    </div>
    {selectedHost && hostId === itemsHost && !!items.length && <HostSummary name={selectedHost.name} addresses={addresses} items={items} select={id => {
      if (id !== itemId) {
        setItemId(id)
        setHistory(undefined)
        setHistoryStatus('Loading history…')
      }
      document.getElementById('metric-history')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    }} />}
    {hostId && hostId === itemsHost && !!items.length && <>
      <Panel title="Resource trends" description={'Last ' + hours + 'h · Up to 500 samples per metric'}>
        <div className="panel-content actions">{shortcuts.map(({ label, item }) =>
          <button className={'button ' + (item.id === itemId ? 'primary' : 'secondary')} key={item.id} title={item.name}
            onClick={() => { setItemId(item.id); document.getElementById('metric-history')?.scrollIntoView() }}>{label}</button>)}</div>
        <div className="trend-grid panel-content">{shortcuts.slice(0, 4).map(({ label, item }) =>
          <Trend key={hostId + ':' + item.id + ':' + hours} label={label} item={item} hours={hours}
            path={base + '/hosts/' + hostId + '/items/' + item.id} interval={interval} refresh={refresh} onExpired={onExpired} />)}</div>
        {!shortcuts.length && <p className="panel-content">No matching standard metrics. Select a metric below.</p>}
      </Panel>
      <VmList key={hostId} vms={vms} limited={vmLimited} />
    </>}
    <div id="metric-history" style={{ scrollMarginTop: 80 }} />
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
    <Panel title="Hosts" description={hostsStatus}>
      <Table columns={['Host', 'Hostname', 'Zabbix agent', 'IP / DNS', 'Host ID']}>{hosts.map(host => <tr key={host.id} className={hostId === host.id ? 'active-host' : ''}>
        <td><button className="text-link" onClick={() => chooseHost(host.id)}>{host.name}</button></td><td>{host.hostname}</td><td><Badge>{host.status}</Badge></td>
        <td>{host.addresses?.join(', ') || '—'}</td><td>{host.id}</td>
      </tr>)}</Table>
    </Panel>
  </>
}

function Trend({ label, item, path, hours, interval, refresh, onExpired }: {
  label: string; item: Item; path: string; hours: string; interval: number; refresh: number; onExpired: () => void
}) {
  const [series, setSeries] = useState<History>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const read = () => workspaceApi<History>(path + '/history?hours=' + hours, { signal: controller.signal })
      .then(result => { setSeries(result); setError('') }).catch(reason => {
        if (controller.signal.aborted) return
        if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
        else setError(workspaceError(reason))
      })
    void read()
    const timer = setInterval(() => { if (!document.hidden) void read() }, interval)
    return () => { clearInterval(timer); controller.abort() }
  }, [path, hours, interval, refresh, onExpired])
  return <article><strong>{label}</strong><small>{item.name}</small>
    {error || (series?.points.length ? <MonitoringHistoryChart name={label + ' trend'} units={item.units} points={series.points} />
      : <p>{series ? 'No samples for this period.' : 'Loading…'}</p>)}</article>
}

function VmList({ vms, limited }: { vms: Item[]; limited: boolean }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const rows = vms.map(vm => {
    const [node, id] = vm.key.split('[')[1]?.replace(']', '').split(',') ?? []
    const name = vm.name.match(/QEMU \[(.*?)\]/i)?.[1] || vm.name
    const status = !vm.lastClock || vm.unsupported || !vm.lastValue || vm.lastValue === '0' ? 'Unknown'
      : vm.lastValue === '2' ? 'Running' : 'Not running'
    return { vm, node, id, name, status }
  }).filter(row => (!filter || filter === row.status) &&
    [row.node, row.id, row.name].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  return <Panel title="Virtual machines" description={limited ? 'Showing the first 500 VM status items.' : 'QEMU · Latest Zabbix status'}>
    {vms.length ? <>
      <div className="filters"><label>Find VM<input type="search" value={query} placeholder="VM, ID or node" onChange={event => setQuery(event.target.value)} /></label>
        <label>VM status<select value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">All states</option><option>Running</option><option>Not running</option><option>Unknown</option>
        </select></label></div>
      <div className="vm-scroll"><Table columns={['VM','VM ID','Node','Status','Last sample']}>
        {rows.map(({ vm, name, id, node, status }) => <tr key={vm.id}><td>{name}</td><td>{id}</td><td>{node}</td>
          <td><Badge>{status}</Badge></td><td>{vm.lastClock ? new Date(vm.lastClock * 1000).toLocaleString() : '—'}</td></tr>)}
      </Table></div>
      {!rows.length && <p className="panel-content">No matching VMs.</p>}
    </> : <p className="panel-content">No per-VM status items on this host. Check QEMU discovery in Zabbix.</p>}
  </Panel>
}
