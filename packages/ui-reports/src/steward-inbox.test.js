import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost } from '@highered/ui-kernel'
import { dataStewardModule, institutionalResearchModule, renderStewardInbox } from './index.js'
import { similarMetrics } from './data.js'
import { STEWARD_MESSAGES } from './steward-copy.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [institutionalResearchModule, dataStewardModule], clock })
const METRIC = { id: 'housing.accessible_rooms', label: 'Accessible rooms', measure: 'count', source: { table: 'housingRooms', where: [{ field: 'accessible', op: 'eq', values: ['true'] }] }, dimensions: ['room_type'], synonyms: ['accessible rooms'], rationale: 'Housing needs the number of accessible rooms by type.' }
const draw = (state, language = 'en-US') => toHtml(renderStewardInbox({ ...state, preferences: { ...state.preferences, language, locale: language } }))
const steward = () => { const store = standalone(); const sent = store.proposeMetric(METRIC); store.setRole('data-steward'); return { store, sent } }

test('the empty queue names metric proposals and reports, and never mentions a student’s plan', () => {
  const store = standalone(); store.setRole('data-steward')
  const out = draw(store.getState())
  assert.match(out, /Needs your decision/); assert.match(out, /Metric proposals and reports from analysts appear here/)
  assert.match(out, /Select a metric proposal or a report to review it/)
  assert.doesNotMatch(out, /student’s plan|student's plan|Opening a student/)
  const es = draw(store.getState(), 'es-US')
  assert.match(es, /Requiere su decisión/); assert.match(es, /Las propuestas de métricas y los informes de analistas aparecen aquí/)
  assert.match(es, /Seleccione una propuesta de métrica o un informe/); assert.doesNotMatch(es, /Needs your decision|Nothing is waiting/)
})

test('a waiting metric proposal is labelled Metric proposal in the queue', () => {
  const { store } = steward()
  const out = draw(store.getState())
  assert.match(out, /Add metric: Accessible rooms/); assert.match(out, /Metric proposal/); assert.match(out, /Due 3d/)
  assert.match(draw(store.getState(), 'es-US'), /Propuesta de métrica/)
})

test('a selected metric proposal reads back its definition, privacy check, similar metrics and the analyst’s reason', () => {
  const { store, sent } = steward()
  assert.equal(store.selectProposal(sent.proposalId).ok, true)
  const out = draw(store.getState())
  for (const word of ['Definition', 'Read-back', 'Privacy check', 'Similar metrics', 'Analyst’s reason']) assert.match(out, new RegExp(word))
  assert.match(out, /Counts rows in housingRooms\./); assert.match(out, /Only rows where accessible is true\./); assert.match(out, /Split by Room type\./)
  assert.match(out, /counts rows in housingRooms, split by Room type\. It reads that table only and cannot reach a name or an ID\./)
  assert.match(out, /Reads only a table and fields a metric may read/); assert.match(out, /Groups under five are hidden/); assert.match(out, /The analyst cannot approve their own metric/)
  assert.equal((out.match(/>Pass</g) ?? []).length, 3)
  assert.match(out, /Housing needs the number of accessible rooms by type\./)
  const es = draw(store.getState(), 'es-US')
  for (const word of ['Definición', 'Lectura de confirmación', 'Revisión de privacidad', 'Métricas similares', 'Motivo del analista', 'Cumple', 'Aprobar', 'Rechazar']) assert.match(es, new RegExp(word))
  assert.match(es, /Cuenta filas de housingRooms\./); assert.match(es, /Solo filas donde accessible es true\./); assert.match(es, /Se divide por Tipo de habitación\./)
  assert.doesNotMatch(out + es, /undefined|\[object Object\]|NaN/)
})

test('similar metrics come from the catalog: the same domain, or a shared word', () => {
  const store = standalone(); assert.equal(store.proposeMetric({ ...METRIC, id: 'housing.rooms_for_access', label: 'Rooms for access', synonyms: ['rooms for access'] }).ok, true); store.setRole('data-steward')
  store.selectProposal(store.getState().proposals.find((item) => item.kind === 'metric-add').id)
  assert.match(draw(store.getState()), /Housing occupancy \(housing\.occupancy\)|Open beds \(housing\.open_beds\)/)
  assert.deepEqual(similarMetrics({ id: 'zzzz.rooms', label: 'Zzzzz rooms' }, { metrics: [{ id: 'housing.occupancy', label: 'Occupancy', domain: 'housing', synonyms: [] }] }), [])
  assert.deepEqual(similarMetrics({ id: 'housing.rooms', label: 'Zzzzz rooms' }, { metrics: [{ id: 'housing.occupancy', label: 'Occupancy', domain: 'housing', synonyms: [] }] }).map((item) => item.id), ['housing.occupancy'])
})

test('the reason form posts to the existing decide action, with both buttons, and a reason is still required', () => {
  const { store, sent } = steward()
  store.selectProposal(sent.proposalId)
  const out = draw(store.getState())
  assert.match(out, /data-form="decide"/); assert.match(out, /name="reason"/); assert.match(out, /Reason \(the analyst can see it\)/); assert.match(out, /A reason is required to approve or decline\./)
  assert.match(out, /value="approve"/); assert.match(out, /value="reject"/); assert.match(out, />Approve</); assert.match(out, />Decline</)
  assert.equal(store.decide(sent.proposalId, 'reject', '').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.decide(sent.proposalId, 'reject', 'The existing active metric already counts this.').ok, true)
  assert.match(draw(store.getState()), /declined: The existing active metric already counts this\./)
})

test('a steward cannot decide their own proposal: the buttons are disabled and a note says another steward must decide', () => {
  const { store, sent } = steward()
  store.selectProposal(sent.proposalId)
  const own = { ...store.getState(), proposals: store.getState().proposals.map((item) => ({ ...item, proposerRole: 'data-steward' })) }
  const out = draw(own)
  assert.match(out, /You proposed this, so another data steward must decide it\./)
  assert.equal((out.match(/disabled/g) ?? []).length >= 2, true)
  assert.match(draw(own, 'es-US'), /Usted propuso esto, así que otro administrador de datos debe decidirlo\./)
  assert.doesNotMatch(draw(store.getState()), /You proposed this/)
})

test('a report awaiting publication shows as a Report with its plan, reasons and policy checks', () => {
  const store = standalone()
  store.designReport({ question: 'Email me this report daily at 8am: housing occupancy by building' }); const sent = store.sendReport(); store.setRole('data-steward'); store.selectProposal(sent.proposalId)
  const out = draw(store.getState())
  assert.match(out, />Report</); assert.match(out, /Report · sent for publication by an analyst/); assert.match(out, /Plan/); assert.match(out, /Every metric, split and filter is in the catalog/)
  assert.match(out, /data-form="decide"/)
})

test('the English and Spanish messages have the same keys', () => {
  assert.deepEqual(Object.keys(STEWARD_MESSAGES['es-US']).sort(), Object.keys(STEWARD_MESSAGES['en-US']).sort())
})

test('text the analyst typed is escaped', () => {
  const store = standalone(); const sent = store.proposeMetric({ ...METRIC, rationale: 'Housing <b>needs</b> the count of accessible rooms.' }); store.setRole('data-steward'); store.selectProposal(sent.proposalId)
  const out = draw(store.getState())
  assert.doesNotMatch(out, /<b>needs<\/b>/); assert.match(out, /&lt;b&gt;needs&lt;\/b&gt;/)
})
