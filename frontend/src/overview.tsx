import { Activity, ArrowRight, Building2, CircleAlert, Clock3, Gauge, Headset, Radio, Server, ShieldCheck } from 'lucide-react'
import { alerts, type Customer, type Ticket, trend } from './demo.ts'
import { TrendChart } from './charts.tsx'
import { Avatar, Badge, Empty, Heading, Kpi, Panel, SampleTime, Table } from './ui.tsx'
import { href } from './navigation.ts'

export function Overview({ customers, tickets, range, setRange, theme, scoped }: {
  customers: Customer[]; tickets: Ticket[]; range: keyof typeof trend; setRange: (range: keyof typeof trend) => void;
  theme: 'light' | 'dark'; scoped: boolean
}) {
  const relevant = alerts.filter(alert => customers.some(customer => customer.id === alert.customerId))
  const monitored = customers.reduce((sum, customer) => sum + customer.assets, 0)
  const states = [
    { label: 'Healthy', className: 'healthy', count: customers.reduce((total, customer) => total + customer.assets - ({ Healthy: 0, Warning: 4, Critical: 3, Stale: 4, Unknown: customer.assets })[customer.health], 0) },
    { label: 'Warning', className: 'warning', count: customers.filter(customer => customer.health === 'Warning').length * 4 },
    { label: 'Critical', className: 'critical', count: customers.filter(customer => customer.health === 'Critical').length * 3 },
    { label: 'Stale', className: 'stale', count: customers.filter(customer => customer.health === 'Stale').length * 4 },
    { label: 'Unknown', className: 'stale', count: customers.filter(customer => customer.health === 'Unknown').reduce((sum, customer) => sum + customer.assets, 0) },
  ]
  const showHistory = !scoped && !customers.every(customer => customer.id.startsWith('local-'))
  const percentage = monitored ? Math.round(states[0].count / monitored * 100) : 0
  const stops = states.reduce<{ values: string[]; offset: number }>((result, state) => {
    const next = result.offset + (monitored ? state.count / monitored * 100 : 0)
    if (state.count) result.values.push('var(--' + state.className + ') ' + result.offset + '% ' + next + '%')
    return { values: result.values, offset: next }
  }, { values: [], offset: 0 }).values
  return <>
    <Heading title={scoped ? 'Service Overview' : 'Operations Overview'} subtitle={scoped ? customers[0]?.name + ' · Infrastructure & support' : 'Infrastructure & service health across your managed customers.'}
      action={<SampleTime />} />
    <section className="hero">
      <div className="hero-copy"><span><Radio size={14} /> Service health snapshot</span><h2>{scoped ? 'Your infrastructure at a glance' : 'Fleet health at a glance'}</h2>
        <p>{relevant.filter(alert => alert.health === 'Critical').length
          ? 'A critical infrastructure alert needs attention. Follow the incident through to its support ticket.'
          : 'Review infrastructure status, service activity and open support requests.'}</p>
        <a className="button hero-button" href={href(scoped ? 'monitoring' : 'incidents')}>{scoped ? 'View monitoring' : 'View incidents'}<ArrowRight size={16} /></a>
      </div>
      <div className="hero-art" aria-hidden="true"><div className="orbit orbit-outer" /><div className="orbit orbit-inner" /><div className="hero-hub"><Activity size={54} strokeWidth={1.7} /></div><div className="hero-node n1"><Server size={20} /></div><div className="hero-node n2"><ShieldCheck size={22} /></div><div className="hero-node n3"><Gauge size={20} /></div></div>
    </section>
    <section className="kpi-grid" aria-label="Service metrics">
      <Kpi label={scoped ? 'Sites' : 'Customers'} value={customers.length} detail={scoped ? 'In your workspace' : 'In the current fleet'} icon={Building2} color="blue" to={scoped ? 'monitoring' : 'customers'} />
      <Kpi label="Monitored assets" value={monitored} detail={percentage + '% healthy in sample'} icon={Server} color="teal" to="assets" />
      <Kpi label="Open tickets" value={tickets.filter(ticket => ticket.status !== 'Resolved').length} detail="Includes pending tickets" icon={Headset} color="violet" to="support" />
      <Kpi label="Critical alerts" value={relevant.filter(alert => alert.health === 'Critical').length} detail="Requires engineer review" icon={CircleAlert} color="orange" to="monitoring" />
    </section>
    <div className="dashboard-grid">
      <Panel title="Infrastructure health" description="Latest sample · asset distribution">
        <div className="donut-area"><div className="donut" style={{ background: stops.length > 1 ? 'conic-gradient(' + stops.join(',') + ')' : stops[0]?.split(' ')[0] ?? 'var(--stale)' }}>
          <div><strong>{percentage}%</strong><span>Healthy assets</span></div></div>
          <div className="legend">{states.map(state => <div key={state.label}><span><i className={state.className} />{state.label}</span><strong>{state.count}</strong></div>)}</div></div>
      </Panel>
      <Panel title={scoped ? 'Latest monitoring event' : 'Health trend'} description={scoped ? 'Customer-scoped sample' : 'Historical fleet sample · asset percentage'}
        action={showHistory && <select aria-label="Trend time range" value={range} onChange={event => setRange(event.target.value as keyof typeof trend)}>{Object.keys(trend).map(key => <option key={key}>{key}</option>)}</select>}>
        {scoped ? <div className="panel-content event-list">{relevant.map(alert => <a key={alert.id} href={href('monitoring/' + alert.id)}><Activity size={18} /><div><strong>{alert.title}</strong><small>{alert.resource} · {alert.time}</small></div><Badge>{alert.health}</Badge></a>)}</div>
          : !showHistory ? <Empty message="No history for this customer. Zabbix import supplies inventory only." /> : <><TrendChart range={range} theme={theme} /><div className="trend-legend"><span><i className="line-blue" />Healthy</span><span><i className="warning" />Affected or stale</span></div></>}
      </Panel>
    </div>
    {!scoped && <div className="dashboard-grid bottom-grid">
      <Panel title="Customer status" description="Managed infrastructure and service tier" action={<a className="text-link" href={href('customers')}>All customers <ArrowRight size={15} /></a>}>
        <Table columns={['Customer', 'Health', 'Tickets', 'Last sample']}>
          {customers.map(customer => <tr key={customer.id}><td><a className="company" href={href('customers/' + customer.id)}><Avatar customer={customer} /><span><strong>{customer.name}</strong><small>{customer.plan}</small></span></a></td>
            <td><Badge>{customer.health}</Badge></td><td>{tickets.filter(ticket => ticket.customerId === customer.id && ticket.status !== 'Resolved').length}</td><td>{customer.updated}</td></tr>)}
        </Table>
        {!customers.length && <Empty message="No customers match this scope." />}
      </Panel>
      <Panel title="Recent incidents" description="Sample event stream" action={<a className="text-link" href={href('incidents')}>View all <ArrowRight size={15} /></a>}>
        <div className="panel-content event-list">{relevant.filter(alert => alert.health !== 'Healthy').map(alert => <a key={alert.id} href={href('incidents/' + alert.incidentId)}>
          <span className={'icon-tile ' + (alert.health === 'Critical' ? 'orange' : 'blue')}><CircleAlert size={17} /></span>
          <div><strong>{alert.title}</strong><small>{alert.resource} · {alert.time}</small></div><Badge>{alert.health}</Badge></a>)}</div>
        {relevant.every(alert => alert.health === 'Healthy') && <Empty message="No active incidents in this scope." />}
      </Panel>
    </div>}
    <footer className="page-footer"><Clock3 size={14} /> Sample data · ICT (UTC+7)</footer>
  </>
}
