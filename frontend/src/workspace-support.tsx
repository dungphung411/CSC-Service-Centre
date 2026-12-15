import { WorkspaceMonitoring } from './workspace-monitoring.tsx'
import type { WorkspaceUser } from './workspace.tsx'
import { Inbox, Clock3, CircleCheck, Layers, Mail, ChevronRight, Search, Bell, Plus, RefreshCw } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Badge, Empty, Heading, Panel } from './ui.tsx'
import { href } from './navigation.ts'
import { choices, defaults, translate, type usePreferences } from './preferences.ts'
import { WorkspaceError, workspaceApi, workspaceError } from './workspace.tsx'

type Option = { id: number; name: string }
type Catalog = { groups: Option[]; priorities: Option[]; organizations: Option[] }
type Config = {
  revision: number; url: string; products: number[]; mappings: Record<string, number>
  notifications: boolean; acknowledgement: string
}
type Ticket = {
  id: number; number: string; title: string; state: string; organization: string; updated_at: string
  group: string; group_id: number; priority: string; priority_id: number
}
type Queue = Pick<Catalog, 'groups' | 'priorities'> & { organizations?: Option[]; tickets: Ticket[]; customers: string[] }
type Detail = { progress?: { phase: string; changed_at?: string }; ticket: Ticket; messages: { id: number; sender: string; date: string; internal: boolean; body: string }[] }
type Session = { onExpired: () => void }
const initial: Config = { revision: 0, url: '', products: [], mappings: {}, notifications: false, acknowledgement: '' }

function failure(error: unknown, expired: () => void) {
  if (error instanceof WorkspaceError && error.status === 401) expired()
  return workspaceError(error)
}

function options(rows: Option[]) {
  return rows.map(row => <option key={row.id} value={row.id}>{row.name}</option>)
}

type Personal = ReturnType<typeof usePreferences>

function PersonalSettings({ value, update, failed, section }: Personal & { section: string }) {
  const vi = value.language === 'vi'
  function select(key: keyof typeof defaults, title: string, names: string[]) {
    return <label>{title}<select value={value[key]} onChange={event => update({ ...value, [key]: event.target.value })}>
      {choices[key].map((choice, index) => <option key={choice} value={choice}>{names[index]}</option>)}
    </select></label>
  }
  return <Panel title={section === 'appearance' ? 'UI & Theme' : section === 'user' ? 'User' : 'System'}
    description={vi ? 'Tự lưu theo tài khoản trên trình duyệt này.' : 'Saved automatically for your account in this browser.'}
    action={<button className="button secondary" onClick={() => update(defaults)}>{vi ? 'Khôi phục mặc định' : 'Reset preferences'}</button>}>
    <div className="panel-content preference-grid">
      {section === 'system' && select('language', vi ? 'Ngôn ngữ' : 'Language', ['English', 'Tiếng Việt'])}
      {section === 'appearance' && select('theme', vi ? 'Giao diện' : 'Theme', vi ? ['Sáng','Tối','Theo hệ thống'] : ['Light','Dark','System'])}
      {section === 'appearance' && select('density', vi ? 'Mật độ hiển thị' : 'Display density', vi ? ['Tiêu chuẩn','Thu gọn'] : ['Regular','Compact'])}
      {section === 'user' && select('home', vi ? 'Trang sau đăng nhập' : 'Start page', ['Overview','Customers','Monitoring','Support'].map(name => translate(value.language, name)))}
      {section === 'system' && select('hours', vi ? 'Khoảng thời gian giám sát' : 'Monitoring history', vi ? ['1 giờ','6 giờ','24 giờ'] : ['1 hour','6 hours','24 hours'])}
      {section === 'system' && select('interval', vi ? 'Làm mới giám sát' : 'Monitoring refresh', vi ? ['30 giây','1 phút','5 phút'] : ['30 seconds','1 minute','5 minutes'])}
      {section === 'appearance' && select('palette', vi ? 'Bảng màu' : 'Color palette', ['Ocean','Jade','Orchid','Sunset','Graphite'])}
      {section === 'appearance' && select('corners', vi ? 'Góc khung' : 'Panel corners', ['Soft','Square','Round'])}
      {section === 'user' && select('identity', vi ? 'Tên trên thanh menu' : 'Header identity', ['Email','Username','Hidden'])}
      {failed && <p role="alert">{vi ? 'Trình duyệt không lưu được tùy chọn.' : 'Browser storage unavailable.'}</p>}
    </div>
  </Panel>
}

export function SupportSettings({ user, section = 'system', customer, ...props }: Session & {
  changed: () => void; preferences: Personal; user: WorkspaceUser; section?: string; customer?: string
}) {
  const vi = props.preferences.value.language === 'vi'
  const tabs = [['system','System'],['zammad','Zammad'],['zabbix','Zabbix'],['api','Monitoring API'],['user','User'],['appearance','UI & Theme']]
  return <>
    <Heading title="Settings" subtitle={vi ? 'Quản lý kết nối, tài khoản và giao diện.' : 'Manage shared integrations and your workspace preferences.'} />
    <nav className="tabs settings-nav" aria-label="Settings sections">{tabs.map(([id, title]) =>
      <a key={id} href={href('settings/' + id)} aria-current={section === id ? 'page' : undefined}>{title}</a>)}</nav>
    {section === 'zammad' ? <ZammadSettings {...props} />
      : section === 'zabbix' ? <WorkspaceMonitoring key={customer} settings user={user} selected={customer} onExpired={props.onExpired} />
      : section === 'api' ? <Panel title="Monitoring API" action={<Badge>Maintenance</Badge>}><Empty message="Third-party monitoring connectors are planned for a later release." /></Panel>
      : <>
        {section === 'user' && <Panel title={user.email} description="CSC Service"><div className="panel-content">Service portal</div></Panel>}
        <PersonalSettings {...props.preferences} section={section} />
      </>}
  </>
}

function ZammadSettings({ onExpired, changed, preferences }: Session & { changed: () => void; preferences: Personal }) {
  const vi = preferences.value.language === 'vi'
  const [savedUrl, setSavedUrl] = useState('')
  const [mappingUrl, setMappingUrl] = useState('')
  const [config, setConfig] = useState(initial)
  const [customers, setCustomers] = useState<{ slug: string; name: string }[]>([])
  const [catalog, setCatalog] = useState<Catalog>()
  const [token, setToken] = useState('')
  const [allowHttp, setAllowHttp] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const request = { signal: controller.signal }
    Promise.all([workspaceApi<Partial<Config> & { catalog?: Catalog | null }>('/support/settings', request),
      workspaceApi<typeof customers>('/tenants', request)]).then(async ([{ catalog, ...saved }, tenants]) => {
      setConfig({ ...initial, ...saved })
      setSavedUrl(saved.url ?? '')
      setMappingUrl(saved.url ?? '')
      const http = saved.url?.startsWith('http://') ?? false
      setAllowHttp(http)
      setCustomers(tenants)
      if (catalog) setCatalog(catalog)
      else if (saved.revision && saved.url) {
        setCatalog({
          organizations: Object.values(saved.mappings ?? {}).map(id => ({ id, name: 'Organization' })),
          groups: (saved.products ?? []).map(id => ({ id, name: 'Group #' + id })), priorities: [],
        })
        setCatalog(await workspaceApi<Catalog>('/support/settings/test', {
          ...request, method: 'POST', body: JSON.stringify({ url: saved.url, allowHttp: http }),
        }))
      }
    }).catch(reason => { if (!controller.signal.aborted) setError(failure(reason, onExpired)) })
      .finally(() => { if (!controller.signal.aborted) setBusy(false) })
    return () => controller.abort()
  }, [onExpired])

  async function run(save: boolean) {
    setBusy(true)
    setError('')
    setNotice('')
    const credentials = { url: config.url.trim(), token: token.trim() || undefined, allowHttp }
    try {
      if (save) {
        const result = await workspaceApi<{ revision: number; url: string; catalog: Catalog }>('/support/settings', {
          method: 'PUT', body: JSON.stringify({ ...config, ...credentials }),
        })
        setConfig({ ...config, url: result.url, revision: result.revision })
        setSavedUrl(result.url)
        setMappingUrl(result.url)
        setCatalog(result.catalog)
        setToken('')
        setNotice(vi ? 'Đã lưu cấu hình Zammad.' : 'Zammad settings saved.')
        changed()
      } else {
        setCatalog(await workspaceApi<Catalog>('/support/settings/test', {
          method: 'POST', body: JSON.stringify(credentials),
        }))
        if (credentials.url !== mappingUrl) setConfig({ ...config, mappings: {}, products: [] })
        setMappingUrl(credentials.url)
        setNotice(vi ? 'Đã kết nối. Kiểm tra tổ chức và dòng sản phẩm rồi lưu cài đặt.' : 'Connected. Review organizations and product lines before saving.')
      }
    } catch (reason) { setError(failure(reason, onExpired)) }
    finally { setBusy(false) }
  }

  return <>
    <fieldset disabled={busy} className="support-fields">
      <Panel title="Zammad connection" description={savedUrl && savedUrl === config.url
        ? (vi ? 'Đã lưu trên máy chủ. Kiểm tra kết nối để cập nhật danh mục.' : 'Saved on server. Test to refresh the catalog.')
        : (vi ? 'Kiểm tra kết nối, chọn nhóm sản phẩm rồi lưu cài đặt.' : 'Test the connection, choose a product line and save settings.')}>
        <div className="panel-content form-stack">
          <label>{vi ? 'Địa chỉ máy chủ' : 'Server URL'}<input placeholder="https://support.example.com" value={config.url} onChange={event => {
            setConfig({ ...config, url: event.target.value })
            setToken('')
            setAllowHttp(false)
            setCatalog(undefined)
            setNotice('')
          }} /></label>
          <label>Access token<input type="password" autoComplete="new-password" placeholder={savedUrl && config.url === savedUrl ? (vi ? 'Để trống để dùng token đã lưu' : 'Leave blank to use saved token') : 'Zammad access token'}
            value={token} onChange={event => { setToken(event.target.value); setCatalog(undefined); setNotice('') }} /></label>
          {config.url.startsWith('http://') && <label><input type="checkbox" checked={allowHttp} onChange={event => setAllowHttp(event.target.checked)} />
            {vi ? 'Tôi tin cậy mạng riêng này. HTTP truyền token và dữ liệu ticket không mã hóa.' : 'I trust this private network. HTTP sends credentials and ticket data without encryption.'}</label>}
          <div className="actions"><button className="button secondary" onClick={() => void run(false)} disabled={!config.url}>{vi ? 'Kiểm tra kết nối' : 'Test Connection'}</button>
            {busy && <span role="status">Connecting…</span>}</div>
        </div>
      </Panel>
      {catalog && <>
        <Panel title="Organization mapping" description={vi ? 'Khách hàng được liên kết có thể đọc mọi ticket công khai của tổ chức mình.' : 'Each linked customer can read all public tickets in their organization.'}>
          <div className="panel-content form-stack">
            {!customers.length && <a className="text-link" href="#/customers/add">Add Customer</a>}
            {customers.map(customer => <label key={customer.slug}>{customer.name}
              <select value={config.mappings[customer.slug] ?? ''} onChange={event => {
                const mappings = { ...config.mappings }
                if (event.target.value) mappings[customer.slug] = Number(event.target.value)
                else delete mappings[customer.slug]
                setConfig({ ...config, mappings })
              }}><option value="">{vi ? 'Chưa cấp quyền' : 'Access disabled'}</option>{catalog.organizations.map(org =>
                <option key={org.id} value={org.id} disabled={Object.values(config.mappings).includes(org.id) && config.mappings[customer.slug] !== org.id}>
                  {org.name} (#{org.id})</option>)}</select></label>)}
          </div>
        </Panel>
        <Panel title="Product lines" description={vi ? 'Chọn nhóm Zammad để tạo và phân tuyến ticket.' : 'Select Zammad groups for ticket creation and routing.'}>
          <div className="panel-content form-stack">
            {catalog.groups.map(group => <label key={group.id}><input type="checkbox" checked={config.products.includes(group.id)}
              onChange={event => setConfig({ ...config, products: event.target.checked ? [...config.products, group.id] : config.products.filter(id => id !== group.id) })} />{group.name}</label>)}
            <p>Priorities · {catalog.priorities.map(row => row.name).join(' / ') || 'None available'}</p>
          </div>
        </Panel>
        <Panel title="Notifications & automatic replies">
          <div className="panel-content form-stack">
            <label><input type="checkbox" checked={config.notifications} onChange={event => setConfig({ ...config, notifications: event.target.checked })} />
              {vi ? 'Thông báo cho đội CSC khi có ticket mới hoặc cập nhật' : 'Notify CSC staff in the portal about new and updated tickets'}</label>
            <label>{vi ? 'Phản hồi công khai tự động khi tạo ticket tại đây' : 'Public acknowledgement for tickets created here'}
              <textarea rows={4} maxLength={1000} placeholder={vi ? 'Để trống để tắt' : 'Leave empty to disable'} value={config.acknowledgement}
                onChange={event => setConfig({ ...config, acknowledgement: event.target.value })} /></label>
            <div><button className="button primary" disabled={!config.products.length} onClick={() => void run(true)}>{vi ? 'Lưu cài đặt' : 'Save settings'}</button></div>
          </div>
        </Panel>
      </>}
    </fieldset>
    {error && <p className="notice" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
  </>
}

export function TicketBell({ onExpired }: Session) {
  const [updates, setUpdates] = useState<Ticket[]>([])
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const seen = new Map<number, string>()
    let started = false
    async function poll() {
      try {
        const tickets = await workspaceApi<Ticket[]>('/support/notifications', { signal: controller.signal })
        const changed = tickets.filter(t => seen.get(t.id) !== t.updated_at)
        if (!tickets.length) setUpdates([])
        else if (started && changed.length) setUpdates(old => [...changed, ...old.filter(t => !changed.some(c => c.id === t.id))].slice(0, 30))
        for (const ticket of tickets) seen.set(ticket.id, ticket.updated_at)
        started = true
        setError('')
      } catch (reason) { if (!controller.signal.aborted) setError(failure(reason, onExpired)) }
    }
    void poll()
    const timer = setInterval(() => { if (!document.hidden) void poll() }, 60000)
    return () => { controller.abort(); clearInterval(timer) }
  }, [onExpired])
  return <div className="support-bell">
    <button className="button secondary" aria-label="Ticket notifications" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Bell size={16} />{updates.length || (error ? '!' : '')}</button>
    {open && <div className="panel panel-content form-stack">
      {error || (!updates.length && 'No new ticket updates this session.')}
      {updates.map(t => <a className="text-link" key={t.id} href={href('support/' + t.id)} onClick={() => {
        setUpdates(updates.filter(row => row.id !== t.id))
        setOpen(false)
      }}>#{t.number} {t.title}</a>)}
    </div>}
  </div>
}

function routeFields(data: Queue, ticket?: Ticket) {
  return <div className="actions">
    <label>Product line<select name="group" required defaultValue={ticket?.group_id ?? ''}>
      <option value="">Select product</option>{options(data.groups)}</select></label>
    <label>Priority<select name="priority" required defaultValue={ticket?.priority_id ?? ''}>
      <option value="">Select priority</option>{options(data.priorities)}</select></label>
  </div>
}

const phases: Record<string, string> = {
  unanswered: 'Chưa trả lời', classified: 'Đã phân loại', automatic: 'Đã trả lời tự động',
  forwarded: 'Đã chuyển kỹ sư trực', working: 'Đang xử lý', replied: 'Đã phản hồi', resolved: 'Đã xử lý',
}

function Priority({ value }: { value: string }) {
  const tone = /critical|urgent|p1/i.test(value) ? 'red' : /high|p2/i.test(value) ? 'orange'
    : /normal|medium|p3/i.test(value) ? 'blue' : 'slate'
  return <span className={'badge ' + tone}><i />{value || '—'}</span>
}

export function TicketCenter({ service, selected, onExpired }: Session & { service: boolean; selected?: string }) {
  const [data, setData] = useState<Queue>()
  const [detail, setDetail] = useState<Detail>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [filter, setFilter] = useState('')
  const [state, setState] = useState('open')
  const [organization, setOrganization] = useState('')
  function changeScope(next: string, org: string) {
    setPage(1)
    setFilter('')
    setNotice('')
    setOrganization(org)
    setState(next)
    setData(undefined)
    setDetail(undefined)
    setRevision(value => value + 1)
    location.hash = href('support')
  }
  const creating = selected === 'new'
  const id = selected && /^\d+$/.test(selected) ? selected : ''
  useEffect(() => {
    const controller = new AbortController()
    const request = { signal: controller.signal }
    Promise.all([workspaceApi<Queue>('/support/tickets?page=' + page + '&state=' + state + (organization ? '&organization=' + organization : ''), request),
      id ? workspaceApi<Detail>('/support/tickets/' + id, request) : undefined]).then(([queue, thread]) => {
      if (controller.signal.aborted) return
      setData(queue)
      setDetail(thread)
      setError('')
    }).catch(reason => {
      if (controller.signal.aborted) return
      setData(undefined)
      setDetail(undefined)
      setError(failure(reason, onExpired))
    })
    return () => controller.abort()
  }, [page, id, revision, state, organization, onExpired])

  async function submit(event: FormEvent<HTMLFormElement>, action: 'new' | 'route' | 'reply' | 'phase') {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    const payload = action === 'phase' ? fields : action === 'reply' ? { body: fields.body, internal: fields.internal === 'on' }
      : { ...fields, group: Number(fields.group), priority: Number(fields.priority) }
    setBusy(true)
    setNotice('')
    try {
      const path = action === 'new' ? '' : '/' + id + (action === 'reply' ? '/reply' : action === 'phase' ? '/phase' : '')
      const result = await workspaceApi<{ id: number; warning?: string }>('/support/tickets' + path, {
        method: action === 'route' || action === 'phase' ? 'PUT' : 'POST', body: JSON.stringify(payload),
      })
      if (action === 'reply') form.reset()
      if (action === 'new') location.hash = href('support/' + result.id)
      setNotice(result.warning || (action === 'new' ? 'Ticket created.' : 'Ticket updated.'))
      setRevision(value => value + 1)
    } catch (reason) { setError(failure(reason, onExpired)) }
    finally { setBusy(false) }
  }

  const visible = data?.tickets.filter(ticket => [ticket.title, ticket.organization, ticket.number, ticket.group, ticket.priority, ticket.state]
    .join(' ').toLowerCase().includes(filter.trim().toLowerCase())) ?? []
  const ticket = detail?.ticket
  const phase = detail?.progress?.phase ?? 'unanswered'
  return <>
    <Heading title="Support Ticket Center" subtitle={service ? 'All accessible Zammad groups and organizations.' : 'Tickets for your organization.'}
      action={<div className="actions">
        <button className="button secondary" disabled={busy} onClick={() => setRevision(value => value + 1)}><RefreshCw size={15} />Refresh</button>
        {data && !creating && <a className="button primary" href="#/support/new"><Plus size={16} />New ticket</a>}
      </div>} />
    {error && <p role="alert" className="notice">{error} {service && <a className="text-link" href="#/settings/zammad">Open Settings</a>} <a className="text-link" href="#/support">Queue</a></p>}
    {notice && <p role="status" className="notice">{notice}</p>}
    {!data && !error && <p role="status">Loading tickets…</p>}
    {data && creating && <Panel title="New ticket">
      <form className="panel-content form-stack support-fields" onSubmit={event => void submit(event, 'new')}>
        {service && <><label>Customer<select required name="tenant"><option value="">Select customer</option>
          {data.customers.map(slug => <option key={slug}>{slug}</option>)}</select></label>
          <label>Requester email<input type="email" required name="email" maxLength={254} /></label></>}
        {routeFields(data)}
        <label>Subject<input name="title" required maxLength={180} /></label>
        <label>Description<textarea name="body" required maxLength={16000} rows={6} /></label>
        <div className="actions"><button disabled={busy} className="button primary">Create ticket</button><a href="#/support">Cancel</a></div>
      </form>
    </Panel>}
    {!creating && <div className="queue-controls">
      <div className="actions">{['open','new','pending','closed','all'].map((key,index) => {
        const Icon = [Inbox,Mail,Clock3,CircleCheck,Layers][index]
        return (
        <button key={key} disabled={busy} aria-pressed={key === state} className={'button ' + (key === state ? 'primary' : 'secondary')}
          onClick={() => { if (key !== state || id || page !== 1) changeScope(key, organization) }}><Icon size={16}/>{key[0].toUpperCase() + key.slice(1)}</button>)})}</div>
      {service && <label>Organization<select value={organization} disabled={busy || !data} onChange={event => changeScope(state, event.target.value)}>
        <option value="">All organizations</option>{options(data?.organizations ?? [])}</select></label>}
    </div>}
    {data && !creating && <div className={id ? "split-layout ticket-detail" : "inbox-wide"}>
      <Panel className="queue-panel" title="Ticket queue" description={visible.length + ' on this page · Page ' + page}>
        <div className="queue-search"><Search size={16}/><input aria-label="Filter current page" placeholder="Filter this page by product, priority…" value={filter} onChange={event => setFilter(event.target.value)} /></div>
        <div className="ticket-list">{visible.map(row => <a key={row.id} className={String(row.id) === id ? 'active' : ''} href={href('support/' + row.id)}>
          <span className="ticket-ref">#{row.number}</span>
          <div className="ticket-subject"><strong>{row.title}</strong><small>{row.organization || 'Unassigned'} · {row.group}</small></div>
          <Priority value={row.priority} />
          <span className="ticket-state">{row.state}</span>
          <time>{row.updated_at && new Date(row.updated_at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}</time>
          <ChevronRight size={16} aria-hidden="true" /></a>)}</div>
        {!visible.length && <Empty message="No matching tickets on this page." />}
        <div className="panel-content actions">
          <button className="button secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
          <button className="button secondary" disabled={data.tickets.length < 30} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </Panel>
      {id && (ticket && String(ticket.id) === id ? <Panel title={'#' + ticket.number + ' · ' + ticket.title} description={[ticket.organization, ticket.state].join(' · ')}>
        <div className="panel-content form-stack support-fields" key={id}>
          <div className="actions"><Priority value={ticket.priority} /><Badge>{ticket.state}</Badge><strong>{phases[phase]}</strong></div>
          {service && <details className="ticket-options"><summary>Phase &amp; routing</summary><form className="form-stack phase-box" key={phase} onSubmit={event => void submit(event, 'phase')}>
            <label>Phase<select name="phase" defaultValue={phase}>
              {Object.entries(phases).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
            <small>CSC tracking only · Does not send replies, assign engineers or close tickets in Zammad.</small>
            <div><button className="button secondary" disabled={busy}>Save phase</button></div>
          </form>
          <form key={ticket.updated_at} className="form-stack" onSubmit={event => void submit(event, 'route')}>
            {routeFields(data, ticket)}<div><button className="button secondary" disabled={busy}>Update routing</button></div>
          </form></details>}
          <div className="conversation">{detail.messages.map(message => <article key={message.id} className={message.internal ? 'internal' : ''}>
            <div><header><Badge>{message.internal ? 'Internal' : 'Public'}</Badge>{message.sender} · {new Date(message.date).toLocaleString()}</header>
              <p>{message.body}</p></div>
          </article>)}</div>
          <form className="form-stack" onSubmit={event => void submit(event, 'reply')}>
            <label>Message<textarea name="body" rows={4} required maxLength={16000} /></label>
            {service && <label><input name="internal" type="checkbox" /> Internal note · CSC only</label>}
            <div><button className="button primary" disabled={busy}>Send</button></div>
          </form>
        </div>
      </Panel> : <Panel title="Conversation"><Empty message={id ? 'Loading conversation…' : 'Select a ticket to read the conversation.'} /></Panel>)}
    </div>}
  </>
}
