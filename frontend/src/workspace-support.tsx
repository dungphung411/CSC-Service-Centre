import { Automation, UserDirectory, useData, type Incident } from './workspace-operations.tsx'
import { splitMail, isMailSource } from './mail-display.ts'
import { SlaTime, SyncSettings, useTicketSync } from './support-sync.tsx'
import { WorkspaceMonitoring } from './workspace-monitoring.tsx'
import type { WorkspaceUser } from './workspace.tsx'
import { UploadCloud, X, Paperclip, LockKeyhole, UserRound, Tag, Network, Server, Database, Cloud, Headset, Inbox, Clock3, CircleCheck, Layers, Mail, ChevronRight, Search, Bell, Plus, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Badge, Empty, Heading, Panel, Table } from './ui.tsx'
import { href } from './navigation.ts'
import { choices, defaults, translate, type usePreferences } from './preferences.ts'
import { WorkspaceError, workspaceApi, workspaceError } from './workspace.tsx'

type LineStyle = {label?:string; color?:number; icon?:string; order?:number; hidden?:boolean}
type Option = LineStyle & { domain?: string; active?: boolean; id: number; name: string }
type Catalog = { groups: Option[]; priorities: Option[]; organizations: Option[] }
function validOptions(value:unknown): value is Option[] {
  return Array.isArray(value) && value.every(item => item && Number.isInteger(item.id)
    && typeof item.name === 'string' && (item.domain == null || typeof item.domain === 'string'))
}

function completeCatalog(value?:Partial<Catalog> | null): value is Catalog {
  return validOptions(value?.organizations) && validOptions(value?.groups) && validOptions(value?.priorities)
}

async function fetchCatalog(options:RequestInit) {
  const value = await workspaceApi<Catalog>('/support/settings/test',options)
  if (!completeCatalog(value)) throw new WorkspaceError(502,'Incomplete Zammad catalog. Retry Refresh Organizations.')
  return value
}

type Config = {
  styles:Record<number,LineStyle>
  name: string; enabled: boolean; revision: number; url: string; products: number[]; mappings: Record<string, number>
  notifications: boolean; acknowledgement: string
}
type Ticket = {
  customerReplied?:boolean; escalationAt?:string | null
  organization_id: number | null; created_at: string; id: number; number: string; title: string; state: string; organization: string; updated_at: string
  group: string; group_id: number; priority: string; priority_id: number
}
type Queue = Pick<Catalog, 'groups' | 'priorities'> & { server?: string; lines: Option[]; mappings: Record<string, number>; states: Option[]; selectedState: string; tickets: Ticket[]; customers: string[] }
type Detail = { private?:boolean; cc?:string[]; recipient?: string | null; ticket: Ticket; messages: { kind?:string; automatic?:boolean; subject?:string; to?:string; attachments: {id:number; name:string}[]; id: number; sender: string; date: string; internal: boolean; body: string }[] }
type Session = { onExpired: () => void }
const initial: Config = { styles:{}, name: "Zammad", enabled: true, revision: 0, url: '', products: [], mappings: {}, notifications: false, acknowledgement: '' }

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
  const [directoryVersion,updateDirectory] = useState(0)
  const tabs = [['system','System'],['zammad','Zammad'],['zabbix','Zabbix'],['automation','Automation'],['api','Monitoring API'],['user','User'],['appearance','UI & Theme']]
  return <>
    <Heading title="Settings" subtitle={vi ? 'Quản lý kết nối, tài khoản và giao diện.' : 'Manage shared integrations and your workspace preferences.'} />
    <nav className="tabs settings-nav" aria-label="Settings sections">{tabs.map(([id, title]) =>
      <a key={id} href={href('settings/' + id)} aria-current={section === id ? 'page' : undefined}>{title}</a>)}</nav>
    {section === 'zammad' ? <ZammadSettings key={customer} selected={customer} {...props} />
      : section === 'zabbix' ? <WorkspaceMonitoring key={customer} settings user={user} selected={customer} onExpired={props.onExpired} />
      : section === 'automation' ? <Automation onExpired={props.onExpired}/>
      : section === 'api' ? <Panel title="Monitoring API" action={<Badge>Maintenance</Badge>}><Empty message="Third-party monitoring connectors are planned for a later release." /></Panel>
      : <>
        {section === 'user' && <UserDirectory onExpired={props.onExpired} changed={()=>updateDirectory(n=>n+1)}/>}
        {section === 'user' && <SupportAccess key={directoryVersion} email={user.email} vi={vi} onExpired={props.onExpired}/>}
        <PersonalSettings {...props.preferences} section={section} />
      </>}
  </>
}

function ZammadSettings({ onExpired, changed, preferences, selected }: Session & { selected?: string; changed: () => void; preferences: Personal }) {
  const vi = preferences.value.language === 'vi'
  const [saved, setSaved] = useState<Config>(initial)
  const [checked, setChecked] = useState('')
  const [verified, setVerified] = useState(false)
  const [denied,setDenied] = useState(false)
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
    Promise.all([workspaceApi<Partial<Config> & { catalog?: Partial<Catalog> | null }>('/support/settings', request),
      workspaceApi<typeof customers>('/tenants', request)]).then(async ([{ catalog, ...saved }, tenants]) => {
      setSaved({ ...initial, ...saved })
      setConfig({ ...initial, ...saved })
      setSavedUrl(saved.url ?? '')
      setMappingUrl(saved.url ?? '')
      const http = saved.url?.startsWith('http://') ?? false
      setAllowHttp(http)
      setCustomers(tenants)
      if (completeCatalog(catalog)) setCatalog(catalog)
      else if (saved.revision && saved.url) {
        // Older mapping saves may contain only the organizations list.
        setCatalog({
          organizations: validOptions(catalog?.organizations) ? catalog.organizations : [],
          groups: validOptions(catalog?.groups) ? catalog.groups : [],
          priorities: validOptions(catalog?.priorities) ? catalog.priorities : [],
        })
        try {
          const refreshed = await fetchCatalog({
            ...request, method: 'POST', body: JSON.stringify({url:saved.url, allowHttp:http}),
          })
          if (!controller.signal.aborted) {
            setCatalog(refreshed)
            setVerified(true)
          }
        } catch (reason) {
          if (!controller.signal.aborted) setError(failure(reason,onExpired))
        }
      }
    }).catch(reason => {
      if (controller.signal.aborted) return
      if (reason instanceof WorkspaceError && reason.status === 403) setDenied(true)
      setError(failure(reason, onExpired))
    })
      .finally(() => { if (!controller.signal.aborted) setBusy(false) })
    return () => controller.abort()
  }, [onExpired])

  function editLine(id:number,style:LineStyle) {
    setConfig(old=>({...old,styles:{...old.styles,[id]:{...old.styles[id],...style}}}))
  }

  async function saveMappings() {
    if (Object.entries(saved.mappings).some(([slug,id]) => config.mappings[slug] !== id)
      && !window.confirm(vi ? 'Thay đổi quyền truy cập ticket của khách hàng?' : 'Change or revoke existing customer ticket access?')) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await workspaceApi<{revision:number}>('/support/settings/mappings', {
        method:'PUT', body: JSON.stringify({revision:saved.revision, mappings:config.mappings}),
      })
      setConfig({...config, revision:result.revision})
      setSaved({...saved, revision:result.revision, mappings:config.mappings})
      setNotice(vi ? 'Đã lưu liên kết.' : 'Mappings saved.')
      changed()
    } catch (reason) { setError(failure(reason,onExpired)) }
    finally { setBusy(false) }
  }

  async function run(save: boolean, draft = config) {
    if (save && Object.entries(saved.mappings).some(([slug,id]) => draft.mappings[slug] !== id)
      && !window.confirm(vi ? 'Thay đổi quyền truy cập ticket của khách hàng?' : 'Change or revoke existing customer ticket access?')) return
    const started = performance.now()
    setVerified(false)
    setChecked('')
    setBusy(true)
    setError('')
    setNotice('')
    const credentials = { url: config.url.trim(), token: token.trim() || undefined, allowHttp }
    try {
      if (save) {
        const result = await workspaceApi<{ revision: number; url: string; catalog: Catalog }>('/support/settings', {
          method: 'PUT', body: JSON.stringify({ ...draft, ...credentials }),
        })
        const next = { ...draft, url: result.url, revision: result.revision }
        setConfig(savedUrl === mappingUrl ? {...next,mappings:config.mappings} : next)
        setSaved(next)
        setSavedUrl(result.url)
        setMappingUrl(result.url)
        setCatalog(completeCatalog(result.catalog) ? result.catalog : undefined)
        setToken('')
        setNotice(vi ? 'Đã lưu cấu hình Zammad.' : 'Zammad settings saved.')
        changed()
      } else {
        setCatalog(await fetchCatalog({
          method: 'POST', body: JSON.stringify(credentials),
        }))
        if (credentials.url !== mappingUrl) setConfig({ ...config, mappings: credentials.url === savedUrl ? saved.mappings : {}, styles:credentials.url===savedUrl?saved.styles:{}, products: [] })
        setMappingUrl(credentials.url)
        setNotice(vi ? 'Đã kết nối. Kiểm tra tổ chức và dòng sản phẩm rồi lưu cài đặt.' : 'Connected. Review organizations and product lines before saving.')
      }
      setVerified(true)
      setChecked('Connected · ' + new Date().toLocaleString() + ' · ' + Math.round(performance.now() - started) + ' ms')
    } catch (reason) { setError(failure(reason, onExpired)) }
    finally { setBusy(false) }
  }

  if (denied) return <Panel title="Zammad"><div className="panel-content">
    <p>{error}</p><a className="text-link" href="#/settings/user">Settings → User → Zammad access</a>
  </div></Panel>
  return <>
    <fieldset disabled={busy} className="support-fields">
      <Panel title="Zammad connection" description={savedUrl && savedUrl === config.url
        ? (vi ? 'Đã lưu trên máy chủ. Kiểm tra kết nối để cập nhật danh mục.' : 'Saved on server. Test to refresh the catalog.')
        : (vi ? 'Kiểm tra kết nối, chọn nhóm sản phẩm rồi lưu cài đặt.' : 'Test the connection, choose a product line and save settings.')}>
        <div className="panel-content form-stack">
          <div className="actions"><Badge>{!config.enabled ? 'Disabled' : checked || (savedUrl ? 'Not checked' : 'Not configured')}</Badge>
            <button className="button secondary" disabled={!config.url} onClick={() => void run(false)}><RefreshCw size={15}/>Refresh Organizations</button></div>
          <label>Connection name<input maxLength={100} value={config.name} onChange={e => setConfig({...config, name:e.target.value})}/></label>
          <label><input type="checkbox" checked={config.enabled} onChange={e => setConfig({...config, enabled:e.target.checked})}/> Enable integration</label>
          <label>{vi ? 'Địa chỉ máy chủ' : 'Server URL'}<input placeholder="https://support.example.com" value={config.url} onChange={event => {
            setConfig({ ...config, url: event.target.value })
            setToken('')
            setAllowHttp(false)
            setChecked('')
            setCatalog(undefined)
            setNotice('')
          }} /></label>
          <label>Access token<input type="password" autoComplete="new-password" placeholder={savedUrl && config.url === savedUrl ? (vi ? 'Để trống để dùng token đã lưu' : 'Leave blank to use saved token') : 'Zammad access token'}
            value={token} onChange={event => { setToken(event.target.value); setChecked(''); setCatalog(undefined); setNotice('') }} /></label>
          {config.url.startsWith('http://') && <label><input type="checkbox" checked={allowHttp} onChange={event => setAllowHttp(event.target.checked)} />
            {vi ? 'Tôi tin cậy mạng riêng này. HTTP truyền token và dữ liệu ticket không mã hóa.' : 'I trust this private network. HTTP sends credentials and ticket data without encryption.'}</label>}
          <div className="actions"><button className="button secondary" onClick={() => void run(false)} disabled={!config.url}>{vi ? 'Kiểm tra kết nối' : 'Test Connection'}</button>
            {busy && <span role="status">Connecting…</span>}</div>
        </div>
      </Panel>
      {catalog && <>
        <OrganizationMapping organizations={catalog.organizations} customers={customers} vi={vi} selected={selected}
          saved={savedUrl === mappingUrl ? saved.mappings : {}} draft={config.mappings} verified={verified}
          update={mappings => setConfig({...config, mappings})}
          canSave={!!savedUrl && savedUrl === mappingUrl && !token}
          commit={() => void saveMappings()} />
        <Panel title="Product lines" description={vi ? 'Chọn nhóm Zammad để tạo và phân tuyến ticket.' : 'Select Zammad groups for ticket creation and routing.'}>
          <div className="panel-content form-stack">
            <small>Select groups for ticket creation. Customize Service dashboard cards separately. Hidden groups remain in All lines.</small>
            {catalog.groups.map(group => {
              const style = config.styles[group.id] ?? {}
              return <div key={group.id} className="line-config">
                <label><input type="checkbox" checked={config.products.includes(group.id)}
                  onChange={event => setConfig({ ...config, products: event.target.checked ? [...config.products, group.id] : config.products.filter(id => id !== group.id) })} />{group.name}</label>
                <details><summary>Dashboard card</summary><div className="actions">
                  <label>Label<input maxLength={80} placeholder={group.name} value={style.label??''} onChange={e=>editLine(group.id,{label:e.target.value})}/></label>
                  <label>Order<input type="number" min={0} max={999} value={style.order??0} onChange={e=>editLine(group.id,{order:Number(e.target.value)})}/></label>
                  <label>Color<select value={style.color??0} onChange={e=>editLine(group.id,{color:Number(e.target.value)})}>
                    {['Auto','Blue','Violet','Teal','Orange'].map((label,i)=><option key={label} value={i}>{label}</option>)}</select></label>
                  <label>Icon<select value={style.icon??'auto'} onChange={e=>editLine(group.id,{icon:e.target.value})}>
                    {['auto','server','desk','cloud','storage','network'].map(icon=><option key={icon}>{icon}</option>)}</select></label>
                  <label><input type="checkbox" checked={!!style.hidden} onChange={e=>editLine(group.id,{hidden:e.target.checked})}/>Hide card</label>
                </div></details>
              </div>
            })}
            <p>Priorities · {catalog.priorities.map(row => row.name).join(' / ') || 'None available'}</p>
          </div>
        </Panel>
        <Panel title="Notifications & automatic replies">
          <div className="panel-content form-stack">
            <label><input type="checkbox" checked={config.notifications} onChange={event => setConfig({ ...config, notifications: event.target.checked })} />
              {vi ? 'Thông báo cho đội CSC khi có ticket mới hoặc cập nhật' : 'Notify CSC staff in the portal about new and updated tickets'}</label>
            <small>Zammad triggers handle acknowledgement and group email. CSC does not send a second acknowledgement.</small>
            <div><button className="button primary" disabled={!config.products.length || !catalog.groups.length} onClick={() => void run(true, {...config, mappings: savedUrl && savedUrl !== mappingUrl ? {} : saved.mappings})}>{vi ? 'Lưu cài đặt' : 'Save settings'}</button></div>
          </div>
        </Panel>
      </>}
      {savedUrl && savedUrl===config.url && <SyncSettings key={savedUrl} revision={saved.revision} expired={onExpired}
        updated={revision=>{setSaved(prev=>({...prev,revision}));setConfig(prev=>({...prev,revision}))}}/>}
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

function RequesterFields({customers,names,locked}:{customers:string[];names:Record<string,string>;locked?:string}) {
  const [tenant,setTenant] = useState(locked??'')
  const [emails,setEmails] = useState<string[]>([])
  useEffect(()=>{
    if(!tenant)return
    const controller = new AbortController()
    workspaceApi<string[]>('/support/requesters?tenant='+encodeURIComponent(tenant),{signal:controller.signal})
      .then(list=>{if(!controller.signal.aborted)setEmails(list)}).catch(()=>{})
    return ()=>controller.abort()
  },[tenant])
  return <div className="actions">
    <label>Customer<select required name="tenant" value={tenant} onChange={e=>{setEmails([]);setTenant(e.target.value)}}>
      <option value="">Select customer</option>
      {customers.filter(slug=>!locked||slug===locked).map(slug=><option key={slug} value={slug}>{names[slug]??slug}</option>)}</select></label>
    <label>Requester email<input key={tenant} list="requester-emails" disabled={!tenant} required type="email" name="email" maxLength={254}
      placeholder={tenant?'Select or enter a Zammad email':'Select a customer first'}/>
      <datalist id="requester-emails">{emails.map(email=><option key={email} value={email}/>)}</datalist>
    </label>
  </div>
}

function encodeTicketFile(file:File) {
  return new Promise<{filename:string;data:string}>((resolve,reject)=>{
    const reader = new FileReader()
    reader.onerror = ()=>reject(reader.error)
    reader.onload = ()=>resolve({filename:file.name,data:String(reader.result).split(',')[1]})
    reader.readAsDataURL(file)
  })
}

function TicketFiles({files,update,busy}:{files:File[];update:(files:File[])=>void;busy:boolean}) {
  const [error,setError] = useState('')
  const [urls,setUrls] = useState<string[]>([])
  useEffect(()=>{
    const previews = files.map(f=>/^image\/(png|jpeg|gif|webp)$/.test(f.type)?URL.createObjectURL(f):'')
    setUrls(previews)
    return ()=>previews.forEach(url=>{if(url)URL.revokeObjectURL(url)})
  },[files])
  function add(items:FileList|null) {
    if(!items || busy)return
    const next = [...files,...Array.from(items)]
    if(next.length>5 || next.reduce((n,f)=>n+f.size,0)>10*1024*1024)return setError('Maximum 5 files and 10 MB combined.')
    if(next.some(f=>!f.size || f.name.length>180 || !/\.(png|jpe?g|gif|webp|pdf|txt|csv|log|zip|docx|xlsx|pptx)$/i.test(f.name)))return setError('Check file types, names and empty files.')
    setError('')
    update(next)
  }
  return <div className="ticket-files">
    <label onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();add(e.dataTransfer.files)}}>
      <UploadCloud size={26}/><b>Drop files here or browse</b>
      <small>PNG, JPG, GIF, WebP, PDF, TXT, CSV, LOG, ZIP, DOCX, XLSX, PPTX · 5 files · 10 MB total</small>
      <input type="file" multiple disabled={busy} accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.csv,.log,.zip,.docx,.xlsx,.pptx"
        onChange={e=>{add(e.target.files);e.target.value=''}}/>
    </label>
    {error && <small role="alert">{error}</small>}
    {files.map((f,i)=><div key={i}>
      {urls[i]?<img src={urls[i]} alt=""/>:<Paperclip size={18}/>}
      <span>{f.name}</span><small>{Math.ceil(f.size/1024)} KB</small>
      <button type="button" className="icon-button" aria-label={'Remove '+f.name} disabled={busy}
        onClick={()=>{setError('');update(files.filter((_,j)=>i!==j))}}><X size={16}/></button>
    </div>)}
  </div>
}

function routeFields(data: Queue) {
  return <div className="actions">
    <label>Product line<select name="group" required defaultValue="">
      <option value="">Select product</option>{options(data.groups)}</select></label>
    <label>Priority<select name="priority" required defaultValue="">
      <option value="">Select priority</option>{options(data.priorities)}</select></label>
  </div>
}

type Totals = {open:number|null; closed:number|null; new:number|null; processing:number|null}

function scopeQuery(org:string,group:string,tag:string) {
  const params = new URLSearchParams()
  if (org) params.set('organization',org)
  if (group) params.set('group',group)
  if (tag) params.set('tag',tag)
  return params.toString()
}

function ProductLines({lines,organization,group,tag,choose,onExpired}:Session & {
  lines:Option[]; organization:string; group:string; tag:string
  choose:(id:string,tag:string)=>void
}) {
  const [page,setPage] = useState(()=>Math.max(0,Math.floor(lines.findIndex(l=>String(l.id)===group)/4)))
  const [totals,setTotals] = useState<Record<number,Totals|null>>({})
  const [draft,setDraft] = useState(tag)
  const last = Math.max(0,Math.ceil(lines.length/4)-1)
  const start = Math.min(page,last)*4
  useEffect(()=>{
    const controller = new AbortController()
    const pending = lines.slice(start,start+4)
    async function worker() {
      while (pending.length && !controller.signal.aborted) {
        const line = pending.shift()!
        let result:Totals|null = null
        try {
          result = await workspaceApi<Totals>('/support/overview?lines=true&'+scopeQuery(organization,String(line.id),tag),
            {signal:controller.signal})
        } catch(reason) {
          if (controller.signal.aborted) return
          if (reason instanceof WorkspaceError && reason.status===401) return onExpired()
        }
        if (!controller.signal.aborted) setTotals(old=>({...old,[line.id]:result}))
      }
    }
    void worker()
    void worker()
    return ()=>controller.abort()
  },[lines,organization,start,tag,onExpired])
  return <Panel title="Product lines" className="product-panel" description="Active tickets by Zammad group"
    action={<button className={'button '+(group?'secondary':'primary')} onClick={()=>choose('','')}><Layers size={15}/>All lines</button>}>
    <div className="line-body">
      <div className="line-grid">
        {lines.slice(start,start+4).map((line,i)=>{
          const icons:Record<string,typeof Server>={server:Server,desk:Headset,cloud:Cloud,storage:Database,network:Network}
          const Icon = icons[line.icon??'auto'] ?? (/desk|support/i.test(line.name)?Headset:/cloud/i.test(line.name)?Cloud:
            /storage|backup/i.test(line.name)?Database:/network/i.test(line.name)?Network:Server)
          const values = totals[line.id]
          const total = values?.new!=null && values.open!=null ? values.new+values.open : null
          const missing = values===undefined?'…':'—'
          return <button key={line.id} className={'line-card tone-'+(line.color?line.color-1:i)} aria-pressed={String(line.id)===group}
            onClick={()=>choose(String(line.id),tag)}>
            <span className="line-title"><Icon size={18}/><b>{line.name}</b><ChevronRight size={15}/></span>
            <span className="line-count"><strong>{total?.toLocaleString() ?? missing}</strong>{values===null?'Count unavailable':'Active'}</span>
            <span className="line-meter"><span style={{width:(total?100*(values?.new??0)/total:0)+'%'}}/>
              <span style={{width:(total?100*(values?.processing??0)/total:0)+'%'}}/></span>
            <span className="line-values"><span>New <b>{values?.new??missing}</b></span><span>Waiting <b>{values?.open!=null && values.processing!=null?Math.max(0,values.open-values.processing):missing}</b></span><span>Processing <b>{values?.processing??missing}</b></span></span>
          </button>
        })}
      </div>
      <div className="actions">
        <form className="actions line-tags" onSubmit={e=>{e.preventDefault();choose(group,draft.trim())}}>
          <Tag size={16}/><input aria-label="Zammad tag" placeholder="Filter by Zammad tag" value={draft}
            maxLength={64} onChange={e=>setDraft(e.target.value)}/>
          <button className="button secondary">Apply</button>
          {tag && <button type="button" className="button secondary" onClick={()=>choose(group,'')}>Clear tag</button>}
        </form>
        {last>0 && <><button className="button secondary" disabled={!start} onClick={()=>setPage(page-1)}>Previous</button>
          {start/4+1} / {last+1}
          <button className="button secondary" disabled={page>=last} onClick={()=>setPage(page+1)}>Next</button></>}
      </div>
    </div>
  </Panel>
}

function TicketOverview({query,states,select,onExpired,scopeLabel}:Session & {
  query:string; states:Option[]; select:(id:string)=>void; scopeLabel:string
}) {
  const [counts,setCounts] = useState<Totals>()
  const [error,setError] = useState('')
  const [updated,setUpdated] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    workspaceApi<Totals>('/support/overview?'+query,{signal:controller.signal})
      .then(result => {
        if (controller.signal.aborted) return
        setCounts(result)
        setUpdated(new Date().toLocaleTimeString())
      }).catch(reason => {
        if (!controller.signal.aborted) setError(failure(reason,onExpired))
      })
    return () => controller.abort()
  },[query,onExpired])
  const waiting = counts?.open!=null && counts.processing!=null ? Math.max(0,counts.open-counts.processing) : 0
  return <Panel className="support-overview" title="Ticket overview"
    description={scopeLabel+' · Zammad'+(updated?' · '+updated:'')}>
    {error ? <p role="alert" className="notice">{error}</p> :
    <div className="ticket-kpis" aria-busy={!counts}>
      {(['new','processing','closed'] as const).map(key=>{
        const [label,hint,Icon] = {
          new:['New','Not opened yet',Mail],
          processing:['Processing','Open with a first reply',Inbox],
          closed:['Closed','Tickets closed',CircleCheck],
        }[key] as [string,string,typeof Mail]
        const option = states.find(row=>row.name.toLowerCase()===key)
        const count = counts?.[key]
        return <button key={key} className={'ticket-stat '+key} disabled={!option}
          onClick={()=>{if(option) select(String(option.id))}}>
          <span className="ticket-stat-icon"><Icon size={21}/></span>
          <span><b>{label}</b><strong>{count?.toLocaleString() ?? (counts?'—':'…')}</strong></span>
          <small>{count===null?'Unavailable':hint}</small>
          <ChevronRight size={16}/>
        </button>
      })}
    </div>}
    {waiting>0 && <button className="waiting-link" onClick={()=>select('active')}><Clock3 size={15}/>{waiting} open awaiting a first reply · View active tickets <ChevronRight size={14}/></button>}
  </Panel>
}

function Priority({ value }: { value: string }) {
  const tone = /critical|urgent|p1/i.test(value) ? 'red' : /high|p2/i.test(value) ? 'orange'
    : /normal|medium|p3/i.test(value) ? 'blue' : 'slate'
  return <span className={'badge ' + tone}><i />{value || '—'}</span>
}

export function TicketCenter({ service, selected, onExpired, incidentId }: Session & { service: boolean; selected?: string; incidentId?:string }) {
  const {data:source,error:linkError}=useData<Incident>(incidentId?'/incidents/'+encodeURIComponent(incidentId):'',0,onExpired)
  const [files,setFiles] = useState<File[]>([])
  const [data, setData] = useState<Queue>()
  const [detail, setDetail] = useState<Detail>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [groupFilter,setGroupFilter] = useState('')
  const [tag,setTag] = useState('')
  const [lines,setLines] = useState<Option[]>([])
  const [refresh,setRefresh] = useState(0)
  const [priorityFilter,setPriorityFilter] = useState('')
  const [from,setFrom] = useState('')
  const [until,setUntil] = useState('')
  const [unmapped, setUnmapped] = useState(false)
  const [filter, setFilter] = useState('')
  const [state, setState] = useState('active')
  const [states,setStates] = useState<Option[]>([])
  const [customerNames,setCustomerNames] = useState<Record<string,string>>({})
  useEffect(() => {
    if (!service) return
    const controller = new AbortController()
    workspaceApi<{slug:string;name:string}[]>('/tenants',{signal:controller.signal})
      .then(rows => setCustomerNames(Object.fromEntries(rows.map(r => [r.slug,r.name]))))
      .catch(reason => {if(!controller.signal.aborted) setError(failure(reason,onExpired))})
    return () => controller.abort()
  },[service,onExpired])
  const [organization, setOrganization] = useState('')
  function changeScope(next: string, org: string) {
    setPage(1)
    setFilter('')
    setPriorityFilter('')
    setFrom('')
    setUntil('')
    setNotice('')
    setOrganization(org)
    setState(next)
    setData(undefined)
    setDetail(undefined)
    setRevision(value => value + 1)
    location.hash = href('support')
  }
  const [loading,setLoading] = useState(false)
  const [drafts,setDrafts] = useState<Record<string,string>>({})
  const reload = useCallback(()=>{setRefresh(v=>v+1);setRevision(v=>v+1)},[])
  const creating = selected === 'new'
  useEffect(()=>{if(!creating)setFiles([])},[creating])
  const id = selected && /^\d+$/.test(selected) ? selected : ''
  const drafting = !!(drafts[id+"public"] || drafts[id+"internal"])
  const syncLabel = useTicketSync(creating || busy || loading || (!!id && drafting),reload,onExpired)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    const request = { signal: controller.signal }
    Promise.all([workspaceApi<Queue>('/support/tickets?page=' + page + '&state=' + state + '&' + scopeQuery(organization,groupFilter,tag), request),
      id ? workspaceApi<Detail>('/support/tickets/' + id, request) : undefined]).then(([queue, thread]) => {
      if (controller.signal.aborted) return
      setLines(old=>JSON.stringify(old)===JSON.stringify(queue.lines)?old:queue.lines??[])
      setStates(queue.states)
      setData(queue)
      setDetail(thread)
      setError('')
    }).catch(reason => {
      if (controller.signal.aborted) return
      setData(undefined)
      setDetail(undefined)
      setError(failure(reason, onExpired))
    }).finally(()=>{if(!controller.signal.aborted)setLoading(false)})
    return () => controller.abort()
  }, [page, id, revision, state, organization, groupFilter, tag, onExpired])

  async function submit(event: FormEvent<HTMLFormElement>, action: 'new' | 'reply') {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const formData = new FormData(form)
    const fields = Object.fromEntries(formData)
    const mode = form.dataset.channel
    const internal = mode === 'internal'
    const email = service && action === 'reply' && !internal
    if (action === 'reply' && String(detail?.ticket.id) !== id) return
    if (email && (!detail?.recipient || mode !== 'public')) return
    const notifyIncident = action==='new' && incidentId ? Number(incidentId) : undefined
    if(notifyIncident && !window.confirm('Send a customer email to '+fields.email+' and create a separate public ticket?'))return
    const payload = action === 'reply' ? { body: fields.body, internal, cc: !internal ? formData.getAll('cc') : undefined, recipient: email ? detail?.recipient : undefined }
      : { ...fields, notifyIncident, group: Number(fields.group), priority: Number(fields.priority) }
    setBusy(true)
    setNotice('')
    try {
      const attachments = action==='new' ? await Promise.all(files.map(encodeTicketFile)) : undefined
      const path = action === 'new' ? '' : '/' + id + '/reply'
      const result = await workspaceApi<{ id: number; warning?: string }>('/support/tickets' + path, {
        method: 'POST', body: JSON.stringify({...payload,attachments}),
      })
      if (action==='new' && incidentId && source){
        try{
          await workspaceApi('/incidents/'+source.id,{method:'PUT',body:JSON.stringify({
            revision:source.revision,status:source.status,ticket:result.id,note:'Created linked ticket'
          })})
        }catch{
          result.warning='Ticket created. Link ticket ID '+result.id+' to INC-'+source.id+' manually. Do not resend.'
          window.alert(result.warning)
        }
      }
      if (action === 'new') setFiles([])
      if (action === 'reply') setDrafts(old=>({...old,[id+mode]:''}))
      if (action === 'new') location.hash = href('support/' + result.id)
      setRefresh(v=>v+1)
      setNotice(result.warning || (action === 'new' ? 'Ticket created.' : email ? 'Email submitted to Zammad.' : internal ? 'Internal note saved.' : 'Reply posted.'))
      setRevision(value => value + 1)
      return true
    } catch (reason) { setError(failure(reason, onExpired)) }
    finally { setBusy(false) }
  }

  const linked = new Map(Object.entries(data?.mappings ?? {}).map(([slug, org]) => [org,slug]))
  const visible = data?.tickets.filter(ticket => {
    const date = ticket.created_at?.slice(0,10)
    if (service && unmapped && linked.has(ticket.organization_id ?? 0)) return false
    if (groupFilter && ticket.group_id !== Number(groupFilter)) return false
    if (priorityFilter && ticket.priority_id !== Number(priorityFilter)) return false
    if ((from && (!date || date < from)) || (until && (!date || date > until))) return false
    return [ticket.id,ticket.title,ticket.organization,ticket.number,ticket.group,ticket.priority,ticket.state]
      .join(' ').toLowerCase().includes(filter.trim().toLowerCase())
  }) ?? []
  const ticket = detail?.ticket
  return <>
    <Heading title="Support Ticket Center" subtitle={service ? 'Ticket queues by customer and Zammad state.' : 'Tickets for your organization.'}
      action={<div className="actions">
        {!creating && <small className="muted">{id && drafting?'Auto refresh paused while editing':syncLabel}</small>}
        <button className="button secondary" disabled={busy || loading} onClick={reload}><RefreshCw size={15} />Refresh</button>
        {data && !creating && <a className="button primary" href="#/support/new"><Plus size={16} />New ticket</a>}
      </div>} />
    {error && <p role="alert" className="notice">{error} {service && <a className="text-link" href="#/settings/zammad">Open Settings</a>} <a className="text-link" href="#/support">Queue</a></p>}
    {notice && <p role="status" className="notice">{notice}</p>}
    {!data && !error && <p role="status">Loading tickets…</p>}
    {data && creating && incidentId && (!source?.tenant || !data.customers.includes(source.tenant) || source.ticket) &&
      <p className="notice">{linkError || (source?'Check the Zammad customer mapping or existing ticket link.':'Loading incident…')}</p>}
    {data && creating && (!incidentId || (source?.tenant && data.customers.includes(source.tenant) && !source.ticket)) &&
      <Panel className="new-ticket-panel" title={incidentId?'Notify customer · INC-'+incidentId:'New ticket'} description="Describe the issue and attach screenshots or logs.">
      <form className="panel-content form-stack support-fields" onSubmit={event => void submit(event, 'new')}>
        {incidentId && <p className="notice">This sends a new public email. Internal notes and monitoring data stay private. Review all attachments.</p>}
        {service && <RequesterFields locked={incidentId?source?.tenant??undefined:undefined} customers={data.customers} names={customerNames}/>}
        {!data.groups.length && <p role="alert">No available product lines. {service?<a className="text-link" href="#/settings/zammad">Configure Zammad groups</a>:'Please contact CSC.'}</p>}
        {routeFields(data)}
        <label>Subject<input name="title" placeholder={incidentId?'Enter a customer-safe subject':undefined} required maxLength={180} /></label>
        <label>Description<textarea name="body" required maxLength={16000} rows={6} /></label>
        <TicketFiles files={files} update={setFiles} busy={busy}/>
        <div className="actions"><button disabled={busy || !data.groups.length} className="button primary"><Plus size={16}/>{incidentId?'Send email and create ticket':'Create ticket'}</button><a href="#/support">Cancel</a></div>
      </form>
    </Panel>}
    {!creating && !id && <TicketOverview key={scopeQuery(organization,groupFilter,tag)+'-'+refresh}
      query={scopeQuery(organization,groupFilter,tag)}
      states={states} onExpired={onExpired} select={key=>{setUnmapped(false);changeScope(key,organization)}}
      scopeLabel={[!service?'Your customer account':organization?customerNames[linked.get(Number(organization)) ?? ''] ?? 'Selected customer':'All customers',
        lines.find(line=>String(line.id)===groupFilter)?.name,tag && '#'+tag].filter(Boolean).join(' · ')} />}
    {service && !creating && !id && (lines.length>0 || groupFilter || tag) &&
      <ProductLines key={organization+'-'+refresh+'-'+tag} lines={lines} organization={organization}
        group={groupFilter} tag={tag} onExpired={onExpired} choose={(line,nextTag)=>{
          setUnmapped(false);setGroupFilter(line);setTag(nextTag);changeScope('active',organization)
        }}/>}
    {id && <button className="button secondary" onClick={()=>{location.hash=href('support')}}>Back to overview</button>}
    {!creating && <div className="queue-controls">
      <div className="state-panels" aria-label="Zammad ticket states">
        <button aria-pressed={state==='active'} onClick={()=>changeScope('active',organization)}><Inbox size={17}/>Active</button>
        {[...states,{id:0,name:'All'}].map(item => {
          const key = item.id ? String(item.id) : 'all'
          const name = item.name.toLowerCase()
          const Icon = !item.id ? Layers : name === 'processing' ? Inbox : name === 'new' ? Mail
            : name.includes('pending') ? Clock3 : name.includes('clos') ? CircleCheck : Headset
          const active = key === (data?.selectedState ?? state)
          return <button key={key} disabled={busy} aria-pressed={active}
            data-tone={name.split(' ')[0]} onClick={() => changeScope(key,organization)}>
            <Icon size={17}/>{item.name}
          </button>
        })}
      </div>
      {service && <label>Customer<select disabled={busy || !data}
        value={unmapped ? ':unmapped' : linked.get(Number(organization)) ?? ''}
        onChange={e => {
          const value = e.target.value
          setUnmapped(value === ':unmapped')
          changeScope(state, value && value !== ':unmapped' ? String(data?.mappings[value]) : '')
        }}>
        <option value="">All customers</option>
        <option value=":unmapped">Unmapped tickets on this page</option>
        {data?.customers.map(slug => <option key={slug} value={slug}>{customerNames[slug] ?? slug}</option>)}
      </select></label>}
    </div>}
    {data && !creating && <div className={id && service ? "thread-workspace" : id ? "split-layout ticket-detail" : "inbox-wide"}>
      <Panel className="queue-panel" title={lines.find(line=>String(line.id)===groupFilter)?.name ?? 'Ticket queue'} description={visible.length + ' on this page · Page ' + page}>
        <details className="panel-content support-fields"><summary>Filter current page</summary>
          <div className="actions">
            <label>Priority<select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)}>
              <option value="">All priorities</option>{options(data.priorities)}</select></label>
            <label>Created from (UTC)<input type="date" value={from} onChange={e => setFrom(e.target.value)}/></label>
            <label>Through (UTC)<input type="date" value={until} onChange={e => setUntil(e.target.value)}/></label>
            <button className="button secondary" onClick={() => {setPriorityFilter('');setFrom('');setUntil('');setFilter('')}}>Reset filters</button>
          </div>
        </details>
        <div className="queue-search"><Search size={16}/><input aria-label="Filter current page" placeholder="Filter this page by product, priority…" value={filter} onChange={event => setFilter(event.target.value)} /></div>
        <div className="ticket-list">{visible.map(row => <a key={row.id} className={String(row.id) === id ? 'active' : ''} href={href('support/' + row.id)}>
          <span className="ticket-ref">#{row.number}</span>
          <div className="ticket-subject"><strong>{row.title}</strong><small>{service && (linked.get(row.organization_id ?? 0) ?? 'Unmapped')}{service && ' · '}{row.organization || 'Unassigned'} · {row.group}</small></div>
          <Priority value={row.priority} />
          <span className="ticket-state">{row.state}
            {service && row.customerReplied && <b className="followup-flag">Customer replied</b>}
            {service && <SlaTime deadline={row.escalationAt}/>}</span>
          <time>{row.updated_at && new Date(row.updated_at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}</time>
          <ChevronRight size={16} aria-hidden="true" /></a>)}</div>
        {!visible.length && <Empty message="No matching tickets on this page." />}
        <div className="panel-content actions">
          <button className="button secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
          <button className="button secondary" disabled={data.tickets.length < 30} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </Panel>
      {id && (ticket && String(ticket.id) === id ? <Panel title={'#' + ticket.number + ' · ' + ticket.title} description={[ticket.organization, ticket.state].filter(Boolean).join(' · ')}>
        <div className="panel-content form-stack support-fields" key={id}>
          <small>{ticket.group} · Created {new Date(ticket.created_at).toLocaleString()} · Updated {new Date(ticket.updated_at).toLocaleString()}</small>
          {service && data.server && <a className="text-link" target="_blank" rel="noreferrer" href={data.server + '/#ticket/zoom/' + ticket.id}>Open in Zammad</a>}
          <div className="actions"><Priority value={ticket.priority} />{ticket.state && <Badge>{ticket.state}</Badge>}</div>
          {service && <div className="actions">
            {ticket.customerReplied && <b className="followup-flag">Customer replied</b>}
            <SlaTime deadline={ticket.escalationAt}/>
          </div>}
          <TicketTimeline key={JSON.stringify([id,detail.recipient,detail.cc])} detail={detail} service={service} busy={busy} drafts={drafts}
            edit={(key,text)=>setDrafts(old=>({...old,[key]:text}))} submit={async event=>!!(await submit(event,'reply'))}/>
        </div>
      </Panel> : <Panel title="Conversation"><Empty message={id ? 'Loading conversation…' : 'Select a ticket to read the conversation.'} /></Panel>)}
    </div>}
  </>
}


function TicketTimeline({detail,service,busy,drafts,edit,submit}: {
  detail:Detail; service:boolean; busy:boolean; drafts:Record<string,string>
  edit:(key:string,text:string)=>void; submit:(event:FormEvent<HTMLFormElement>)=>Promise<boolean>
}) {
  const [note,setInternal] = useState(false)
  const internal = detail.private || note
  const [copies,setCopies] = useState<string[]>([])
  const cc = detail.cc ?? []
  const channel = internal ? 'internal' : 'public'
  const id = String(detail.ticket.id)
  const key = id+channel
  const draft = drafts[key] ?? ''
  return <div className="ticket-stream">
    {detail.messages.map(m=>{
      if (!service && m.internal) return null
      const customer = m.sender==='Customer'
      const date = <time dateTime={m.date}>{new Date(m.date).toLocaleString()}</time>
      const {reply,quote} = m.kind==='email' ? splitMail(m.body) : {reply:m.body,quote:''}
      const sources = m.attachments.filter(file=>isMailSource(m.kind,file.name))
      const link = (file:{id:number;name:string}) => <a key={file.id} className="text-link" download={file.name}
        href={'/api/v1/workspace/support/tickets/'+id+'/articles/'+m.id+'/attachments/'+file.id}>{file.name}</a>
      const content = <>
        <p>{reply}</p>
        {quote && <details className="mail-fold">
          <summary><span aria-hidden="true">•••</span> Quoted text</summary>
          <p>{quote}</p>
        </details>}
        {m.attachments.filter(file=>!isMailSource(m.kind,file.name)).map(link)}
        {sources.length>0 && <details className="mail-fold">
          <summary>Original email HTML</summary>{sources.map(link)}
        </details>}
      </>
      if (m.automatic) return <details className="stream-event" key={m.id}>
        <summary><Bell size={13}/> {m.subject || 'Automated email'}{m.to && ' → '+m.to} {date}</summary>
        {content}
      </details>
      return <article key={m.id} className={'stream-row '+(customer?'inbound':'outbound')+(m.internal?' private':'')}>
        <span className="stream-avatar">{customer?<UserRound size={17}/>:m.sender==='Agent'?<Headset size={17}/>:<Bell size={17}/>}</span>
        <div className="stream-body">
          <header><strong>{m.sender || 'System'}</strong>
            {m.internal && <LockKeyhole size={13}/>}
            {m.internal?'Internal '+(m.kind==='email'?'email':'note'):m.kind==='note'?'Public note':m.kind}
            {date}
          </header>
          {content}
        </div>
      </article>
    })}
    <form className={'stream-compose form-stack '+channel} data-channel={channel} onSubmit={event=>void submit(event).then(sent=>{if(sent && !internal)setCopies([])})}>
      {detail.private && <strong>Internal monitoring · Private notes only</strong>}
      {!detail.private && (service || cc.length>0) && <div className="actions">
        <button type="button" disabled={busy} aria-pressed={!internal && !copies.length} onClick={()=>{setInternal(false);setCopies([])}}><Mail size={15}/> Reply{internal && drafts[id+'public']?' •':''}</button>
        {cc.length>0 && <button type="button" disabled={busy} aria-pressed={!internal && copies.length>0}
          onClick={()=>{setInternal(false);setCopies(cc)}}>Reply all ({cc.length+1})</button>}
        {service && <button type="button" disabled={busy} aria-pressed={internal} onClick={()=>setInternal(true)}><LockKeyhole size={15}/> Internal note{!internal && drafts[id+'internal']?' •':''}</button>}
      </div>}
      {!internal && cc.length>0 && <fieldset className="reply-copies" disabled={busy}>
        <legend>CC · {service?'Latest customer email':'Latest public email'} · {copies.length} selected</legend>
        {cc.map(address=><label key={address}><input type="checkbox" name="cc" value={address}
          checked={copies.includes(address)} onChange={e=>setCopies(e.target.checked?[...copies,address]:copies.filter(a=>a!==address))}/>
          {address}</label>)}
      </fieldset>}
      {!service && copies.length>0 && <small>CSC will receive your reply in this ticket. Selected recipients will receive a copy by email from CSC.</small>}
      <label>{internal?'CSC only · No customer email':service?detail.recipient?'To: '+detail.recipient:'Requester email unavailable. Check Zammad.':'Reply to CSC'}
        <textarea key={channel} name="body" value={draft} disabled={busy} onChange={e=>edit(key,e.target.value)}
          placeholder={internal?'Share a note with the team…':'Write a reply…'} rows={4} required maxLength={16000}/>
      </label>
      <button type="submit" className="button primary" disabled={busy || !draft.trim() || (service && !internal && !detail.recipient)}>
        {internal?<LockKeyhole size={15}/>:<Mail size={15}/>}{internal?'Add internal note':service?(copies.length?'Send email to '+(copies.length+1):'Send email'):copies.length?'Reply to CSC + '+copies.length+' CC':'Send reply'}
      </button>
    </form>
  </div>
}

type Mapping = Record<string, number>
function OrganizationMapping({organizations, customers, draft, saved, update, commit, vi, selected, verified, canSave}: {
  organizations: Option[]; customers: {slug:string; name:string}[]; draft: Mapping; saved: Mapping
  update: (value: Mapping) => void; commit: () => void; vi: boolean; selected?: string; verified:boolean; canSave:boolean
}) {
  const [query,setQuery] = useState('')
  const [customerQuery,setCustomerQuery] = useState(selected ?? '')
  const [filter,setFilter] = useState(selected && saved[selected] ? 'selected' : 'all')
  const [page,setPage] = useState(0)
  const reverse = (mapping:Mapping) => new Map(Object.entries(mapping).map(([slug,id]) => [id,slug]))
  const before = reverse(saved)
  const current = reverse(draft)
  const index = new Map(organizations.map(org => [org.id,org]))
  const rows = [...new Set([...index.keys(),...before.keys()])].map(id => {
    const org = index.get(id)
    const slug = current.get(id)
    const pending = before.get(id) !== slug
    const status = !org && verified ? 'invalid' : slug ? 'mapped' : 'unmapped'
    return {id,org,slug,pending,status}
  })
  const labels:Record<string,string> = vi
    ? {all:'Tất cả',mapped:'Đã liên kết',unmapped:'Chưa liên kết',invalid:'Không hợp lệ',pending:'Chờ lưu'}
    : {all:'Total organizations',mapped:'Mapped',unmapped:'Unmapped',invalid:'Invalid mappings',pending:'Pending changes'}
  const visible = rows.filter(r => (filter === 'all' || filter === r.status || (filter === 'pending' && r.pending)
    || (filter === 'selected' && r.slug === selected)) &&
    [r.id,r.org?.name,r.org?.domain].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const last = Math.max(0,Math.ceil(visible.length/15)-1)
  const offset = Math.min(page,last)*15
  const count = rows.filter(r => r.pending).length
  return <Panel title="Organization Mapping" description={verified ? 'Zammad REST API' : 'Saved catalog · Refresh to verify organizations'}>
    <div className="panel-content form-stack">
      <div className="org-kpis">{Object.entries(labels).map(([key,label]) =>
        <button key={key} className={'button ' + (filter === key ? 'primary':'secondary')} aria-pressed={filter === key}
          onClick={() => {setFilter(key);setPage(0)}}><Layers size={16}/>{label}
          <strong>{key === 'all' ? rows.length : key === 'pending' ? count : key === 'invalid' && !verified ? '—' : rows.filter(r => r.status === key).length}</strong>
        </button>)}</div>
      <div className="actions">
        <label>Search organization<input type="search" value={query} onChange={e => {setQuery(e.target.value);setPage(0)}}/></label>
        <label>Search customer options<input type="search" value={customerQuery} onChange={e => setCustomerQuery(e.target.value)}/></label>
        {!customers.length && <a href="#/customers/add">Add Customer</a>}
      </div>
      <Table columns={['ID','Zammad Organization','Domain','Status','CSC Customer','Mapping','Actions']}>
        {visible.slice(offset,offset+15).map(({id,org,slug,pending,status}) => {
          function assign(next:string) {
            const mapping = {...draft}
            if (slug) delete mapping[slug]
            if (next) mapping[next] = id
            update(mapping)
          }
          return <tr key={id}><td>#{id}</td><td>{org?.name ?? '—'}</td><td>{org?.domain || '—'}</td>
            <td>{!org ? 'Unknown' : org.active === false ? 'Inactive' : 'Active'}</td>
            <td><select aria-label={'CSC Customer #'+id} value={slug ?? ''} disabled={!canSave || !org || org.active === false}
              onChange={e => assign(e.target.value)}>
              <option value="">Select customer</option>
              {customers.filter(c => c.slug === slug || (c.name+' '+c.slug).toLowerCase().includes(customerQuery.trim().toLowerCase())).map(c =>
                <option key={c.slug} value={c.slug} disabled={!!draft[c.slug] && draft[c.slug] !== id}>
                  {c.name} ({c.slug}){draft[c.slug] && draft[c.slug] !== id ? ' · #'+draft[c.slug] : ''}
                </option>)}
            </select></td>
            <td><span className="mapping-status" data-status={pending?'pending':status}>{labels[pending?'pending':status]}</span></td>
            <td><button className="button secondary" disabled={!slug || !canSave} onClick={() => assign('')}>Unmap</button></td>
          </tr>
        })}
      </Table>
      {!visible.length && <Empty message="No matching organizations."/>}
      <div className="actions">
        <button className="button secondary" disabled={!offset} onClick={() => setPage(offset/15-1)}>Previous</button>
        {offset/15+1} / {last+1}
        <button className="button secondary" disabled={offset/15>=last} onClick={() => setPage(offset/15+1)}>Next</button>
        <button className="button secondary" disabled={!count} onClick={() => update(saved)}>Cancel changes</button>
        <button className="button primary" disabled={!count || !canSave} onClick={commit}>{count > 1 ? 'Save all changes':'Save mapping'}</button>
      </div>
      {!canSave && <small>Choose product lines and save the connection before mapping customers.</small>}
    </div>
  </Panel>
}


type AccessState = {
  mode: 'admin' | 'restricted' | 'setup'
  accounts: {email:string; support_admin:boolean}[]
  candidate?: string | null
}

function SupportAccess({email,vi,onExpired}:Session & {email:string; vi:boolean}) {
  const [data,setData] = useState<AccessState>()
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    workspaceApi<AccessState>('/support/access',{signal:controller.signal})
      .then(setData).catch(reason => {
        if (!controller.signal.aborted) setError(failure(reason,onExpired))
      })
    return () => controller.abort()
  },[onExpired])
  async function change(target?:string,action?:string) {
    if (target && !window.confirm(action === 'nominate'
      ? (vi ? 'Chọn quản trị viên đầu tiên' : 'Select initial administrator')+' — '+target+'?'
      : (action === 'grant' ? (vi?'Cấp quyền quản trị Zammad':'Grant Zammad administration')
        : (vi?'Thu hồi quyền quản trị Zammad':'Revoke Zammad administration'))+' — '+target+'?')) return
    setBusy(true)
    setNotice('')
    setError('')
    try {
      const result = await workspaceApi<AccessState>('/support/access',target
        ? {method:'PUT',body:JSON.stringify({email:target,action})} : {})
      setData(result)
      if (target) setNotice(vi?'Đã lưu thay đổi.':'Changes saved.')
    } catch (reason) {setError(failure(reason,onExpired))}
    finally {setBusy(false)}
  }
  const setup = data?.mode === 'setup'
  const last = data?.accounts.filter(item => item.support_admin).length === 1
  return <Panel title={vi?'Quyền quản trị Zammad':'Zammad access'}
    action={<button className="button secondary" disabled={busy} onClick={() => void change()}><RefreshCw size={15}/>{vi?'Làm mới':'Refresh'}</button>}>
    <div className="panel-content form-stack">
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!data && !error && <p role="status">Loading…</p>}
      {data?.mode === 'restricted' && <p>{vi?'Bạn có quyền xử lý ticket. Liên hệ quản trị viên CSC để quản lý kết nối Zammad.':'You can handle tickets. Contact a CSC administrator for integration access.'}</p>}
      {setup && <p>{vi?'Mỗi tài khoản CSC Service cần chọn cùng một quản trị viên đầu tiên. Bạn có thể đổi lựa chọn trước khi tất cả đồng ý.':'Every CSC Service account must select the same initial administrator. You can change your selection until everyone agrees.'}</p>}
      {data?.mode === 'admin' && <>
        <p>{vi?'Quản trị viên có thể sửa kết nối, liên kết khách hàng và cấp quyền cho tài khoản Service khác. Phải giữ ít nhất một quản trị viên.':'Administrators can edit the connection, map customers and manage access for other Service accounts. Keep at least one administrator.'}</p>
        <a className="text-link" href="#/settings/zammad">{vi?'Cấu hình Zammad':'Configure Zammad'}</a>
      </>}
      {!!data?.accounts.length && <Table columns={['CSC Service',vi?'Quyền':'Access',vi?'Thao tác':'Actions']}>
        {data.accounts.map(account => <tr key={account.email}>
          <td>{account.email} {email === account.email && (vi?'(Bạn)':'(You)')}</td>
          <td><Badge>{account.support_admin?'Zammad Admin':'Service'}</Badge></td>
          <td><button className="button secondary" disabled={busy || (last && account.support_admin) || data.candidate === account.email}
            onClick={() => void change(account.email,setup?'nominate':account.support_admin?'revoke':'grant')}>
            {setup ? data.candidate === account.email ? (vi?'Đã chọn':'Selected') : (vi?'Chọn':'Select')
              : account.support_admin ? (vi?'Thu hồi':'Revoke') : (vi?'Cấp quyền':'Grant access')}
          </button></td>
        </tr>)}
      </Table>}
    </div>
  </Panel>
}
