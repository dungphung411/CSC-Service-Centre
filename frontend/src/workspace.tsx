import { Incidents } from './workspace-operations.tsx'
import './workspace-layout.css'
import { PreferencesContext, translate, usePreferences } from './preferences.ts'
import { Moon, Sun, DoorOpen, Headset, Menu, RefreshCw, ShieldCheck, Users, Wrench } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { href, routes } from './navigation.ts'
import { Sidebar } from './sidebar.tsx'
import { WorkspaceMonitoring } from './workspace-monitoring.tsx'
import { WorkspaceOverview } from './workspace-overview.tsx'
import { SupportSettings, TicketBell, TicketCenter } from './workspace-support.tsx'
import { Badge, Empty, Heading, Panel } from './ui.tsx'

export type Role = 'service' | 'customer'
export interface WorkspaceUser { email: string; role: Role; tenant: string | null }

export class WorkspaceError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function workspaceApi<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch('/api/v1/workspace' + path, {
    ...options, credentials: 'same-origin', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-CSC-Request': 'workspace' },
  })
  if (!response.ok) {
    const result = await response.json().catch(() => null)
    throw new WorkspaceError(response.status, typeof result?.detail === 'string' ? result.detail : 'Workspace API request failed.')
  }
  if (response.status === 204) return undefined as T
  return response.json()
}

export function workspaceError(error: unknown) {
  return error instanceof WorkspaceError ? error.message : 'Could not reach the workspace API.'
}

function currentRole(): Role {
  return location.hash === '#/login/customer' ? 'customer' : 'service'
}

const servicePages = routes.map(item => item.id)
const workspaceCustomerPages = ['monitoring', 'support']
const maintenance = servicePages.filter(id => !['overview', 'customers', 'monitoring', 'incidents', 'support', 'settings'].includes(id))

export function WorkspaceApp() {
  const [portal, setPortal] = useState(currentRole)
  const [user, setUser] = useState<WorkspaceUser | null>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [apiError, setApiError] = useState('')
  const [version, setVersion] = useState(0)
  const [route, setRoute] = useState(() => location.hash)
  const [mobileMenu, setMobileMenu] = useState(false)
  const [supportRevision, setSupportRevision] = useState(0)

  useEffect(() => {
    const abort = new AbortController()
    workspaceApi<WorkspaceUser>('/session', { signal: abort.signal }).then(setUser).catch(reason => {
      if (abort.signal.aborted) return
      setUser(null)
      if (!(reason instanceof WorkspaceError && reason.status === 401)) setApiError(workspaceError(reason))
    })
    return () => abort.abort()
  }, [version])

  useEffect(() => {
    function changePortal() {
      setPortal(currentRole())
      setRoute(location.hash)
      setMobileMenu(false)
      setError('')
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', changePortal)
    return () => window.removeEventListener('hashchange', changePortal)
  }, [])

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setPending(true)
    setError('')
    try {
      const authenticated = await workspaceApi<WorkspaceUser>('/login', {
        method: 'POST', body: JSON.stringify({ email: data.get('email'), password: data.get('password'), portal }),
      })
      setUser(authenticated)
    } catch (reason) { setError(workspaceError(reason)) }
    finally { setPending(false) }
  }

  async function logout() {
    setPending(true)
    setError('')
    try {
      await workspaceApi('/logout', { method: 'POST' })
      location.hash = href('login/' + user?.role)
      setUser(null)
      setMobileMenu(false)
    }
    catch (reason) { setError(workspaceError(reason)) }
    finally { setPending(false) }
  }

  const expired = useCallback(() => { setUser(null); setError('Session expired. Sign in again.') }, [])

  const preferences = usePreferences(user ? user.role + '.' + user.email : undefined)
  const { language, density, palette, corners, identity } = preferences.value
  if (user) {
    const service = user.role === 'service'
    const pages = service ? servicePages : workspaceCustomerPages
    const home = service ? preferences.value.home : 'monitoring'
    const [, requested, selected, section] = route.split('/')
    const page = pages.includes(requested) ? requested : home
    const label = routes.find(item => item.id === page)?.label ?? page
    const tenant = service ? selected : undefined
    return <PreferencesContext.Provider value={preferences.value}><div data-palette={palette} data-corners={corners} className={'app-shell ' + density + (mobileMenu ? ' mobile-open' : '')}>
      <a className="skip" href="#content" onClick={event => { event.preventDefault(); document.getElementById('content')?.focus() }}>Skip to content</a>
      {mobileMenu && <button className="mobile-backdrop" type="button" aria-label="Close navigation" onClick={() => setMobileMenu(false)} />}
      <Sidebar page={page} pages={pages} home={home} portal={service ? 'CSC Service Portal' : 'Customer Portal'}
        maintenance={maintenance} close={() => setMobileMenu(false)} />
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb">
            <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileMenu(true)}><Menu size={20} /></button>
            <strong>{translate(language, label)}</strong>
          </div>
          <div className="actions">{identity !== 'hidden' && <span className="workspace-account"><b aria-hidden="true">{user.email.slice(0, 2).toUpperCase()}</b>{identity === 'short' ? user.email.split('@')[0] : user.email}</span>}
            <button className="icon-button theme-toggle" aria-label={language === 'vi' ? 'Đổi giao diện sáng tối' : 'Toggle dark mode'}
              onClick={() => preferences.update({ ...preferences.value, theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' })}>
              <Moon size={19} /><Sun size={19} />
            </button>
            {service && <TicketBell key={supportRevision} onExpired={expired} />}
            <button className="button secondary signout" aria-label={translate(language, "Sign out")} onClick={() => void logout()} disabled={pending}><DoorOpen size={17} /><span>{translate(language, 'Sign out')}</span></button></div>
        </header>
        <main className="content pilot-content" id="content" tabIndex={-1}>
          {error && <p role="alert" className="notice">{error}</p>}
          {page === 'monitoring' ? <WorkspaceMonitoring key={tenant ?? ''} user={user} selected={tenant} onExpired={expired} />
            : page === 'overview' || page === 'customers' ? <WorkspaceOverview directory={page === 'customers'} selected={page === 'customers' ? selected : undefined} section={section} onExpired={expired} />
            : page === 'settings' ? <SupportSettings user={user} section={selected} customer={section} preferences={preferences} onExpired={expired} changed={() => setSupportRevision(value => value + 1)} />
            : page === 'incidents' && service ? <Incidents key={selected} selected={selected} onExpired={expired}/>
            : page === 'support' ? <TicketCenter key={section} service={service} incidentId={service && selected==='new'?section:undefined} selected={selected} onExpired={expired} />
            : <><Heading title={label} subtitle="Module availability" />
              <Panel title="Maintenance" action={<Badge>Maintenance</Badge>}>
                <div className="panel-content"><Empty message="This module is scheduled for a later Beta release." />
                  <a className="button secondary" href={href(home)}><Wrench size={16} />Back to {home}</a>
                </div>
              </Panel></>}
        </main>
      </div>
    </div></PreferencesContext.Provider>
  }

  return <main className="pilot-login">
    <div className="pilot-login-card">
      <div className="pilot-login-brand"><span className="brand-mark"><ShieldCheck size={22} /></span>CSC Service Center</div>
      <Heading title={portal === 'service' ? 'CSC Service Login' : 'Customer Login'}
        subtitle={portal === 'service' ? 'Sign in to configure and monitor customer infrastructure.' : 'Sign in to view monitoring for your organization.'} />
      <nav className="tabs" aria-label="Login portals">
        <a href="#/login/service" aria-current={portal === 'service' ? 'page' : undefined}><Headset size={16} />CSC Service</a>
        <a href="#/login/customer" aria-current={portal === 'customer' ? 'page' : undefined}><Users size={16} />Customer</a>
      </nav>
      {user === undefined ? <Empty message="Checking workspace session…" /> : apiError ?
        <Panel title="Workspace API unavailable"><div className="panel-content form-stack">
          <p role="alert">{apiError}</p><button className="button secondary" onClick={() => {
            setApiError(''); setUser(undefined); setVersion(value => value + 1)
          }}><RefreshCw size={16} />Retry</button></div></Panel> :
        <form className="form-stack" key={portal} onSubmit={login}>
          <label>Email address<input name="email" type="email" autoComplete="username" required maxLength={254} /></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required maxLength={128} /></label>
          {error && <p role="alert" className="notice">{error}</p>}
          <button className="button primary" disabled={pending} type="submit">{pending ? 'Signing in…' : 'Sign in'}</button>
        </form>}
    </div>
  </main>
}
