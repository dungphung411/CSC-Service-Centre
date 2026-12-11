import { customers as fixtures, formatTime, type Customer, type InventorySnapshot } from './demo.ts'

export const providers = [
  { id: 'zabbix', label: 'Zabbix', description: 'Host inventory and agent availability.', enabled: true },
  { id: 'proxmox', label: 'Proxmox VE API', description: 'Cluster, node and VM inventory.', enabled: false },
  { id: 'vcenter', label: 'VMware vCenter', description: 'Datacenter, cluster and VM inventory.', enabled: false },
  { id: 'prometheus', label: 'Prometheus', description: 'Time series and scrape target status.', enabled: false },
  { id: 'custom', label: 'Custom REST API', description: 'Asset data mapped from another system.', enabled: false },
] as const

export const demoInventory: InventorySnapshot = {
  mode: 'demo', source: 'Zabbix demo', collectedAt: '2026-12-11T03:45:00Z',
  hosts: [
    { id: '11001', hostname: 'pve-demo-01', name: 'Proxmox demo node 01', availability: 'Available' },
    { id: '11002', hostname: 'pve-demo-02', name: 'Proxmox demo node 02', availability: 'Available' },
    { id: '11003', hostname: 'pve-demo-03', name: 'Proxmox demo node 03', availability: 'Unavailable' },
  ],
}

type Profile = Pick<Customer, 'name' | 'site' | 'platform' | 'plan'> & { id: string; inventory?: InventorySnapshot }
const storageKey = 'csc-beta-customer-onboarding-v1'

export function readInventory(value: unknown): InventorySnapshot | undefined {
  if (!value || typeof value !== 'object') return
  const snapshot = value as Partial<InventorySnapshot>
  if (!['demo', 'file'].some(mode => mode === snapshot.mode) || typeof snapshot.source !== 'string'
      || typeof snapshot.collectedAt !== 'string' || !Number.isFinite(Date.parse(snapshot.collectedAt))
      || !Array.isArray(snapshot.hosts) || !snapshot.hosts.length || snapshot.hosts.length > 100) return
  const ids = new Set<string>()
  for (const host of snapshot.hosts) {
    if (!host || typeof host.id !== 'string' || !host.id.trim() || ids.has(host.id)
        || typeof host.hostname !== 'string' || !host.hostname.trim() || typeof host.name !== 'string'
        || !['Available', 'Unavailable', 'Unknown', 'Disabled'].includes(host.availability)) return
    ids.add(host.id)
  }
  return snapshot as InventorySnapshot
}

export function parseZabbixExport(text: string, now: string): InventorySnapshot | undefined {
  let data: unknown
  try { data = JSON.parse(text) } catch { return }
  if (!data || typeof data !== 'object' || !('result' in data) || !Array.isArray(data.result)
      || !data.result.length || data.result.length > 100) return

  const hosts = []
  for (const record of data.result) {
    if (!record || typeof record.hostid !== 'string' || !/^\d+$/.test(record.hostid) || record.hostid.length > 20
        || typeof record.host !== 'string' || !record.host.trim() || record.host.length > 128
        || (record.name !== undefined && (typeof record.name !== 'string' || record.name.length > 128))) return
    const agent: unknown = Array.isArray(record.interfaces)
      ? record.interfaces.find((item: unknown) => item && typeof item === 'object'
          && 'type' in item && String(item.type) === '1' && 'main' in item && String(item.main) === '1')
      : undefined
    const availability = agent && typeof agent === 'object' && 'available' in agent ? String(agent.available) : ''
    hosts.push({
      id: record.hostid, hostname: record.host.trim(), name: record.name?.trim() || record.host.trim(),
      availability: String(record.status) === '1' ? 'Disabled' : availability === '1' ? 'Available'
        : availability === '2' ? 'Unavailable' : 'Unknown',
    })
  }
  return readInventory({ mode: 'file', source: 'Zabbix JSON import', collectedAt: now, hosts })
}

function profileToCustomer(profile: Profile): Customer {
  const initials = profile.name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()
  return {
    ...profile, initials, health: 'Unknown', sector: 'Local profile',
    assets: profile.inventory?.hosts.length ?? 0, nodes: 0, online: 0, vms: 0,
    cpu: 0, memory: 0, storage: 0, network: 0, color: 'blue',
    updated: profile.inventory ? formatTime(profile.inventory.collectedAt) : 'No data',
  }
}

export function loadCustomers(storage: Pick<Storage, 'getItem'>): Customer[] {
  try {
    const saved: unknown = JSON.parse(storage.getItem(storageKey) ?? '[]')
    if (!Array.isArray(saved)) return fixtures
    const profiles = new Map<string, Customer>()
    for (const value of saved.slice(0, 100)) {
      if (!value || typeof value !== 'object') continue
      const { id, name, site, platform, plan, inventory } = value as Partial<Profile>
      if (typeof id !== 'string' || !id.startsWith('local-') || typeof name !== 'string' || !name.trim()
          || typeof site !== 'string' || !site.trim() || typeof platform !== 'string' || typeof plan !== 'string') continue
      profiles.set(id, profileToCustomer({ id, name, site, platform, plan, inventory: readInventory(inventory) }))
    }
    return [...fixtures, ...profiles.values()]
  } catch {
    return fixtures
  }
}

export function saveCustomers(storage: Pick<Storage, 'setItem'>, customers: Customer[]) {
  try {
    const profiles = customers.filter(customer => customer.id.startsWith('local-'))
      .map(({ id, name, site, platform, plan, inventory }) => ({ id, name, site, platform, plan, inventory }))
    storage.setItem(storageKey, JSON.stringify(profiles))
    return true
  } catch {
    return false
  }
}

export function createCustomer(customers: Customer[], input: Omit<Profile, 'id' | 'inventory'>, id: string) {
  const profile = { name: input.name.trim(), site: input.site.trim(), platform: input.platform.trim(), plan: input.plan.trim() }
  if (!Object.values(profile).every(value => value && value.length <= 100)
      || customers.filter(customer => customer.id.startsWith('local-')).length >= 100
      || customers.some(customer => customer.id === id || customer.name.toLowerCase() === profile.name.toLowerCase())) return
  return profileToCustomer({ ...profile, id })
}

export function importInventory(customers: Customer[], id: string, inventory: InventorySnapshot): Customer[] {
  const validated = readInventory(inventory)
  if (!id.startsWith('local-') || !validated || !customers.some(customer => customer.id === id)) return customers
  return customers.map(customer => customer.id === id ? profileToCustomer({ ...customer, inventory: validated }) : customer)
}
