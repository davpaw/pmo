import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultDataset } from '@highered/synthetic-data'
import { createPeopleService, createPeopleDirectory, PROTECTED_SEPARATIONS } from './index.js'

const base = defaultDataset()
const staff = [{ id: 'staff-1', name: { first: 'Alex', last: 'Reader' } }]
const roleAssignments = [
  { staffId: 'staff-1', role: 'advisor', status: 'active' },
  { staffId: 'staff-1', role: 'registrar', status: 'active' },
]
const dataset = { ...base, tables: { ...base.tables, staff, roleAssignments } }

test('institution duty pairs affect service conflicts and proposed-role collision checks', () => {
  const dutyMatrix = [['advisor', 'registrar']]
  assert.deepEqual(createPeopleService(dataset).separationConflicts(), [])
  const service = createPeopleService(dataset, { dutyMatrix })
  assert.deepEqual(service.separationConflicts(), ['staff-1'])
  const directory = createPeopleDirectory(service, { dutyMatrix })
  assert.equal(directory.collision('staff-1', 'registrar'), 'advisor')
  assert.deepEqual(directory.conflicts(), ['staff-1'])
  assert.ok(PROTECTED_SEPARATIONS.every((pair) => directory.dutyMatrix.some((item) => pair.every((role) => item.includes(role)))))
})
