import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_SEPARATION_RULES, applySeparationChange, createPeopleDirectory, createPeopleReadHandlers, createPeopleService } from './index.js'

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
