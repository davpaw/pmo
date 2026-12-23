import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, routeLabel } from '@highered/ui-kernel'
import { toHtml } from '@highered/shared-ui'
import { schedulerModule, registrarSchedulerModule } from './index.js'
import { renderSchedulerHome, SCHEDULER_HOME_MESSAGES } from './home.js'

const page = store => renderAppHtml(store.getState(), store.meta)

test('scheduler Home opens the existing structured Scenario and all existing targets without declaring cards early', () => {
  const store = createHost({ modules: [schedulerModule, registrarSchedulerModule] })
  assert.equal(store.getState().route, 'scheduler-home')
  assert.deepEqual(store.meta.routes.scheduler.map(route => route.id), ['scheduler-home', 'scenario', 'inbox', 'scenario-gate'])
  assert.equal(schedulerModule.mobile, undefined)
  assert.equal((page(store).match(/<h1[\s>]/g) || []).length, 1)
  assert.match(page(store), /data-action="navigate" data-route="scenario"[^>]*>Open Scenario/)
  assert.doesNotMatch(page(store), /data-form="what-if"/)
  for (const route of ['scenario', 'inbox', 'scenario-gate', 'scheduler-home']) assert.equal(store.navigate(route).ok, true)
  store.navigate('scenario')
  assert.match(page(store), /data-form="what-if"/)
  assert.match(page(store), /Current schedule/)
  assert.deepEqual(schedulerModule.grants, ['scenario.simulate', 'scenario.request'])
})

test('new Home messages have key and placeholder parity and use the current route labels', () => {
  const en = SCHEDULER_HOME_MESSAGES['en-US'], es = SCHEDULER_HOME_MESSAGES['es-US']
  assert.deepEqual(Object.keys(en).sort(), Object.keys(es).sort())
  for (const key of Object.keys(en)) assert.deepEqual(en[key].match(/\{\w+\}/g), es[key].match(/\{\w+\}/g), key)
  const store = createHost({ modules: [schedulerModule], preferences: { language: 'es-US', locale: 'es-US', dir: 'rtl', textSize: 2 } })
  assert.match(page(store), /<h1[^>]*>Inicio<\/h1>/)
  assert.match(page(store), /Abrir Escenario/)
  assert.doesNotMatch(page(store), /What happens with high demand/)
  const routes = ['scenario', 'inbox', 'scenario-gate'].map((id, i) => ({ id, label: routeLabel(`fixture.${id}`, { 'en-US': ['Scenario', 'Decisions', 'Scenario gate'][i], 'es-US': ['Escenario', 'Decisiones', 'Condiciones'][i] }) }))
  const localized = toHtml(renderSchedulerHome(store.getState(), { routes: { scheduler: routes } }))
  assert.match(localized, /Abrir Escenario/)
  assert.match(localized, /Decisiones y Condiciones/)
})

test('connected Home quietly loads existing evidence while keeping structured controls on the existing target', async () => {
  const calls = []
  const store = createHost({ modules: [schedulerModule], platform: { url: 'https://college.example', fetchImpl: async (url, options) => {
    const u = new URL(url); calls.push([u.pathname, options.method])
    const data = u.searchParams.get('view') === 'gate' ? { found: true, gate: { maxHardViolations: 0, maxUnassignedPct: 2 }, policyVersions: [{ id: 'fixture-gate', version: 1 }] } : u.searchParams.get('view') === 'rooms' ? { rooms: [{ id: 'fixture-room', building: 'SECRET-building', capacity: 40 }] } : { basis: 'observed', term: 'SECRET-term', sections: 120, unassigned: 0, hardViolations: 0, unassignedPct: 0, seatsShort: 0, seatUtilisationPct: 60, unassignedSections: [] }
    return { status: 200, json: async () => u.pathname.endsWith('/auth/session') ? { actor: { id: 'fixture-scheduler', roles: ['scheduler'] } } : u.pathname.endsWith('/inbox') ? { queue: [], recent: [] } : u.pathname.endsWith('/proposals') ? { proposals: [] } : { data } }
  } } })
  await store.ready
  assert.equal(store.getState().route, 'scheduler-home')
  const ids = schedulerModule.platform.routes['scheduler-home'].map(read => read.id)
  assert.deepEqual(ids, ['scheduler-scenario', 'scheduler-gate', 'scheduler-rooms', 'scheduler-requests', 'scheduler-inbox'])
  assert.ok(schedulerModule.platform.routes['scheduler-home'].every(read => read.quiet))
  for (const id of ids) assert.equal(store.getState().resources[id].status, 'loaded', id)
  assert.equal((page(store).match(/<h1[\s>]/g) || []).length, 1)
  assert.doesNotMatch(page(store), /SECRET|data-form="scheduler-simulate"/)
  store.navigate('scenario'); await store.load()
  assert.match(page(store), /data-form="scheduler-simulate"/)
  store.navigate('scheduler-home'); await store.load()
  assert.match(page(store), /Open Scenario/)
  assert.ok(calls.every(([, method]) => method === 'GET'))
  assert.deepEqual(Object.keys(schedulerModule.platform.routes), ['scenario', 'inbox', 'scenario-gate', 'scheduler-home'])
})

test('standalone registrar retains its landing, routes, resources and authority', () => {
  const store = createHost({ modules: [schedulerModule, registrarSchedulerModule] })
  store.setRole('registrar')
  assert.equal(store.getState().route, 'inbox')
  assert.deepEqual(store.meta.routes.registrar.map(route => route.id), ['inbox', 'scenario-gate'])
  assert.equal(store.navigate('scheduler-home').ok, false)
  assert.deepEqual(registrarSchedulerModule.grants, ['rules.schedule', 'handoff.prepare'])
  assert.deepEqual(Object.keys(registrarSchedulerModule.platform.routes), ['inbox', 'scenario-gate'])
  assert.equal(registrarSchedulerModule.platform.sections['scheduler-home'], undefined)
  store.setRole('scheduler')
  assert.equal(store.getState().route, 'scheduler-home')
})
