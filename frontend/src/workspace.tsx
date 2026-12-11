import { ChartLine, DoorOpen, Headset, RefreshCw, ShieldCheck, Users } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { WorkspaceMonitoring } from './workspace-monitoring.tsx'
import { Empty, Heading, Panel } from './ui.tsx'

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

export function WorkspaceApp() {
  const [portal, setPortal] = useState(currentRole)
  const [user, setUser] = useState<WorkspaceUser | null>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [apiError, setApiError] = useState('')
  const [version, setVersion] = useState(0)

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
    function changePortal() { setPortal(currentRole()); setError('') }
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
    try { await workspaceApi('/logout', { method: 'POST' }); setUser(null) }
    catch (reason) { setError(workspaceError(reason)) }
    finally { setPending(false) }
  }

  const expired = useCallback(() => { setUser(null); setError('Session expired. Sign in again.') }, [])

  if (user) return <div className="pilot">
    <header className="pilot-bar">
      <div className="actions"><span className="brand-mark"><ChartLine size={20} /></span>
        <div><strong>CSC Service Center</strong><p className="muted">{user.role === 'service' ? 'CSC Service Portal' : 'Customer Portal'}</p></div></div>
      <div className="actions"><span>{user.email}</span><button className="button secondary" onClick={() => void logout()} disabled={pending}><DoorOpen size={17} />Sign out</button></div>
    </header>
    <main className="content pilot-content">
      {error && <p role="alert" className="notice">{error}</p>}
      <WorkspaceMonitoring user={user} onExpired={expired} />
    </main>
  </div>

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
