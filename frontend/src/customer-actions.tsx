import { Database, Import, Plus } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createCustomer, demoInventory, importInventory, parseZabbixExport, providers } from './customer-onboarding.ts'
import type { Customer, InventorySnapshot } from './demo.ts'
import { Modal } from './support.tsx'
import { Badge, Table } from './ui.tsx'

export function CustomerActions({ customers, selected, save, openCustomer }: {
  customers: Customer[]; selected?: string
  save: (customers: Customer[], message: string) => void; openCustomer: (id: string) => void
}) {
  const [dialog, setDialog] = useState<'create' | 'import'>()
  const localProfiles = customers.filter(customer => customer.id.startsWith('local-'))
  return <>
    <div className="actions">
      <button className="button secondary" onClick={() => setDialog('import')}><Import size={17} />Import</button>
      <button className="button primary" onClick={() => setDialog('create')}><Plus size={17} />Create Customer</button>
    </div>
    {dialog === 'create' && <CreateForm customers={customers} close={() => setDialog(undefined)} onCreate={customer => {
      save([...customers, customer], 'Customer created')
      setDialog(undefined)
      openCustomer(customer.id)
    }} />}
    {dialog === 'import' && <ImportForm profiles={localProfiles} selected={selected} close={() => setDialog(undefined)}
      startCreate={() => setDialog('create')} onImport={(id, snapshot) => {
        const updated = importInventory(customers, id, snapshot)
        if (updated === customers) return
        save(updated, 'Imported ' + snapshot.hosts.length + ' Zabbix hosts')
        setDialog(undefined)
        openCustomer(id)
      }} />}
  </>
}

function CreateForm({ customers, close, onCreate }: {
  customers: Customer[]; close: () => void; onCreate: (customer: Customer) => void
}) {
  const [error, setError] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const customer = createCustomer(customers, {
      name: String(data.get('name')), site: String(data.get('site')),
      platform: String(data.get('platform')), plan: String(data.get('plan')),
    }, 'local-' + crypto.randomUUID())
    if (customer) onCreate(customer)
    else setError('Enter valid values and use a unique customer name. The workspace supports up to 100 local profiles.')
  }
  return <Modal title="Create Customer" close={close}>
    <form className="form-stack" onSubmit={submit}>
      <label>Customer name<input name="name" required maxLength={100} autoFocus /></label>
      <label>Site<input name="site" required maxLength={100} placeholder="Primary DC" /></label>
      <label>Platform<select name="platform"><option>Proxmox VE</option><option>VMware vSphere</option><option>Windows / Linux</option><option>Other</option></select></label>
      <label>Service tier<select name="plan"><option>Standard</option><option>Premium</option><option>Enterprise</option></select></label>
      {error && <p role="alert">{error}</p>}
      <button className="button primary" type="submit">Save customer</button>
    </form>
  </Modal>
}

function ImportForm({ profiles, selected, close, startCreate, onImport }: {
  profiles: Customer[]; selected?: string; close: () => void; startCreate: () => void
  onImport: (id: string, snapshot: InventorySnapshot) => void
}) {
  const [customerId, setCustomerId] = useState(profiles.find(customer => customer.id === selected)?.id ?? profiles[0]?.id ?? '')
  const [provider, setProvider] = useState<(typeof providers)[number]['id']>('zabbix')
  const [mode, setMode] = useState<'demo' | 'file'>('demo')
  const [preview, setPreview] = useState<InventorySnapshot>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const active = useRef(true)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  const [file, setFile] = useState<File>()
  const source = providers.find(item => item.id === provider) ?? providers[0]

  async function loadPreview() {
    setError('')
    setPreview(undefined)
    if (!source.enabled || !customerId) return
    if (mode === 'demo') { setPreview(demoInventory); return }
    if (!file || file.size > 1_000_000) {
      setError('Choose a Zabbix JSON file under 1 MB.')
      return
    }
    setLoading(true)
    try {
      const result = parseZabbixExport(await file.text(), new Date().toISOString())
      if (!active.current) return
      if (!result) { setError('Expected a Zabbix host.get result with 1–100 unique hosts.'); return }
      setPreview(result)
    } catch {
      if (active.current) setError('Could not read the selected JSON file.')
    } finally {
      if (active.current) setLoading(false)
    }
  }

  return <Modal title="Import infrastructure" close={close}>
    <div className="form-stack">
      {!profiles.length && <div className="actions"><p>Create a local customer profile to receive the imported inventory.</p><button className="button secondary" onClick={startCreate}>Create Customer</button></div>}
      {!!profiles.length && <label>Customer and site<select value={customerId} disabled={loading} onChange={event => {
        setCustomerId(event.target.value); setPreview(undefined); setError('')
      }}>{profiles.map(item => <option key={item.id} value={item.id}>{item.name} · {item.site}</option>)}</select></label>}
      <label>Import source<select value={provider} disabled={loading} onChange={event => {
        const next = providers.find(item => item.id === event.target.value)
        if (next) { setProvider(next.id); setPreview(undefined); setError('') }
      }}>{providers.map(item => <option key={item.id} value={item.id}>{item.label}{item.enabled ? '' : ' — planned'}</option>)}</select></label>
      <p className="muted">{source.description} {!source.enabled && 'This connector is planned for a future release.'}</p>
      {source.enabled && <label>Zabbix connection<select value={mode} disabled={loading} onChange={event => {
        setMode(event.target.value === 'file' ? 'file' : 'demo'); setPreview(undefined); setError('')
      }}><option value="demo">Demo inventory</option><option value="file">Zabbix host.get JSON file</option></select></label>}
      {source.enabled && mode === 'file' && <label>Zabbix JSON file<input type="file" accept=".json,application/json"
        disabled={loading} onChange={event => { setFile(event.target.files?.[0]); setPreview(undefined); setError('') }} />
        <small>Use sanitized or fictional hosts for this Beta workspace.</small></label>}
      <button className="button secondary" disabled={!source.enabled || !customerId || loading} onClick={() => void loadPreview()}><Database size={16} />{loading ? 'Loading preview…' : 'Preview hosts'}</button>
      {error && <p role="alert">{error}</p>}
      {preview && <>
        <p>{preview.source} · {preview.hosts.length} hosts. Confirm to replace the previous inventory snapshot for this profile.</p>
        <Table columns={['Hostname', 'Agent availability']}>{preview.hosts.map(host => <tr key={host.id}><td>{host.hostname}</td><td><Badge>{host.availability}</Badge></td></tr>)}</Table>
        <button className="button primary" onClick={() => onImport(customerId, preview)}>Import {preview.hosts.length} hosts</button>
      </>}
    </div>
  </Modal>
}
