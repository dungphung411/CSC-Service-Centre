import { Bell, ChevronDown, ChevronRight, CircleHelp, Command, Headset, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, ShieldCheck, Sparkles, Sun, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { alerts, loadTickets, portalCustomerId, saveTickets, scopeTickets, type Portal, type Ticket, trend } from './demo.ts'
import { loadCustomers, saveCustomers } from './customer-onboarding.ts'
import { customerRoutes, href, navigation, routes } from './navigation.ts'
import { Assistant, Contracts, Knowledge, Reports, Settings, Topology, type Message } from './modules.tsx'
import { Assets, Customers, Incidents, Monitoring } from './operations.tsx'
import { Overview } from './overview.tsx'
import { Modal, Support } from './support.tsx'
import { Badge, Empty, Heading } from './ui.tsx'

type Theme = 'light' | 'dark'
type Overlay = 'search' | 'notifications' | 'portal' | 'assistant'

function initialTheme(): Theme {
  try { return localStorage.getItem('csc-theme') === 'dark' ? 'dark' : 'light' } catch { return 'light' }
}

function readRoute() {
  return location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).join('/') || 'overview'
}

export function App() {
  const [route, setRoute] = useState(readRoute)
  const [theme, setTheme] = useState(initialTheme)
  const [portal, setPortal] = useState<Portal>('operations')
  const [collapsed, setCollapsed] = useState(false)
  const [mobileMenu, setMobileMenu] = useState(false)
  const [overlay, setOverlay] = useState<Overlay>()
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState('')
  const [range, setRange] = useState<keyof typeof trend>('7 days')
  const [customers, setCustomers] = useState(() => loadCustomers(localStorage))
  const [tickets, setTickets] = useState(() => loadTickets(localStorage, customers))
  const [acknowledged, setAcknowledged] = useState<string[]>([])
  const [read, setRead] = useState<string[]>([])
  const [notice, setNotice] = useState('')
  const [assistantCustomer, setAssistantCustomer] = useState('apex')
  const [chat, setChat] = useState<Record<string, Message[]>>({})
  const [customerChat, setCustomerChat] = useState<Record<string, Message[]>>({})
  const scoped = portal === 'customer'
  const visibleCustomers = scoped ? customers.filter(customer => customer.id === portalCustomerId) : customers
  const visibleTickets = scopeTickets(tickets, portal)
  const [page, selected, tab] = route.split('/')
  const active = routes.find(item => item.id === page)
  const allowed = !!active && (!scoped || customerRoutes.includes(page))
  const notifications = alerts.filter(alert => alert.health !== 'Healthy' && visibleCustomers.some(customer => customer.id === alert.customerId))
  const unread = notifications.filter(alert => !read.includes(portal + '/' + alert.id)).length
  const normalizedQuery = query.toLowerCase().trim()
  const searchResults = [
    ...(!scoped ? visibleCustomers.map(customer => ({ label: customer.name, detail: customer.platform, to: 'customers/' + customer.id })) : []),
    ...visibleTickets.map(ticket => ({ label: ticket.title, detail: ticket.id, to: 'support/' + ticket.id })),
    ...alerts.filter(alert => visibleCustomers.some(customer => alert.customerId === customer.id)).map(alert => ({ label: alert.title, detail: alert.resource, to: 'monitoring/' + alert.id })),
  ].filter(item => (item.label + ' ' + item.detail).toLowerCase().includes(normalizedQuery)).slice(0, 10)
  const assistantProps = {
    customers: visibleCustomers, tickets: visibleTickets,
    selected: scoped ? portalCustomerId : assistantCustomer, setSelected: setAssistantCustomer,
    history: scoped ? customerChat : chat, setHistory: scoped ? setCustomerChat : setChat,
  }

  useEffect(() => {
    function onHashChange() {
      setRoute(readRoute())
      setOverlay(undefined)
      setMobileMenu(false)
      window.scrollTo(0, 0)
    }
    function onShortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setQuery('')
        setOverlay('search')
      }
    }
    window.addEventListener('hashchange', onHashChange)
    window.addEventListener('keydown', onShortcut)
    return () => { window.removeEventListener('hashchange', onHashChange); window.removeEventListener('keydown', onShortcut) }
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem('csc-theme', theme) } catch { /* Theme applies for this session. */ }
  }, [theme])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 5000)
    return () => clearTimeout(timer)
  }, [notice])

  function updateTickets(next: Ticket[], message: string) {
    setTickets(next)
    setNotice(saveTickets(localStorage, next) ? message : message + ' for this session. Browser storage is unavailable.')
  }

  function switchPortal(next: Portal) {
    setPortal(next)
    setRoute('overview')
    location.hash = href('overview')
    setScope('')
    setOverlay(undefined)
    setMobileMenu(false)
  }

  function toggleTheme() { setTheme(current => current === 'light' ? 'dark' : 'light') }

  let content: ReactNode
  if (!allowed) content = <><Heading title="Page unavailable" subtitle="This route is unavailable in the current demo workspace." /><a href={href('overview')} className="button primary">Back to overview</a></>
  else switch (page) {
    case 'overview': {
      const filtered = scope ? visibleCustomers.filter(customer => customer.id === scope) : visibleCustomers
      content = <Overview customers={filtered} tickets={visibleTickets.filter(ticket => !scope || ticket.customerId === scope)}
        range={range} setRange={setRange} theme={theme} scoped={scoped} />
      break
    }
    case 'customers': content = <Customers list={visibleCustomers} selected={selected} tab={tab} tickets={visibleTickets} save={(next, message) => {
      setCustomers(next)
      setNotice(saveCustomers(localStorage, next) ? message : message + ' for this session. Browser storage is unavailable.')
    }} />; break
    case 'monitoring': content = <Monitoring customers={visibleCustomers} selected={selected} customerPortal={scoped} acknowledged={acknowledged}
      toggle={id => setAcknowledged(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id])} />; break
    case 'support': content = <Support key={portal} customers={visibleCustomers} visibleTickets={visibleTickets} tickets={tickets} portal={portal} selected={selected} save={updateTickets} />; break
    case 'incidents': content = <Incidents selected={selected} tickets={visibleTickets} acknowledged={acknowledged} />; break
    case 'assets': content = <Assets key={portal} customers={visibleCustomers} />; break
    case 'topology': content = <Topology theme={theme} />; break
    case 'ai': content = <Assistant key={portal} {...assistantProps} />; break
    case 'knowledge': content = <Knowledge />; break
    case 'contracts': content = <Contracts />; break
    case 'reports': content = <Reports customers={visibleCustomers} tickets={visibleTickets} />; break
    case 'settings': content = <Settings theme={theme} toggleTheme={toggleTheme} />; break
  }

  return <div className={'app-shell' + (collapsed ? ' collapsed' : '') + (mobileMenu ? ' mobile-open' : '')}>
    <a className="skip" href="#content" onClick={event => { event.preventDefault(); document.getElementById('content')?.focus() }}>Skip to content</a>
    {mobileMenu && <button className="mobile-backdrop" type="button" aria-label="Close navigation" onClick={() => setMobileMenu(false)} />}
    <aside className="sidebar">
      <a className="brand" href={href('overview')} onClick={() => setMobileMenu(false)}><span className="brand-mark"><ShieldCheck size={22} /></span><span><strong>CSC Service Center</strong><small>{scoped ? 'Customer Portal' : 'Service Operations'}</small></span></a>
      <nav aria-label="Primary navigation">{navigation.map(group => {
        const items = group.items.filter(item => !scoped || customerRoutes.includes(item.id))
        if (!items.length) return null
        return <div className="nav-group" key={group.title}><p>{group.title}</p>{items.map(({ id, label, icon: Icon }) =>
          <a className={page === id ? 'selected' : ''} aria-current={page === id ? 'page' : undefined} title={collapsed ? label : undefined} href={href(id)} key={id} onClick={() => setMobileMenu(false)}>
            <Icon size={18} /><span>{label}</span>{page === id && <i />}</a>)}</div>
      })}</nav>
      <div className="sidebar-footer"><span className="demo-status"><i />Demo workspace</span><small>Beta v0.1</small></div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="breadcrumb">
          <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileMenu(true)}><Menu size={20} /></button>
          <button className="icon-button desktop-collapse" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(!collapsed)}>{collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}</button>
          <span>Workspace</span><ChevronRight size={14} /><strong>{active?.label ?? 'Unavailable'}</strong>
        </div>
        <div className="top-actions">
          {!scoped && page === 'overview' && <select className="top-scope" aria-label="Overview customer scope" value={scope} onChange={event => setScope(event.target.value)}><option value="">All customers</option>{customers.map(customer => <option value={customer.id} key={customer.id}>{customer.name}</option>)}</select>}
          <button className="search-button" aria-label="Search workspace" onClick={() => { setQuery(''); setOverlay('search') }}><Search size={17} /><span>Search</span><kbd><Command size={12} />K</kbd></button>
          <button className="icon-button" aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={toggleTheme}>{theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}</button>
          <button className="icon-button bell" aria-label={'Notifications · ' + unread + ' unread'} onClick={() => setOverlay('notifications')}><Bell size={19} />{unread > 0 && <i />}</button>
          <button className="profile" aria-label="Switch demo portal" onClick={() => setOverlay('portal')}><span>{scoped ? 'NL' : 'CS'}</span><span>{scoped ? 'Northstar' : 'CSC Engineer'}</span><ChevronDown size={14} /></button>
        </div>
      </header>
      <main className="content" id="content" tabIndex={-1}>{content}</main>
    </div>

    {page !== 'ai' && allowed && <button className="assistant-toggle" aria-label="Open AI assistant" onClick={() => setOverlay('assistant')}><Sparkles size={21} /><span>AI Assistant</span></button>}
    <div className="toast-region" aria-live="polite">{notice && <p className="toast">{notice}<button className="icon-button" aria-label="Dismiss message" onClick={() => setNotice('')}><X size={16} /></button></p>}</div>

    {overlay === 'search' && <Modal title="Search workspace" close={() => setOverlay(undefined)}>
      <div className="form-stack"><label>Customer, ticket or resource<input autoFocus value={query} onChange={event => setQuery(event.target.value)} placeholder="Enter a search term" /></label>
        <div className="search-results">{normalizedQuery && searchResults.map(result => <a href={href(result.to)} key={result.to} onClick={() => setOverlay(undefined)}><Search size={16} /><span><strong>{result.label}</strong><small>{result.detail}</small></span><ChevronRight size={16} /></a>)}</div>
        {normalizedQuery && !searchResults.length && <Empty message="No results in this workspace." />}</div>
    </Modal>}
    {overlay === 'notifications' && <Modal title="Notifications" close={() => setOverlay(undefined)}>
      <div className="form-stack"><div className="actions"><p>{unread} unread demo notifications</p>
        {unread > 0 && <button className="button secondary" onClick={() => setRead(current => [...new Set([...current, ...notifications.map(item => portal + '/' + item.id)])])}>Mark all read</button>}</div>
        <div className="event-list">{notifications.map(item => <a href={href('monitoring/' + item.id)} key={item.id} onClick={() => {
          setRead(current => [...new Set([...current, portal + '/' + item.id])])
          setOverlay(undefined)
        }}><Bell size={16} /><div><strong>{item.title}</strong><small>{item.time} · {read.includes(portal + '/' + item.id) ? 'Read' : 'Unread'}</small></div><Badge>{item.health}</Badge></a>)}</div>
        {!notifications.length && <Empty message="No notifications in this workspace." />}</div>
    </Modal>}
    {overlay === 'portal' && <Modal title="Choose a demo portal" close={() => setOverlay(undefined)}>
      <div className="form-stack"><p className="notice"><CircleHelp size={17} /> Sample identities for reviewing both portal layouts.</p>
        <button className="button secondary" onClick={() => switchPortal('operations')}><Headset size={17} />CSC Engineer</button>
        <button className="button secondary" onClick={() => switchPortal('customer')}><ShieldCheck size={17} />Northstar Customer</button></div>
    </Modal>}
    {overlay === 'assistant' && <Modal title="AI Assistant" close={() => setOverlay(undefined)}><Assistant key={portal} {...assistantProps} floating /></Modal>}
  </div>
}
