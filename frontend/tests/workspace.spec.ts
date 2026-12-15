import { expect, test } from '@playwright/test'

const host = { id: '20', hostname: 'pve-pilot-01', name: 'Pilot node', status: 'Available' }

test('service creates the first customer without a monitoring connection', async ({ page }) => {
  const customers: { name: string; slug: string }[] = []
  await page.route('**/workspace/session', route => route.fulfill({ json: { role: 'service', email: 'service@example.test', tenant: null } }))
  await page.route('**/workspace/support/notifications', route => route.fulfill({ json: [] }))
  await page.route('**/workspace/tenants', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: customers })
    const customer = route.request().postDataJSON()
    expect(customer).toEqual({ name: 'Điện Việt', slug: 'dien-viet' })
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
    if (path.endsWith('/history')) return route.fulfill({
      json: { item, limited: false, points: [{ clock: item.lastClock, value: 25 }] },
    })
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
    if (path === 'support/settings') {
      if (request.method() === 'GET') return route.fulfill({ json: saved })
      expect(request.postDataJSON()).toMatchObject({ products: [1], mappings: { sample: 7 }, notifications: true, acknowledgement: 'Received' })
      const catalog = { groups, priorities, organizations: [{ id: 7, name: 'Sample Org' }] }
      saved = { revision: 1, catalog, url: 'https://support.example.test', products: [1], mappings: { sample: 7 }, notifications: true, acknowledgement: 'Received' }
      return route.fulfill({ json: { revision: 1, catalog, url: 'https://support.example.test' } })
    }
    if (path === 'support/tickets/9') return route.fulfill({ json: { ticket, messages: [] } })
    if (path === 'support/tickets') {
      if (request.method() === 'POST') {
        expect(request.postDataJSON()).toEqual({ group: 1, priority: 3, title: ticket.title, body: 'Details' })
        return route.fulfill({ json: { id: 9 } })
      }
      return route.fulfill({ json: { groups, priorities, customers: [], tickets: [] } })
    }
    return route.fulfill({ status: 404 })
  })
  await page.goto('/#/settings/zammad')
  await page.getByLabel('Server URL').fill('https://support.example.test')
  await page.getByLabel('Access token').fill('fixture')
  await page.getByRole('button', { name: 'Test Connection' }).click()
  await page.getByRole('combobox', { name: 'Sample Co' }).selectOption('7')
  await page.getByLabel('Proxmox').check()
  await page.getByLabel(/Notify CSC/).check()
  await page.getByLabel(/Public acknowledgement/).fill('Received')
  await page.getByRole('button', { name: 'Save settings', exact: true }).click()
  await expect(page.getByText('Zammad settings saved.')).toBeVisible()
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
  await expect(page.getByLabel('Sample Co')).toHaveValue('7')
  await expect(page.getByLabel('Proxmox')).toBeChecked()
  await expect(page.getByLabel(/Notify CSC/)).toBeChecked()
  await expect(page.getByLabel(/Public acknowledgement/)).toHaveValue('Received')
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
      'monitoring/pilot/hosts': [host],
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

test('service resets tenant login and filters organization before updating phase', async ({ page }) => {
  const ticket = { id: 3, number: '003', state: 'open', priority: '3 high', organization: 'Acme', title: 'Node issue' }
  let phase = 'unanswered'
  let reset = false
  await page.route('**/api/v1/workspace/**', route => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname.split('/workspace/')[1]
    if (path === 'tenants/acme/password') {
      expect(req.postDataJSON()).toEqual({ email: 'customer@example.test', password: 'test-password' })
      reset = true
    }
    if (path === 'support/tickets/3/phase') phase = req.postDataJSON().phase
    const data: Record<string, unknown> = {
      session: { role: 'service', tenant: null, email: 'staff@example.test' },
      tenants: [{ name: 'Acme', slug: 'acme' }],
      'tenants/acme/accounts': [{ email: 'customer@example.test' }],
      'support/tickets': { groups: [], priorities: [], customers: [], organizations: [{ id: 7, name: 'Acme' }],
        tickets: url.searchParams.get('state') === 'open' && url.searchParams.get('organization') === '7' ? [ticket] : [] },
      'support/tickets/3': { ticket, messages: [], progress: { phase } },
    }
    return route.fulfill({ json: data[path] ?? [] })
  })
  await page.goto('/#/customers/acme/tenant-management')
  await page.getByText('Reset password').click()
  await page.getByLabel('New password').fill('test-password')
  await page.getByLabel('Confirm password').fill('test-password')
  await page.getByText('Save password').click()
  await expect(page.getByText(/Existing sessions revoked/)).toBeVisible()
  expect(reset).toBeTruthy()
  await page.getByRole('link', { name: 'Support', exact: true }).click()
  await page.getByLabel('Organization').selectOption('7')
  await page.getByText('Node issue').click()
  await page.getByText('Phase & routing').click()
  await page.getByLabel('Phase').selectOption('forwarded')
  await page.getByText('Save phase').click()
  await expect.poll(() => phase).toBe('forwarded')
  await page.reload()
  await expect(page.getByLabel('Phase')).toHaveValue('forwarded')
})
