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
  assert.match(out, /data-command-center/); assert.match(out, /Command center/); assert.match(out, /data-registrar-decisions/)
  assert.equal((out.match(/<h1[\s>]/g) ?? []).length, 1, 'one page heading')
  assert.doesNotMatch(out, /undefined|\[object Object\]|NaN/)
})

test('connected, a figure that was not read is Not loaded and never zero', () => {
  const out = page(connected(null))
  for (const id of ['registered', 'notRegistered', 'risk', 'schedule']) assert.match(out, new RegExp(`data-stat="${id}"><dt>[^<]*</dt><dd>Not loaded</dd>`), id)
  assert.match(out, /Not served/); assert.match(out, /Inbox not read/)
  assert.match(out, /data-stat="risk"[^]*No source/)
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
  assert.match(out, /data-attention="record-corrections" data-rank="critical"[^]*Critical[^]*2 requests[^]*Was due Oct 17/)
  assert.match(out, /data-attention="publication-gate"[^]*Due Oct 25/)
  assert.match(out, /data-attention="scenario-gate"[^]*No due time/)
  assert.match(out, /data-action="navigate" data-route="record-corrections"[^>]*>[^<]*Open Corrections/)
  assert.match(out, /data-route="publication-gate"/); assert.match(out, /data-route="scenario-gate"/)
  assert.doesNotMatch(out, /data-attention="other"[^]{0,400}data-action="navigate"/, 'other decisions stay in the list below')
  assert.doesNotMatch(out, /data-command-questions/, 'the three questions are answered by About this page, not drawn here')
})

test('an empty inbox says nothing is waiting without saying anything about data it has not read', () => {
  const out = page(connected([], 'en-US', { recent: [] }))
  assert.match(out, /data-attention-none/); assert.match(out, /Nothing to review/)
  assert.match(out, /data-stat="schedule"><dt>[^<]*<\/dt><dd>0<\/dd>/, 'a read that found none is a real zero')
})

test('Spanish shows the same screen in Spanish and both catalogs have the same keys', () => {
  const out = page(connected([item('c1', 'highered.records.record-correction', '2026-10-17T10:00:00Z')], 'es-US'))
  assert.match(out, /Centro de mando/); assert.match(out, /Requiere su atención/); assert.match(out, /Crítica/); assert.match(out, /Abrir Correcciones/); assert.match(out, /No cargado/)
  assert.deepEqual(Object.keys(COMMAND_MESSAGES['es-US']).sort(), Object.keys(COMMAND_MESSAGES['en-US']).sort())
})

// Step 8.23.24: attention rows from the events the platform recorded, ranked by their own facts, each opening the screen that decides it.
const ATTENTION = { windowDays: 30, items: [
  { id: 'grades', event: 'records.grade_amended', rank: 'upcoming', count: 2, windowDays: 30 },
  { id: 'holds', event: 'registration.hold_placed', rank: 'high', count: 3 },
  { id: 'dropped', event: 'registration.course_dropped', rank: 'upcoming', count: 5, windowDays: 30 },
  { id: 'unknown', rank: 'high', count: 9 }, { id: 'holds', rank: 'critical', count: 1 },
], notEvaluated: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }] }
const withAttention = (language) => ({ ...connected([], language), resources: { ...connected([], language).resources, 'registrar-attention': { status: 'loaded', data: ATTENTION } } })

test('the attention table draws the platform event items ranked, each opening its screen, and says how many event types are not checked', () => {
  const rows = commandCenterOf(withAttention('en-US')).rows.filter((row) => row.id.startsWith('ev-'))
  assert.deepEqual(rows.map((row) => [row.id, row.rank, row.count, row.route]), [['ev-holds', 'high', 3, 'enrollment'], ['ev-grades', 'upcoming', 2, 'record-corrections'], ['ev-dropped', 'upcoming', 5, 'enrollment']].sort((a, b) => 0))
  const out = page(withAttention('en-US'))
  assert.match(out, /data-attention="ev-holds" data-rank="high"/)
  assert.match(out, /3 students blocked/); assert.match(out, /2 in 30 days/); assert.match(out, /5 in 30 days/)
  assert.match(out, /4 event types not checked yet/)
  assert.match(out, /data-route="record-corrections"/)
  const es = page(withAttention('es-US'))
  assert.match(es, /Retenciones nuevas/); assert.match(es, /3 estudiantes bloqueados/); assert.match(es, /2 en 30 días/); assert.match(es, /4 tipos de evento sin revisar aún/)
  assert.doesNotMatch(out + es, /undefined|\[object Object\]|NaN/)
})

test('without the platform read there are no event rows and no not-checked line, and an unknown or malformed item is left out', () => {
  assert.equal(commandCenterOf(connected([])).rows.some((row) => row.id.startsWith('ev-')), false)
  assert.doesNotMatch(page(connected([])), /not checked yet/)
  const bad = { ...connected([]), resources: { 'registrar-attention': { status: 'loaded', data: { items: [{ id: 'holds', rank: 'high', count: 'x' }, { id: 'holds', rank: 'urgent', count: 2 }], notEvaluated: [] } } } }
  assert.deepEqual(commandCenterOf(bad).rows, [])
})

// Step 8.23.33: failed integrations in the attention table, named, with no screen to open and no record content.
const INTEGRATIONS = (systems) => ({ ...connected([], 'en-US'), resources: { 'registrar-attention': { status: 'loaded', data: { items: [{ id: 'integrations', event: 'integration.failed', rank: 'upcoming', count: systems.length, systems, windowDays: 30, policy: null }], notEvaluated: [] } } } })

test('a failed integration is an Upcoming row that names the known systems, with plain text for its action and nothing to open', () => {
  const state = INTEGRATIONS(['dining', 'parking'])
  const [row] = commandCenterOf(state).rows
  assert.deepEqual([row.id, row.rank, row.count, row.route, row.systems], ['ev-integrations', 'upcoming', 2, null, ['dining', 'parking']])
  const out = page(state)
  assert.match(out, /data-attention="ev-integrations" data-rank="upcoming"/)
  assert.match(out, /Integrations/); assert.match(out, /2 in 30 days/); assert.match(out, /Dining and Parking|Dining, Parking/); assert.match(out, /Check the system/)
  const rowHtml = out.slice(out.indexOf('data-attention="ev-integrations"'), out.indexOf('</tr>', out.indexOf('data-attention="ev-integrations"')))
  assert.doesNotMatch(rowHtml, /<button/, 'there is no screen that resolves it, so nothing looks clickable')
  const es = page({ ...state, preferences: { language: 'es-US', locale: 'es-US' } })
  assert.match(es, /Integraciones/); assert.match(es, /2 en 30 días/); assert.match(es, /Comedor/); assert.match(es, /Estacionamiento/); assert.match(es, /Revise el sistema/)
})

test('a system this screen has no label for is left out of the names, and no name is shown without one', () => {
  const out = page(INTEGRATIONS(['dining', '<img src=x>', 'payroll']))
  assert.match(out, /Dining/); assert.doesNotMatch(out, /payroll|&lt;img|<img src/)
  const none = commandCenterOf(INTEGRATIONS(['payroll'])).rows[0]
  assert.deepEqual(none.systems, [])
  assert.doesNotMatch(page(INTEGRATIONS(['payroll'])), /data-systems/)
})

// Step 8.23.34: cancelled sections in the attention table, as counts only, opening Enrollment.
const CANCELLED = (item) => ({ ...connected([], 'en-US'), resources: { 'registrar-attention': { status: 'loaded', data: { items: [{ id: 'cancelled', event: 'registration.section_cancelled', rank: 'upcoming', count: 3, affectedStudents: 48, windowDays: 30, policy: null, ...item }], notEvaluated: [] } } } })

test('cancelled sections are an Upcoming row with the section and student counts, opening Enrollment, and no section, course or student', () => {
  const state = CANCELLED({})
  const [row] = commandCenterOf(state).rows
  assert.deepEqual([row.id, row.rank, row.count, row.students, row.route], ['ev-cancelled', 'upcoming', 3, 48, 'enrollment'])
  const out = page(state)
  const rowHtml = out.slice(out.indexOf('data-attention="ev-cancelled"'), out.indexOf('</tr>', out.indexOf('data-attention="ev-cancelled"')))
  assert.match(rowHtml, /data-rank="upcoming"/); assert.match(rowHtml, /Sections cancelled/); assert.match(rowHtml, /3 in 30 days/); assert.match(rowHtml, /48 students enrolled/)
  assert.match(rowHtml, /data-route="enrollment"/); assert.match(rowHtml, /Open Enrollment/)
  assert.doesNotMatch(out, /not checked yet/)
  const es = page({ ...state, preferences: { language: 'es-US', locale: 'es-US' } })
  assert.match(es, /Secciones canceladas/); assert.match(es, /3 en 30 días/); assert.match(es, /48 estudiantes matriculados/); assert.match(es, /Abrir Matrícula/)
  assert.match(page(CANCELLED({ count: 1, affectedStudents: 1 })), /1 student enrolled/)
})

test('a cancelled row with no student count still draws, and a count that is not a number is left out', () => {
  assert.equal(commandCenterOf(CANCELLED({ affectedStudents: undefined })).rows[0].students, null)
  assert.doesNotMatch(page(CANCELLED({ affectedStudents: 'x' })), /students enrolled|NaN|undefined/)
  assert.equal(commandCenterOf(CANCELLED({ count: 0 })).rows.length, 0)
})

// Step 8.23.35: transfer transcripts and requirement changes in the attention table, as counts only, with plain text to say what to do.
const FAMILIES = (items) => ({ ...connected([], 'en-US'), resources: { 'registrar-attention': { status: 'loaded', data: { items, notEvaluated: [] } } } })
const TRANSCRIPTS = { id: 'transcripts', event: 'records.transfer_transcript_arrived', rank: 'upcoming', count: 4, windowDays: 30, policy: null }
const REQUIREMENTS = { id: 'requirements', event: 'academics.requirement_changed', rank: 'upcoming', count: 2, windowDays: 30, policy: null }

test('transfer transcripts and requirement changes are Upcoming rows with a count, plain text for the action and nothing to open', () => {
  const state = FAMILIES([TRANSCRIPTS, REQUIREMENTS])
  assert.deepEqual(commandCenterOf(state).rows.map((row) => [row.id, row.rank, row.count, row.route]), [['ev-transcripts', 'upcoming', 4, null], ['ev-requirements', 'upcoming', 2, null]])
  const out = page(state)
  const rowOf = (id) => out.slice(out.indexOf(`data-attention="${id}"`), out.indexOf('</tr>', out.indexOf(`data-attention="${id}"`)))
  assert.match(rowOf('ev-transcripts'), /Transfer transcripts/); assert.match(rowOf('ev-transcripts'), /4 in 30 days/); assert.match(rowOf('ev-transcripts'), /Evaluate the credits/)
  assert.match(rowOf('ev-requirements'), /Requirements changed/); assert.match(rowOf('ev-requirements'), /2 in 30 days/); assert.match(rowOf('ev-requirements'), /Review the requirement/)
  for (const id of ['ev-transcripts', 'ev-requirements']) { assert.doesNotMatch(rowOf(id), /<button/, `${id}: nothing looks clickable`); assert.match(rowOf(id), /data-rank="upcoming"/) }
  assert.doesNotMatch(out, /not checked yet|undefined|NaN/)
  const es = page({ ...state, preferences: { language: 'es-US', locale: 'es-US' } })
  assert.match(es, /Transcripciones de transferencia/); assert.match(es, /4 en 30 días/); assert.match(es, /Evalúe los créditos/)
  assert.match(es, /Requisitos modificados/); assert.match(es, /2 en 30 días/); assert.match(es, /Revise el requisito/)
})

test('a transcripts or requirements item with no count, or a count of zero, draws no row', () => {
  assert.equal(commandCenterOf(FAMILIES([{ ...TRANSCRIPTS, count: 0 }, { ...REQUIREMENTS, count: 'x' }])).rows.length, 0)
})
