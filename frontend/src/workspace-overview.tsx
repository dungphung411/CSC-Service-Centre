import { CustomerLogo } from './customer-logo.tsx'
import { CustomerDirectory, CustomerProfile } from './workspace-customers.tsx'
import { ArrowRight, Building2, Headset, Plus, Radio, Server } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { href } from './navigation.ts'
import { Empty, Heading, Kpi, Panel } from './ui.tsx'
import { WorkspaceError, workspaceApi, workspaceError } from './workspace-api.ts'

export interface WorkspaceTenant { hasLogo?:boolean; slug: string; name: string; endpoint: string | null; groupId: string | null }

function AddCustomer({ saved, onExpired }: { saved: (tenant: WorkspaceTenant) => void; onExpired: () => void }) {
  const [logo,setLogo] = useState<string|null>(null)
  const [processing,setProcessing] = useState(false)
  const [name, setName] = useState('')
  const [customId, setCustomId] = useState<string>()
  const [login, setLogin] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const slug = customId ?? name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-').slice(0, 63).replace(/^-|-$/g, '')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || processing) return
    const data = new FormData(event.currentTarget)
    if (login && data.get('password') !== data.get('confirm')) {
      setError('Passwords must match.')
      return
    }
    setPending(true)
    setError('')
    try {
      const customer = await workspaceApi<WorkspaceTenant>('/tenants', {
        method: 'POST', body: JSON.stringify({
          name: name.trim(), slug, logo,
          login: login ? { email: data.get('email'), password: data.get('password') } : undefined,
        }),
      })
      saved(customer)
    } catch (reason) {
      if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
      else setError(workspaceError(reason))
    } finally { setPending(false) }
  }

  return <Panel title="Add Customer" description="You can set up monitoring after saving.">
    <form className="panel-content form-stack" onSubmit={submit}>
      <div className="actions">
        <CustomerLogo name={name} onExpired={onExpired} changed={setLogo} processing={setProcessing} disabled={pending}/>
        <div><strong>Customer logo</strong><br/><small>Optional · PNG, JPG or WebP up to 5 MB</small></div>
      </div>
      <div className="pilot-fields">
        <label>Customer name<input autoFocus required maxLength={120} value={name} onChange={event => setName(event.target.value)} /></label>
        <label>Customer ID<input required maxLength={63} pattern="[a-z0-9][a-z0-9\-]{0,62}" title="Lowercase letters, numbers and hyphens"
          value={slug} onChange={event => setCustomId(event.target.value)} /></label>
      </div>
      <small>Customer ID identifies this organization in Zabbix settings. Use lowercase letters, numbers and hyphens.</small>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input style={{ width: 'auto' }} type="checkbox" checked={login} onChange={event => setLogin(event.target.checked)} />
        Create Customer Portal login
      </label>
      {login && <>
        <label>Email address<input required type="email" name="email" maxLength={254} autoComplete="off" /></label>
        <label>Password<input required type="password" name="password" minLength={8} maxLength={128} autoComplete="new-password" /></label>
        <label>Confirm password<input required type="password" name="confirm" minLength={8} maxLength={128} autoComplete="new-password" /></label>
      </>}
      {error && <p role="alert" className="notice">{error}</p>}
      <div className="actions">
        <button type="submit" className="button primary" disabled={pending || processing || !name.trim()}>{pending ? 'Saving…' : 'Save customer'}</button>
        <button type="button" className="button secondary" disabled={pending} onClick={() => { location.hash = href('customers') }}>Cancel</button>
      </div>
    </form>
  </Panel>
}

export function WorkspaceOverview({ directory, selected, section, onExpired }: { directory: boolean; selected?: string; section?: string; onExpired: () => void }) {
  const [tenants, setTenants] = useState<WorkspaceTenant[]>()
  const [failure, setFailure] = useState('')
  const [created, setCreated] = useState<WorkspaceTenant>()

  useEffect(() => {
    const controller = new AbortController()
    workspaceApi<WorkspaceTenant[]>('/tenants', { signal: controller.signal }).then(setTenants).catch(error => {
      if (controller.signal.aborted) return
      if (error instanceof WorkspaceError && error.status === 401) onExpired()
      else setFailure(workspaceError(error))
    })
    return () => controller.abort()
  }, [onExpired])

  function logoChanged(slug:string,hasLogo:boolean) {
    setTenants(rows=>rows?.map(row=>row.slug===slug ? {...row,hasLogo} : row))
  }
  const adding = selected === 'add' && !section
  if (selected && !adding && tenants) {
    const customer = tenants.find(row => row.slug === selected)
    return customer ? <CustomerProfile logoChanged={logoChanged} key={customer.slug} customer={customer} changed={name => {
      setCreated(undefined)
      setTenants(tenants.flatMap(item => item.slug !== customer.slug ? [item] : name ? [{...item,name}] : [])
        .sort((a,b) => a.name.localeCompare(b.name)))
      if (!name) location.hash = href('customers')
    }} section={section} onExpired={onExpired} />
      : <a className="text-link" href={href('customers')}>Customer unavailable. Return to Customers</a>
  }
  const configured = tenants?.filter(tenant => tenant.endpoint && tenant.groupId).length

  return <>
    <Heading title={directory ? 'Customers' : 'Operations Overview'} subtitle={directory
      ? 'Customer directory and monitoring configuration.'
      : 'Customer onboarding, monitoring coverage and support readiness.'}
      action={!adding && <a className="button primary" href={href('customers/add')}><Plus size={16} />Add Customer</a>} />
    {adding && tenants && <AddCustomer onExpired={onExpired} saved={customer => {
      setTenants(current => [...(current ?? []), customer].sort((a, b) => a.name.localeCompare(b.name)))
      setCreated(customer)
      if (location.hash === href('customers/add')) location.replace(href('customers'))
    }} />}
    {directory && !adding && created && <p role="status" className="notice">{created.name} added.
      <a className="text-link" href={href('settings/zabbix/' + created.slug)}>Set up monitoring</a></p>}
    {!directory && <>
      <section className="hero overview-hero"><div className="hero-copy">
        <span><Radio size={14} /> CSC operations</span>
        <h2>Infrastructure & service health</h2>
        <p>Open Monitoring to review Zabbix hosts, agent availability and metric history for each customer.</p>
        <a className="button hero-button" href={href('monitoring')}>Open monitoring <ArrowRight size={16} /></a>
      </div></section>
      <section className="kpi-grid three" aria-label="Workspace metrics">
        <Kpi label="Customers" value={tenants?.length ?? '—'} detail="Registered in CSC" icon={Building2} color="blue" to="customers" />
        <Kpi label="Monitoring configured" value={configured ?? '—'} detail="Customers with a saved Zabbix connection" icon={Server} color="teal" to="monitoring" />
        <Kpi label="Support" value="Tickets" detail="Open the Zammad queue" icon={Headset} color="violet" to="support" />
      </section>
    </>}
    {tenants?.length && !adding ? <CustomerDirectory logoChanged={logoChanged} tenants={tenants} onExpired={onExpired} /> : <Panel title={directory ? 'Customer directory' : 'Customer monitoring'} description="Source: CSC workspace">
      {failure ? <p role="alert" className="notice">{failure}</p>
        : !tenants ? <p role="status" className="panel-content">Loading customers…</p>
        : <Empty message={tenants.length ? "Enter the new customer details above." : "No customers yet."} />}
    </Panel>}
  </>
}
