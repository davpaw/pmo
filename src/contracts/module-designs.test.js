import test from 'node:test'
import assert from 'node:assert/strict'
import { DESIGN_POLICIES, MODULE_DESIGNS, REFUSED_REASONS, gapPlanErrors, validateModuleDesigns, approverRolesFor } from './module-designs.js'
import { MONEY_POLICIES, MONEY_SUPERSEDED_DEMO_POLICY_IDS, validateMoneyPolicies } from './money-policies.js'
import { CAMPUS_POLICIES, validateCampusPolicies } from './campus-policies.js'
import { REPORTS_POLICIES, validateReportsPolicies } from './reports-policies.js'
import { SERVICES_POLICIES, validateServicesPolicies } from './services-policies.js'
import { ACADEMIC_POLICIES, SUPERSEDED_DEMO_POLICY_IDS, validateAcademicPolicies } from './academic-policies.js'
import { FRONT_DOOR_POLICIES, FRONT_DOOR_POLICY_IDS, validateFrontDoorPolicies } from './front-door-policies.js'
import { GW_MCP_DOMAIN_MODULES } from './gw-mcp-work-units.js'

test('every module has a design card and the registries agree', () => {
  assert.deepEqual(validateModuleDesigns(), [])
  assert.deepEqual(validateFrontDoorPolicies(), [])
  assert.equal(MODULE_DESIGNS.length, GW_MCP_DOMAIN_MODULES.length)
})

test('the front door is fully designed and the rest are outlined', () => {
  const designed = MODULE_DESIGNS.filter((card) => card.depth === 'designed').map((card) => card.moduleId).sort()
  assert.deepEqual(designed, ['academics', 'admissions', 'aid-eligibility', 'campus-life', 'catalog', 'dorms', 'enrollment', 'finances', 'food-plans', 'parking', 'people', 'programs', 'records', 'recruiting', 'registration', 'reports', 'safety', 'schedule-optimizer', 'student-aid', 'student-health', 'student-id', 'support'])
})

test('an inbox item names the roles its policy requires', () => {
  assert.deepEqual(approverRolesFor('highered.enrollment.offer-strategy').sort(), ['enrollment-manager', 'financial_aid_reviewer'])
  assert.equal(FRONT_DOOR_POLICY_IDS.length, FRONT_DOOR_POLICIES.length)
})

test('a card that cites an unknown policy is rejected', () => {
  const designs = structuredClone(MODULE_DESIGNS)
  designs.find((card) => card.moduleId === 'admissions').proposals[0].policyIds = ['front-door.does-not-exist']
  assert.ok(validateModuleDesigns({ designs }).some((message) => /unknown policy/.test(message)))
})

test('an inbox item shown to the wrong role is rejected', () => {
  const designs = structuredClone(MODULE_DESIGNS)
  const item = designs.find((card) => card.moduleId === 'admissions').inbox.find((entry) => entry.kind === 'decision')
  item.actsAs = ['admissions-reader']
  assert.ok(validateModuleDesigns({ designs }).some((message) => /policy needs/.test(message)))
})

test('a card that cites a missing studio, widget or pilot is rejected', () => {
  const designs = structuredClone(MODULE_DESIGNS)
  const found = validateModuleDesigns({ designs, knownStudios: [], knownWidgets: [], knownPilots: [] })
  assert.ok(found.some((message) => /unknown studio/.test(message)))
  assert.ok(found.some((message) => /unknown widget/.test(message)))
  assert.ok(found.some((message) => /unknown pilot/.test(message)))
})

test('the academic policies are valid, and a requirement change names the committee and a review names the dean', () => {
  assert.deepEqual(validateAcademicPolicies(), [])
  assert.equal(ACADEMIC_POLICIES.length, 19)
  assert.deepEqual(approverRolesFor('highered.student-aid.package-release'), ['aid-director'])
  assert.deepEqual(approverRolesFor('highered.student-aid.package-response'), ['financial_aid_reviewer'])
  assert.deepEqual(approverRolesFor('highered.registration.hold-clearance'), ['registrar'])
  assert.deepEqual(approverRolesFor('highered.programs.requirement-change'), ['curriculum-committee', 'dean'])
  assert.deepEqual(approverRolesFor('highered.programs.program-review'), ['dean'])
  assert.deepEqual(approverRolesFor('highered.catalog.release-publication'), ['registrar'])
  assert.deepEqual(approverRolesFor('highered.schedule-optimizer.scheduler-handoff'), ['scheduler', 'registrar'])
  assert.deepEqual(approverRolesFor('highered.registration.override-request'), ['advisor'])
})

test('the demo stand-ins the academic policies replace are no longer seeded beside them', () => {
  const covered = new Set(ACADEMIC_POLICIES.flatMap((item) => item.appliesTo.workUnitIds))
  for (const id of ['highered.academics.academic-plan', 'highered.registration.schedule-plan', 'highered.schedule-optimizer.planning-input']) assert.ok(covered.has(id), id)
  assert.deepEqual([...SUPERSEDED_DEMO_POLICY_IDS].sort(), ['demo.program-change-advisor', 'demo.registrar-optimizer-input'])
})

test('the money policies are valid, and each decision names its own approver', () => {
  assert.deepEqual(validateMoneyPolicies(), [])
  assert.equal(MONEY_POLICIES.length, 6)
  assert.deepEqual([...MONEY_SUPERSEDED_DEMO_POLICY_IDS], ['demo.aid-review'])
  assert.deepEqual(approverRolesFor('highered.finances.payment-plan'), ['student-accounts'])
  assert.deepEqual(approverRolesFor('highered.student-aid.aid-appeal'), ['financial_aid_reviewer'])
  assert.deepEqual(approverRolesFor('highered.aid-eligibility.exception-review'), ['financial_aid_reviewer'])
  assert.deepEqual(approverRolesFor('highered.aid-eligibility.rule-simulation'), ['aid-director'])
})

test('the services policies are valid, and each decision names its own approver', () => {
  assert.deepEqual(validateServicesPolicies(), [])
  assert.equal(SERVICES_POLICIES.length, 20)
  const healthConsent = SERVICES_POLICIES.find((policy) => policy.id === 'student-health.record-consent')
  assert.equal(healthConsent.consentScope, 'student-health:agent')
  assert.equal(healthConsent.effect, 'require_consent')
  assert.deepEqual(healthConsent.appliesTo.workUnitIds, ['highered.student-health.appointment-request', 'highered.student-health.secure-message', 'highered.student-health.accommodation-note'])
  assert.deepEqual(approverRolesFor('highered.support.referral'), ['support-coach'])
  assert.deepEqual(approverRolesFor('highered.student-health.accommodation-note'), ['health-staff'])
  assert.deepEqual(approverRolesFor('highered.identity.replacement'), ['id-office'])
  assert.deepEqual(approverRolesFor('highered.identity.access-issue'), ['id-office'])
  assert.deepEqual(approverRolesFor('highered.people.role-request'), ['institution-admin'])
  assert.deepEqual(approverRolesFor('highered.people.access-review'), ['department-admin'])
})

test('the campus policies are valid, and each decision names its own approver', () => {
  assert.deepEqual(validateCampusPolicies(), [])
  assert.equal(CAMPUS_POLICIES.length, 20)
  assert.deepEqual(approverRolesFor('highered.housing.maintenance-request'), ['housing-coordinator'])
  assert.deepEqual(approverRolesFor('highered.dining.plan-change'), ['dining-manager'])
  assert.deepEqual(approverRolesFor('highered.parking.permit-request'), ['parking-manager'])
  assert.deepEqual(approverRolesFor('highered.parking.citation'), ['student-affairs'])
  assert.deepEqual(approverRolesFor('highered.safety.incident-report'), ['safety-responder'])
  assert.deepEqual(approverRolesFor('highered.campus-life.campus-message'), ['student-affairs'])
  assert.deepEqual(approverRolesFor('highered.campus-life.club-membership'), ['events-moderator'])
  assert.deepEqual(approverRolesFor('highered.housing.ra-message'), [])
})

test('the reports policy sends publishing and export to a data steward and leaves subscribing self-service', () => {
  assert.deepEqual(validateReportsPolicies(), [])
  assert.equal(REPORTS_POLICIES.length, 2)
  assert.deepEqual(approverRolesFor('highered.reports.report-build'), ['data-steward'])
  assert.deepEqual(approverRolesFor('highered.reports.report-export'), ['data-steward'])
  assert.deepEqual(approverRolesFor('highered.reports.report-subscription'), [])
})

test('every gap is planned (names a step) or out of scope (a reason and an owner), and the sentences stay as they were', () => {
  for (const card of MODULE_DESIGNS) {
    assert.equal(card.gapRecords.length, card.gaps.length, card.moduleId)
    card.gapRecords.forEach((gap, index) => assert.equal(gap.text, card.gaps[index]))
    for (const gap of card.gapRecords) assert.ok((gap.step !== undefined) !== (gap.outOfScope !== undefined), gap.text)
  }
  assert.ok(MODULE_DESIGNS.flatMap((card) => card.gapRecords).some((gap) => gap.step), 'some gaps point at a step')
})

test('step 4.7.20: the compliance approver gap is closed by named policies', () => {
  const gapsOf = (moduleId) => MODULE_DESIGNS.find((card) => card.moduleId === moduleId).gapRecords
  assert.ok(!gapsOf('records').some((gap) => /proposal state machine/.test(gap.text)), 'conferral is gated by an approved proposal')
  assert.ok(MODULE_DESIGNS.every((card) => card.gapRecords.every((gap) => gap.step !== '4.7.9' && gap.step !== '4.7.20')), 'nothing waits on a finished step')
  assert.ok(!gapsOf('compliance').some((gap) => /approver policy/.test(gap.text)), 'the restated gap is gone')
  assert.ok(!gapsOf('compliance').some((gap) => /not yet policy data/.test(gap.text)), 'the vague wording is gone')
  for (const id of ['compliance.consent-registrar', 'compliance.incident-compliance-officer', 'compliance.evidence-export-compliance-officer']) {
    assert.ok(DESIGN_POLICIES.some((item) => item.id === id), id)
  }
})

test('a gap with neither a step nor a reason and owner, or with both, is rejected', () => {
  const designs = structuredClone(MODULE_DESIGNS)
  const records = designs.find((card) => card.moduleId === 'admissions').gapRecords
  records[0] = { text: 'A gap without either tracking mechanism' }
  records.push({ text: 'A gap with both tracking mechanisms', step: '3.2.1', outOfScope: { reason: 'x', owner: 'y' } })
  designs.find((card) => card.moduleId === 'admissions').gaps = records.map((record) => record.text)
  const messages = validateModuleDesigns({ designs })
  assert.equal(messages.filter((message) => /not both or neither/.test(message)).length, 2)
  designs.find((card) => card.moduleId === 'admissions').gapRecords[0] = { text: 'x', outOfScope: { reason: '', owner: 'a' } }
  assert.ok(validateModuleDesigns({ designs }).some((message) => /needs a reason and an owner/.test(message)))
  designs.find((card) => card.moduleId === 'admissions').gapRecords[0] = { text: 'x', step: 'soon' }
  assert.ok(validateModuleDesigns({ designs }).some((message) => /not a step id/.test(message)))
})

test('a planned gap fails when its step is missing or complete, and passes while the step is open', () => {
  const planned = MODULE_DESIGNS.flatMap((card) => card.gapRecords).find((gap) => gap.step)
  const run = (status) => gapPlanErrors({ steps: new Map(status === undefined ? [] : [[planned.step, status]]) })
  assert.ok(run(undefined).some((message) => message.includes('not in the plan')))
  assert.ok(run('complete').some((message) => message.includes('is complete')))
  assert.equal(run('roadmap').filter((message) => message.includes(`step ${planned.step},`)).length, 0)
})

test('an out-of-scope gap needs a real reason: the old placeholder and a one-word reason are refused', () => {
  for (const reason of [...REFUSED_REASONS, 'later', 'no', '   ']) {
    const designs = structuredClone(MODULE_DESIGNS)
    designs.find((card) => card.moduleId === 'admissions').gapRecords[0] = { text: designs.find((card) => card.moduleId === 'admissions').gaps[0], outOfScope: { reason, owner: 'product owner' } }
    assert.ok(validateModuleDesigns({ designs }).some((message) => /reason/.test(message)), reason)
  }
  for (const card of MODULE_DESIGNS) for (const gap of card.gapRecords.filter((item) => item.outOfScope)) assert.ok(!REFUSED_REASONS.includes(gap.outOfScope.reason), gap.text)
})

test('every gap points at a step or says why it is out of scope, and few are out of scope', () => {
  const records = MODULE_DESIGNS.flatMap((card) => card.gapRecords)
  for (const gap of records) assert.ok(gap.step || gap.outOfScope, gap.text)
  assert.ok(records.filter((gap) => gap.outOfScope).length <= 8, 'only a few gaps are out of scope')
  for (const gap of records.filter((item) => item.outOfScope)) assert.ok(gap.outOfScope.reason.length >= 12, gap.text)
})

test('canonical design roles retain admitted applicant context in every enrollment journey', () => {
  const enrollment = MODULE_DESIGNS.find(card => card.moduleId === 'enrollment')
  assert.deepEqual(enrollment.persona.contexts, [{ role: 'applicant', lifecycleStatus: 'admitted' }])
  for (const item of [...enrollment.asks, ...enrollment.acceptance].filter(item => (item.as || item.persona) === 'applicant')) assert.equal(item.lifecycleStatus, 'admitted')
  for (const mutate of [
    card => { card.persona.contexts = [] },
    card => { delete card.asks.find(item => item.as === 'applicant').lifecycleStatus },
    card => { card.persona.also[0] = 'admitted-student' },
    card => { card.persona.contexts[0].role = 'student' },
  ]) {
    const designs = structuredClone(MODULE_DESIGNS)
    mutate(designs.find(card => card.moduleId === 'enrollment'))
    assert.ok(validateModuleDesigns({ designs }).some(message => /canonical|admitted|lifecycle/.test(message)))
  }
  const designs = structuredClone(MODULE_DESIGNS)
  designs.find(card => card.moduleId === 'dorms').acceptance[0].persona = 'housing-staff'
  assert.ok(validateModuleDesigns({ designs }).some(message => /not canonical/.test(message)))
})
