import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'
import { SECTIONS, classesTaughtBy, createEducatorReadHandlers, rosterOfClass } from './educator-classes.js'

// Step 8.81.6: an instructor reads only the classes they teach, and finalize and unlock go to the registrar.
const server = () => createHarness({ apiOptions: { readHandlers: createEducatorReadHandlers() } })

test('the subject check returns only the classes the instructor teaches, and never another instructor\'s roster', () => {
  assert.deepEqual(classesTaughtBy('educator-1').map((item) => item.id), ['bio-201-p2', 'bio-110-p4'])
  assert.deepEqual(classesTaughtBy('educator-2').map((item) => item.id), ['chem-101-p1'])
  assert.deepEqual(classesTaughtBy('student-1'), [])
  assert.deepEqual(rosterOfClass('educator-1', 'chem-101-p1'), { ok: false, code: 'NOT_YOUR_CLASS' })
  assert.deepEqual(rosterOfClass('educator-1', 'no-such-class'), { ok: false, code: 'NOT_YOUR_CLASS' })
  assert.equal(rosterOfClass('educator-1', 'bio-201-p2').roster.length, 5)
  assert.ok(SECTIONS.every((item) => item.roster.every((row) => /^S-\d+$/.test(row.id))))
})

test('through the server an instructor reads their own classes and rosters, and another instructor\'s class looks like no class', async () => {
  const h = server()
  const own = await h.call('educator-1', 'GET', '/v1/records/class-roster')
  assert.equal(own.status, 200)
  assert.deepEqual(own.body.data.classes.map((item) => item.id), ['bio-201-p2', 'bio-110-p4'])
  assert.equal(JSON.stringify(own.body).includes('Jonas Weber'), false)
  const roster = await h.call('educator-1', 'GET', '/v1/records/class-roster', { query: { classId: 'bio-201-p2' } })
  assert.equal(roster.body.data.roster.length, 5)
  const other = await h.call('educator-1', 'GET', '/v1/records/class-roster', { query: { classId: 'chem-101-p1' } })
  const missing = await h.call('educator-1', 'GET', '/v1/records/class-roster', { query: { classId: 'no-such-class' } })
  assert.equal(other.body.data.found, false)
  assert.deepEqual(other.body.data, missing.body.data, 'a class that is not yours answers like one that does not exist')
  assert.equal(JSON.stringify(other.body).match(/Jonas|Priya|Omar|S-30/), null)
  assert.equal(JSON.stringify((await h.call('educator-2', 'GET', '/v1/records/class-roster', { query: { classId: 'bio-201-p2' } })).body).includes('Mateo'), false)
})

test('a student or another role cannot read a class roster, and the instructor cannot name someone else as the subject', async () => {
  const h = server()
  for (const who of ['student-1', 'advisor-1', 'parking-1']) assert.equal((await h.call(who, 'GET', '/v1/records/class-roster')).status, 403, who)
  const stranger = await h.call('educator-1', 'GET', '/v1/records/class-roster', { query: { subject: 'S1000001' } })
  assert.ok([400, 403].includes(stranger.status), `an instructor is not a cross-subject role (${stranger.status})`)
})

test('only an instructor files a finalize or an unlock; a student, an advisor and the registrar do not', async () => {
  const h = server()
  for (const who of ['student-1', 'advisor-1', 'registrar-1']) for (const path of ['grade-finalization', 'grade-unlock']) assert.equal((await h.call(who, 'POST', `/v1/records/${path}`, { body: { summary: 'Finalize.' } })).status, 403, `${who} ${path}`)
})

test('an instructor cannot finalize or unlock another instructor\'s class, or one that does not exist', async () => {
  const h = server()
  for (const path of ['grade-finalization', 'grade-unlock']) for (const classId of ['chem-101-p1', 'no-such-class', undefined]) {
    const refused = await h.call('educator-1', 'POST', `/v1/records/${path}`, { body: { summary: 'Finalize.', payload: { classId } } })
    assert.equal(refused.status, 403, `${path} ${classId}`)
    assert.equal(refused.body.error.code, 'NOT_YOUR_CLASS')
  }
})

test('finalize and unlock are proposals; they wait for a person to approve them and a student cannot file them', async () => {
  const h = server()
  for (const [path, summary] of [['grade-finalization', 'Finalize the Biology 201 grades.'], ['grade-unlock', 'Unlock Biology 201: a grade was entered for the wrong student.']]) {
    const filed = await h.call('educator-1', 'POST', `/v1/records/${path}`, { body: { summary, payload: { classId: 'bio-201-p2' } } })
    assert.equal(filed.status, 202, path)
    assert.equal(filed.body.proposal.status, 'awaiting_approval')
    assert.equal((await h.call('educator-1', 'POST', `/v1/platform/proposals/${filed.body.proposal.id}/approve`, { body: { rationale: 'Mine.' } })).status, 403, 'a requester cannot approve their own')
  }
})
