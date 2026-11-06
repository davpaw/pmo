import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createHost, renderAppHtml, verifyLedger } from '@highered/pilot-kernel'
import { operationsModule } from '@highered/pilot-operations'
import { createPeopleService } from '@highered/people'
import { accessAdminModule, departmentAdminModule, idOfficeModule, peopleData, roleTableChanges, supportCoachModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const modules = [supportCoachModule, idOfficeModule, departmentAdminModule, accessAdminModule]
const standalone = () => createHost({ modules, clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); return store }

const tables = createPeopleService().tables
/** A staff member who holds `has` and not `lacks`. */
const staffWith = (has, lacks) => tables.staff.find((member) => {
  const roles = peopleData().rolesOf(member.id)
  return roles.includes(has) && !roles.includes(lacks)
}).id

test('the services modules run alone and open on the support coach’s caseload', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'support-coach')
  assert.equal(store.getState().route, 'caseload')
  assert.match(page(store), /Waiting more than 7 days/)
  assert.deepEqual(store.getState().issueRule.requiredSystems, ['housing', 'dining'])
  assert.equal(store.getState().separationRules.length, 3)
})

test('every screen renders for every role', () => {
  const store = standalone()
  for (const [role, routes] of Object.entries(store.meta.routes)) {
    as(store, role)
    for (const route of routes) {
      store.navigate(route.id)
      assert.ok(!/undefined|\[object Object\]|NaN/.test(page(store)), `${role}/${route.id}`)
    }
  }
})

test('the caseload is counts only, and the wait rule is bounded and recorded', () => {
  const store = standalone()
  assert.doesNotMatch(page(store), /S1\d{6}/)
  assert.match(page(store), /fewer than 5/)
  for (const bad of [{ staleAfterDays: 1 }, { staleAfterDays: 31 }, { staleAfterDays: 2.5 }, { staleAfterDays: Number.NaN }]) {
    assert.equal(store.setSupportRule(bad).code, 'SUPPORT_RULE_REJECTED', JSON.stringify(bad))
  }
  const before = store.getState().ledger.length
  assert.equal(store.setSupportRule({ staleAfterDays: 7 }).changed, false)
  assert.equal(store.getState().ledger.length, before, 'no change, no record')
  assert.equal(store.setSupportRule({ staleAfterDays: 14 }).changed, true)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.support_wait_changed')
  assert.match(page(store), /Waiting more than 14 days/)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
  assert.equal(as(store, 'id-office').setSupportRule({ staleAfterDays: 3 }).code, 'POLICY_DENIED')
})

test('the ID office chooses which systems must be in sync before a card is issued', () => {
  const store = as(standalone(), 'id-office')
  assert.equal(store.setIssueRule({ requiredSystems: [] }).code, 'ISSUE_RULE_REJECTED')
  assert.equal(store.setIssueRule({ requiredSystems: ['housing', 'parking'] }).code, 'ISSUE_RULE_REJECTED')
  assert.equal(store.setIssueRule({ requiredSystems: ['dining', 'housing'] }).changed, false)
  assert.equal(store.setIssueRule({ requiredSystems: ['housing', 'dining', 'library'] }).changed, true)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.issue_rule_changed')
  store.navigate('credentials')
  assert.match(page(store), /Ready to issue/)
  assert.doesNotMatch(page(store), /\d{9,}/, 'no card numbers')
  assert.equal(as(store, 'support-coach').setIssueRule({ requiredSystems: ['housing'] }).code, 'POLICY_DENIED')
})

test('a role request goes to the access administrator, who decides it; the department cannot', () => {
  const store = as(standalone(), 'department-admin')
  const staffId = staffWith('advisor', 'instructor')
  const sent = store.requestRole({ staffId, role: 'instructor' })
  assert.equal(sent.ok, true)
  assert.equal(store.requestRole({ staffId, role: 'instructor' }).code, 'ROLE_REQUESTED')
  assert.equal(store.decide(sent.proposalId, 'approve', 'Mine').code, 'POLICY_DENIED')
  const proposal = store.getState().proposals.find((item) => item.id === sent.proposalId)
  assert.equal(proposal.approverRole, 'access-admin')
  assert.match(page(store), /Awaiting a decision/)
  as(store, 'access-admin')
  assert.equal(store.decide(sent.proposalId, 'approve', 'Needed for the course').ok, true)
  as(store, 'department-admin')
  assert.match(page(store), /Approved/)
  assert.equal(store.requestRole({ staffId, role: 'instructor' }).code, 'ROLE_HELD')
  assert.equal(store.requestRole({ staffId, role: 'instructor', action: 'remove' }).ok, true)
})

test('a request that would join two separated roles is stopped before it is sent', () => {
  const store = as(standalone(), 'department-admin')
  const open = store.getState().proposals.length
  const staffId = staffWith('aid-officer', 'bursar')
  assert.equal(store.requestRole({ staffId, role: 'bursar' }).code, 'ROLE_CONFLICT')
  assert.match(page(store), /keep apart/)
  assert.equal(store.getState().proposals.length, open)
  for (const bad of [{ staffId: 'nobody', role: 'bursar' }, { staffId, role: 'wizard' }, { staffId, role: 'bursar', action: 'steal' }]) {
    assert.equal(store.requestRole(bad).code, 'ACCESS_REQUEST_REJECTED', JSON.stringify(bad))
  }
  assert.equal(store.requestRole({ staffId, role: 'aid-officer', action: 'remove' }).ok, true)
  assert.equal(store.requestRole({ staffId, role: 'support-coach', action: 'remove' }).code, 'ROLE_NOT_HELD')
})

test('only the access administrator changes the separation rules, and the protected ones stay', () => {
  const store = standalone()
  assert.equal(as(store, 'department-admin').setSeparationRules({ add: [['advisor', 'registrar']] }).code, 'POLICY_DENIED')
  as(store, 'access-admin')
  assert.equal(store.setSeparationRules({ remove: [['aid-officer', 'bursar']] }).code, 'SEPARATION_REJECTED')
  assert.equal(store.setSeparationRules({ add: [['advisor', 'wizard']] }).code, 'SEPARATION_REJECTED')
  assert.equal(store.setSeparationRules({ add: [['advisor', 'registrar']] }).ok, true)
  assert.equal(store.getState().separationRules.length, 4)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.separation_rules_changed')
  const staffId = staffWith('advisor', 'registrar')
  assert.equal(as(store, 'department-admin').requestRole({ staffId, role: 'registrar' }).code, 'ROLE_CONFLICT')
  assert.equal(as(store, 'access-admin').setSeparationRules({ remove: [['advisor', 'registrar']] }).ok, true)
  assert.equal(store.getState().separationRules.length, 3)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('an access review is opened by the access administrator and certified by the department', () => {
  const store = as(standalone(), 'access-admin')
  const scope = peopleData().directory()[0].scope
  assert.equal(store.openAccessReview('Nowhere College').code, 'REVIEW_UNKNOWN')
  const opened = store.openAccessReview(scope)
  assert.equal(opened.ok, true)
  assert.equal(store.openAccessReview(scope).code, 'REVIEW_REQUESTED')
  assert.equal(store.decide(opened.proposalId, 'approve', 'Mine').code, 'POLICY_DENIED')
  const proposal = store.getState().proposals.find((item) => item.id === opened.proposalId)
  assert.equal(proposal.approverRole, 'department-admin')
  assert.equal(proposal.impact.basis, 'observed')
  as(store, 'department-admin')
  assert.equal(store.decide(opened.proposalId, 'approve', 'Every assignment is still needed').ok, true)
  assert.equal(as(store, 'department-admin').openAccessReview(scope).code, 'POLICY_DENIED')
})

test('the access screen shows counts, never names', () => {
  const store = as(standalone(), 'access-admin')
  store.navigate('access')
  assert.match(page(store), /Staff holding a separated pair/)
  const name = `${tables.staff[0].name.first} ${tables.staff[0].name.last}`
  assert.ok(!page(store).includes(name))
})

test('forms appear only for the role that may use them', () => {
  const store = standalone()
  assert.match(page(store), /data-form="support-rule"/)
  assert.match(page(as(store, 'id-office')), /data-form="issue-rule"/)
  assert.match(page(as(store, 'department-admin')), /data-form="role-request"/)
  assert.doesNotMatch(page(as(store, 'access-admin').navigate('access') && store), /data-form="role-request"/)
  assert.match(page(store), /data-form="access-review"/)
  assert.match(page(store.navigate('separation') && store), /data-form="separation-add"/)
  assert.doesNotMatch(page(as(store, 'department-admin').navigate('separation') && store), /data-form="separation-add"/)
})

test('the support coach sees where open cases go, as counts', () => {
  const store = standalone()
  assert.ok(store.meta.routes['support-coach'].some((route) => route.id === 'routing'))
  store.navigate('routing')
  assert.match(page(store), /Case routing/)
  assert.match(page(store), /Waiting for the student’s consent/)
  assert.doesNotMatch(page(store), /S1\d{6}|case-\d/)
  assert.ok(!store.meta.routes['id-office'].some((route) => route.id === 'routing'))
})

test('the ID office sees cards by stage and how long people wait, never a card number', () => {
  const store = as(standalone(), 'id-office')
  assert.ok(store.meta.routes['id-office'].some((route) => route.id === 'production'))
  store.navigate('production')
  assert.match(page(store), /Cards by stage/)
  assert.match(page(store), /awaiting photo/)
  assert.match(page(store), /Not recorded/, 'a wait with no events is not shown as zero')
  assert.doesNotMatch(page(store), /\d{9,}/)
})

test('the review schedule is for the access roles, and the cadence is bounded, recorded and the access administrator’s alone', () => {
  const store = standalone()
  for (const role of ['support-coach', 'id-office']) assert.ok(!store.meta.routes[role].some((route) => route.id === 'reviews'), role)
  as(store, 'department-admin').navigate('reviews')
  assert.match(page(store), /When each department is next reviewed/)
  assert.doesNotMatch(page(store), /data-form="review-rule"/)
  assert.equal(store.setReviewRule({ intervalDays: 60 }).code, 'POLICY_DENIED')
  as(store, 'access-admin').navigate('reviews')
  assert.match(page(store), /data-form="review-rule"/)
  for (const bad of [{ intervalDays: 29 }, { intervalDays: 366 }, { graceDays: -1 }, { graceDays: 31 }, { intervalDays: 60.5 }, { intervalDays: Number.NaN }]) {
    assert.equal(store.setReviewRule(bad).code, 'REVIEW_RULE_REJECTED', JSON.stringify(bad))
  }
  const before = store.getState().ledger.length
  assert.equal(store.setReviewRule({ intervalDays: 90, graceDays: 14 }).changed, false)
  assert.equal(store.getState().ledger.length, before, 'no change, no record')
  assert.equal(store.setReviewRule({ intervalDays: 365, graceDays: 30 }).changed, true)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.review_rule_changed')
  assert.match(page(store), /Reviewed every 365 days/)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('an approved role grant or removal becomes the change record the people service returns', () => {
  const store = as(standalone(), 'department-admin')
  const staffId = staffWith('advisor', 'instructor')
  const grant = store.requestRole({ staffId, role: 'instructor' })
  assert.equal(grant.ok, true)
  const held = tables.roleAssignments.find((row) => row.staffId === staffId && row.status === 'active')
  const removal = store.requestRole({ staffId, role: held.role, action: 'remove' })
  assert.equal(removal.ok, true)
  assert.equal(roleTableChanges(store.getState()).changes.length, 0, 'nothing is written before a decision')
  as(store, 'access-admin')
  assert.equal(store.decide(grant.proposalId, 'approve', 'Needed for the course').ok, true)
  assert.equal(store.decide(removal.proposalId, 'reject', 'Still needed').ok, true)
  const { changes, events, refused } = roleTableChanges(store.getState())
  assert.deepEqual(refused, [])
  assert.equal(changes.length, 1, 'a declined removal changes nothing')
  assert.deepEqual(Object.keys(changes[0]).sort(), ['assignmentId', 'at', 'by', 'from', 'role', 'scope', 'staffId', 'to'])
  assert.deepEqual([changes[0].staffId, changes[0].role, changes[0].from, changes[0].to], [staffId, 'instructor', 'pending-approval', 'active'])
  assert.equal(events.length, 1)
  assert.equal(events[0].type, 'people.role_assignment_changed')
  assert.match(page(store.navigate('reviews') && store), /pending approval to active/)
})

test('an approved removal revokes the assignment, and a grant the rules now forbid is refused with the reason', () => {
  const store = as(standalone(), 'department-admin')
  const staffId = staffWith('advisor', 'instructor')
  const grant = store.requestRole({ staffId, role: 'instructor' })
  const removal = store.requestRole({ staffId, role: 'advisor', action: 'remove' })
  assert.equal(as(store, 'access-admin').setSeparationRules({ add: [['advisor', 'instructor']] }).ok, true)
  assert.equal(store.decide(grant.proposalId, 'approve', 'Needed for the course').ok, true)
  assert.equal(store.decide(removal.proposalId, 'approve', 'Left the role').ok, true)
  const { changes, refused } = roleTableChanges(store.getState())
  assert.equal(refused.length, 1)
  assert.match(refused[0].errors[0], /instructor cannot be held with advisor/)
  assert.equal(changes.length, 1)
  assert.deepEqual([changes[0].role, changes[0].from, changes[0].to], ['advisor', 'active', 'revoked'])
})

test('a certified review stamps every kept assignment and emits nothing, and a declined one writes nothing', () => {
  const store = as(standalone(), 'access-admin')
  const scope = peopleData().directory()[0].scope
  const opened = store.openAccessReview(scope)
  as(store, 'department-admin')
  assert.equal(store.decide(opened.proposalId, 'approve', 'Every assignment is still needed').ok, true)
  const { changes, certified, events } = roleTableChanges(store.getState())
  assert.equal(certified.length, 1)
  assert.equal(certified[0].scope, scope)
  assert.equal(changes.length, certified[0].assignments)
  assert.ok(changes.every((change) => change.from === 'active' && change.to === 'active' && change.scope === scope))
  assert.equal(events.length, 0, 'a certification that kept everything changes no assignment')
  const other = as(standalone(), 'access-admin')
  const second = other.openAccessReview(scope)
  as(other, 'department-admin')
  assert.equal(other.decide(second.proposalId, 'reject', 'Not reviewed yet').ok, true)
  assert.equal(roleTableChanges(other.getState()).changes.length, 0)
})

test('changes are paused while the audit record is unverified', () => {
  const store = createHost({ modules: [...modules, operationsModule], clock })
  assert.equal(as(store, 'admin').injectFault().ok, true)
  assert.equal(as(store, 'support-coach').setSupportRule({ staleAfterDays: 14 }).code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'id-office').setIssueRule({ requiredSystems: ['housing'] }).code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'department-admin').requestRole({ staffId: staffWith('advisor', 'instructor'), role: 'instructor' }).code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'access-admin').setSeparationRules({ add: [['advisor', 'registrar']] }).code, 'LEDGER_INTEGRITY')
  assert.equal(store.setReviewRule({ intervalDays: 60 }).code, 'LEDGER_INTEGRITY')
})

test('the package writes nothing to the page directly and holds no colour values', () => {
  for (const name of readdirSync(new URL('.', import.meta.url)).filter((file) => file.endsWith('.js') && !file.endsWith('.test.js'))) {
    const src = readFileSync(new URL(name, import.meta.url), 'utf8')
    assert.ok(!/\.innerHTML\s*=/.test(src), `${name} writes innerHTML`)
    assert.ok(!/#[0-9a-f]{3,8}\b/i.test(src.replace(/\/\/.*$/gm, '')), `${name} holds a colour`)
  }
})
