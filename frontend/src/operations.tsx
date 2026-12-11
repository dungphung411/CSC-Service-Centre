import { Activity, ArrowRight, Building2, Cpu, Database, MemoryStick, Network, Server } from 'lucide-react'
import { useState } from 'react'
import { CustomerActions } from './customer-actions.tsx'
import { alerts, nodeHostname, type Customer, type Ticket } from './demo.ts'
import { href } from './navigation.ts'
import { Avatar, Back, Badge, Empty, Heading, Kpi, Panel, SampleTime, Table } from './ui.tsx'

export function Customers({ list, selected, tab, tickets, save }: {
  list: Customer[]; selected?: string; tab?: string; tickets: Ticket[]
  save: (customers: Customer[], message: string) => void
}) {
  const [query, setQuery] = useState('')
  const [health, setHealth] = useState('All health states')
  const customer = list.find(item => item.id === selected)
  const actions = <CustomerActions customers={list} selected={selected} save={save}
    openCustomer={id => { location.hash = href('customers/' + id) }} />
  if (selected) return customer ? <CustomerDetail customer={customer} tickets={tickets} tab={tab} actions={actions} />
    : <Empty message="This customer is unavailable in the current workspace." />
  const filtered = list.filter(item => item.name.toLowerCase().includes(query.toLowerCase().trim())
    && (health === 'All health states' || item.health === health))
  return <>
    <Heading title="Customers" subtitle="Managed customer environments, health and service coverage." action={actions} />
    <Panel title="Customer directory" description={filtered.length + ' matching organizations'}>
      <div className="filters"><label>Search customers<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Customer name" /></label>
        <label>Health<select value={health} onChange={event => setHealth(event.target.value)}>{['All health states', 'Healthy', 'Warning', 'Critical', 'Stale', 'Unknown'].map(value => <option key={value}>{value}</option>)}</select></label></div>
      <div className="customer-grid panel-content">{filtered.map(item => <a key={item.id} className="customer-card" href={href('customers/' + item.id)}>
        <div className="card-top"><Avatar customer={item} /><Badge>{item.health}</Badge></div>
        <h3>{item.name}</h3><p>{item.sector}</p><dl><div><dt>Platform</dt><dd>{item.platform}</dd></div><div><dt>Service tier</dt><dd>{item.plan}</dd></div><div><dt>Latest sample</dt><dd>{item.updated}</dd></div></dl>
        <span className="text-link">Open customer <ArrowRight size={16} /></span>
      </a>)}</div>{!filtered.length && <Empty message="No customers match the filters." />}
    </Panel>
  </>
}

function CustomerDetail({ customer, tickets, tab = 'overview', actions }: {
  customer: Customer; tickets: Ticket[]; tab?: string; actions: React.ReactNode
}) {
  const isLocal = customer.id.startsWith('local-')
  const related = alerts.filter(alert => alert.customerId === customer.id)
  const ownTickets = tickets.filter(ticket => ticket.customerId === customer.id)
  const tabs = ['Overview', 'Infrastructure', 'Tickets', 'Assets', 'Documents']
  return <>
    <Back to="customers">Customers</Back>
    <Heading title={customer.name} subtitle={customer.platform + ' · ' + customer.site + ' · ' + customer.plan} action={<div className="actions"><Badge>{customer.health}</Badge>{actions}</div>} />
    <nav className="tabs" aria-label="Customer sections">{tabs.map(label => <a key={label} href={href('customers/' + customer.id + '/' + label.toLowerCase())}
      aria-current={tab === label.toLowerCase() ? 'page' : undefined}>{label}</a>)}</nav>
    {tab === 'overview' && !isLocal && <>
      <div className="kpi-grid three"><Kpi label="Responding nodes" value={customer.online + ' / ' + customer.nodes} detail={'Sample at ' + customer.updated} icon={Server} color="blue" />
        <Kpi label="Virtual machines" value={customer.vms} detail={customer.platform} icon={Building2} color="teal" />
        <Kpi label="Open tickets" value={ownTickets.filter(ticket => ticket.status !== 'Resolved').length} detail="Includes pending support" icon={Activity} color="violet" /></div>
      <Panel title="Monitoring events" description={customer.health === 'Stale' ? 'Samples are delayed' : 'Latest customer snapshot'}>
        <div className="panel-content event-list">{related.map(alert => <a key={alert.id} href={href('monitoring/' + alert.id)}>
          <Activity size={18} /><div><strong>{alert.title}</strong><small>{alert.resource} · {alert.time}</small></div><Badge>{alert.health}</Badge></a>)}</div>
      </Panel>
    </>}
    {['overview', 'infrastructure'].includes(tab) && !isLocal && <>
      <Panel title="Cluster resource usage" description={'Sample at ' + customer.updated}>
        <div className="resource-grid panel-content">{[
          { label: 'CPU', value: customer.cpu, icon: Cpu }, { label: 'Memory', value: customer.memory, icon: MemoryStick },
          { label: 'Storage', value: customer.storage, icon: Database }, { label: 'Network', value: customer.network, icon: Network },
        ].map(({ label, value, icon: Icon }) => <div key={label}><Icon size={18} /><label>{label}<strong>{value}%</strong></label><progress max={100} value={value} aria-label={label + ' usage'} /></div>)}</div>
      </Panel>
      <Panel title="Cluster nodes"><Table columns={['Node', 'Site', 'State', 'Last sample']}>
        {Array.from({ length: customer.nodes }, (_, index) => <tr key={index}><td>{nodeHostname(customer, index)}</td><td>{customer.site}</td>
          <td><Badge>{customer.health === 'Stale' ? 'Stale' : index < customer.online ? 'Healthy' : 'Critical'}</Badge></td><td>{customer.updated}</td></tr>)}
      </Table></Panel>
    </>}
    {tab === 'tickets' && <Panel title="Customer requests"><Table columns={['Ticket', 'Subject', 'Status']} children={ownTickets.map(ticket => <tr key={ticket.id}><td><a className="text-link" href={href('support/' + ticket.id)}>{ticket.id}</a></td><td>{ticket.title}</td><td><Badge>{ticket.status}</Badge></td></tr>)} />
      {!ownTickets.length && <Empty message="No support tickets for this customer." />}</Panel>}
    {isLocal && ['overview', 'infrastructure'].includes(tab) && <Panel title="Monitoring inventory"
      description={customer.inventory ? customer.inventory.source + ' · Snapshot imported ' + customer.updated : 'No inventory imported'}>
      {customer.inventory ? <div className="panel-content"><p>{customer.inventory.hosts.length} imported hosts. Agent availability is included when supplied by Zabbix. Cluster metrics and history are pending.</p>
        <a className="text-link" href={href('customers/' + customer.id + '/assets')}>View imported assets <ArrowRight size={15} /></a></div>
        : <Empty message="Select Import to preview and add Zabbix hosts for this customer." />}
    </Panel>}
    {tab === 'assets' && <Assets customers={[customer]} embedded />}
    {tab === 'documents' && <Panel title="Available documents"><div className="panel-content"><a className="text-link" href={href('knowledge')}>Open shared operating procedures <ArrowRight size={15} /></a></div></Panel>}
    {!tabs.some(label => label.toLowerCase() === tab) && <Empty message="This customer section is unavailable." />}
  </>
}

export function Monitoring({ customers, selected, customerPortal, acknowledged, toggle }: {
  customers: Customer[]; selected?: string; customerPortal: boolean; acknowledged: string[]; toggle: (id: string) => void
}) {
  const [level, setLevel] = useState('All severities')
  const [scope, setScope] = useState('')
  const scoped = alerts.filter(alert => customers.some(customer => customer.id === alert.customerId))
  const matching = scoped.filter(alert => (level === 'All severities' || alert.health === level) && (!scope || alert.customerId === scope))
  const alert = scoped.find(item => item.id === selected)
  if (selected) return alert ? <>
    <Back to="monitoring">Monitoring</Back>
    <Heading title={alert.title} subtitle={alert.id + ' · ' + alert.resource + ' · ' + alert.time} action={<Badge>{alert.health}</Badge>} />
    <Panel title="Event details" description="Sample monitoring event"><div className="panel-content">
      <p>{alert.description}</p><div className="actions">
        {!customerPortal && <><a className="button primary" href={href('incidents/' + alert.incidentId)}>Open incident <ArrowRight size={16} /></a>
          <button className="button secondary" onClick={() => toggle(alert.id)}>{acknowledged.includes(alert.id) ? 'Undo acknowledgement' : 'Acknowledge alert'}</button></>}
        {acknowledged.includes(alert.id) && <Badge>Acknowledged</Badge>}
      </div></div></Panel>
  </> : <Empty message="This monitoring event is unavailable in the current workspace." />
  return <>
    <Heading title="Infrastructure Monitoring" subtitle="Review resource health and sample events." action={<SampleTime />} />
    <Panel title="Monitoring events" description="Fixed sample snapshot · Zabbix connection pending">
      <div className="filters">
        {!customerPortal && <label>Customer<select value={scope} onChange={event => setScope(event.target.value)}><option value="">All customers</option>{customers.map(customer => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label>}
        <label>Severity<select value={level} onChange={event => setLevel(event.target.value)}>{['All severities', 'Critical', 'Warning', 'Stale', 'Healthy'].map(value => <option key={value}>{value}</option>)}</select></label>
      </div>
      <Table columns={['Event', 'Resource', 'Health', 'Observed']}>{matching.map(item => <tr key={item.id}><td><a className="text-link" href={href('monitoring/' + item.id)}>{item.title}</a><small>{item.id}</small></td><td>{item.resource}</td><td><Badge>{item.health}</Badge></td><td>{item.time}</td></tr>)}</Table>
      {!matching.length && <Empty message="No events match the filters." />}
    </Panel>
    <Panel title="Customer health"><Table columns={['Customer', 'Platform', 'Health', 'Last sample']}>{customers.filter(customer => !scope || customer.id === scope).map(customer => <tr key={customer.id}><td>{customerPortal ? customer.name : <a className="text-link" href={href('customers/' + customer.id)}>{customer.name}</a>}</td><td>{customer.platform}</td><td><Badge>{customer.health}</Badge></td><td>{customer.updated}</td></tr>)}</Table></Panel>
  </>
}

export function Incidents({ selected, tickets, acknowledged }: { selected?: string; tickets: Ticket[]; acknowledged: string[] }) {
  const alert = alerts.find(item => item.incidentId === selected)
  if (selected) {
    if (!alert) return <Empty message="Incident unavailable." />
    const ticket = tickets.find(item => item.incidentId === selected)
    return <>
      <Back to="incidents">Incidents</Back>
      <Heading title={alert.title} subtitle={alert.incidentId + ' · ' + alert.resource} action={<Badge>{alert.health}</Badge>} />
      <Panel title="Incident timeline" description="Sample records from the current workspace">
        <div className="panel-content timeline"><div><small>{alert.time}</small><strong>Monitoring event recorded</strong><p>{alert.description}</p></div>
          {acknowledged.includes(alert.id) && <div><strong>Alert acknowledged</strong><p>Recorded in the current demo session.</p></div>}
          {ticket && <div><strong>Support ticket linked</strong><a className="text-link" href={href('support/' + ticket.id)}>{ticket.id} · {ticket.title}</a></div>}</div>
        <div className="panel-content actions"><a className="button secondary" href={href('monitoring/' + alert.id)}>Source event</a>
          {ticket && <a className="button primary" href={href('support/' + ticket.id)}>Open ticket <ArrowRight size={16} /></a>}</div>
      </Panel>
    </>
  }
  return <><Heading title="Incident Management" subtitle="Trace infrastructure events to support tickets." />
    <Panel title="Incident register"><Table columns={['Incident', 'Impact', 'State', 'Ticket']}>{alerts.filter(item => item.health !== 'Healthy').map(item => {
      const ticket = tickets.find(record => record.incidentId === item.incidentId)
      return <tr key={item.id}><td><a className="text-link" href={href('incidents/' + item.incidentId)}>{item.title}</a><small>{item.incidentId}</small></td><td><Badge>{item.health}</Badge></td><td><Badge>{acknowledged.includes(item.id) ? 'Acknowledged' : 'New'}</Badge></td>
        <td>{ticket ? <a className="text-link" href={href('support/' + ticket.id)}>{ticket.id}</a> : 'Unassigned'}</td></tr>
    })}</Table></Panel></>
}

export function Assets({ customers, embedded = false }: { customers: Customer[]; embedded?: boolean }) {
  const [query, setQuery] = useState('')
  const rows = customers.flatMap(customer => customer.inventory
    ? customer.inventory.hosts.map(host => ({
      id: customer.id + '-' + host.id, name: host.hostname, customer, health: host.availability,
    }))
    : Array.from({ length: customer.nodes }, (_, index) => ({
    id: customer.id + '-' + index, name: nodeHostname(customer, index), customer,
    health: customer.health === 'Stale' ? 'Stale' : index < customer.online ? 'Healthy' : 'Critical',
  }))).filter(asset => (asset.name + ' ' + asset.customer.name).toLowerCase().includes(query.toLowerCase().trim()))
  return <>{!embedded && <Heading title="Asset Management" subtitle="Browse sample compute nodes and imported monitoring hosts." />}
    <Panel title="Node inventory" description={rows.length + ' matching inventory records'}>
      <div className="filters"><label>Search inventory<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Host or customer" /></label></div>
      <Table columns={['Hostname', 'Customer', 'Site', 'Status', 'Source', 'Snapshot date']}>{rows.map(asset => <tr key={asset.id}><td>{asset.name}</td><td>{asset.customer.name}</td><td>{asset.customer.site}</td><td><Badge>{asset.health}</Badge></td><td>{asset.customer.inventory?.source ?? 'Demo inventory'}</td><td>{asset.customer.updated}</td></tr>)}</Table>
      {!rows.length && <Empty message="No asset matches that search." />}
    </Panel></>
}
