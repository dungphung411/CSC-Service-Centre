import { ReactFlow, Background, Controls, type Edge, type Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { ArrowRight, BookOpen, Check, Database, ExternalLink, Search, Send, Server, Sparkles } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { customers, formatTime, nodeHostname, sampleLabel, simulateAssistant, type Customer, type Ticket } from './demo.ts'
import { href } from './navigation.ts'
import { Badge, Empty, Heading, Panel, Table } from './ui.tsx'

export function Topology({ theme }: { theme: 'light' | 'dark' }) {
  const [customer, setCustomer] = useState(customers[0])
  const [selected, setSelected] = useState<string>()
  const cluster: Node = { id: 'cluster', type: 'input', position: { x: 250, y: 20 }, data: { label: customer.site + ' · Cluster' }, className: 'topology-cluster' }
  const nodes: Node[] = [cluster, ...Array.from({ length: customer.nodes }, (_, index): Node => ({
    id: 'node-' + index,
    position: { x: 45 + index * 200, y: 155 },
    data: { label: <span><Server size={16} />{nodeHostname(customer, index)}<Badge>{customer.health === 'Stale' ? 'Stale' : index < customer.online ? 'Healthy' : 'Critical'}</Badge></span> },
  }))]
  if (customer.platform.includes('Ceph')) nodes.push({ id: 'storage', type: 'output', position: { x: 250, y: 310 },
    data: { label: <span><Database size={16} />Ceph RBD</span> } })
  const edges: Edge[] = nodes.filter(node => node.id.startsWith('node-')).flatMap(node => [
    { id: 'cluster-' + node.id, source: cluster.id, target: node.id },
    ...(customer.platform.includes('Ceph') ? [{ id: node.id + '-storage', source: node.id, target: 'storage' }] : []),
  ])
  return <>
    <Heading title="Infrastructure Topology" subtitle="Explore sample cluster, compute and storage relationships." />
    <Panel title="Site topology" description={customer.platform} action={<select aria-label="Topology customer" value={customer.id} onChange={event => {
      const next = customers.find(item => item.id === event.target.value)
      if (next) { setCustomer(next); setSelected(undefined) }
    }}>{customers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}>
      <div className="topology"><ReactFlow key={customer.id} nodes={nodes} edges={edges} fitView fitViewOptions={{ padding: 0.25 }}
        colorMode={theme} nodesDraggable={false} nodesConnectable={false} minZoom={0.3}
        onNodeClick={(_, node) => setSelected(node.id)}>
        <Controls showInteractive={false} /><Background />
      </ReactFlow></div>
      <div className="panel-content"><p>{selected ? (selected === 'cluster' ? customer.site : selected === 'storage' ? 'Ceph RBD · ' + customer.storage + '% usage' : 'Compute node · ' + (Number(selected.split('-')[1]) + 1)) : 'Select a node to view details.'}</p></div>
    </Panel>
  </>
}

export interface Message {
  question: string
  answer: ReturnType<typeof simulateAssistant>
  time: string
}

export function Assistant({ customers, tickets, selected, setSelected, history, setHistory, floating = false }: {
  customers: Customer[]; tickets: Ticket[]; selected: string; setSelected: (id: string) => void;
  history: Record<string, Message[]>; setHistory: (history: Record<string, Message[]>) => void; floating?: boolean
}) {
  const [prompt, setPrompt] = useState('')
  const customer = customers.find(item => item.id === selected) ?? customers[0]
  if (!customer) return <Empty message="No customer is available in this workspace." />
  const messages = history[customer.id] ?? []

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!prompt.trim()) return
    setHistory({ ...history, [customer.id]: [...messages, {
      question: prompt.trim(), answer: simulateAssistant(prompt.trim(), customer, tickets),
      time: new Date().toISOString(),
    }].slice(-40) })
    setPrompt('')
  }

  const chat = <div className="panel-content chat">
    <label>Customer scope<select value={customer.id} onChange={event => setSelected(event.target.value)}>{customers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <p className="notice"><Sparkles size={16} /> Simulated assistant · answers use demo records.</p>
    {!messages.length && <div className="suggestions">{['Summarize system health', 'Show active tickets'].map(text => <button key={text} className="button secondary" onClick={() => setPrompt(text)}>{text}</button>)}</div>}
    {!!messages.length && <div className="messages" role="log" aria-label="Assistant conversation">{messages.map(message => <article key={message.time + message.question}>
      <p className="question">{message.question}</p><div className="answer"><strong>Simulated response</strong><p>{message.answer.body}</p>
        <small>Source sample · {sampleLabel}</small><a className="text-link" href={href(message.answer.link)}>{message.answer.source} <ExternalLink size={13} /></a>
        <small>Replied · {formatTime(message.time)}</small></div></article>)}</div>}
    <form className="form-stack" onSubmit={submit}>
      <label>Ask the assistant<textarea value={prompt} onChange={event => setPrompt(event.target.value)} placeholder="Ask about a system or ticket…" maxLength={500} required /></label>
      <div className="actions"><button className="button primary" type="submit" disabled={!prompt.trim()}><Send size={16} />Send</button>
        {!!messages.length && <button type="button" className="button secondary" onClick={() => setHistory({ ...history, [customer.id]: [] })}>Clear conversation</button>}
        <a className="text-link" href={href('support')}>Contact support <ArrowRight size={15} /></a></div>
    </form>
  </div>
  return floating ? chat : <><Heading title="AI Assistant" subtitle="Review sample monitoring and support records by customer." /><Panel title="Assistant conversation">{chat}</Panel></>
}

const articles = [
  { title: 'Proxmox node unreachable', topic: 'Monitoring', summary: 'Review the incident, check alert freshness, confirm node and service impact and record the findings in the ticket.' },
  { title: 'Ceph capacity review', topic: 'Storage', summary: 'Check current and historical pool usage, host-level distribution and available headroom before proposing a capacity change.' },
  { title: 'Open a support request', topic: 'Service Desk', summary: 'Include the affected site, timestamps, the expected behavior and the observed impact. Keep credentials out of ticket messages.' },
]

export function Knowledge() {
  const [query, setQuery] = useState('')
  const matching = articles.filter(article => (article.title + ' ' + article.topic).toLowerCase().includes(query.toLowerCase().trim()))
  return <><Heading title="Knowledge Base" subtitle="Find sample operating procedures and service desk guidance." />
    <Panel title="Shared articles"><div className="filters"><label>Find an article<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search titles or topics" /></label></div>
      <div className="article-list panel-content">{matching.map(article => <details key={article.title}><summary><BookOpen size={16} />{article.title}<small>{article.topic}</small></summary><p>{article.summary}</p></details>)}</div>
      {!matching.length && <Empty message="No articles match that search." />}
    </Panel></>
}

export function Contracts() {
  return <><Heading title="Contract & SLA" subtitle="Review sample service tiers and response targets." />
    <Panel title="Service coverage" description="Illustrative targets · ICT (UTC+7)">
      <Table columns={['Customer', 'Service tier', 'Coverage window', 'P1 response target']}>
        {customers.map(customer => <tr key={customer.id}><td>{customer.name}</td><td>{customer.plan}</td><td>Mon–Fri · 08:00–17:00</td><td>{customer.plan === 'Enterprise' ? '1 business hour' : '2 business hours'}</td></tr>)}
      </Table><div className="panel-content"><p className="muted">SLA clocks and breach calculations are scheduled for a later phase.</p></div>
    </Panel></>
}

export function Reports({ customers, tickets }: { customers: Customer[]; tickets: Ticket[] }) {
  const [state, setState] = useState('All tickets')
  const matching = tickets.filter(ticket => state === 'All tickets' || ticket.status === state)
  return <><Heading title="Reports & Analytics" subtitle="Inspect the demo ticket snapshot by customer and state." />
    <Panel title="Ticket workload" description={'Infrastructure snapshot · ' + sampleLabel}
      action={<select value={state} onChange={event => setState(event.target.value)} aria-label="Report ticket status">{['All tickets', 'Open', 'Pending', 'Resolved'].map(value => <option key={value}>{value}</option>)}</select>}>
      <Table columns={['Customer', 'Matching tickets', 'Scope assets', 'Health']}>
        {customers.map(customer => <tr key={customer.id}><td>{customer.name}</td><td>{matching.filter(ticket => ticket.customerId === customer.id).length}</td><td>{customer.assets}</td><td><Badge>{customer.health}</Badge></td></tr>)}</Table>
      <div className="panel-content"><p className="muted">Counts include the fixtures and changes saved by this browser. Uptime and SLA calculations require historical provider data.</p></div>
    </Panel></>
}

export function Settings({ theme, toggleTheme }: { theme: 'light' | 'dark'; toggleTheme: () => void }) {
  const [state, setState] = useState<'idle' | 'checking' | 'ready' | 'unavailable'>('idle')
  useEffect(() => {
    if (state !== 'checking') return
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 5000)
    let mounted = true
    fetch('/health/ready', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('API unavailable')
      const result: unknown = await response.json()
      if (!result || typeof result !== 'object' || !('status' in result) || result.status !== 'ready') throw new Error('Readiness response invalid')
      if (mounted) setState('ready')
    }).catch(() => { if (mounted) setState('unavailable') }).finally(() => clearTimeout(timeout))
    return () => { mounted = false; clearTimeout(timeout); controller.abort() }
  }, [state])
  return <><Heading title="Settings" subtitle="Manage local display preferences and inspect service readiness." />
    <Panel title="Appearance"><div className="panel-content actions"><p>Current theme · <strong>{theme}</strong></p><button className="button secondary" onClick={toggleTheme}>Switch theme</button></div></Panel>
    <Panel title="Integration status" description="Beta demo environment">
      <Table columns={['Service', 'Role', 'Connection status']}>{[
        ['Zabbix', 'Monitoring'], ['Zammad', 'Ticketing'], ['Gemini', 'AI assistant'], ['Keycloak', 'Sign-in & identity'],
      ].map(([service, role]) => <tr key={service}><td>{service}</td><td>{role}</td><td>Not configured</td></tr>)}</Table>
      <div className="panel-content actions"><button className="button secondary" onClick={() => setState('checking')} disabled={state === 'checking'}><Search size={16} />Check local API</button>
        <span role="status">{state === 'checking' ? 'Checking…' : state === 'ready' ? <><Check size={15} /> Local API ready</> : state === 'unavailable' ? 'Local API readiness could not be confirmed.' : ''}</span></div>
    </Panel></>
}
