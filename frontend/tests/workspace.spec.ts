import { expect, test } from '@playwright/test'

const host = { id: '20', hostname: 'pve-pilot-01', name: 'Pilot node', status: 'Available' }

test('service creates the first customer without a monitoring connection', async ({ page }) => {
  const customers: { name: string; slug: string }[] = []
  await page.route('**/workspace/session', route => route.fulfill({ json: { role: 'service', email: 'service@example.test', tenant: null } }))
  await page.route('**/workspace/support/notifications', route => route.fulfill({ json: [] }))
  await page.route('**/workspace/tenants', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: customers })
    const customer = route.request().postDataJSON()
    expect(customer).toEqual({ name: 'Điện Việt', slug: 'dien-viet', logo: null })
    if (customers.length) return route.fulfill({ status: 409, json: { detail: 'Customer ID already exists.' } })
    customers.push(customer)
    return route.fulfill({ status: 201, json: customer })
  })
  await page.goto('/#/customers')
  await expect(page.getByText('No customers yet.')).toBeVisible()
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.getByRole('link', { name: 'Add Customer' }).click()
    await page.getByLabel('Customer name').fill('Điện Việt')
    await page.getByRole('button', { name: 'Save customer' }).click()
    if (!attempt) {
      await expect(page.getByText(/Điện Việt added/)).toBeVisible()
      await page.reload()
      await expect(page.getByRole('link', { name: /Điện Việt/ })).toBeVisible()
    }
  }
  await expect(page.getByRole('alert')).toContainText('already exists')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('link', { name: 'Open monitoring' }).click()
  await expect(page.getByRole('combobox')).toHaveValue('dien-viet')
})
const item = { id: '30', name: 'CPU utilization', key: 'system.cpu.util', units: '%', lastClock: 1796960400, lastValue: '25' }

test('service signs in, tests and saves a connection, and opens live metric history', async ({ page }) => {
  const histories: string[] = []
  let saved = false
  const source = { tenant: 'pilot', endpoint: 'http://10.0.0.5/zabbix/api_jsonrpc.php', token: 'test-only', allowHttp: true }
  await page.route('**/api/v1/workspace/**', async route => {
    const path = new URL(route.request().url()).pathname.slice('/api/v1/workspace'.length)
    if (path === '/session') return route.fulfill({ status: 401 })
    if (path === '/support/notifications') return route.fulfill({ json: [] })
    if (path === '/login') {
      expect(route.request().postDataJSON().portal).toBe('service')
      return route.fulfill({ json: { email: 'service@example.test', role: 'service', tenant: null } })
    }
    if (path === '/tenants') return route.fulfill({
      json: [{ slug: 'pilot', name: 'Pilot ACME', endpoint: saved ? source.endpoint : null, groupId: saved ? '17' : null }],
    })
    if (path === '/connections/groups') {
      expect(route.request().postDataJSON()).toEqual(source)
      return route.fulfill({ json: [{ id: '17', name: 'Test cluster' }, { id: '18', name: 'Other' }] })
    }
    if (path === '/connections/test' || path === '/connections') {
      expect(route.request().postDataJSON()).toEqual({ ...source, groupId: '17' })
      if (path === '/connections') saved = true
      return route.fulfill({ json: { version: '7.4.0', hosts: [host] } })
    }
    if (path === '/monitoring/pilot/clusters') return route.fulfill({ json: ['20'] })
    if (path === '/monitoring/pilot/hosts') return route.fulfill({ json: [host] })
    if (path.endsWith('/items')) {
      const values = [
        ['proxmox_ve.cluster.cpu.utilization', '25', '%'],
        ['proxmox_ve.cluster.vms.running', '10', ''],
        ['proxmox_ve.cluster.vms.stopped', '17', ''],
        ['proxmox_ve.cluster.lxc.running', '2', ''],
        ['net.if.in[vmbr0]', '12000000', 'bps'],
        ['proxmox_ve.node.cpu[node/pve01]', '32', '%'],
      ]
      const items = values.map(([key, lastValue, units], index) => ({
        ...item, id: String(30 + index), key, lastValue, units,
      }))
      return route.fulfill({ json: { items, limited: false, vms: [
        { ...item, key: 'proxmox_ve.node.qemu.status[node/pve01,102]', name: 'QEMU [DB01]: Status', lastValue: '2' },
      ] } })
    }
    if (path.endsWith('/history')) {
      const id = path.split('/').at(-2)!
      histories.push(id)
      return route.fulfill({
        json: { item: { ...item, id }, limited: false, points: [{ clock: item.lastClock, value: 25 }] },
      })
    }
    await route.fulfill({ status: 404 })
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'CSC Service Login' })).toBeVisible()
  await page.getByLabel('Email address').fill('service@example.test')
  await page.getByLabel('Password').fill('example-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  const sidebar = page.getByRole('navigation', { name: 'Primary navigation' })
  await expect(sidebar.getByRole('link')).toHaveCount(12)
  await expect(page.getByRole('heading', { name: 'Operations Overview' })).toBeVisible()
  await sidebar.getByRole('link', { name: 'Topology · Maintenance' }).click()
  await expect(page.getByRole('heading', { name: 'Maintenance' })).toBeVisible()
  await sidebar.getByRole('link', { name: 'Customers' }).click()
  await expect(page.getByRole('link', { name: /Pilot ACME/ })).toBeVisible()
  await page.getByRole('link', { name: 'Open monitoring' }).click()
  await expect(page).toHaveURL(/#\/monitoring\/pilot$/)
  await expect(page.getByLabel('Zabbix API URL')).toHaveCount(0)
  await page.getByText('Configure Zabbix').click()
  await page.getByLabel('Zabbix API URL').fill(source.endpoint)
  await page.getByLabel('API Token').fill(source.token)
  const load = page.getByRole('button', { name: 'Load Host Groups' })
  await expect(load).toBeDisabled()
  await page.getByRole('checkbox').check()
  await load.click()
  await page.getByRole('combobox', { name: 'Host group' }).selectOption('17')
  await page.getByRole('button', { name: 'Test Connection' }).click()
  await expect(page.getByText('Zabbix 7.4.0 · 1 visible host')).toBeVisible()
  await page.getByRole('button', { name: 'Save Connection' }).click()
  await expect(page.getByLabel('API Token')).toHaveValue('')
  await page.getByText('Open monitoring').click()
  await expect(page.getByRole('heading', { name: 'Hosts', exact: true })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'DB01' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Running', exact: true })).toBeVisible()
  await expect(page.locator('.trend-grid article').first()).toBeVisible()
  await expect(page.locator('.meter-ring')).toHaveCount(4)
  await expect(page.locator('.scope-strip')).toContainText('Clusters1')
  await expect(page.getByRole('heading', { name: '27', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '12 Mbps' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'node/pve01' })).toHaveCount(2)
  await expect(page.getByRole('img', { name: 'CPU utilization history chart' })).toBeVisible()
  expect(histories.filter(id => id === '30')).toHaveLength(1)
})

test('customer portal reads only the tenant from its session', async ({ page }) => {
  const paths: string[] = []
  await page.route('**/api/v1/workspace/**', async route => {
    const path = new URL(route.request().url()).pathname.slice('/api/v1/workspace'.length)
    paths.push(path)
    if (path === '/session') return route.fulfill({ status: 401 })
    if (path === '/login') {
      expect(route.request().postDataJSON().portal).toBe('customer')
      return route.fulfill({ json: { email: 'customer@example.test', role: 'customer', tenant: 'acme' } })
    }
    if (path === '/monitoring/acme/hosts') return route.fulfill({ json: [host] })
    if (path.endsWith('/items')) return route.fulfill({ json: { items: [], limited: false } })
    await route.fulfill({ status: 404 })
  })
  await page.goto('/#/login/customer')
  await expect(page.getByRole('heading', { name: 'Customer Login' })).toBeVisible()
  await page.getByLabel('Email address').fill('customer@example.test')
  await page.getByLabel('Password').fill('example-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('cell', { name: 'pve-pilot-01' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Customers' })).toHaveCount(0)
  await page.evaluate(() => { location.hash = '#/monitoring/other-customer' })
  await expect(page.getByRole('cell', { name: 'pve-pilot-01' })).toBeVisible()
  await expect(page.getByLabel('Zabbix API URL')).toHaveCount(0)
  expect(paths).toContain('/monitoring/acme/hosts')
  expect(paths).not.toContain('/tenants')
})

test('CSC links a Zammad organization and customer opens a ticket without a tenant field', async ({ page }) => {
  let customer = false
  let saved: object = { revision: 0 }
  const groups = [{ id: 1, name: 'Proxmox' }]
  const priorities = [{ id: 3, name: 'Critical' }]
  const ticket = { id: 9, number: '109', title: 'Storage alert', priority: 'Critical', group: 'Proxmox', state: 'new' }
  await page.route('**/api/v1/workspace/**', async route => {
    const request = route.request()
    const path = new URL(request.url()).pathname.split('/workspace/')[1]
    if (path === 'session') return route.fulfill({ json: { role: customer ? 'customer' : 'service', tenant: customer ? 'sample' : null, email: 'pilot@example.test' } })
    if (path === 'tenants') return route.fulfill({ json: [{ slug: 'sample', name: 'Sample Co' }] })
    if (path === 'support/notifications') return route.fulfill({ json: [] })
    if (path === 'support/settings/test') return route.fulfill({ json: { groups, priorities, organizations: [{ id: 7, name: 'Sample Org' }] } })
    if (path === 'support/settings/mappings') {
      expect(request.postDataJSON()).toEqual({ revision: 1, mappings: { sample: 7 } })
      saved = { ...saved, revision: 2, mappings: { sample: 7 } }
      return route.fulfill({ json: { revision: 2 } })
    }
    if (path === 'support/settings') {
      if (request.method() === 'GET') return route.fulfill({ json: saved })
      expect(request.postDataJSON()).toMatchObject({ products: [1], mappings: {}, notifications: true, acknowledgement: '' })
      const catalog = { groups, priorities, organizations: [{ id: 7, name: 'Sample Org' }] }
      saved = { revision: 1, catalog, url: 'https://support.example.test', products: [1], mappings: {}, notifications: true, acknowledgement: '' }
      return route.fulfill({ json: { revision: 1, catalog, url: 'https://support.example.test' } })
    }
    if (path === 'support/tickets/9') return route.fulfill({ json: { ticket, messages: [] } })
    if (path === 'support/tickets') {
      if (request.method() === 'POST') {
        expect(request.postDataJSON()).toEqual({ group: 1, priority: 3, title: ticket.title, body: 'Details', attachments: [] })
        return route.fulfill({ json: { id: 9 } })
      }
      return route.fulfill({ json: { groups, priorities, customers: [], tickets: [], states: [], mappings: {} } })
    }
    return route.fulfill({ status: 404 })
  })
  await page.goto('/#/settings/zammad')
  await page.getByLabel('Server URL').fill('https://support.example.test')
  await page.getByLabel('Access token').fill('fixture')
  await page.getByRole('button', { name: 'Test Connection' }).click()
  await page.getByLabel('Proxmox').check()
  await page.getByLabel(/Notify CSC/).check()
  await page.getByRole('button', { name: 'Save settings', exact: true }).click()
  await expect(page.getByText('Zammad settings saved.')).toBeVisible()
  await page.getByLabel('CSC Customer #7').selectOption('sample')
  await page.getByText('Save mapping', { exact: true }).click()
  await expect(page.getByText('Mappings saved.')).toBeVisible()
  await page.getByText('UI & Theme', { exact: true }).click()
  await page.getByRole('combobox', { name: 'Theme', exact: true }).selectOption('dark')
  await page.getByRole('link', { name: 'System', exact: true }).click()
  await page.getByLabel('Language').selectOption('vi')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('vi')
  await page.getByText('Khôi phục mặc định').click()
  await page.getByRole('link', { name: 'Zammad' }).click()
  await expect(page.getByLabel('Access token')).toHaveValue('')
  await expect(page.getByLabel('CSC Customer #7')).toHaveValue('sample')
  await expect(page.getByLabel('Proxmox')).toBeChecked()
  await expect(page.getByLabel(/Notify CSC/)).toBeChecked()
  customer = true
  await page.reload()
  await page.getByRole('link', { name: 'Support', exact: true }).click()
  await page.getByRole('link', { name: 'New ticket' }).click()
  await page.getByRole('combobox', { name: 'Product line' }).selectOption('1')
  await page.getByRole('combobox', { name: 'Priority' }).selectOption('3')
  await page.getByLabel('Subject').fill(ticket.title)
  await page.getByLabel('Description').fill('Details')
  await page.getByRole('button', { name: 'Create ticket' }).click()
  await expect(page.getByRole('heading', { name: /Storage alert/ })).toBeVisible()
  await expect(page.getByText(/Internal note/)).toHaveCount(0)
})

test('workspace customer cards open scoped panels and keep dark mode', async ({ page }) => {
  await page.route('**/api/v1/workspace/**', route => {
    const path = new URL(route.request().url()).pathname.split('/workspace/')[1]
    const data: Record<string, unknown> = {
      session: { role: 'service', email: 'pilot@example.test', tenant: null },
      tenants: [{ slug: 'pilot', name: 'Pilot ACME', endpoint: 'https://example.test', groupId: '4' }],
      'monitoring/pilot/inventory': { hosts: [{ ...host, hasAgent: true }], clusters: 1, nodes: 1 },
      'support/customers/pilot/tickets': [{ id: 12, number: '123', title: 'Pilot storage', state: 'new' }],
      'support/notifications': [],
    }
    return route.fulfill({ json: data[path] ?? [] })
  })
  await page.goto('/#/customers')
  await page.getByRole('button', { name: 'Toggle dark mode' }).click()
  await expect(page.getByRole('article')).toContainText('Available')
  await page.getByRole('link', { name: 'Pilot ACME' }).click()
  await expect(page.getByText('Pilot storage')).toBeVisible()
  const tabs = page.getByRole('navigation', { name: 'Customer sections' })
  await tabs.getByText('Assets').click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByText(host.hostname)).toBeVisible()
  await tabs.getByText('Tickets').click()
  await expect(page.getByText('#123')).toHaveAttribute('href', '#/support/12')
})

test('service resets tenant login and filters active tickets by mapped customer', async ({ page }) => {
  const ticket = { id: 3, number: '003', state: 'open', priority: '3 high', organization: 'Acme', title: 'Node issue' }
  page.once('dialog', dialog => dialog.accept())
  let reset = false
  await page.route('**/api/v1/workspace/**', route => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname.split('/workspace/')[1]
    if (path === 'tenants/acme/login') {
      expect(req.postDataJSON()).toEqual({ email: 'customer@example.test', password: 'test-password', previous: ['customer@example.test'] })
      reset = true
    }
    if (path === 'tenants/acme/login') return route.fulfill({ json: { email: 'customer@example.test' } })
    const data: Record<string, unknown> = {
      session: { role: 'service', tenant: null, email: 'staff@example.test' },
      tenants: [{ name: 'Acme', slug: 'acme' }],
      'tenants/acme/accounts': [{ email: 'customer@example.test' }],
      'support/tickets': { groups: [], priorities: [], customers: ['acme'], mappings: { acme: 7 }, states: [], organizations: [{ id: 7, name: 'Acme' }],
        tickets: url.searchParams.get('state') === 'active' && url.searchParams.get('organization') === '7' ? [ticket] : [] },
      'support/tickets/3': { ticket, messages: [] },
    }
    return route.fulfill({ json: data[path] ?? [] })
  })
  await page.goto('/#/customers/acme/tenant-management')
  await page.getByLabel('New password').fill('test-password')
  await page.getByLabel('Confirm password').fill('test-password')
  await page.getByText('Update login').click()
  await expect(page.getByText(/Login saved/)).toBeVisible()
  expect(reset).toBeTruthy()
  await page.getByRole('link', { name: 'Support', exact: true }).click()
  await page.getByRole('combobox', { name: 'Customer', exact: true }).selectOption('acme')
  await page.getByText('Node issue').click()
  await expect(page.getByRole('heading', { name: /Node issue/ })).toBeVisible()
})

test('reply files stay separated by channel and refresh on success', async ({ page }) => {
  const ticket = { id: 7, number: '7', title: 'Backup', priority: 'Normal', state: 'open' }
  const messages: object[] = []
  const sent: object[] = []
  await page.route('**/api/v1/workspace/**', async route => {
    const path = new URL(route.request().url()).pathname.split('/workspace/')[1]
    if (path === 'support/tickets/7/reply') {
      const payload = route.request().postDataJSON()
      sent.push(payload)
      if (sent.length === 1) return route.fulfill({ status: 504, json: { detail: 'Timeout' } })
      messages.push({ id: sent.length, internal: payload.internal, sender: 'Agent', kind: payload.internal ? 'note' : 'email',
        body: payload.body, date: new Date().toISOString(), attachments: [{ id: 9, name: payload.attachments[0].filename }] })
      return route.fulfill({ json: { id: 7 } })
    }
    if (path === 'support/tickets/7/articles/2/attachments/9') {
      return route.fulfill({ body: 'log', contentType: 'application/octet-stream' })
    }
    const data: Record<string, unknown> = {
      session: { role: 'service', tenant: null, email: 'staff@example.test' },
      'support/tickets': { groups: [], priorities: [], customers: [], mappings: {}, states: [], tickets: [ticket] },
      'support/tickets/7': { ticket, messages, recipient: 'test@example.test' },
    }
    return route.fulfill({ json: data[path] ?? [] })
  })
  await page.goto('/#/support/7')
  const form = page.locator('.stream-compose')
  const file = form.locator('input[type=file]')
  const send = form.locator('[type=submit]')
  const log = { name: 'private.log', mimeType: 'text/plain', buffer: Buffer.from('log') }
  await form.getByText('Internal note').click()
  const drop = await page.evaluateHandle(() => {
    const transfer = new DataTransfer()
    const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='), c => c.charCodeAt(0))
    transfer.items.add(new File([bytes], 'preview.png', { type: 'image/png' }))
    return transfer
  })
  await form.locator('.ticket-files label').dispatchEvent('drop', { dataTransfer: drop })
  await expect(form.locator('.ticket-files img')).toHaveJSProperty('naturalWidth', 1)
  await form.getByLabel('Remove preview.png').click()
  await drop.dispose()
  await file.setInputFiles([log, { ...log, name: 'remove.txt' }])
  await form.getByLabel('Remove remove.txt').click()
  await form.locator('textarea').fill('Private')
  await form.getByRole('button', { name: 'Reply' }).click()
  await expect(form.getByText('private.log')).toHaveCount(0)
  await file.setInputFiles({ ...log, name: 'public.txt' })
  await form.locator('textarea').fill('Public')
  await form.getByText('Internal note').click()
  await send.click()
  await expect(page.getByText(/Delivery unconfirmed/)).toBeVisible()
  await expect(form.getByText('private.log')).toBeVisible()
  page.once('dialog', dialog => dialog.accept())
  await send.click()
  const link = page.getByRole('link', { name: 'private.log' })
  await expect(link).toHaveAttribute('href', '/api/v1/workspace/support/tickets/7/articles/2/attachments/9')
  await expect(link).toHaveAttribute('download', 'private.log')
  expect(await link.evaluate(async element => {
    const response = await fetch((element as HTMLAnchorElement).href)
    return [response.status, await response.text()]
  })).toEqual([200, 'log'])
  await form.getByRole('button', { name: 'Reply' }).click()
  await expect(form.getByText('public.txt')).toBeVisible()
  await send.click()
  await expect(page.getByRole('link', { name: 'public.txt' })).toBeVisible()
  expect(sent).toHaveLength(3)
  expect(sent[1]).toEqual({ internal: true, body: 'Private', attachments: [{ filename: 'private.log', data: 'bG9n' }] })
  expect(sent[2]).toEqual({ internal: false, recipient: 'test@example.test', cc: [], body: 'Public',
    attachments: [{ filename: 'public.txt', data: 'bG9n' }] })
})

test('service loads four product totals in one scoped batch', async ({ page }) => {
  const requests: string[] = []
  const lines = [1, 2, 3, 4].map(id => ({ id, name: 'Line ' + id }))
  const counts = { new: 2, open: 3, processing: 1, closed: 0 }
  await page.route('**/api/v1/workspace/**', route => {
    const url = new URL(route.request().url())
    const path = url.pathname.split('/workspace/')[1]
    if (path.startsWith('support/overview')) requests.push(path + ':' + (url.searchParams.get('groups') ?? ''))
    const data: Record<string, unknown> = {
      session: { role: 'service', tenant: null, email: 'staff@example.test' },
      'support/tickets': { lines, groups: lines, priorities: [], customers: [], mappings: {}, states: [], tickets: [] },
      'support/overview': counts,
      'support/overview/lines': Object.fromEntries(lines.map(line => [line.id, counts])),
    }
    return route.fulfill({ json: data[path] ?? [] })
  })
  await page.goto('/#/support')
  await expect(page.locator('.line-count strong')).toHaveText(['5', '5', '5', '5'])
  expect(requests.sort()).toEqual(['support/overview/lines:1,2,3,4', 'support/overview:'])
})
