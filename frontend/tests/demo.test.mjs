import { createCustomer, demoInventory, importInventory, loadCustomers, parseZabbixExport, saveCustomers } from '../src/customer-onboarding.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addReply, createTicket, customers, loadTickets, portalCustomerId, sampleTime, saveTickets,
  scopeTickets, simulateAssistant,
} from '../src/demo.ts'

function memoryStorage(startingValue = null) {
  let value = startingValue
  return {
    getItem: () => value,
    setItem: (_key, next) => { value = next },
  }
}

const request = { title: ' Verify guest connectivity ', description: ' Affected VM is offline ', customerId: 'apex', priority: 'P2' }

test('ticket creation validates input, allocates a stable ID and links only matching incidents', () => {
  const tickets = loadTickets(memoryStorage())
  const created = createTicket(tickets, request, 'operations', sampleTime)
  assert.equal(created.id, 'CSC-1043')
  assert.equal(created.title, 'Verify guest connectivity')
  assert.equal(created.notes[0].body, 'Affected VM is offline')
  assert.equal(createTicket(tickets, { ...request, title: '  ' }, 'operations', sampleTime), undefined)
  assert.equal(createTicket(tickets, { ...request, incidentId: 'INC-299' }, 'operations', sampleTime), undefined)
  assert.equal(createTicket(tickets, { ...request, incidentId: 'INC-302' }, 'operations', sampleTime), undefined)
})

test('customer ticket views remove external records and internal notes', () => {
  const tickets = loadTickets(memoryStorage())
  const visible = scopeTickets(tickets, 'customer')
  assert.ok(visible.length > 0)
  assert.ok(visible.every(ticket => ticket.customerId === portalCustomerId))
  assert.ok(visible[0].notes.every(note => note.visibility === 'Public'))
  assert.ok(tickets.some(ticket => ticket.notes.some(note => note.visibility === 'Internal')))
})

test('customer creation and replies use customer scope and public visibility', () => {
  const tickets = loadTickets(memoryStorage())
  const created = createTicket(tickets, request, 'customer', sampleTime)
  assert.equal(created.customerId, portalCustomerId)
  const reply = addReply(created, 'Checking the VM now.', 'Internal', 'customer', sampleTime)
  assert.equal(reply.notes.at(-1).visibility, 'Public')
  assert.equal(addReply(tickets[0], 'outside workspace', 'Public', 'customer', sampleTime), tickets[0])
})

test('demo data round-trips through storage and corrupt data recovers to fixtures', () => {
  const storage = memoryStorage()
  const tickets = loadTickets(storage)
  const created = createTicket(tickets, request, 'operations', sampleTime)
  assert.equal(saveTickets(storage, [created, ...tickets]), true)
  assert.deepEqual(loadTickets(storage), [created, ...tickets])
  assert.deepEqual(loadTickets(memoryStorage('{broken')), tickets)
  assert.deepEqual(loadTickets(memoryStorage('[{"id":"invalid"}]')), tickets)
  assert.equal(saveTickets({ setItem() { throw new Error('blocked') } }, tickets), false)
})

test('assistant cites sample context and returns only selected customer records', () => {
  const tickets = loadTickets(memoryStorage())
  const customer = customers.find(item => item.id === portalCustomerId)
  const answer = simulateAssistant('Show tickets', customer, tickets)
  assert.match(answer.body, /CSC-1037/)
  assert.doesNotMatch(answer.body, /CSC-1042|Apex/)
  assert.equal(answer.source, 'Demo ticket queue')
  assert.equal(simulateAssistant('System health', customer, tickets).link, 'monitoring/ALT-1032')
})

test('Zabbix import normalizes agent availability and rejects duplicate host IDs', () => {
  const response = {
    result: [
      { hostid: '10', host: 'pve-test-01', status: '0', interfaces: [{ type: '1', main: '1', available: '2' }] },
      { hostid: '11', host: 'pve-test-02', status: '1' },
      { hostid: '12', host: 'pve-test-03', interfaces: [{ type: '2', main: '1', available: '1' }] },
    ],
  }
  const snapshot = parseZabbixExport(JSON.stringify(response), sampleTime)
  assert.equal(snapshot.mode, 'file')
  assert.deepEqual(snapshot.hosts.map(host => host.availability), ['Unavailable', 'Disabled', 'Unknown'])
  assert.equal(parseZabbixExport(JSON.stringify({ result: [response.result[0], response.result[0]] }), sampleTime), undefined)
  assert.equal(parseZabbixExport('invalid', sampleTime), undefined)
})

test('local customer import replaces its snapshot and preserves tickets after reload', () => {
  const storage = memoryStorage()
  const directory = loadCustomers(storage)
  const input = { name: 'Local pilot', site: 'Lab', platform: 'Proxmox VE', plan: 'Standard' }
  const customer = createCustomer(directory, input, 'local-test')
  assert.equal(customer.health, 'Unknown')
  assert.equal(createCustomer([...directory, customer], input, 'local-test-2'), undefined)
  const imported = importInventory([...directory, customer], customer.id, demoInventory)
  assert.equal(importInventory(imported, directory[0].id, demoInventory), imported)
  const replaced = importInventory(imported, customer.id, { ...demoInventory, hosts: demoInventory.hosts.slice(0, 1) })
  assert.equal(saveCustomers(storage, replaced), true)
  const restored = loadCustomers(storage)
  assert.equal(restored.at(-1).inventory.hosts.length, 1)
  assert.equal(restored.at(-1).health, 'Unknown')

  const ticketStore = memoryStorage()
  const current = loadTickets(ticketStore, restored)
  const ticket = createTicket(current, { ...request, customerId: customer.id }, 'operations', sampleTime, restored)
  assert.equal(saveTickets(ticketStore, [ticket, ...current]), true)
  assert.equal(loadTickets(ticketStore, restored)[0].customerId, customer.id)
  assert.equal(scopeTickets([ticket], 'customer').length, 0)
})
