import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createRegistrarApi, registrarResources } from './api.js'
import { registrarModule } from './index.js'

// Step 8.81.9: the registrar decides a finalize or unlock request with the grade summary and what changed since the last decision.
const api = createRegistrarApi()
const request = { id: 'p-1', kind: 'finalize', revision: '1.2.0.0', requestedBy: 'educator-1', title: 'Biology <201>', since: '2026-12-01T00:00:00.000Z', summary: { total: 5, graded: 4, missing: ['S-105'], average: 3.1 }, changes: [{ student: 'Mateo Santos', from: 'B', to: 'A-', source: 'educator' }, { student: 'Riya Patel', from: null, to: 'B+', source: 'lms' }] }
const form = (values, dataset) => ({ dataset, elements: { namedItem: (name) => ({ value: values[name] ?? '' }) } })

test('the grade requests are read from the server and appear on the corrections route', () => {
  assert.equal(registrarResources.gradeRequests.path, '/v1/platform/educator/grade-requests')
  assert.ok(registrarModule.platform.routes['record-corrections'].includes(registrarResources.gradeRequests))
  assert.equal(api.allows('/v1/platform/educator/grade-requests', 'GET'), true)
  assert.equal(api.allows('/v1/platform/educator/grade-requests', 'POST'), false)
})

test('a request shows the summary, each change since the last decision with its source, and is escaped', () => {
  const out = toHtml(api.render('grade-requests', { requests: [request] }, {}))
  assert.match(out, /4 of 5 students have a course grade, average 3.1\. 1 still have none\./)
  assert.match(out, /Mateo Santos: B to A-/)
  assert.match(out, /Riya Patel: no grade to B\+ \(LMS import\)/)
  assert.match(out, /Changed since the last decision/)
  assert.match(out, /&lt;201&gt;/); assert.doesNotMatch(out, /<201>/)
  assert.match(toHtml(api.render('grade-requests', { requests: [] }, {})), /No grade requests are waiting/)
})

test('the registrar approves or rejects only the request as it was read, with a reason', async () => {
  const calls = []
  const store = { getState: () => ({ resources: { 'grade-requests': { data: { requests: [request] } } } }), change: async (path, body) => { calls.push([path, body]); return { status: 200 } }, load: async () => {} }
  const decide = api.bindings.submit['grade-decision']
  assert.equal((await decide(store, form({ rationale: 'ok' }, { id: 'p-1', revision: '9.9' }), { submitter: { value: 'approve' } })).code, 'PROPOSAL_CHANGED')
  assert.equal((await decide(store, form({ rationale: '' }, { id: 'p-1', revision: request.revision }), { submitter: { value: 'approve' } })).code, 'RATIONALE_REQUIRED')
  assert.equal((await decide(store, form({ rationale: 'Reviewed.' }, { id: 'p-1', revision: request.revision }), { submitter: { value: 'delete' } })).code, 'INVALID_ACTION')
  assert.equal(calls.length, 0)
  assert.equal((await decide(store, form({ rationale: 'Reviewed.' }, { id: 'p-1', revision: request.revision }), { submitter: { value: 'approve' } })).status, 200)
  assert.deepEqual(calls[0], ['/v1/platform/proposals/p-1/approve', { rationale: 'Reviewed.', baseRevision: request.revision }])
})
