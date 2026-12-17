import { Bell } from 'lucide-react'
import { useEffect, useState } from 'react'
import { href } from '../../navigation.ts'
import { workspaceApi } from '../../workspace-api.ts'
import { type Ticket, type Session } from './types.ts'
import { failure } from './shared.tsx'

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
