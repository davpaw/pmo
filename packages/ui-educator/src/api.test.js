import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { educatorApi, educatorPlatform, educatorResources } from './api.js'
import { educatorModule } from './index.js'
import { EDUCATOR_MESSAGES } from './educator-copy.js'

// Step 8.81.7: the composed Educator reads the real server and files finalize and unlock as requests to the registrar.
const state = (overrides = {}) => ({
  preferences: { language: 'en-US', locale: 'en-US' }, actor: { id: 'rollout-educator', roles: ['educator'] }, identity: { status: 'loaded' },
  connection: { online: true }, resources: { 'educator-classes': { status: 'loaded', data: { data: { classes: [{ id: 'bio-201-p2', title: '<b>Biology 201</b>', term: 'Fall 2026', sections: ['A', 'B'], students: 5 }] } } } }, ...overrides,
})
const form = (values, dataset) => ({ dataset, elements: { namedItem: (name) => ({ value: values[name] ?? '' }) } })

test('the educator declares its reads and only the paths its domain owns', () => {
  assert.deepEqual(educatorPlatform.roles, ['educator'])
  assert.equal(educatorModule.platform, educatorPlatform)
  assert.equal(educatorResources.classes.path, '/v1/records/class-roster')
  assert.equal(educatorApi.allows('/v1/records/class-roster', 'GET'), true)
  assert.equal(educatorApi.allows('/v1/records/class-roster?classId=bio-201-p2', 'GET'), true)
  assert.equal(educatorApi.allows('/v1/records/class-roster?classId=../x', 'GET'), false)
  assert.equal(educatorApi.allows('/v1/records/transcript', 'GET'), false)
  assert.equal(educatorApi.allows('/v1/records/grade-finalization', 'POST'), true)
  assert.equal(educatorApi.allows('/v1/records/grade-unlock', 'POST'), true)
  assert.equal(educatorApi.allows('/v1/platform/proposals/x/approve', 'POST'), false, 'an instructor never decides a request')
})

test('the class list is escaped and shows only what the server returned', () => {
  const out = toHtml(educatorApi.render('educator-classes', { data: state().resources['educator-classes'].data.data }, state()))
  assert.doesNotMatch(out, /<b>Biology/); assert.match(out, /&lt;b&gt;Biology 201/)
  assert.match(out, /data-class="bio-201-p2"/)
})

test('finalize files a request for a taught class with a reason, and refuses another class or no reason', async () => {
  const calls = []
  const store = { getState: () => state(), change: async (path, body) => { calls.push([path, body]); return { status: 202, body: { proposal: { id: 'p1' } } } }, load: async () => {} }
  const submit = educatorApi.bindings.submit['educator-finalize']
  assert.equal((await submit(store, form({ rationale: 'Grades are complete.' }, { class: 'bio-201-p2' }))).status, 202)
  assert.deepEqual(calls[0], ['/v1/records/grade-finalization', { rationale: 'Grades are complete.', payload: { classId: 'bio-201-p2' } }])
  assert.equal((await submit(store, form({ rationale: 'Grades are complete.' }, { class: 'chem-101-p1' }))).code, 'NOT_YOUR_CLASS')
  assert.equal((await submit(store, form({ rationale: ' ' }, { class: 'bio-201-p2' }))).code, 'RATIONALE_REQUIRED')
  const unlock = educatorApi.bindings.submit['educator-unlock']
  assert.equal((await unlock(store, form({ rationale: 'Wrong student.' }, { class: 'bio-201-p2' }))).status, 202)
  assert.equal(calls[1][0], '/v1/records/grade-unlock')
  assert.equal(calls.length, 2)
})

test('another role or an offline host cannot file', async () => {
  const change = async () => { throw Error('must not be called') }
  const other = { getState: () => state({ actor: { id: 'x', roles: ['advisor'] } }), change }
  assert.equal((await educatorApi.bindings.submit['educator-finalize'](other, form({ rationale: 'Because.' }, { class: 'bio-201-p2' }))).code, 'NOT_READY')
  const offline = { getState: () => state({ connection: { online: false } }), change }
  assert.equal((await educatorApi.bindings.submit['educator-finalize'](offline, form({ rationale: 'Because.' }, { class: 'bio-201-p2' }))).code, 'NOT_READY')
})

test('the composed screens have text in both languages', () => {
  for (const key of ['api.title', 'api.access', 'api.none', 'api.requestsTitle', 'api.registrarDecides', 'api.finalize', 'api.unlock', 'api.sent']) for (const lang of ['en-US', 'es-US']) assert.ok(EDUCATOR_MESSAGES[lang][key], `${lang} ${key}`)
  const es = state({ preferences: { language: 'es-US', locale: 'es-US' } })
  assert.match(toHtml(educatorApi.render('educator-classes', { data: es.resources['educator-classes'].data.data }, es)), /Clases que usted imparte/)
})

// Step 8.81.9: the export needs a stated reason and goes to the server's own route.
test('an export is allowed only to the instructor\'s own class with a reason, and the result offers the file', async () => {
  assert.equal(educatorApi.allows('/v1/platform/educator/grades/bio-201-p2/export', 'POST'), true)
  assert.equal(educatorApi.allows('/v1/platform/educator/grades/../export', 'POST'), false)
  assert.equal(educatorApi.allows('/v1/platform/educator/grades/bio-201-p2/export', 'GET'), false)
  const calls = [], current = state()
  const store = { getState: () => current, change: async (path, body) => { calls.push([path, body]); return { status: 200, body: { rows: 5, filename: 'bio-201-p2-course-grades.csv', csv: 'Student ID\r\nS-101\r\n' } } }, load: async () => {} }
  const submit = educatorApi.bindings.submit['educator-export']
  assert.equal((await submit(store, form({ reason: 'short' }, { class: 'bio-201-p2' }))).code, 'REASON_REQUIRED')
  assert.equal((await submit(store, form({ reason: 'Send grades to the department chair' }, { class: 'chem-101-p1' }))).code, 'NOT_YOUR_CLASS')
  assert.equal(calls.length, 0)
  assert.equal((await submit(store, form({ reason: 'Send grades to the department chair' }, { class: 'bio-201-p2' }))).status, 200)
  assert.deepEqual(calls[0], ['/v1/platform/educator/grades/bio-201-p2/export', { reason: 'Send grades to the department chair' }])
  const out = toHtml(educatorApi.render('educator-requests', { data: { proposals: [] } }, current))
  assert.match(out, /data-form="educator-export"/)
  assert.match(out, /Why do you need this export\?/)
  assert.match(out, /Exported 5 rows/)
  assert.match(out, /download="bio-201-p2-course-grades.csv"/)
})

test('the export text is in both languages', () => {
  for (const key of ['api.exportTitle', 'api.exportWhy', 'api.exportReason', 'api.exportButton', 'api.exported', 'api.exportDownload', 'error.REASON_REQUIRED']) for (const lang of ['en-US', 'es-US']) assert.ok(EDUCATOR_MESSAGES[lang][key], `${lang} ${key}`)
})
