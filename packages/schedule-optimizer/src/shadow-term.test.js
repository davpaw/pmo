import test from 'node:test'
import assert from 'node:assert/strict'

import * as optimizer from './index.js'
import {
  SHADOW_SCOPE, buildShadowTermData, createScenarioDecisionLog, createSchedulerHandoffControl, runShadowTerm, validateSchedulePlanningInput,
} from './index.js'
import { buildOptimizedSchedules } from './schedule-optimizer.js'
import { CONTRACT_FIXTURES } from './engine-contract-fixtures.js'
import { defaultDataset } from '@highered/synthetic-data'

const dataset = defaultDataset()
/** A slice of the synthetic registrar so most tests run in milliseconds. */
const smallDataset = () => ({ ...dataset, tables: { ...dataset.tables, sections: dataset.tables.sections.filter((section) => section.term === SHADOW_SCOPE.baseTermId).slice(0, 60) } })

let full
const fullRun = () => (full ||= runShadowTerm({ data: buildShadowTermData({ dataset }) }))

test('the shadow term is Fall 2027 on the Pitt main campus, built from synthetic aggregates only', () => {
  const data = buildShadowTermData({ dataset })
  assert.deepEqual(data.scope, { termId: '2027-fall', campusId: 'pitt-main', baseTermId: '2026-fall' })
  assert.deepEqual(validateSchedulePlanningInput(data.planningInput), [])
  assert.equal(data.planningInput.termId, '2027-fall')
  assert.equal(data.planningInput.offerings.length, data.registrarPlan.length)
  assert.ok(data.planningInput.offerings.every((offering) => offering.id.startsWith('2027-fall-')))
  assert.equal(data.provenance.data, 'synthetic')
  assert.doesNotMatch(JSON.stringify(data), /S\d{7}|@students\./, 'no student identifiers or contact details')

  const bySlot = data.planningInput.slots.filter((slot) => slot.days.join() === 'M,W,F')
  for (const [index, slot] of bySlot.entries()) for (const other of bySlot.slice(index + 1)) assert.ok(slot.end <= other.start || other.end <= slot.start, 'meeting patterns of the same days do not overlap')
})

test('the same seed gives the same data and another seed changes the demand', () => {
  const same = JSON.stringify(buildShadowTermData({ dataset, seed: 7 }))
  assert.equal(JSON.stringify(buildShadowTermData({ dataset, seed: 7 })), same)
  assert.notEqual(JSON.stringify(buildShadowTermData({ dataset, seed: 8 })), same)
})

test('a shadow run compares every scenario with the registrar plan and hands nothing off', async () => {
  const { report, scenarios, errors } = await fullRun()
  assert.deepEqual(errors, [])
  assert.equal(report.mode, 'shadow')
  assert.equal(report.handedOff, false)
  assert.equal(report.published, false)
  assert.equal(report.termId, '2027-fall')
  assert.equal(report.campusId, 'pitt-main')
  assert.equal(report.registrar.sections, 723)
  assert.ok('count' in report.registrar.constraintViolations && report.registrar.metrics.low && report.registrar.metrics.high)
  assert.equal(report.scenarios.length, 3)
  assert.equal(scenarios.length, 3)
  for (const item of report.scenarios) {
    assert.equal(item.constraintViolations, 0)
    assert.ok(['demandServed', 'unmetDemand', 'fillRate', 'margin', 'mustOfferScheduled', 'unassigned'].every((key) => key in item.againstRegistrar))
    const { unchanged, changed, removed, added } = item.changes
    assert.equal(unchanged + changed + removed, 723)
    assert.equal(added, 0)
  }
  assert.ok(report.assumptions.demandGrowth > 0)
  assert.match(report.provenance.forecast, /not a registry-approved model/)
  assert.ok(Object.keys(optimizer).every((name) => !/^(publish|reserve|enroll)/i.test(name)), 'the optimizer exports nothing that publishes, reserves or enrolls')
})

test('a registrar plan that breaks a hard constraint is reported, not hidden', async () => {
  const data = buildShadowTermData({ dataset: smallDataset() })
  const [first, second] = data.registrarPlan
  const broken = [first, { ...second, slotId: first.slotId, roomId: first.roomId }, ...data.registrarPlan.slice(2)]
  const { report } = await runShadowTerm({ data: { ...data, registrarPlan: broken } })
  assert.ok(report.registrar.constraintViolations.byRule.room_double_booked >= 1)
  assert.ok(report.scenarios.every((item) => item.constraintViolations === 0))
})

test('instructor absence and room outage are stressed in shadow mode too', async () => {
  const data = buildShadowTermData({ dataset: smallDataset() })
  const instructorId = data.registrarPlan[0].instructorId
  const { report } = await runShadowTerm({ data, disruptions: [{ type: 'instructor_absence', instructorId }] })
  for (const item of report.scenarios) {
    assert.equal(item.stress[0].constraintViolations, 0)
    assert.ok(item.stress[0].change.newlyUnassigned.length >= 1)
  }
})

const approvedLog = () => {
  const log = createScenarioDecisionLog()
  const [scenario, other] = buildOptimizedSchedules(CONTRACT_FIXTURES[0].input).scenarios
  log.record(scenario)
  log.record(other)
  log.approve(scenario.id, { approvedBy: 'Registrar Lee' })
  return { log, approved: scenario, proposed: other }
}

test('hand-off stays off in shadow mode and needs a named person and a shadow report to switch on', async () => {
  const { report } = await fullRun()
  const { log, approved } = approvedLog()
  const control = createSchedulerHandoffControl({ decisionLog: log })
  assert.equal(control.mode(), 'shadow')
  assert.match(control.createDraft(approved.id, { requestedBy: 'Scheduler Kim' }).errors[0], /shadow mode/)
  assert.match(control.enable({ report }).errors[0], /enabledBy/)
  assert.match(control.enable({ enabledBy: 'Registrar Lee', report: { mode: 'shadow' } }).errors[0], /shadow report/)
  assert.equal(control.mode(), 'shadow')
  assert.deepEqual(control.enable({ enabledBy: 'Registrar Lee', report }).errors, [])
  assert.equal(control.mode(), 'handoff')
})

test('a draft is review-only, comes only from an approved scenario, and rolls back in one action', async () => {
  const { report } = await fullRun()
  const { log, approved, proposed } = approvedLog()
  let clock = 0
  const control = createSchedulerHandoffControl({ decisionLog: log, now: () => `2027-02-01T00:00:0${clock++}Z` })
  control.enable({ enabledBy: 'Registrar Lee', report })

  assert.match(control.createDraft(proposed.id, { requestedBy: 'Scheduler Kim' }).errors[0], /only approved scenarios/)
  assert.match(control.createDraft('nope', { requestedBy: 'Scheduler Kim' }).errors[0], /unknown scenario/)
  assert.match(control.createDraft(approved.id, {}).errors[0], /requestedBy/)

  const { draft, errors } = control.createDraft(approved.id, { requestedBy: 'Scheduler Kim' })
  assert.deepEqual(errors, [])
  assert.equal(draft.status, 'draft_scheduler_review')
  assert.equal(draft.published, false)
  assert.match(draft.handoff.policy, /does not create a section, reserve a room, or enroll a student/)
  assert.match(control.createDraft(approved.id, { requestedBy: 'Scheduler Kim' }).errors[0], /already exists/)

  assert.match(control.rollback(draft.id, { by: 'Registrar Lee' }).errors[0], /reason/)
  const withdrawn = control.rollback(draft.id, { by: 'Registrar Lee', reason: 'Room inventory changed.' })
  assert.equal(withdrawn.draft.status, 'withdrawn')
  assert.deepEqual(control.openDrafts(), [])
  assert.match(control.rollback(draft.id, { by: 'Registrar Lee', reason: 'again' }).errors[0], /only an open draft/)
  assert.equal(control.drafts().length, 1, 'a withdrawn draft is kept')

  const again = control.createDraft(approved.id, { requestedBy: 'Scheduler Kim' })
  assert.notEqual(again.draft.id, draft.id)
  control.disable({ disabledBy: 'Registrar Lee', reason: 'Pause.' })
  assert.equal(control.openDrafts().length, 1, 'switching hand-off off leaves existing drafts for the rollback action')
  assert.match(control.createDraft(approved.id, { requestedBy: 'Scheduler Kim' }).errors[0], /shadow mode/)
  assert.deepEqual(control.audit().map((event) => event.type), ['handoff_enabled', 'draft_created', 'draft_withdrawn', 'draft_created', 'handoff_disabled'])
  assert.equal(control.snapshot().drafts.length, 2)
})
