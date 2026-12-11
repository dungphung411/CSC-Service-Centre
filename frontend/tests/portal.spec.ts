import { expect, test } from '@playwright/test'

test('all 12 modules open and both themes render', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  const navigation = page.getByRole('navigation', { name: 'Primary navigation' })
  const modules = [
    ['Overview', 'Operations Overview'], ['Customers', 'Customers'], ['Monitoring', 'Infrastructure Monitoring'],
    ['Support', 'Support Ticket Center'], ['Incidents', 'Incident Management'], ['Assets', 'Asset Management'],
    ['Topology', 'Infrastructure Topology'], ['AI Assistant', 'AI Assistant'], ['Knowledge', 'Knowledge Base'],
    ['Contract & SLA', 'Contract & SLA'], ['Reports', 'Reports & Analytics'], ['Settings', 'Settings'],
  ]
  for (const [link, heading] of modules) {
    await navigation.getByRole('link', { name: link, exact: true }).click()
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
  }
  await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(errors).toEqual([])
})

test('customer alert links through incident and ticket to sample assistant', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /Apex Manufacturing/ }).click()
  await page.getByRole('link', { name: /Proxmox node unreachable/ }).click()
  await page.getByRole('button', { name: 'Acknowledge alert' }).click()
  await page.getByRole('link', { name: 'Open incident' }).click()
  await expect(page.getByText('Alert acknowledged', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Open ticket' }).click()
  await expect(page.getByRole('heading', { name: 'Investigate unreachable Proxmox node' })).toBeVisible()
  await page.getByRole('button', { name: 'Open AI assistant' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Summarize system health' }).click()
  await dialog.getByRole('button', { name: 'Send' }).click()
  await expect(dialog.getByText('Simulated response')).toBeVisible()
  await expect(dialog.getByRole('link', { name: 'Demo monitoring snapshot' })).toHaveAttribute('href', '#/monitoring/ALT-1041')
})

test('ticket edits persist and customer view hides other tenants and internal notes', async ({ page }) => {
  await page.goto('/#/support')
  await page.getByRole('button', { name: 'New ticket' }).click()
  await page.getByLabel('Subject').fill('Demo VM connectivity')
  await page.getByLabel('Description').fill('Connectivity check from the local test.')
  await page.getByRole('button', { name: 'Create ticket' }).click()
  await expect(page.getByRole('heading', { name: 'Demo VM connectivity' })).toBeVisible()
  await page.getByLabel('Ticket status').selectOption('Resolved')
  await page.getByLabel('Visibility').selectOption('Internal')
  await page.getByLabel('Enter internal note').fill('Private engineer follow-up.')
  await page.getByRole('button', { name: 'Save note' }).click()
  await page.reload()
  await expect(page.getByText('Private engineer follow-up.')).toBeVisible()
  await expect(page.getByLabel('Ticket status')).toHaveValue('Resolved')
  await page.getByRole('button', { name: 'Switch demo portal' }).click()
  await page.getByRole('button', { name: 'Northstar Customer' }).click()
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Support' }).click()
  await page.getByRole('link', { name: /Demo VM connectivity/ }).click()
  await expect(page.getByText('Private engineer follow-up.')).toHaveCount(0)
  await expect(page.getByRole('link', { name: /Investigate unreachable Proxmox node/ })).toHaveCount(0)
  await page.evaluate(() => { location.hash = '#/support/CSC-1042' })
  await expect(page.getByRole('heading', { name: 'Ticket unavailable' })).toBeVisible()
})

test('mobile navigation and overview fit without page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Operations Overview' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Support' }).click()
  await expect(page.getByRole('heading', { name: 'Support Ticket Center' })).toBeVisible()
})

test('local customer onboarding supports demo and Zabbix JSON inventory', async ({ page }) => {
  await page.goto('/#/customers')
  await page.getByRole('button', { name: 'Create Customer' }).click()
  await page.getByLabel('Customer name').fill('Test Customer')
  await page.getByLabel('Site', { exact: true }).fill('Test Site')
  await page.getByRole('button', { name: 'Save customer' }).click()
  await expect(page.getByRole('heading', { name: 'Test Customer' })).toBeVisible()

  await page.getByRole('button', { name: 'Import', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Import source').selectOption('proxmox')
  await expect(dialog.getByRole('button', { name: 'Preview hosts' })).toBeDisabled()
  await dialog.getByLabel('Import source').selectOption('zabbix')
  await dialog.getByRole('button', { name: 'Preview hosts' }).click()
  await dialog.getByRole('button', { name: 'Import 3 hosts' }).click()
  await expect(page.getByText('3 imported hosts.', { exact: false })).toBeVisible()

  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await dialog.getByLabel('Zabbix connection').selectOption('file')
  await dialog.getByLabel('Zabbix JSON file').setInputFiles({
    name: 'zabbix-hosts.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ result: [{ hostid: '201', host: 'test-pve-01' }] })),
  })
  await dialog.getByRole('button', { name: 'Preview hosts' }).click()
  await dialog.getByRole('button', { name: 'Import 1 hosts' }).click()
  await page.reload()
  await page.getByRole('link', { name: 'View imported assets' }).click()
  await expect(page.getByRole('cell', { name: 'test-pve-01' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Zabbix JSON import' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'pve-demo-01' })).toHaveCount(0)
})
