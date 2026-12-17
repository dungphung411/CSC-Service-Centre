import { Automation, UserDirectory } from '../../workspace-operations.tsx'
import { SyncSettings } from '../../support-sync.tsx'
import { WorkspaceMonitoring } from '../../workspace-monitoring.tsx'
import { type WorkspaceUser } from '../../workspace-api.ts'
import { Layers, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge, Empty, Heading, Panel, Table } from '../../ui.tsx'
import { href } from '../../navigation.ts'
import { choices, defaults, translate, type usePreferences } from '../../preferences.ts'
import { WorkspaceError, workspaceApi } from '../../workspace-api.ts'
import { type LineStyle, type Option, type Catalog, type Config, type Session } from './types.ts'
import { failure } from './shared.tsx'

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

const initial: Config = { styles:{}, name: "Zammad", enabled: true, revision: 0, url: '', products: [], mappings: {}, notifications: false, acknowledgement: '' }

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
