import test from 'node:test'
import assert from 'node:assert/strict'
import { GW_MCP_DOMAIN_MODULES, GW_MCP_WORK_UNIT_REGISTRY } from './contracts/gw-mcp-work-units.js'
import { toHtml } from '@highered/shared-ui'
import { SKELETONS, SKELETON_TEXT, coverageOf, renderSkeleton, renderSkeletonCard, skeletonsFor, summaryLine } from './work-floor-skeletons.js'
import { districts, roles } from './work-floor-model.js'
import { floorState, renderFloorHtml } from './work-floor.js'

// Step 8.78.6: skeletons for proposed surfaces; coverage is computed from the registry.
const ids = new Set(GW_MCP_WORK_UNIT_REGISTRY.map((unit) => unit.id))

test('every skeleton names a real workspace and every unit it names is in the registry', () => {
  const workspaces = new Set(GW_MCP_DOMAIN_MODULES.map((module) => module.id))
  assert.equal(SKELETONS.length, 18)
  for (const skeleton of SKELETONS) {
    assert.ok(skeleton.roleIds.length, skeleton.id)
    const card = toHtml(renderSkeletonCard(skeleton, false))
    for (const id of skeleton.roleIds) {
      const role = roles().find(role => role.id === id)
      assert.ok(role, `${skeleton.id} has unknown Atlas role ${id}`)
      assert.ok(card.includes(role.label))
    }
    assert.ok(workspaces.has(skeleton.district), skeleton.id)
    for (const step of skeleton.workflow) {
      if (step.unitId) assert.ok(ids.has(step.unitId), `${skeleton.id}: ${step.unitId}`)
      assert.ok(step.result.length > 0, `${skeleton.id}: a step with no fixture result`)
      assert.ok(SKELETON_TEXT.actors[step.actor], step.actor)
    }
    for (const need of skeleton.needs) if (need.unitId) assert.ok(ids.has(need.unitId), `${skeleton.id}: ${need.unitId}`)
    assert.ok(skeleton.needs.some((need) => !need.unitId || need.partial), `${skeleton.id} should show at least one gap`)
  }
})

test('coverage is derived: registered, partial and missing add up, and a removed unit turns Missing', () => {
  for (const skeleton of SKELETONS) {
    const coverage = coverageOf(skeleton)
    assert.equal(coverage.registered + coverage.partial + coverage.missing, coverage.total)
    assert.match(summaryLine(coverage), /capabilities registered/)
  }
  const ghost = { needs: [{ capability: 'x', unitId: 'highered.nowhere.nothing' }, { capability: 'y', unitId: null }, { capability: 'z', unitId: GW_MCP_WORK_UNIT_REGISTRY[0].id }] }
  assert.deepEqual(coverageOf(ghost).rows.map((row) => row.status), ['missing', 'missing', 'registered'])
})

test('the Registration and student-section skeletons are the ones the plan named', () => {
  assert.deepEqual(skeletonsFor('registration').map((skeleton) => skeleton.id), ['course-search', 'seat-requests', 'waitlist', 'add-drop'])
  assert.deepEqual(['dorms', 'food-plans', 'student-id', 'parking', 'student-health'].map((id) => skeletonsFor(id).map((skeleton) => skeleton.id)), [['resident-support'], ['student-dining'], ['student-id'], ['student-parking'], ['student-health']])
  assert.deepEqual(['admissions', 'enrollment', 'records', 'finances'].map((id) => skeletonsFor(id).map((skeleton) => skeleton.id)), [['scholarship-intake'], ['deposit-intent'], ['attendance-records'], ['work-study']])
})

test('a skeleton renders its workflow, the coverage table and what it needs next, and escapes its text', () => {
  const out = toHtml(renderSkeleton(SKELETONS[0]))
  assert.match(out, /Workflow needed/)
  assert.match(out, /<table class="floor-coverage"/)
  assert.match(out, /Missing/)
  assert.match(out, /What it needs next/)
  const hostile = { ...SKELETONS[0], title: '<script>alert(1)</script>' }
  assert.ok(!toHtml(renderSkeleton(hostile)).includes('<script>'))
  assert.ok(toHtml(renderSkeletonCard(SKELETONS[0], false)).includes('data-skeleton="course-search"'))
})

test('the Work Floor shows the proposed surfaces in Registration and counts them on the tile', () => {
  floorState.showAll = true; floorState.districtId = 'registration'; floorState.openSkeletonId = null
  const out = renderFloorHtml()
  assert.match(out, /Proposed surfaces/)
  assert.match(out, /4 proposed/)
  assert.ok(districts().some((district) => district.id === 'registration'))
  floorState.openSkeletonId = 'waitlist'
  assert.match(renderFloorHtml(), /Join a waitlist and be enrolled when a seat opens/)
  floorState.openSkeletonId = null
})

test('Student Health names the privacy decision it waits on and keeps health content out of the assistant', () => {
  const health = SKELETONS.find((skeleton) => skeleton.id === 'student-health')
  assert.ok(health.needs.some((need) => !need.unitId && /8\.77\.12/.test(need.note)))
  assert.ok(health.workflow.some((step) => /never|does not keep/i.test(step.text + step.result.join(' '))))
})

test('Add or drop shows policy, academic-progress and aid impact before one approval, and records what the platform lacks', () => {
  const skeleton = SKELETONS.find((item) => item.id === 'add-drop')
  assert.equal(skeleton.district, 'registration')
  const used = new Set(skeleton.workflow.map((step) => step.unitId).filter(Boolean))
  for (const unit of ['highered.registration.registration-change', 'highered.academics.degree-progress', 'highered.aid-eligibility.eligibility']) assert.ok(used.has(unit), unit)
  assert.ok(skeleton.workflow.some((step) => !step.unitId && /window|W\b/.test(step.text)), 'the policy window step')
  const approval = skeleton.workflow.at(-1)
  assert.match(approval.text, /together/)
  assert.match(approval.result.join(' '), /audit/)
  const coverage = coverageOf(skeleton)
  const missing = coverage.rows.filter((row) => row.status === 'missing').map((row) => row.capability).join(' | ')
  assert.match(missing, /deadline/)
  assert.match(missing, /drop or a withdrawal/)
  assert.match(missing, /together/)
  for (const unit of ['highered.aid-eligibility.renewal', 'highered.finances.refund', 'highered.finances.account-balance']) assert.ok(skeleton.needs.some((need) => need.unitId === unit), unit)
})

test('the institution skeletons are in the workspaces the plan named and record the units and definitions they lack', () => {
  assert.deepEqual(['people', 'programs', 'reports'].map((id) => skeletonsFor(id).map((skeleton) => skeleton.id)), [['org-chart'], ['accreditation'], ['faculty-workload']])
  const missing = (id) => coverageOf(SKELETONS.find((skeleton) => skeleton.id === id)).rows.filter((row) => row.status === 'missing').map((row) => row.capability).join(' | ')
  assert.match(missing('accreditation'), /standards/)
  assert.match(missing('faculty-workload'), /Define the workload metric/)
  assert.match(missing('org-chart'), /reporting line/)
  assert.ok(coverageOf(SKELETONS.find((skeleton) => skeleton.id === 'org-chart')).rows.some((row) => row.status === 'partial' && /hierarchy/.test(row.capability)))
})

test('running a card closes an open skeleton so its answer shows, and a skeleton step still answers inside the skeleton', async () => {
  const floor = await import('./work-floor.js')
  const { floorState, runUnit, renderFloorHtml, leaveSkeleton, setStageDelay } = floor
  setStageDelay(0)
  Object.assign(floorState, { roleId: 'student', districtId: 'registration', showAll: true, runs: {}, openUnitId: null })
  const unit = 'highered.registration.schedule'
  const shown = () => /floor-answer/.test(renderFloorHtml())
  floorState.openSkeletonId = 'course-search'
  await runUnit(unit)
  assert.equal(shown(), false, 'with a skeleton open the card keeps its answer hidden')
  leaveSkeleton()
  assert.equal(floorState.openSkeletonId, null)
  assert.equal(floorState.runStep, null)
  assert.equal(shown(), true, 'after leaving the skeleton the card shows the answer it already has')
  floorState.openSkeletonId = 'course-search'; floorState.runStep = 'course-search:0'
  await runUnit(unit)
  assert.match(renderFloorHtml(), /floor-skeleton/)
})

test('the Operations fixture distinguishes the named grant, the workspace grant and an absent grant', () => {
  const [fixture] = skeletonsFor('operations')
  assert.ok(ids.has(fixture.service.unitId))
  assert.deepEqual(fixture.service.callers.map(caller => caller.role), ['admin', 'student', 'applicant'])
  const student = toHtml(renderSkeleton(fixture, { roleId: 'student' }))
  assert.match(student, /Why can a student call this/)
  assert.match(student, /No fields returned/)
  assert.doesNotMatch(student, /data-unit="highered.people.access-review"/)
  assert.match(toHtml(renderSkeleton(fixture, { roleId: 'admin' })), /data-unit="highered.people.access-review"/)
  assert.equal(coverageOf(fixture).missing, 3)
})
