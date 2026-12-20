import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/ui-kernel'
import { requestResources } from '@highered/ui-requests'
import { studentModule } from './index.js'
import { studentProfileDomain } from './profile.js'

// Step 8.10.20: the student's Requests route reads the college's request types, quietly, so the 8.10.17 pills can use them.
test('the Requests route reads the proposals and, quietly, the request types', () => {
  const reads = studentModule.platform.routes.requests
  assert.deepEqual(reads.map((read) => read.id), ['proposals', 'request-types'])
  const types = reads.find((read) => read.id === 'request-types')
  assert.equal(types.path, '/v1/platform/request-types'); assert.equal(types.quiet, true)
  assert.equal(requestResources.requestTypes.path, types.path)
})

test('the student domain permits reading the request types and still refuses writing them', () => {
  assert.equal(studentProfileDomain.allows('/v1/platform/request-types', 'GET'), true)
  assert.equal(studentProfileDomain.allows('/v1/platform/request-types', 'PUT'), false, 'a student never publishes')
  assert.equal(studentProfileDomain.allows('/v1/platform/request-types', 'DELETE'), false)
})

test('the screen shows the college\'s types once the read lands, and its built-in kinds before', () => {
  const render = studentModule.platform.domain.render
  const base = { role: 'student', actor: { id: 's1', roles: ['student'] }, preferences: { language: 'en-US', locale: 'en-US', timeZone: 'UTC' } }
  const before = toHtml(render('proposals', { proposals: [] }, base))
  assert.match(before, /data-request-kinds="built-in"/)
  const types = [{ id: 'room-issue', kind: 'ticket', office: 'residence-life', words: { 'en-US': { title: 'Room issue' }, 'es-US': { title: 'Problema de habitación' } } }]
  const after = toHtml(render('proposals', { proposals: [] }, { ...base, resources: { 'request-types': { status: 'loaded', data: { types } } } }))
  assert.match(after, /data-request-kinds="college"/); assert.match(after, /Room issue/); assert.doesNotMatch(after, /data-request-kind="plan"/)
  const none = toHtml(render('proposals', { proposals: [] }, { ...base, resources: { 'request-types': { status: 'loaded', data: { types: [] } } } }))
  assert.match(none, /not set up any request types/)
})
