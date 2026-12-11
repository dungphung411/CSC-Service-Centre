import { ArrowUpRight, Headset, Plus, Send } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { addReply, createTicket, formatTime, type Customer, type Note, type Portal, type Priority, type Ticket, type TicketStatus } from './demo.ts'
import { Back, Badge, Empty, Heading, Panel } from './ui.tsx'
import { href } from './navigation.ts'

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog ref={ref} className="modal" aria-label={title} onCancel={event => { event.preventDefault(); close() }}>
    <header><h2>{title}</h2><button type="button" className="button secondary" aria-label="Close dialog" onClick={close}>Close</button></header>{children}
  </dialog>
}

export function Support({ customers, visibleTickets, tickets, portal, selected, save }: {
  customers: Customer[]; visibleTickets: Ticket[]; tickets: Ticket[]; portal: Portal; selected?: string;
  save: (tickets: Ticket[], message: string) => void
}) {
  const [status, setStatus] = useState('All statuses')
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const visible = visibleTickets.filter(ticket => (status === 'All statuses' || ticket.status === status)
    && (ticket.title + ' ' + ticket.id).toLowerCase().includes(query.toLowerCase().trim()))
  const ticket = selected ? visibleTickets.find(item => item.id === selected) : visible[0]

  function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const created = createTicket(tickets, {
      title: String(data.get('title')), description: String(data.get('description')),
      customerId: String(data.get('customer')), priority: data.get('priority') as Priority,
    }, portal, new Date().toISOString(), customers)
    if (!created) return
    save([created, ...tickets], 'Ticket ' + created.id + ' created')
    setCreating(false)
    setStatus('All statuses')
    setQuery('')
    location.hash = href('support/' + created.id)
  }

  return <>
    <Heading title="Support Ticket Center" subtitle="Track requests, conversations and incident follow-up."
      action={<button className="button primary" onClick={() => setCreating(true)}><Plus size={17} />New ticket</button>} />
    <div className="split-layout">
      <Panel title="Ticket queue" description={visible.length + ' matching requests'}>
        <div className="filters"><label>Search tickets<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Ticket ID or subject" /></label>
          <label>Status<select value={status} onChange={event => setStatus(event.target.value)}>{['All statuses', 'Open', 'Pending', 'Resolved'].map(option => <option key={option}>{option}</option>)}</select></label></div>
        {visible.length ? <div className="ticket-list">{visible.map(item => <a key={item.id} href={href('support/' + item.id)} className={ticket?.id === item.id ? 'active' : ''}>
          <span><small>{item.id} · {customers.find(customer => customer.id === item.customerId)?.name}</small><strong>{item.title}</strong></span><Badge>{item.priority}</Badge></a>)}</div>
          : <Empty message="No tickets match the current filters." />}
      </Panel>
      {ticket ? <TicketDetail key={ticket.id} ticket={ticket} portal={portal}
        update={nextStatus => {
          if (portal !== 'operations') return
          save(tickets.map(item => item.id === ticket.id ? { ...item, status: nextStatus } : item), 'Ticket updated')
        }}
        reply={(body, visibility) => {
          const original = tickets.find(item => item.id === ticket.id)
          if (!original) return
          const updated = addReply(original, body, visibility, portal, new Date().toISOString())
          if (updated !== original) save(tickets.map(item => item.id === ticket.id ? updated : item), 'Reply saved')
        }} />
        : <Panel title={selected ? 'Ticket unavailable' : 'Conversation'}><Empty message={selected ? 'This ticket is unavailable in the current workspace.' : 'Select or create a ticket to open its conversation.'} />{selected && <div className="panel-content"><Back to="support">Ticket queue</Back></div>}</Panel>}
    </div>
    {creating && <Modal title="New demo ticket" close={() => setCreating(false)}>
      <form className="form-stack" onSubmit={onCreate}>
        <label>Customer<select name="customer" required>{customers.map(customer => <option value={customer.id} key={customer.id}>{customer.name}</option>)}</select></label>
        <label>Subject<input name="title" autoFocus required maxLength={120} pattern=".*\S.*" /></label>
        <label>Priority<select name="priority" defaultValue="P3"><option value="P3">P3 · Normal</option><option value="P2">P2 · High</option><option value="P1">P1 · Critical</option></select></label>
        <label>Description<textarea name="description" required maxLength={2000} onChange={event => event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? '' : 'Enter a description.')} /></label>
        <button className="button primary" type="submit" disabled={tickets.length >= 250}><Plus size={16} />Create ticket</button>
        {tickets.length >= 250 && <p className="notice">This browser has reached the 250-ticket demo limit.</p>}
      </form>
    </Modal>}
  </>
}

function TicketDetail({ ticket, portal, update, reply }: {
  ticket: Ticket; portal: Portal; update: (status: TicketStatus) => void;
  reply: (body: string, visibility: Note['visibility']) => void
}) {
  const [body, setBody] = useState('')
  const [visibility, setVisibility] = useState<Note['visibility']>('Public')
  const engineer = portal === 'operations'
  return <Panel title={ticket.title} description={ticket.id + ' · Assigned to ' + ticket.owner} action={<Badge>{ticket.status}</Badge>}>
    <div className="panel-content ticket-detail">
      <div className="actions">
        {engineer && <label>Ticket status<select aria-label="Ticket status" value={ticket.status} onChange={event => update(event.target.value as TicketStatus)}>
          <option>Open</option><option>Pending</option><option>Resolved</option></select></label>}
        {engineer && ticket.incidentId && <a className="button secondary" href={href('incidents/' + ticket.incidentId)}>Linked incident <ArrowUpRight size={15} /></a>}
      </div>
      <div className="conversation">{ticket.notes.map(note => <article key={note.id} className={note.visibility === 'Internal' ? 'internal' : ''}>
        <span className="icon-tile blue"><Headset size={17} /></span><div><header><strong>{note.author}</strong><Badge>{note.visibility}</Badge></header>
          <small>{formatTime(note.time)}</small><p>{note.body}</p></div></article>)}</div>
      <form className="form-stack" onSubmit={event => { event.preventDefault(); if (body.trim()) { reply(body, visibility); setBody('') } }}>
        {engineer && <label>Visibility<select value={visibility} onChange={event => setVisibility(event.target.value as Note['visibility'])}><option value="Public">Public reply</option><option value="Internal">Internal note</option></select></label>}
        <label>{visibility === 'Internal' ? 'Enter internal note' : 'Reply to ticket'}<textarea value={body} onChange={event => setBody(event.target.value)} maxLength={2000} required /></label>
        <button className="button primary" type="submit" disabled={!body.trim()}><Send size={16} />{visibility === 'Internal' ? 'Save note' : 'Save reply'}</button>
      </form>
    </div>
  </Panel>
}
