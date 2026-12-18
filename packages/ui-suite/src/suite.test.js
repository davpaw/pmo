import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, definePart, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { createWizard, toHtml, wizardActions, wizardView } from '@highered/shared-ui'
import { SEATS } from '@highered/ui-lifecycle'
import { createPeopleService } from '@highered/people'
import { peopleData } from '@highered/ui-services'
import { suiteModules } from './suite.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const suite = () => createHost({ modules: suiteModules, clock })
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); return store }
const app = (store, id) => store.getState().applications.find((item) => item.id === id)

test('the suite lists all thirty-four roles, each with its own screens', () => {
  const store = suite()
  assert.deepEqual(Object.keys(store.meta.routes), [
    'student', 'advisor', 'policy', 'registrar', 'auditor', 'admin', 'executive', 'applicant', 'admissions', 'aid',
    'recruiter', 'enrollment-manager', 'talent-lead', 'curriculum-lead', 'curriculum-committee', 'dean',
    'catalog-manager', 'scheduler', 'aid-reviewer', 'aid-director', 'student-accounts',
    'support-coach', 'id-office', 'department-admin', 'access-admin',
    'housing-coordinator', 'dining-manager', 'parking-manager', 'safety-responder', 'events-moderator', 'student-affairs',
    'institutional-research', 'data-steward', 'educator',
  ])
  assert.match(renderAppHtml(store.getState(), store.meta), /id="role-select"/)
  for (const [role, routes] of Object.entries(store.meta.routes)) {
    as(store, role)
    for (const route of routes) {
      store.navigate(route.id)
      const html = renderAppHtml(store.getState(), store.meta)
      assert.ok(!/undefined|\[object Object\]|NaN/.test(html), `${role}/${route.id}`)
    }
  }
})

test('an applicant finishes the path to registration through four hands', () => {
  const store = suite()
  as(store, 'applicant')
  assert.equal(store.uploadItem('recommendation').ok, true)
  assert.equal(store.submitApplication().ok, true)

  as(store, 'admissions')
  assert.equal(store.decideApplication('app-jamie', 'admit', 'Strong file').ok, true)
  assert.equal(store.getState().seatsLeft, SEATS - 1)

  as(store, 'applicant')
  assert.equal(store.acceptOffer().ok, true)
  assert.equal(store.respondAid('free').code, 'NOT_READY', 'aid is not offered yet')

  as(store, 'aid')
  assert.equal(store.releaseAid('app-jamie', 'release', 'Standard package').ok, true)

  as(store, 'applicant')
  assert.equal(store.respondAid('free').ok, true)
  assert.equal(store.completeStep('health').ok, true)
  assert.equal(store.completeStep('orientation').ok, true)
  assert.equal(store.register('F1').ok, true)
  assert.equal(app(store, 'app-jamie').registration.status, 'registered')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('each step belongs to one role', () => {
  const store = suite()
  assert.equal(as(store, 'student').decideApplication('app-priya', 'admit', 'Fine').code, 'POLICY_DENIED')
  assert.equal(as(store, 'admissions').releaseAid('app-sofia', 'release', 'Fine').code, 'POLICY_DENIED')
  assert.equal(as(store, 'aid').clearHold('app-chen', 'hold-id', 'Fine').code, 'POLICY_DENIED')
  assert.equal(as(store, 'registrar').decideApplication('app-priya', 'admit', 'Fine').code, 'POLICY_DENIED')
  assert.equal(as(store, 'applicant').selectApplication('app-priya').code, 'POLICY_DENIED')
})

test('the registrar clears a hold and the applicant is told', () => {
  const store = as(suite(), 'registrar')
  assert.equal(store.clearHold('app-chen', 'hold-id', 'ID checked in person').ok, true)
  assert.ok(store.getState().notices.some((notice) => notice.appId === 'app-chen' && notice.event === 'hold-cleared'))
})

test('a platform fault pauses every role\'s changes until it is recovered', () => {
  const store = as(suite(), 'admin')
  assert.equal(store.injectFault().ok, true)
  assert.equal(as(store, 'applicant').submitApplication().code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'admissions').decideApplication('app-priya', 'admit', 'Fine').code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'aid').releaseAid('app-sofia', 'release', 'Fine').code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'registrar').clearHold('app-chen', 'hold-id', 'Fine').code, 'LEDGER_INTEGRITY')
})

test('a catalog release and a schedule scenario each reach the registrar, and the gates stay with the registrar', () => {
  const store = suite()
  assert.equal(as(store, 'catalog-manager').requestPublication('v2026.10.18-draft').code, 'PUBLICATION_BLOCKED')
  assert.equal(as(store, 'registrar').setPublicationRules({ maxOpenConflicts: 3, maxCourseDropPct: 1 }).ok, true)
  const release = as(store, 'catalog-manager').requestPublication('v2026.10.18-draft')
  assert.equal(release.ok, true)
  assert.equal(as(store, 'registrar').decide(release.proposalId, 'approve', 'Differences accepted').ok, true)

  const scenario = as(store, 'scheduler').requestApproval()
  assert.equal(scenario.ok, true)
  assert.equal(as(store, 'registrar').decide(scenario.proposalId, 'approve', 'Within our limits').ok, true)
  const handoff = store.prepareHandoff(scenario.scenarioId)
  assert.equal(handoff.ok, true)
  assert.equal(as(store, 'scheduler').decide(handoff.proposalId, 'approve', 'Taking it in for review').ok, true)
  assert.equal(store.setScenarioGate({ maxUnassignedPct: 9 }).code, 'POLICY_DENIED')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('an eligibility change goes from the aid reviewer to the director, and only the director and accounts move their own rules', () => {
  const store = suite()
  assert.equal(as(store, 'aid-reviewer').proposeEligibility({ minGpa: 2.5 }).code, 'ELIGIBILITY_BLOCKED')
  assert.equal(store.setImpactGate({ maxNewlyAtRiskPct: 10 }).code, 'POLICY_DENIED')
  assert.equal(as(store, 'aid-director').setImpactGate({ maxNewlyAtRiskPct: 10 }).ok, true)
  const change = as(store, 'aid-reviewer').proposeEligibility({ minGpa: 2.5 })
  assert.equal(change.ok, true)
  assert.equal(store.decide(change.proposalId, 'approve', 'Mine').code, 'POLICY_DENIED')
  assert.equal(as(store, 'aid-director').decide(change.proposalId, 'approve', 'Effect understood').ok, true)
  assert.equal(as(store, 'student-accounts').setPlanTerms({ maxInstallments: 6 }).ok, true)
  assert.equal(as(store, 'aid-director').setPlanTerms({ maxInstallments: 3 }).code, 'POLICY_DENIED')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('a role request is checked for separation, decided by the access administrator, and certified access goes back to the department', () => {
  const store = suite()
  const staff = createPeopleService().tables.staff
  const holder = (has, lacks) => staff.find((member) => {
    const roles = peopleData().rolesOf(member.id)
    return roles.includes(has) && !roles.includes(lacks)
  }).id
  assert.equal(as(store, 'support-coach').setSupportRule({ staleAfterDays: 10 }).ok, true)
  assert.equal(as(store, 'id-office').setIssueRule({ requiredSystems: ['housing'] }).ok, true)
  assert.equal(as(store, 'department-admin').requestRole({ staffId: holder('aid-officer', 'bursar'), role: 'bursar' }).code, 'ROLE_CONFLICT')
  const request = store.requestRole({ staffId: holder('advisor', 'instructor'), role: 'instructor' })
  assert.equal(request.ok, true)
  assert.equal(store.decide(request.proposalId, 'approve', 'Mine').code, 'POLICY_DENIED')
  assert.equal(as(store, 'access-admin').decide(request.proposalId, 'approve', 'Needed for the course').ok, true)
  assert.equal(store.setSeparationRules({ remove: [['aid-officer', 'bursar']] }).code, 'SEPARATION_REJECTED')
  const review = store.openAccessReview(peopleData().directory()[0].scope)
  assert.equal(review.ok, true)
  assert.equal(store.decide(review.proposalId, 'approve', 'Mine').code, 'POLICY_DENIED')
  assert.equal(as(store, 'department-admin').decide(review.proposalId, 'approve', 'Every assignment is still needed').ok, true)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('four offices set their own campus rules, and an announcement is decided by student affairs, not its author', () => {
  const store = suite()
  assert.equal(as(store, 'housing-coordinator').setHousingRule({ accessibleReserveBeds: 4 }).ok, true)
  assert.equal(as(store, 'dining-manager').setDiningRule({ paceTolerancePct: 20 }).ok, true)
  assert.equal(as(store, 'parking-manager').setParkingRule({ crowdedPct: 85 }).ok, true)
  assert.equal(as(store, 'safety-responder').setSafetyRule({ escalateAfterHours: 12 }).ok, true)
  assert.equal(store.setHousingRule({ accessibleReserveBeds: 1 }).code, 'POLICY_DENIED')
  const sent = as(store, 'events-moderator').draftAnnouncement({ title: 'Fall cookout', body: 'Join us on the lawn.', audience: 'commuters' })
  assert.equal(sent.ok, true)
  assert.equal(store.decide(sent.proposalId, 'approve', 'Mine').code, 'POLICY_DENIED')
  assert.equal(as(store, 'student-affairs').decide(sent.proposalId, 'approve', 'Fine to send').ok, true)
  assert.equal(store.setHousingRule({ accessibleReserveBeds: 1 }).code, 'POLICY_DENIED')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('an analyst designs a report and a data steward, not the author, publishes it for agents to run', () => {
  const store = suite()
  assert.equal(as(store, 'institutional-research').designReport({ question: 'Email me this report daily at 8am: housing occupancy by building' }).ok, true)
  const sent = store.sendReport()
  assert.equal(sent.ok, true)
  assert.equal(store.decide(sent.proposalId, 'approve', 'Mine').code, 'POLICY_DENIED')
  assert.equal(store.runAgents({ hours: 24 }).ran, 0)
  assert.equal(as(store, 'data-steward').decide(sent.proposalId, 'approve', 'Counts only, and clearly scheduled').ok, true)
  assert.equal(store.runAgents({ hours: 24 }).queued, 1)
  assert.equal(store.designReport({ question: 'Show housing occupancy by building' }).code, 'POLICY_DENIED')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('when the advisor approves the move to Computer Science, the student gets a new group of Computer Science schedules', () => {
  const store = suite()
  as(store, 'student')
  store.navigate('registration')
  assert.match(renderAppHtml(store.getState(), store.meta), /Fall schedule options/)
  // the course codes sit in the comparison, which the student opens by asking (step 8.2.38)
  store.setRegistrationUi({ pending: null, sent: null, notice: null, compare: true, dates: false })
  assert.match(renderAppHtml(store.getState(), store.meta), /BIO 310/)
  store.navigate('progress')
  assert.match(renderAppHtml(store.getState(), store.meta), /Biology B\.S\./)
  store.ask('Switch me to computer science and graduate by May 2029')
  const id = store.getState().proposals.find((p) => p.subjectIsYou).id
  as(store, 'advisor')
  assert.equal(store.selectProposal(id).ok, true)
  assert.equal(store.decide(id, 'approve', 'Plan fits the degree map').ok, true)
  as(store, 'student')
  store.navigate('registration')
  store.setRegistrationUi({ pending: null, sent: null, notice: null, compare: true, dates: false })
  const html = renderAppHtml(store.getState(), store.meta)
  assert.match(html, /Spring schedule options/)
  assert.match(html, /CS 1100/)
  assert.match(html, /CS 1200/)
  assert.doesNotMatch(html, /BIO 310/)
  store.navigate('progress')
  const progress = renderAppHtml(store.getState(), store.meta)
  assert.match(progress, /Computer Science B\.S\./)
  assert.match(progress, /data-group="Computer Science core"/)
  assert.match(progress, /Finish: May 2029/)
  assert.doesNotMatch(progress, /BIO 330/)
  store.navigate('schedule')
  assert.equal(store.chooseOption('CS-A').ok, true)
  assert.equal(store.chooseOption('A').code, 'UNKNOWN_OPTION')
})

test('every wizard module uses its own namespace for the shared wizard buttons, so all of them share one host (step 8.2.58)', () => {
  const clicks = suite().meta.bindings.click
  for (const owner of ['housing', 'profile', 'source', 'recruiting', 'metric']) for (const name of ['pick', 'next', 'back', 'edit', 'help', 'help-close']) assert.equal(typeof clicks[`${owner}-wz-${name}`], 'function', `${owner}-wz-${name}`)
  assert.equal(clicks['wz-pick'], undefined, 'no module still claims the bare wz-pick')
  assert.equal(clicks['wz-next'], undefined)
})

test('two wizard modules with different namespaces share one host; the same namespace, or none twice, is refused (step 8.2.58)', () => {
  const part = (id, namespace) => definePart({ id, bindings: { click: Object.fromEntries(wizardActions(namespace).map((action) => [action, () => ({ ok: true })])) } })
  assert.doesNotThrow(() => createHost({ modules: [...suiteModules, part('wizard-a', 'alpha'), part('wizard-b', 'beta')], clock }))
  assert.throws(() => createHost({ modules: [...suiteModules, part('wizard-a', 'alpha'), part('wizard-b', 'alpha')], clock }), /declared by two parts/)
  assert.throws(() => createHost({ modules: [...suiteModules, part('wizard-a', ''), part('wizard-b', '')], clock }), /declared by two parts/)
  const wizard = createWizard([{ id: 'q', kind: 'check', options: [{ value: 'y', label: 'Y' }] }], { namespace: 'alpha' })
  assert.match(toHtml(wizardView({ wizard })), /data-action="alpha-wz-next"/)
})
