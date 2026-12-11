export type Health = 'Healthy' | 'Warning' | 'Critical' | 'Stale' | 'Unknown'
export type TicketStatus = 'Open' | 'Pending' | 'Resolved'
export type Priority = 'P1' | 'P2' | 'P3'
export type Portal = 'operations' | 'customer'

export interface InventoryHost {
  id: string
  hostname: string
  name: string
  availability: 'Available' | 'Unavailable' | 'Unknown' | 'Disabled'
}

export interface InventorySnapshot {
  mode: 'demo' | 'file'
  source: string
  collectedAt: string
  hosts: InventoryHost[]
}

export interface Customer {
  inventory?: InventorySnapshot
  id: string
  name: string
  initials: string
  sector: string
  platform: string
  site: string
  health: Health
  plan: string
  assets: number
  nodes: number
  online: number
  vms: number
  cpu: number
  memory: number
  storage: number
  network: number
  updated: string
  color: string
}

export const sampleTime = '2026-12-11T03:45:00Z'
export const sampleLabel = '11 Dec 2026 · 10:45 ICT'

export const customers: Customer[] = [
  { id: 'northstar', name: 'Northstar Logistics', initials: 'NL', sector: 'Logistics & warehousing', platform: 'Proxmox VE / Ceph', site: 'Hanoi DC', health: 'Healthy', plan: 'Enterprise', assets: 42, nodes: 3, online: 3, vms: 24, cpu: 32, memory: 65, storage: 58, network: 21, updated: '10:45 ICT', color: 'blue' },
  { id: 'meridian', name: 'Meridian Financial', initials: 'MF', sector: 'Financial services', platform: 'Proxmox VE / Ceph', site: 'Primary DC', health: 'Warning', plan: 'Premium', assets: 36, nodes: 3, online: 3, vms: 22, cpu: 48, memory: 70, storage: 78, network: 25, updated: '10:43 ICT', color: 'violet' },
  { id: 'apex', name: 'Apex Manufacturing', initials: 'AM', sector: 'Industrial manufacturing', platform: 'Proxmox VE', site: 'Plant DC', health: 'Critical', plan: 'Enterprise', assets: 28, nodes: 3, online: 2, vms: 18, cpu: 67, memory: 74, storage: 61, network: 33, updated: '10:42 ICT', color: 'orange' },
  { id: 'evergreen', name: 'Evergreen Retail', initials: 'ER', sector: 'Retail & distribution', platform: 'Linux / Windows', site: 'Regional DC', health: 'Stale', plan: 'Standard', assets: 18, nodes: 2, online: 2, vms: 12, cpu: 23, memory: 37, storage: 42, network: 12, updated: '09:35 ICT', color: 'teal' },
]

export interface Alert {
  id: string
  customerId: string
  title: string
  resource: string
  health: Health
  time: string
  incidentId: string
  description: string
}

export const alerts: Alert[] = [
  { id: 'ALT-1041', customerId: 'apex', title: 'Proxmox node unreachable', resource: 'pve-apx-03', health: 'Critical', time: '10:42 ICT', incidentId: 'INC-302', description: 'The sample monitoring check stopped receiving responses from the node. Two of three nodes still respond.' },
  { id: 'ALT-1038', customerId: 'meridian', title: 'Ceph storage nearing capacity', resource: 'ceph-mrd-rbd', health: 'Warning', time: '10:32 ICT', incidentId: 'INC-299', description: 'The sample RBD pool reached 78% usage, above the configured 75% warning threshold.' },
  { id: 'ALT-1035', customerId: 'evergreen', title: 'Monitoring samples delayed', resource: 'proxy-evg-01', health: 'Stale', time: '10:20 ICT', incidentId: 'INC-296', description: 'The proxy has not delivered fresh samples. The last observed metrics remain visible with a stale status.' },
  { id: 'ALT-1032', customerId: 'northstar', title: 'Backup window review', resource: 'pbs-nl-01', health: 'Healthy', time: '10:10 ICT', incidentId: 'INC-291', description: 'The scheduled sample backup completed. The support request tracks a proposed schedule change.' },
]

export interface Note {
  id: string
  author: string
  body: string
  time: string
  visibility: 'Public' | 'Internal'
}

export interface Ticket {
  id: string
  customerId: string
  title: string
  status: TicketStatus
  priority: Priority
  owner: string
  incidentId?: string
  notes: Note[]
}

const seed: Ticket[] = [
  { id: 'CSC-1042', customerId: 'apex', title: 'Investigate unreachable Proxmox node', status: 'Open', priority: 'P1', owner: 'Platform team', incidentId: 'INC-302', notes: [
    { id: 'note-1', author: 'Service Desk', body: 'Monitoring reported that pve-apx-03 is unreachable. We are checking the node and its management link.', time: sampleTime, visibility: 'Public' },
    { id: 'note-2', author: 'Platform team', body: 'Lab note: confirm switch port and out-of-band console status before updating the customer.', time: sampleTime, visibility: 'Internal' },
  ] },
  { id: 'CSC-1041', customerId: 'meridian', title: 'Review Ceph pool capacity', status: 'Open', priority: 'P2', owner: 'Storage team', incidentId: 'INC-299', notes: [{ id: 'note-3', author: 'Service Desk', body: 'The Ceph pool is at 78% in the sample data. Please review workload growth and available capacity.', time: sampleTime, visibility: 'Public' }] },
  { id: 'CSC-1037', customerId: 'northstar', title: 'Review weekly backup window', status: 'Pending', priority: 'P3', owner: 'Service Desk', incidentId: 'INC-291', notes: [
    { id: 'note-4', author: 'Northstar operator', body: 'Can the weekly backup start after the Sunday inventory job finishes?', time: sampleTime, visibility: 'Public' },
    { id: 'note-5', author: 'Service Desk', body: 'Internal coordination: validate the proposed window with the backup team.', time: sampleTime, visibility: 'Internal' },
  ] },
  { id: 'CSC-1034', customerId: 'evergreen', title: 'Review Zabbix proxy connectivity', status: 'Open', priority: 'P2', owner: 'Monitoring team', incidentId: 'INC-296', notes: [{ id: 'note-6', author: 'Service Desk', body: 'The regional proxy is delayed. We are checking the connection.', time: sampleTime, visibility: 'Public' }] },
]

export const portalCustomerId = 'northstar'

export function nodeHostname(customer: Customer, index: number) {
  const prefixes: Record<string, string> = {
    northstar: 'pve-nl', meridian: 'pve-mrd', apex: 'pve-apx', evergreen: 'host-evg',
  }
  return prefixes[customer.id] + '-0' + (index + 1)
}

export function scopeTickets(tickets: Ticket[], portal: Portal): Ticket[] {
  if (portal === 'operations') return tickets
  return tickets
    .filter(ticket => ticket.customerId === portalCustomerId)
    .map(ticket => ({ ...ticket, notes: ticket.notes.filter(note => note.visibility === 'Public') }))
}

const storageKey = 'csc-beta-tickets-v1'

export function loadTickets(storage: Pick<Storage, 'getItem'>, directory = customers): Ticket[] {
  try {
    const raw = storage.getItem(storageKey)
    if (!raw) return structuredClone(seed)
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed) && parsed.length <= 250 && parsed.every(ticket => isTicket(ticket, directory))) return parsed
  } catch {
    // The default fixtures remain available when storage is blocked or malformed.
  }
  return structuredClone(seed)
}

function isTicket(value: unknown, directory: Customer[]): value is Ticket {
  if (!value || typeof value !== 'object') return false
  const ticket = value as Partial<Ticket>
  return typeof ticket.id === 'string' && typeof ticket.title === 'string'
    && typeof ticket.owner === 'string' && directory.some(customer => customer.id === ticket.customerId)
    && ['Open', 'Pending', 'Resolved'].some(status => status === ticket.status)
    && ['P1', 'P2', 'P3'].some(priority => priority === ticket.priority)
    && (ticket.incidentId === undefined || typeof ticket.incidentId === 'string')
    && Array.isArray(ticket.notes) && ticket.notes.every(note =>
      note && typeof note.id === 'string' && typeof note.author === 'string'
      && typeof note.body === 'string' && typeof note.time === 'string'
      && !Number.isNaN(Date.parse(note.time))
      && ['Public', 'Internal'].includes(note.visibility))
}

export function saveTickets(storage: Pick<Storage, 'setItem'>, tickets: Ticket[]) {
  try {
    storage.setItem(storageKey, JSON.stringify(tickets))
    return true
  } catch {
    return false
  }
}

export function createTicket(
  tickets: Ticket[],
  input: { title: string; description: string; customerId: string; priority: Priority; incidentId?: string },
  portal: Portal,
  now: string,
  directory = customers,
): Ticket | undefined {
  const title = input.title.trim()
  const body = input.description.trim()
  const customerId = portal === 'customer' ? portalCustomerId : input.customerId
  if (tickets.length >= 250 || !title || !body || title.length > 120 || body.length > 2000
    || !directory.some(customer => customer.id === customerId) || !['P1', 'P2', 'P3'].includes(input.priority)) return
  const incidentId = input.incidentId
  if (incidentId && (!alerts.some(alert => alert.incidentId === incidentId && alert.customerId === customerId)
    || tickets.some(ticket => ticket.incidentId === incidentId))) return
  const id = 'CSC-' + (Math.max(1042, ...tickets.map(ticket => Number(ticket.id.split('-')[1]) || 0)) + 1)
  return {
    id, customerId, title, status: 'Open', priority: input.priority, owner: 'Service Desk', ...(incidentId ? { incidentId } : {}),
    notes: [{ id: id + '-1', author: portal === 'customer' ? 'Northstar operator' : 'Service Desk', body, time: now, visibility: 'Public' }],
  }
}

export function addReply(ticket: Ticket, body: string, visibility: Note['visibility'], portal: Portal, now: string): Ticket {
  const message = body.trim()
  if (!message || message.length > 2000 || (portal === 'customer' && ticket.customerId !== portalCustomerId)) return ticket
  return { ...ticket, notes: [...ticket.notes, {
    id: ticket.id + '-' + (ticket.notes.length + 1),
    author: portal === 'customer' ? 'Northstar operator' : 'CSC Engineer',
    body: message,
    time: now,
    visibility: portal === 'customer' ? 'Public' : visibility,
  }] }
}

export function formatTime(iso: string) {
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok',
  }).format(new Date(iso)) + ' ICT'
}

export const trend = {
  '24 hours': { labels: ['04:45', '05:45', '06:45', '07:45', '08:45', '09:45', '10:45'], healthy: [92, 94, 93, 96, 92, 94, 91], affected: [8, 6, 7, 4, 8, 6, 9] },
  '7 days': { labels: ['5 Dec', '6 Dec', '7 Dec', '8 Dec', '9 Dec', '10 Dec', '11 Dec'], healthy: [89, 96, 92, 97, 93, 97, 91], affected: [11, 4, 8, 3, 7, 3, 9] },
  '30 days': { labels: ['12 Nov', '17 Nov', '22 Nov', '27 Nov', '2 Dec', '7 Dec', '11 Dec'], healthy: [83, 89, 88, 93, 91, 92, 91], affected: [17, 11, 12, 7, 9, 8, 9] },
}

export function simulateAssistant(question: string, customer: Customer, tickets: Ticket[]) {
  const scoped = tickets.filter(ticket => ticket.customerId === customer.id && ticket.status !== 'Resolved')
  const alert = alerts.find(item => item.customerId === customer.id)
  if (/ticket|request/i.test(question)) {
    return { body: scoped.length
      ? customer.name + ' has ' + scoped.length + ' active demo ticket(s). ' + scoped.map(ticket => ticket.id + ' · ' + ticket.title).join('; ')
      : customer.name + ' has no active demo tickets.', source: 'Demo ticket queue', link: 'support' }
  }
  return { body: customer.name + ' is ' + customer.health.toLowerCase() + ' in the sample snapshot. ' +
    (alert ? alert.description + ' Review the linked monitoring event for context.' : 'No matching event exists in the sample snapshot.'),
  source: 'Demo monitoring snapshot', link: alert ? 'monitoring/' + alert.id : 'monitoring' }
}
