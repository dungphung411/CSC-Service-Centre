import { useLabel } from './preferences.ts'
import { ShieldCheck } from 'lucide-react'
import { href, navigation } from './navigation.ts'

export function Sidebar({ page, pages, portal, home, demo = false, collapsed = false, maintenance = [], close }: {
  page: string; pages: string[]; portal: string; home: string; demo?: boolean; collapsed?: boolean
  maintenance?: string[]; close: () => void
}) {
  const t = useLabel()
  return <aside className="sidebar">
    <a className="brand" href={href(home)} onClick={close}><span className="brand-mark"><ShieldCheck size={22} /></span>
      <span><strong>CSC Service Center</strong><small>{portal}</small></span></a>
    <nav aria-label="Primary navigation">{navigation.map(group => {
      const items = group.items.filter(item => pages.includes(item.id))
      if (!items.length) return null
      return <div className="nav-group" key={t(group.title)}><p>{group.title}</p>{items.map(({ id, label, icon: Icon }) => {
        const unavailable = maintenance.includes(id)
        const title = t(label) + (unavailable ? ' · ' + t('Maintenance') : '')
        return <a className={page === id ? 'selected' : ''} aria-current={page === id ? 'page' : undefined}
          aria-label={title} title={collapsed || unavailable ? title : undefined} href={href(id)} key={id} onClick={close}>
          <Icon size={18} /><span>{t(label)}</span>{unavailable ? <i className="maintenance-dot" /> : page === id && <i />}
        </a>
      })}</div>
    })}</nav>
    <div className="sidebar-footer"><span className="demo-status"><i />{demo ? 'Demo workspace' : 'Beta workspace'}</span><small>Beta v0.1</small></div>
  </aside>
}
