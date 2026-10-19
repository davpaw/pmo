import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_SEPARATION_RULES, applySeparationChange, createPeopleDirectory, createPeopleReadHandlers } from './index.js'

const directory = createPeopleDirectory()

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
