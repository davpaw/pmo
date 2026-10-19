import test from 'node:test'
import assert from 'node:assert/strict'
import { MODULE_DESIGNS, validateModuleDesigns, approverRolesFor } from './module-designs.js'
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
  assert.equal(ACADEMIC_POLICIES.length, 11)
  assert.deepEqual(approverRolesFor('highered.programs.requirement-change'), ['curriculum-committee'])
  assert.deepEqual(approverRolesFor('highered.programs.program-review'), ['dean'])
  assert.deepEqual(approverRolesFor('highered.catalog.release-publication'), ['registrar'])
  assert.deepEqual(approverRolesFor('highered.schedule-optimizer.scheduler-handoff'), ['scheduler'])
  assert.deepEqual(approverRolesFor('highered.registration.override-request'), ['advisor'])
})

test('the demo stand-ins the academic policies replace are no longer seeded beside them', () => {
  const covered = new Set(ACADEMIC_POLICIES.flatMap((item) => item.appliesTo.workUnitIds))
  for (const id of ['highered.academics.academic-plan', 'highered.registration.schedule-plan', 'highered.schedule-optimizer.planning-input']) assert.ok(covered.has(id), id)
  assert.deepEqual([...SUPERSEDED_DEMO_POLICY_IDS].sort(), ['demo.program-change-advisor', 'demo.registrar-optimizer-input'])
})

test('the money policies are valid, and each decision names its own approver', () => {
  assert.deepEqual(validateMoneyPolicies(), [])
  assert.equal(MONEY_POLICIES.length, 4)
  assert.deepEqual([...MONEY_SUPERSEDED_DEMO_POLICY_IDS], ['demo.aid-review'])
  assert.deepEqual(approverRolesFor('highered.finances.payment-plan'), ['student-accounts'])
  assert.deepEqual(approverRolesFor('highered.student-aid.aid-appeal'), ['financial_aid_reviewer'])
  assert.deepEqual(approverRolesFor('highered.aid-eligibility.exception-review'), ['financial_aid_reviewer'])
  assert.deepEqual(approverRolesFor('highered.aid-eligibility.rule-simulation'), ['aid-director'])
})

test('the services policies are valid, and each decision names its own approver', () => {
  assert.deepEqual(validateServicesPolicies(), [])
  assert.equal(SERVICES_POLICIES.length, 6)
  assert.deepEqual(approverRolesFor('highered.support.referral'), ['support-coach'])
  assert.deepEqual(approverRolesFor('highered.student-health.accommodation-note'), ['health-staff'])
  assert.deepEqual(approverRolesFor('highered.identity.replacement'), ['id-office'])
  assert.deepEqual(approverRolesFor('highered.identity.access-issue'), ['id-office'])
  assert.deepEqual(approverRolesFor('highered.people.role-request'), ['institution-admin'])
  assert.deepEqual(approverRolesFor('highered.people.access-review'), ['department-admin'])
})

test('the campus policies are valid, and each decision names its own approver', () => {
  assert.deepEqual(validateCampusPolicies(), [])
  assert.equal(CAMPUS_POLICIES.length, 7)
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
  assert.equal(REPORTS_POLICIES.length, 1)
  assert.deepEqual(approverRolesFor('highered.reports.report-build'), ['data-steward'])
  assert.deepEqual(approverRolesFor('highered.reports.report-export'), ['data-steward'])
  assert.deepEqual(approverRolesFor('highered.reports.report-subscription'), [])
})
