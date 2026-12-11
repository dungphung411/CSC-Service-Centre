import { expect, test } from '@playwright/test'

const host = { id: '20', hostname: 'pve-pilot-01', name: 'Pilot node', status: 'Available' }
const endpoint = 'https://zabbix.example.test/api_jsonrpc.php'
const item = { id: '30', name: 'CPU utilization', key: 'system.cpu.util', units: '%', lastClock: 1796960400, lastValue: '25' }

test('service signs in, tests and saves a connection, and opens live metric history', async ({ page }) => {
  let saved = false
  await page.route('**/api/v1/pilot/**', async route => {
    const path = new URL(route.request().url()).pathname.slice('/api/v1/pilot'.length)
    if (path === '/session') return route.fulfill({ status: 401 })
    if (path === '/login') {
      expect(route.request().postDataJSON().portal).toBe('service')
      return route.fulfill({ json: { email: 'service@example.test', role: 'service', tenant: null } })
    }
    if (path === '/tenants') return route.fulfill({
      json: [{ slug: 'pilot', name: 'Pilot ACME', endpoint: saved ? endpoint : null, groupId: saved ? '17' : null }],
    })
    if (path === '/connections/test' || path === '/connections') {
      expect(route.request().postDataJSON()).toEqual({ tenant: 'pilot', endpoint, groupId: '17' })
      if (path === '/connections') saved = true
      return route.fulfill({ json: { version: '7.4.0', hosts: [host] } })
    }
    if (path === '/monitoring/pilot/hosts') return route.fulfill({ json: [host] })
    if (path.endsWith('/items')) return route.fulfill({ json: { items: [item], limited: false } })
    if (path.endsWith('/history')) return route.fulfill({
      json: { item, limited: false, points: [{ clock: item.lastClock, value: 25 }] },
    })
    await route.fulfill({ status: 404 })
  })
  await page.goto('/?workspace=pilot#/login/service')
  await expect(page.getByRole('heading', { name: 'CSC Service Login' })).toBeVisible()
  await page.getByLabel('Email address').fill('service@example.test')
  await page.getByLabel('Password').fill('example-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByLabel('Zabbix API URL').fill(endpoint)
  await page.getByLabel('Host group ID').fill('17')
  await page.getByRole('button', { name: 'Test Connection' }).click()
  await expect(page.getByText('Zabbix 7.4.0 · 1 visible host')).toBeVisible()
  await page.getByRole('button', { name: 'Save Connection' }).click()
  await expect(page.getByRole('heading', { name: 'Hosts', exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: 'CPU utilization history chart' })).toBeVisible()
})

test('customer portal reads only the tenant from its session', async ({ page }) => {
  const paths: string[] = []
  await page.route('**/api/v1/pilot/**', async route => {
    const path = new URL(route.request().url()).pathname.slice('/api/v1/pilot'.length)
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
  await page.goto('/?workspace=pilot#/login/customer')
  await expect(page.getByRole('heading', { name: 'Customer Login' })).toBeVisible()
  await page.getByLabel('Email address').fill('customer@example.test')
  await page.getByLabel('Password').fill('example-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('cell', { name: 'pve-pilot-01' })).toBeVisible()
  await expect(page.getByLabel('Zabbix API URL')).toHaveCount(0)
  expect(paths).toContain('/monitoring/acme/hosts')
  expect(paths).not.toContain('/tenants')
})
