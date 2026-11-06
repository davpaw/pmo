import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_REVIEW_RULE, DEFAULT_SEPARATION_RULES, applyReviewRuleChange, applySeparationChange, assignmentExpiry, certifyReview, createPeopleDirectory, createPeopleReadHandlers, createPeopleService, decideRoleRequest, reviewSchedule } from './index.js'

const directory = createPeopleDirectory()
const service = createPeopleService()
const profiles = createPeopleDirectory(service)

test('a grant that would pair two separated roles is named, and an unrelated one is not', () => {
  const registrar = directory.directory({ role: 'registrar' }) && directory.knownRoles().includes('registrar')
  assert.ok(registrar)
  const holder = ['E00001', 'E00002', 'E00003', 'E00004', 'E00005'].find((id) => directory.rolesOf(id).length > 0)
  const held = directory.rolesOf(holder)[0]
  assert.equal(directory.collision(holder, 'bursar', [[held, 'bursar']]), held)
  assert.equal(directory.collision(holder, 'bursar', []), null)
  assert.equal(directory.collision(holder, held, DEFAULT_SEPARATION_RULES), null)
})

test('the three protected separations stay, and new pairs need roles that exist', () => {
  const known = directory.knownRoles()
  assert.equal(applySeparationChange(DEFAULT_SEPARATION_RULES, { remove: [['bursar', 'aid-officer']] }, known).ok, false)
  assert.equal(applySeparationChange(DEFAULT_SEPARATION_RULES, { add: [['recruiter', 'nonsense']] }, known).ok, false)
  assert.equal(applySeparationChange(DEFAULT_SEPARATION_RULES, { add: [['aid-officer', 'bursar']] }, known).ok, false)
  assert.equal(applySeparationChange(DEFAULT_SEPARATION_RULES, {}, known).ok, false)
  const added = applySeparationChange(DEFAULT_SEPARATION_RULES, { add: [['recruiter', 'registrar']] }, known)
  assert.equal(added.ok, true)
  assert.equal(added.rules.length, 4)
  const removed = applySeparationChange(added.rules, { remove: [['registrar', 'recruiter']] }, known)
  assert.equal(removed.rules.length, 3)
})

test('a stricter rule never finds fewer conflicts', () => {
  const base = directory.conflicts(DEFAULT_SEPARATION_RULES).length
  const stricter = directory.conflicts([...DEFAULT_SEPARATION_RULES, ['advisor', 'registrar']]).length
  assert.ok(stricter >= base)
})

test('the directory handler is for staff and returns names, roles and scope only', () => {
  const entry = createPeopleReadHandlers(directory)['highered.people.directory']
  assert.deepEqual(entry.roles, ['institution-admin', 'department-admin'])
  const { entries } = entry.run({ query: { role: 'registrar' } })
  assert.ok(entries.length > 0 && entries.every((item) => item.role === 'registrar'))
  assert.deepEqual(Object.keys(entries[0]).sort(), ['name', 'role', 'scope'])
})

test('the profile handler answers for a staff member from seeded data, with their roles, scope and state', () => {
  const run = createPeopleReadHandlers(profiles)['highered.people.profile']
  const member = service.tables.staff[0]
  const answer = run({ actor: { id: member.id, roles: ['advisor'] }, subject: member.id })
  assert.equal(answer.found, true)
  assert.equal(answer.id, member.id)
  assert.equal(answer.name, `${member.name.first} ${member.name.last}`)
  assert.equal(answer.role, member.role)
  assert.ok(answer.assignments.length >= 1)
  assert.deepEqual(Object.keys(answer.assignments[0]).sort(), ['expiresAt', 'grantedAt', 'role', 'scope', 'status'])
})

test('the email is the person’s own: someone authorized to read the profile sees everything but the email', () => {
  const run = createPeopleReadHandlers(profiles)['highered.people.profile']
  const member = service.tables.staff[0]
  const own = run({ actor: { id: member.id }, subject: member.id })
  const other = run({ actor: { id: 'registrar-1' }, subject: member.id })
  assert.equal(own.email, member.email)
  assert.equal('email' in other, false)
  assert.equal(JSON.stringify(other).includes(member.email), false)
  assert.equal(other.name, own.name)
  assert.equal('email' in run({ subject: member.id }), false, 'no caller named, no email')
})

test('a person with no employee record, or no subject, gets found:false rather than an error or someone else', () => {
  const run = createPeopleReadHandlers(profiles)['highered.people.profile']
  for (const subject of ['student-1', 'nobody', '', undefined, null, '__proto__']) {
    const answer = run({ actor: { id: 'registrar-1' }, subject })
    assert.equal(answer.found, false, String(subject))
    assert.match(answer.message, /No employee profile/)
  }
})

test('reading a profile changes nothing', () => {
  const run = createPeopleReadHandlers(profiles)['highered.people.profile']
  const before = JSON.stringify([service.tables.staff, service.tables.roleAssignments])
  for (const member of service.tables.staff.slice(0, 20)) run({ actor: { id: member.id }, subject: member.id })
  const answer = run({ actor: { id: 'x' }, subject: service.tables.staff[0].id })
  answer.assignments.push({ role: 'forged' })
  assert.equal(JSON.stringify([service.tables.staff, service.tables.roleAssignments]), before)
})

const ra = (id, staffId, role, over = {}) => ({ id, staffId, role, scope: 'Biology', status: 'active', grantedAt: '2026-01-01T00:00:00.000Z', expiresAt: null, ...over })
const rules = [['approver', 'requester']]

test('an approved request becomes an active role row, with one change record and nothing edited in place', () => {
  const rows = [ra('R1', 'E1', 'viewer'), ra('R2', 'E2', 'editor', { status: 'pending-approval', grantedAt: null })]
  const result = decideRoleRequest(rows, { id: 'R2', decision: 'approve', by: 'E9', at: '2026-10-20T00:00:00Z' }, rules)
  assert.equal(result.ok, true)
  assert.equal(result.assignments.find((item) => item.id === 'R2').status, 'active')
  assert.equal(result.assignments.find((item) => item.id === 'R2').grantedAt, '2026-10-20T00:00:00Z')
  assert.equal(rows[1].status, 'pending-approval')
  assert.deepEqual({ from: result.change.from, to: result.change.to, by: result.change.by }, { from: 'pending-approval', to: 'active', by: 'E9' })
  assert.equal(decideRoleRequest(rows, { id: 'R2', decision: 'deny', by: 'E9', at: '2026-10-20T00:00:00Z' }, rules).assignments.find((item) => item.id === 'R2').status, 'denied')
})

test('a request is refused for its own requester, a separated pair, a settled row or a missing date', () => {
  const rows = [ra('R1', 'E1', 'approver'), ra('R2', 'E1', 'requester', { status: 'pending-approval' }), ra('R3', 'E2', 'viewer')]
  const decide = (over) => decideRoleRequest(rows, { id: 'R2', decision: 'approve', by: 'E9', at: '2026-10-20T00:00:00Z', ...over }, rules)
  assert.match(decide().errors[0], /approver/)
  assert.equal(decide({ by: 'E1' }).ok, false)
  assert.equal(decide({ id: 'R3' }).ok, false)
  assert.equal(decide({ id: 'R0' }).ok, false)
  assert.equal(decide({ decision: 'maybe' }).ok, false)
  assert.equal(decide({ at: 'soon' }).ok, false)
  assert.equal(decide({ decision: 'deny' }).ok, true)
})

test('a certification decides every active assignment in the scope once and not its own', () => {
  const rows = [ra('R1', 'E1', 'viewer'), ra('R2', 'E2', 'editor'), ra('R3', 'E3', 'viewer', { scope: 'Chemistry' })]
  const certify = (over) => certifyReview(rows, { scope: 'Biology', keep: ['R1'], revoke: ['R2'], by: 'E9', at: '2026-10-20T00:00:00Z', ...over })
  const done = certify()
  assert.equal(done.ok, true)
  assert.equal(done.assignments.find((item) => item.id === 'R1').certifiedAt, '2026-10-20T00:00:00Z')
  assert.equal(done.assignments.find((item) => item.id === 'R2').status, 'revoked')
  assert.equal(done.assignments.find((item) => item.id === 'R3').status, 'active')
  assert.deepEqual(done.changes.map((item) => item.to), ['active', 'revoked'])
  assert.equal(certify({ revoke: [] }).ok, false)
  assert.equal(certify({ keep: ['R1', 'R2'], revoke: ['R2'] }).ok, false)
  assert.equal(certify({ keep: ['R1', 'R3'] }).ok, false)
  assert.equal(certify({ by: 'E1' }).ok, false)
  assert.equal(certify({ scope: 'Physics' }).ok, false)
})

test('a scope is reviewed on a schedule, counted from its last certification', () => {
  const rows = [ra('R1', 'E1', 'viewer'), ra('R2', 'E2', 'viewer', { scope: 'Chemistry', certifiedAt: '2026-09-01T00:00:00.000Z' }), ra('R3', 'E3', 'viewer', { scope: 'Physics', grantedAt: null }), ra('R4', 'E4', 'viewer', { scope: 'Art', status: 'revoked' })]
  const schedule = reviewSchedule(rows, '2026-10-20T00:00:00Z', DEFAULT_REVIEW_RULE)
  const state = (scope) => schedule.find((item) => item.scope === scope)
  assert.equal(state('Biology').state, 'overdue')
  assert.equal(state('Biology').dueOn, '2026-04-01')
  assert.equal(state('Chemistry').state, 'current')
  assert.equal(state('Chemistry').lastCertifiedOn, '2026-09-01')
  assert.equal(state('Physics').state, 'unscheduled')
  assert.equal(state('Art'), undefined)
  assert.equal(reviewSchedule(rows, '2026-04-05T00:00:00Z').find((item) => item.scope === 'Biology').state, 'due')
  assert.equal(reviewSchedule(rows, '2026-10-20T00:00:00Z', { intervalDays: 365, graceDays: 0 }).find((item) => item.scope === 'Biology').state, 'current')
})

test('assignments that have ended or are about to end are listed for the access owner', () => {
  const rows = [ra('R1', 'E1', 'viewer', { expiresAt: '2026-10-01T00:00:00.000Z' }), ra('R2', 'E2', 'viewer', { expiresAt: '2026-11-05T00:00:00.000Z' }), ra('R3', 'E3', 'viewer', { expiresAt: '2027-06-01T00:00:00.000Z' }), ra('R4', 'E4', 'viewer', { expiresAt: '2026-10-01T00:00:00.000Z', status: 'revoked' }), ra('R5', 'E5', 'viewer')]
  assert.deepEqual(assignmentExpiry(rows, '2026-10-20T00:00:00Z'), { expired: ['R1'], expiring: ['R2'] })
  assert.deepEqual(assignmentExpiry(rows, '2026-10-20T00:00:00Z', 365).expiring, ['R2', 'R3'])
})

test('the review cadence stays inside its limits', () => {
  assert.equal(applyReviewRuleChange(DEFAULT_REVIEW_RULE, { intervalDays: 10 }).ok, false)
  assert.equal(applyReviewRuleChange(DEFAULT_REVIEW_RULE, { intervalDays: 400 }).ok, false)
  assert.equal(applyReviewRuleChange(DEFAULT_REVIEW_RULE, { graceDays: 31 }).ok, false)
  assert.equal(applyReviewRuleChange(DEFAULT_REVIEW_RULE, { graceDays: 1.5 }).ok, false)
  assert.deepEqual({ ...applyReviewRuleChange(DEFAULT_REVIEW_RULE, { intervalDays: 180, graceDays: 0 }).rule }, { intervalDays: 180, graceDays: 0 })
})

test('the directory answers the schedule and expiry from its own role table', () => {
  const answer = directory.schedule('2026-10-20T00:00:00Z')
  assert.ok(answer.length > 0)
  assert.ok(answer.every((item) => ['current', 'due', 'overdue', 'unscheduled'].includes(item.state)))
  assert.deepEqual(Object.keys(directory.expiry('2026-10-20T00:00:00Z')), ['expired', 'expiring'])
})
