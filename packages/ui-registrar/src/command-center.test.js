import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { registrarModule } from './index.js'
import { commandCenterOf } from './command-center-model.js'
import { renderCommandCenter } from './command-center-view.js'
import { COMMAND_MESSAGES } from './command-center-copy.js'

// Step 8.23.17: the registrar command center reads what the screen already has and says so when it has not read a figure.
const NOW = '2026-10-18T14:00:00Z'
const connected = (queue, language = 'en-US', extra = {}) => ({
  role: 'registrar', remote: true, scheduleNow: NOW, preferences: { language, locale: language, timeZone: 'America/New_York' },
  resources: queue === null ? {} : { inbox: { status: 'loaded', data: { queue, recent: extra.recent ?? [{ id: 'r1' }, { id: 'r2' }] } } },
})
const item = (id, unit, expiresAt) => ({ id, title: id, workUnitIds: [unit], expiresAt })
const page = (state) => toHtml(renderCommandCenter(state))

test('the registrar opens on the command center, with the decision list below it and one h1', () => {
  const store = createHost({ modules: [registrarModule], clock: () => new Date(NOW) })
  const out = renderAppHtml(store.getState(), store.meta)
  assert.equal(store.getState().route, 'inbox')
  assert.match(out, /data-command-center/); assert.match(out, /Registrar command center/); assert.match(out, /data-registrar-decisions/)
  assert.equal((out.match(/<h1[\s>]/g) ?? []).length, 1, 'one page heading')
  assert.doesNotMatch(out, /undefined|\[object Object\]|NaN/)
})

test('connected, a figure that was not read is Not loaded and never zero', () => {
  const out = page(connected(null))
  for (const id of ['registered', 'notRegistered', 'risk', 'schedule']) assert.match(out, new RegExp(`data-stat="${id}"><dt>[^<]*</dt><dd>Not loaded</dd>`), id)
  assert.match(out, /not yet serve the whole-term enrollment pipeline/); assert.match(out, /decision inbox has not been read/)
  assert.match(out, /No read of degree progress and offered courses exists yet/)
  assert.match(out, /The decision inbox has not been read\./)
  assert.doesNotMatch(out, /<dd>0<\/dd>/)
})

test('waiting decisions are ranked by what each row says about itself, and each opens the screen that resolves it', () => {
  const state = connected([
    item('c1', 'highered.records.record-correction', '2026-10-17T10:00:00Z'), item('c2', 'highered.records.record-correction', '2026-10-20T10:00:00Z'),
    item('p1', 'highered.catalog.release-publication', '2026-10-25T10:00:00Z'), item('s1', 'highered.schedule-optimizer.scenario-approval', null), item('o1', 'highered.other.unit', null),
  ])
  const model = commandCenterOf(state)
  assert.deepEqual(model.rows.map((row) => [row.id, row.rank, row.count]), [['record-corrections', 'critical', 2], ['publication-gate', 'upcoming', 1], ['scenario-gate', 'upcoming', 1], ['other', 'upcoming', 1]])
  assert.equal(model.scheduleDecisions, 1); assert.equal(model.waiting, 5)
  const out = page(state)
  assert.match(out, /data-attention="record-corrections" data-rank="critical"[^]*Critical[^]*2 requests are waiting\. The earliest was due Oct 17\./)
  assert.match(out, /data-attention="publication-gate"[^]*The earliest is due Oct 25\./)
  assert.match(out, /data-attention="scenario-gate"[^]*No due time was provided\./)
  assert.match(out, /data-action="navigate" data-route="record-corrections"[^>]*>[^<]*Open Corrections/)
  assert.match(out, /data-route="publication-gate"/); assert.match(out, /data-route="scenario-gate"/)
  assert.doesNotMatch(out, /data-attention="other"[^]{0,400}data-action="navigate"/, 'other decisions stay in the list below')
  assert.match(out, /2 decisions were made recently/); assert.match(out, /1 decision is past its due time|2 decisions are past their due time/)
})

test('an empty inbox says nothing is waiting without saying anything about data it has not read', () => {
  const out = page(connected([], 'en-US', { recent: [] }))
  assert.match(out, /data-attention-none/); assert.match(out, /not a statement about data it has not read/); assert.match(out, /Nothing is waiting for your office/)
  assert.match(out, /data-stat="schedule"><dt>[^<]*<\/dt><dd>0<\/dd>/, 'a read that found none is a real zero')
})

test('Spanish shows the same screen in Spanish and both catalogs have the same keys', () => {
  const out = page(connected([item('c1', 'highered.records.record-correction', '2026-10-17T10:00:00Z')], 'es-US'))
  assert.match(out, /Centro de mando del registrador/); assert.match(out, /Requiere su atención/); assert.match(out, /Crítica/); assert.match(out, /Abrir Correcciones/); assert.match(out, /No cargado/)
  assert.deepEqual(Object.keys(COMMAND_MESSAGES['es-US']).sort(), Object.keys(COMMAND_MESSAGES['en-US']).sort())
})
