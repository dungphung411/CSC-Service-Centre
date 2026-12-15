import { useLabel } from './preferences.ts'
import { ArrowLeft, ArrowUpRight, CircleAlert, Clock3, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { sampleLabel, type Customer } from './demo.ts'
import { href } from './navigation.ts'

export function Badge({ children }: { children: string }) {
  const tones: Record<string, string> = {
    Running: 'green', 'Not running': 'amber', Healthy: 'green', Available: 'green', Unavailable: 'red', Resolved: 'green', Ready: 'green', Warning: 'amber', Pending: 'amber',
    Critical: 'red', P1: 'red', P2: 'amber', P3: 'blue', Open: 'blue', Stale: 'slate',
    Public: 'blue', Internal: 'violet', Acknowledged: 'blue', New: 'red',
  }
  return <span className={'badge ' + (tones[children] ?? 'slate')}><i />{children}</span>
}

export function Avatar({ customer }: { customer: Customer }) {
  return <span className={'company-avatar ' + customer.color}>{customer.initials}</span>
}

export function Heading({ title, subtitle, action }: { title: string; subtitle: string; action?: ReactNode }) {
  const t = useLabel()
  return <header className="page-heading"><div><h1>{t(title)}</h1><p>{subtitle}</p></div>{action}</header>
}

export function Panel({ title, description, action, children, className = '' }: {
  title: string; description?: string; action?: ReactNode; children: ReactNode; className?: string
}) {
  const label = useLabel()
  return <section className={'panel ' + className}>
    <header className="panel-head"><div><h2>{label(title)}</h2>{description && <p>{description}</p>}</div>{action}</header>
    {children}
  </section>
}

export function Kpi({ label, value, detail, icon: Icon, color, to }: {
  label: string; value: number | string; detail: string; icon: LucideIcon; color: string; to?: string
}) {
  const contents = <><div className="kpi-top"><span className={'icon-tile ' + color}><Icon size={18} /></span>{to && <ArrowUpRight size={17} className="kpi-arrow" />}</div>
    <p>{label}</p><strong>{value}</strong><small>{detail}</small></>
  return to ? <a className={'kpi ' + color} href={href(to)}>{contents}</a>
    : <article className={'kpi ' + color}>{contents}</article>
}

export function Table({ columns, children }: { columns: string[]; children: ReactNode }) {
  return <div className="table-wrap"><table><thead><tr>{columns.map(column => <th scope="col" key={column}>{column}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
}

export function Empty({ message }: { message: string }) {
  return <p className="empty"><CircleAlert size={18} />{message}</p>
}

export function Back({ to, children }: { to: string; children: ReactNode }) {
  return <a className="back" href={href(to)}><ArrowLeft size={16} />{children}</a>
}

export function SampleTime() {
  return <span className="sample-time"><Clock3 size={14} />{sampleLabel}</span>
}
