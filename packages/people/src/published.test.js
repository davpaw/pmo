import assert from 'node:assert/strict'
import test from 'node:test'
import { PEOPLE_PUBLISHED_ENTITIES, advisorRelationshipsFromPublished, createPeopleReadHandlersFromPublished, peopleTablesFromPublished, roleAssignmentsFromPublished, staffFromPublished } from './index.js'

const source = (data) => ({ datasetRows: (entity) => data[entity] || [] })
const STAFF = [
  { staff_id: 'E1', name: 'Rosa Maria Registrar', email: 'rosa@college.edu', role: 'registrar', department: 'Registrar\u2019s Office' },
  { staff_id: 'E2', name: 'Sam', email: 'sam@college.edu', role: 'advisor' },
  { staff_id: 'E3', name: 'Dee  Dept', email: 'dee@college.edu', role: 'department-admin', department: 'Arts' },
]
const ROLES = [
  { staff_id: 'E1', role: 'registrar', scope: 'University', granted_date: '2024-07-01', status: 'Active' },
  { staff_id: 'E2', role: 'advisor', scope: 'Arts', granted_date: '2025-01-10', expires_date: '2027-01-10', status: 'active' },
  { staff_id: 'E2', role: 'registrar', scope: 'Arts', status: 'Pending-Approval' },
  { staff_id: 'E3', role: 'department-admin', scope: 'Arts', status: 'active' },
]
const ADVISING = [
  { student_id: 'S1', advisor_id: 'E2', kind: 'primary', start_date: '2026-08-24', status: 'active' },
  { student_id: 'S2', advisor_id: 'E2', kind: 'interim', end_date: '2026-12-20', status: 'active' },
]

test('staff names are split at the first space, and a single name has an empty last name', () => {
  const staff = staffFromPublished(source({ staff: STAFF }))
  assert.deepEqual(staff[0], { id: 'E1', name: { first: 'Rosa', last: 'Maria Registrar' }, email: 'rosa@college.edu', role: 'registrar', school: 'Registrar\u2019s Office' })
  assert.deepEqual(staff[1].name, { first: 'Sam', last: '' })
  assert.equal(staff[1].school, null)
  assert.deepEqual(staff[2].name, { first: 'Dee', last: 'Dept' }, 'extra spaces are collapsed')
})

test('role assignments and advising relationships take the shape the service uses', () => {
  const roles = roleAssignmentsFromPublished(source({ role_assignments: ROLES }))
  assert.deepEqual(roles[1], { id: 'RA-E2-advisor-Arts', staffId: 'E2', role: 'advisor', scope: 'Arts', grantedAt: '2025-01-10T00:00:00.000Z', expiresAt: '2027-01-10T00:00:00.000Z', status: 'active' })
  assert.equal(roles[2].status, 'pending-approval')
  assert.equal(roles[2].grantedAt, null)
  const advising = advisorRelationshipsFromPublished(source({ advising_relationships: ADVISING }))
  assert.deepEqual(advising.map((item) => [item.id, item.reason, item.expiresAt]), [['AR-S1-E2', 'Advising', null], ['AR-S2-E2', 'Interim advising', '2026-12-20']])
})

test('nothing published means no tables, so the demonstration data stays; any one of the three is enough to replace', () => {
  assert.equal(peopleTablesFromPublished(source({})), null)
  assert.deepEqual(Object.keys(peopleTablesFromPublished(source({ role_assignments: ROLES }))).sort(), ['advisorRelationships', 'roleAssignments', 'staff'])
  for (const entity of ['staff', 'role_assignments', 'advising_relationships']) assert.ok(PEOPLE_PUBLISHED_ENTITIES.includes(entity), entity)
})

test('the directory and the profile answer from the published people, and the email is only the person\u2019s own', () => {
  const handlers = createPeopleReadHandlersFromPublished(source({ staff: STAFF, role_assignments: ROLES }))
  const directory = handlers['highered.people.directory'].run({ query: { role: 'registrar' } })
  assert.deepEqual(directory.entries.map((entry) => entry.name), ['Rosa Maria Registrar'], 'the pending registrar grant is not listed')
  const own = handlers['highered.people.profile']({ actor: { id: 'E2' }, subject: 'E2' })
  assert.equal(own.found, true)
  assert.equal(own.email, 'sam@college.edu')
  assert.deepEqual(own.assignments.map((item) => [item.role, item.status]), [['advisor', 'active'], ['registrar', 'pending-approval']])
  assert.equal(own.pendingApproval, 1)
  const other = handlers['highered.people.profile']({ actor: { id: 'E1' }, subject: 'E2' })
  assert.equal('email' in other, false)
  assert.equal(JSON.stringify(handlers['highered.people.profile']({ actor: { id: 'E1' }, subject: 'E1' })).includes('E2'), false)
  assert.equal(handlers['highered.people.profile']({ actor: { id: 'x' }, subject: 'S1000001' }).found, false, 'a demonstration person is not there once the college\u2019s data is')
})

test('with nothing published the handlers read the demonstration people, as before', () => {
  const handlers = createPeopleReadHandlersFromPublished(source({}))
  assert.ok(handlers['highered.people.directory'].run({ query: {} }).entries.length > 0)
  assert.equal(handlers['highered.people.profile']({ actor: { id: 'E00001' }, subject: 'E00001' }).found, true)
})

test('with nothing published the directory is the demonstration data, or "not loaded" when demonstration is off', () => {
  const demo = createPeopleReadHandlersFromPublished(source({}))
  assert.ok(demo['highered.people.directory'].run({ query: {} }).entries.length > 0)
  const off = createPeopleReadHandlersFromPublished(source({}), { demonstration: false })
  assert.deepEqual(off['highered.people.directory'].roles, demo['highered.people.directory'].roles)
  assert.deepEqual(off['highered.people.directory'].run({ query: {} }), { found: false, notLoaded: true, message: 'Staff records are not loaded yet.', entries: [] })
  assert.equal(off['highered.people.profile']({ actor: { id: 'E1' }, subject: 'E1' }).notLoaded, true)
  assert.equal(createPeopleReadHandlersFromPublished(source({ staff: STAFF }), { demonstration: false })['highered.people.profile']({ actor: { id: 'E1' }, subject: 'E1' }).found, true)
})
