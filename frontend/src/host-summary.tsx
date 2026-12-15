import { Cpu, Database, MemoryStick, Monitor, Network, Server } from 'lucide-react'
import { Panel, Table } from './ui.tsx'

export interface Item {
  id: string; name: string; key: string; units: string; lastClock: number; lastValue: string; unsupported?: boolean
}

function number(item?: Item) {
  if (!item?.lastClock || item.unsupported || !item.lastValue.trim()) return
  const value = Number(item.lastValue)
  if (Number.isFinite(value)) return value
}

function format(item?: Item) {
  const value = number(item)
  if (value === undefined || !item) return '—'
  if (item.units === 'uptime' || item.key.includes('uptime')) {
    return Math.floor(value / 86400) + 'd ' + Math.floor(value / 3600 % 24) + 'h'
  }
  const bytes = ['B', 'Bps', 'B/s'].includes(item.units)
  const bits = item.units === 'bps'
  const base = bytes ? 1024 : 1000
  const index = (bytes || bits) && value >= 1 ? Math.min(4, Math.floor(Math.log(value) / Math.log(base))) : 0
  const prefix = (bytes ? ['', 'Ki', 'Mi', 'Gi', 'Ti'] : ['', 'k', 'M', 'G', 'T'])[index]
  return (value / base ** index).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ' + prefix + item.units
}

export function HostSummary({ items, name, addresses, select }: {
  items: Item[]; name: string; addresses: Record<string, string>; select: (id: string) => void
}) {
  const metrics = new Map(items.map(item => [item.key, item]))
  const cluster = items.some(item => item.key.startsWith('proxmox_ve.cluster.'))
  const get = (key: string, agentKey = '') => metrics.get(cluster ? 'proxmox_ve.cluster.' + key : agentKey)
  const nodes = new Set<string>()
  const interfaces = new Set<string>()
  for (const item of items) {
    const node = item.key.match(/^proxmox_ve\.node\.(?:cpu|status|uptime|mem|disk)\[([^,\]]+)\]$/)
    if (node) nodes.add(node[1])
    const net = item.key.match(/^net\.if\.(?:in|out)\[(.+)\]$/)
    if (net) interfaces.add(net[1])
  }
  const running = get('vms.running')
  const stopped = get('vms.stopped')
  const active = number(running)
  const idle = number(stopped)
  const quorum = number(get('quorum.status'))
  const vmCount = active !== undefined && idle !== undefined ? active + idle : undefined
  function gauge(percent: number | undefined, color: string) {
    return <svg viewBox="0 0 120 100" aria-hidden="true" className="meter-ring">
      <g transform="rotate(135 60 58)" fill="none" strokeWidth="10" strokeLinecap="round">
        <circle cx="60" cy="58" r="48" pathLength="100" stroke="var(--border)" strokeDasharray="75 100" />
        {!!percent && <circle cx="60" cy="58" r="48" pathLength="100" stroke={color} strokeDasharray={percent * .75 + ' 100'} />}
      </g>
    </svg>
  }
  const cards = [
    { label: 'CPU', icon: Cpu, metric: get('cpu.utilization', 'system.cpu.util'), detail: 'CPU count', extra: get('cpu.count', 'system.cpu.num') },
    { label: 'RAM', icon: MemoryStick, metric: get('memory.utilization', 'vm.memory.utilization'),
      used: get('memory.used', 'vm.memory.size[used]'), total: get('memory.total', 'vm.memory.size[total]') },
    { label: cluster ? 'Storage' : 'Root disk', icon: Database, metric: get('storage.utilization', 'vfs.fs.size[/,pused]'),
      used: get('storage.used', 'vfs.fs.size[/,used]'), total: get('storage.total', 'vfs.fs.size[/,total]') },
  ]
  function reading(item?: Item, label = format(item)) {
    if (!item || number(item) === undefined) return '—'
    return <button className="text-link" type="button" onClick={() => select(item.id)}
      title={item.name + ' · ' + new Date(item.lastClock * 1000).toLocaleString()}>{label}</button>
  }
  function bar(value: number | undefined, total: number | undefined, color: string) {
    if (value === undefined || value < 0 || !total || total <= 0) return null
    return <div className="usage-track" aria-hidden="true"><div style={{ width: Math.min(100, value / total * 100) + '%', background: color }} /></div>
  }
  function traffic(item?: Item) {
    const value = number(item)
    if (value === undefined) return
    if (item?.units === 'bps') return value
    if (item?.units === 'Bps' || item?.units === 'B/s') return value * 8
  }
  const peak = Math.max(0, ...items.filter(item => /^net\.if\.(in|out)\[/.test(item.key)).map(item => traffic(item) ?? 0))
  function direction(id: string, inbound: boolean) {
    const item = metrics.get('net.if.' + (inbound ? 'in' : 'out') + '[' + id + ']')
    return <td>{reading(item)}{bar(traffic(item), peak, inbound ? '#4588fa' : '#12b69c')}</td>
  }
  return <Panel title={name + (cluster ? ' · Cluster summary' : ' · Host summary')}
    description="Select a reading for its history · A dash means no usable sample.">
    <div className="panel-content form-stack">
      <div className="metric-deck">
        {cards.map(({ label, icon: Icon, metric, used, total, detail, extra }, index) => {
          const capacity = number(total)
          const consumed = number(used)
          const percent = number(metric) ?? (capacity && consumed !== undefined ? 100 * consumed / capacity : undefined)
          const valid = percent !== undefined && percent >= 0 && percent <= 100
          return <div key={label}><strong><Icon size={17} /> {label}</strong>
            <div className="meter">{gauge(valid ? percent : undefined, ['#4588fa','#12b69c','#a17cf8'][index])}
            <h2>{valid ? reading(number(metric) !== undefined ? metric : used, +percent.toFixed(1) + '%') : '—'}</h2>
            </div>
            <small>{detail ? <>{detail} {reading(extra)}</> : <>{reading(used)} / {reading(total)}</>}</small>
          </div>
        })}
        <div><strong><Monitor size={17} /> Virtual machines</strong>
          <div className="meter">{gauge(vmCount && active !== undefined ? active / vmCount * 100 : undefined, '#f59e42')}
          <h2>{vmCount ?? '—'}</h2></div>
          <small>Running {reading(running)} · Stopped {reading(stopped)}</small>
        </div>
      </div>
      {cluster ? <div className="actions"><Server size={16} /> Nodes online {reading(get('nodes.online'))} / {reading(get('nodes'))}
        <span>Quorum {reading(get('quorum.status'), quorum === 1 ? 'Yes' : quorum === 0 ? 'No' : 'Unknown')}</span>
        <span>LXC running {reading(get('lxc.running'))} · Stopped {reading(get('lxc.stopped'))}</span>
      </div> : <div>Uptime {reading(metrics.get('system.uptime'))}</div>}
      {!!nodes.size && <Table columns={['Node', 'IP address', 'State', 'CPU', 'RAM used / total', 'Disk used / total', 'Uptime']}>
        {[...nodes].sort().map(node => {
          const field = (key: string) => metrics.get('proxmox_ve.node.' + key + '[' + node + ']')
          const status = number(field('status'))
          return <tr key={node}><td>{node}</td><td>{Object.hasOwn(addresses, node) ? addresses[node] : '—'}</td>
            <td>{reading(field('status'), status === 10 ? 'Online' : format(field('status')))}</td>
            <td>{reading(field('cpu'))}{bar(number(field('cpu')), 100, '#4588fa')}</td><td>{reading(field('mem'))} / {reading(field('maxmem'))}{bar(number(field('mem')), number(field('maxmem')), '#12b69c')}</td>
            <td>{reading(field('disk'))} / {reading(field('maxdisk'))}{bar(number(field('disk')), number(field('maxdisk')), '#a17cf8')}</td><td>{reading(field('uptime'))}</td></tr>
        })}
      </Table>}
      <strong><Network size={16} /> Network traffic</strong>
      {peak > 0 && <small>Bars compare current traffic across interfaces, relative to the highest reading.</small>}
      {interfaces.size ? <Table columns={['Interface', 'Inbound', 'Outbound']}>
        {[...interfaces].sort().map(id => <tr key={id}><td>{id}</td>
          {direction(id, true)}{direction(id, false)}</tr>)}
      </Table> : <small>No interface traffic items were returned for this host.</small>}
    </div>
  </Panel>
}
