import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { educatorApi, educatorPlatform, educatorResources } from './api.js'
import { adapt, composedBindings, composedReadPath, composedSections } from './composed.js'
import { educatorModule } from './index.js'
import { EDUCATOR_MESSAGES } from './educator-copy.js'

// Steps 8.81.7 to 8.81.11: the composed Educator reads the real server as the signed-in instructor, and writes only through it.
const CLASS = 'bio-201-p2'
const people = [{ studentId: 'S-101', name: 'Mateo <b>Santos</b>', section: 'A' }, { studentId: 'S-102', name: 'Riya Patel', section: 'A' }, { studentId: 'S-103', name: 'Noah Green', section: 'B' }]
const gradesBody = (over = {}) => ({ found: true, classId: CLASS, assignmentId: 'course', lock: 'open', assignments: [{ id: 'course', title: 'Course grade' }, { id: 'a-1', title: 'Midterm Exam' }], summary: { total: 3, graded: 1, missing: ['S-102', 'S-103'], average: 3.7 },
  grades: [{ ...people[0], grade: 'A-', comment: 'Strong lab', source: 'educator', at: '2026-12-14T10:00:00.000Z' }, people[1], people[2]], ...over })
const state = (over = {}, ed = { classId: CLASS }) => ({
  preferences: { language: 'en-US', locale: 'en-US' }, actor: { id: 'rollout-educator', roles: ['educator'] }, identity: { status: 'loaded' }, connection: { online: true }, route: 'gradebook',
  viewState: { educator: ed },
  resources: { 'educator-classes': { status: 'loaded', data: { data: { classes: [{ id: CLASS, title: '<b>Biology 201</b>', term: 'Fall 2026', sections: ['A', 'B'], students: 3 }] } } }, 'educator-grades': { status: 'loaded', data: { data: gradesBody() } }, 'educator-requests': { status: 'loaded', data: { data: { proposals: [] } } } },
  ...over,
})
const form = (values, dataset) => ({ dataset, elements: { namedItem: (name) => ({ value: values[name] ?? '' }) }, __values: values })
const store = (current, calls = [], answer = { status: 200, body: {} }) => {
  const box = { current }
  const api = {
    getState: () => box.current, calls,
    change: async (path, body, method = 'POST') => { calls.push([method, path, body]); return typeof answer === 'function' ? answer(path, body, method) : answer },
    load: async () => {}, setViewState: (patch) => { box.current = { ...box.current, viewState: { ...box.current.viewState, ...patch } }; return { ok: true } },
  }
  return api
}
const withFormData = (values) => { globalThis.FormData = class { constructor() { this.v = values } get(name) { return this.v[name] ?? null } getAll(name) { return [].concat(this.v[name] ?? []) } } }

test('the educator declares its reads and only the paths its domain owns', () => {
  assert.deepEqual(educatorPlatform.roles, ['educator'])
  assert.equal(educatorModule.platform, educatorPlatform)
  assert.equal(educatorResources.classes.path, '/v1/records/class-roster')
  assert.equal(educatorResources.grades.path, '/v1/records/class-grades')
  assert.equal(educatorApi.viewState, true)
  for (const path of ['/v1/records/class-roster', '/v1/records/class-roster?classId=bio-201-p2', '/v1/records/class-grades', '/v1/records/class-grades?classId=bio-201-p2', '/v1/records/class-grades?classId=bio-201-p2&assignmentId=a-1']) assert.equal(educatorApi.allows(path, 'GET'), true, path)
  for (const path of ['/v1/records/class-roster?classId=../x', '/v1/records/class-grades?classId=bio-201-p2&assignmentId=../x', '/v1/records/transcript', '/v1/records/class-grades?classId=a&section=B']) assert.equal(educatorApi.allows(path, 'GET'), false, path)
  assert.equal(educatorApi.allows('/v1/records/grade-finalization', 'POST'), true)
  assert.equal(educatorApi.allows('/v1/records/grade-unlock', 'POST'), true)
  assert.equal(educatorApi.allows('/v1/platform/educator/grades/bio-201-p2', 'PUT'), true)
  for (const tail of ['assignments', 'export']) assert.equal(educatorApi.allows(`/v1/platform/educator/grades/bio-201-p2/${tail}`, 'POST'), true, tail)
  for (const tail of ['file', 'api', 'confirm']) assert.equal(educatorApi.allows(`/v1/platform/educator/lms/bio-201-p2/${tail}`, 'POST'), true, tail)
  assert.equal(educatorApi.allows('/v1/platform/educator/grades/../export', 'POST'), false)
  assert.equal(educatorApi.allows('/v1/platform/educator/grades/bio-201-p2', 'DELETE'), false)
  assert.equal(educatorApi.allows('/v1/platform/educator/grade-requests', 'GET'), false, 'the registrar view is not the instructor\'s')
  assert.equal(educatorApi.allows('/v1/platform/proposals/x/approve', 'POST'), false, 'an instructor never decides a request')
  assert.deepEqual(Object.keys(composedSections), ['classes', 'gradebook', 'grade-intake', 'grade-history'])
})

test('the grades read follows the open class and leaves ownership to the server', () => {
  assert.equal(composedReadPath(educatorResources.grades, state()), '/v1/records/class-grades?classId=bio-201-p2')
  assert.equal(composedReadPath(educatorResources.grades, state({}, { classId: CLASS, assignmentId: 'a-1' })), '/v1/records/class-grades?classId=bio-201-p2&assignmentId=a-1')
  assert.equal(composedReadPath(educatorResources.grades, state({}, { classId: 'chem-101-p1' })), '/v1/records/class-grades?classId=chem-101-p1')
  assert.equal(composedReadPath(educatorResources.grades, state({}, { classId: 'Bad Id!' })), undefined)
  assert.equal(composedReadPath(educatorResources.grades, state({}, {})), undefined)
  assert.equal(composedReadPath(educatorResources.classes, state()), undefined)
})

test('the classes screen is escaped and shows only what the server returned; the privacy panel lists the framework and controls', () => {
  const out = toHtml(composedSections.classes.render(state()))
  assert.doesNotMatch(out, /<b>Biology/); assert.match(out, /&lt;b&gt;Biology 201/)
  assert.match(out, /data-class="bio-201-p2"/)
  assert.match(out, /data-class-status="bio-201-p2" data-lock="open"/)
  assert.match(out, /data-educator-privacy/); assert.match(out, /FERPA/)
  for (const control of ['access', 'confirm', 'registrar', 'export', 'audit', 'model', 'retention']) assert.match(out, new RegExp(`data-control="${control}"`), control)
  assert.doesNotMatch(out, /data-form="roster-report"/, 'there is no server route for a roster note')
})

test('the gradebook shows the server\'s grades, lock, assignments and export, and a locked class cannot be edited', () => {
  const open = toHtml(composedSections.gradebook.render(state()))
  assert.match(open, /Mateo &lt;b&gt;Santos&lt;\/b&gt;/); assert.doesNotMatch(open, /<b>Santos/)
  assert.match(open, /data-lock="open"/); assert.match(open, /1 of 3/)
  assert.match(open, /Midterm Exam/); assert.match(open, /data-form="assignment-add"/); assert.match(open, /data-form="educator-export"/)
  assert.match(open, /data-form="grade-entry"/)
  const locked = toHtml(composedSections.gradebook.render(state({ resources: { ...state().resources, 'educator-grades': { status: 'loaded', data: { data: gradesBody({ lock: 'final' }) } } } })))
  assert.match(locked, /data-lock="final"/); assert.match(locked, /data-form="unlock-request"/)
  assert.match(locked, /<select id="gb-grade" name="grade" disabled/)
  const es = toHtml(composedSections.gradebook.render(state({ preferences: { language: 'es-US', locale: 'es-US' } })))
  assert.match(es, /Título de la nueva tarea/); assert.match(es, /Privacidad de los expedientes/)
})

test('history lists the grades on record with their source, and the intake route offers the LMS import', () => {
  const lms = gradesBody({ grades: [{ ...people[0], grade: 'B', source: 'lms', via: 'file', at: '2026-12-14T11:00:00.000Z' }, people[1], people[2]] })
  const withLms = state({ resources: { ...state().resources, 'educator-grades': { status: 'loaded', data: { data: lms } } } })
  const history = toHtml(composedSections['grade-history'].render(withLms))
  assert.match(history, /imported from the uploaded file/); assert.match(history, /data-hist-requests/)
  const intake = toHtml(composedSections['grade-intake'].render(state()))
  assert.match(intake, /data-gb-lms/); assert.match(intake, /data-form="lms-file-stage"/); assert.match(intake, /data-action="lms-api-stage"/)
  const staged = toHtml(composedSections['grade-intake'].render(state({}, { classId: CLASS, lms: { classId: CLASS, importId: 'i1', via: 'file', kind: 'grades', rows: [{ k: 'S-101|course', s: 'changed', n: 'Mateo', g: 'B', c: 'A-' }, { k: 'S-999|course', s: 'unmatched', n: null, g: 'A', c: null }] } })))
  assert.match(staged, /data-lms-row="S-101\|course"[^>]*data-status="changed"/); assert.match(staged, /name="key" value="S-101\|course"/)
  assert.doesNotMatch(staged, /value="S-999\|course"/, 'an unmatched row cannot be checked')
})

test('a grade is saved only through the server, for a taught class and a valid grade', async () => {
  withFormData({ grade: 'B+', comment: 'Good' })
  const calls = [], s = store(state(), calls, { status: 200, body: { written: 1 } })
  const f = form({}, { id: CLASS, student: 'S-102' })
  assert.equal((await composedBindings.submit['grade-entry'](s, f, { submitter: { value: 'next' } })).status, 200)
  assert.deepEqual(calls[0], ['PUT', '/v1/platform/educator/grades/bio-201-p2', { assignmentId: 'course', entries: [{ studentId: 'S-102', grade: 'B+', comment: 'Good', confirmed: true }] }])
  assert.equal(s.getState().viewState.educator.studentId, 'S-103', 'save and next moves on')
  assert.equal((await composedBindings.submit['grade-entry'](s, form({}, { id: 'chem-101-p1', student: 'S-1' }), {})).code, 'NOT_YOUR_CLASS')
  assert.equal((await composedBindings.submit['grade-entry'](s, form({}, { id: CLASS, student: 'S-999' }), {})).code, 'STUDENT_NOT_IN_CLASS')
  withFormData({ grade: 'Z', comment: '' })
  assert.equal((await composedBindings.submit['grade-entry'](s, form({}, { id: CLASS, student: 'S-102' }), {})).code, 'GRADE_INVALID')
  assert.equal(calls.length, 1)
  const other = store(state({ actor: { id: 'x', roles: ['advisor'] } }), calls)
  assert.equal((await composedBindings.submit['grade-entry'](other, form({}, { id: CLASS, student: 'S-102' }), {})).code, 'NOT_READY')
})

test('finalize waits for every grade; unlock needs a reason; the export needs a reason; each goes to its own path', async () => {
  const calls = [], s = store(state(), calls, { status: 202, body: { proposal: { id: 'p1' } } })
  assert.equal((await composedBindings.click['finalize-class'](s, { dataset: { id: CLASS } })).code, 'GRADES_MISSING')
  assert.equal(calls.length, 0)
  const all = state({ resources: { ...state().resources, 'educator-grades': { status: 'loaded', data: { data: gradesBody({ grades: people.map((p) => ({ ...p, grade: 'B', source: 'educator', at: '2026-12-14T10:00:00.000Z' })) }) } } } })
  const done = store(all, calls, { status: 202, body: { proposal: { id: 'p1' } } })
  assert.equal((await composedBindings.click['finalize-class'](done, { dataset: { id: CLASS } })).status, 202)
  assert.equal(calls[0][1], '/v1/records/grade-finalization'); assert.deepEqual(calls[0][2].payload, { classId: CLASS })
  withFormData({})
  assert.equal((await composedBindings.submit['unlock-request'](done, form({ reason: 'x' }, { id: CLASS }))).code, 'REASON_REQUIRED')
  assert.equal((await composedBindings.submit['unlock-request'](done, form({ reason: 'A grade was wrong.' }, { id: CLASS }))).status, 202)
  assert.equal(calls[1][1], '/v1/records/grade-unlock')
  assert.equal((await composedBindings.submit['educator-export'](done, form({ reason: 'short' }, { class: CLASS }))).code, 'REASON_REQUIRED')
  await composedBindings.submit['educator-export'](done, form({ reason: 'Send grades to the department chair' }, { class: CLASS }))
  assert.deepEqual(calls[2], ['POST', '/v1/platform/educator/grades/bio-201-p2/export', { reason: 'Send grades to the department chair', assignmentId: 'course' }])
})

test('intake rows are staged locally and only the confirmed ones are saved through the server', async () => {
  const calls = [], s = store(state(), calls, { status: 200, body: { written: 1 } })
  withFormData({ method: 'csv', text: 'Name,Grade\nMateo <b>Santos</b>,A\nRiya Patel,B+', defaultGrade: '' })
  const staged = composedBindings.submit['intake-stage'](s, form({}, { id: CLASS }))
  assert.equal(staged.ok, true)
  const rows = s.getState().viewState.educator.intake.rows
  assert.ok(rows.length >= 2)
  assert.equal((await composedBindings.click['apply-intake'](s, { dataset: { id: CLASS } })).code, 'NOTHING_CONFIRMED')
  composedBindings.click['intake-row'](s, { dataset: { key: rows[1].key } })
  const sent = await composedBindings.click['apply-intake'](s, { dataset: { id: CLASS } })
  assert.equal(sent.status, 200)
  assert.deepEqual(calls[0][2].entries.map((entry) => entry.studentId), ['S-102'])
  assert.equal(calls[0][2].entries.every((entry) => entry.confirmed === true), true)
  assert.equal(s.getState().viewState.educator.intake, null)
  const locked = store(state({ resources: { ...state().resources, 'educator-grades': { status: 'loaded', data: { data: gradesBody({ lock: 'pending-finalize' }) } } } }), calls)
  assert.equal(composedBindings.submit['intake-stage'](locked, form({}, { id: CLASS })).code, 'CLASS_LOCKED')
})

test('the LMS import stages for review and saves only the rows the instructor checked', async () => {
  const calls = [], answers = { '/v1/platform/educator/lms/bio-201-p2/file': { status: 200, body: { importId: 'i1', via: 'file', kind: 'grades', rows: [{ key: 'S-101|course', status: 'changed', student: 'Mateo', grade: 'B', current: 'A-' }] } }, '/v1/platform/educator/lms/bio-201-p2/confirm': { status: 200, body: { written: 1 } } }
  const s = store(state(), calls, (path) => answers[path] ?? { status: 409, body: { error: { code: 'LMS_NOT_CONFIGURED' } } })
  withFormData({ kind: 'grades', csv: '' })
  assert.equal((await composedBindings.submit['lms-file-stage'](s, form({}, { class: CLASS }))).code, 'INTAKE_EMPTY')
  withFormData({ kind: 'grades', csv: 'class_code,student_id,assignment_code,grade\nbio-201-p2,S-101,course,B' })
  await composedBindings.submit['lms-file-stage'](s, form({}, { class: CLASS }))
  assert.equal(s.getState().viewState.educator.lms.importId, 'i1')
  withFormData({ key: [] })
  assert.equal((await composedBindings.submit['lms-confirm'](s, form({}, { class: CLASS }))).code, 'NOTHING_CONFIRMED')
  withFormData({ key: ['S-101|course'] })
  assert.equal((await composedBindings.submit['lms-confirm'](s, form({}, { class: CLASS }))).status, 200)
  assert.deepEqual(calls.at(-1), ['POST', '/v1/platform/educator/lms/bio-201-p2/confirm', { importId: 'i1', confirm: ['S-101|course'] }])
  assert.equal(s.getState().viewState.educator.lms, null)
  const refused = await composedBindings.click['lms-api-stage'](s, { dataset: { class: CLASS } })
  assert.equal(refused.status, 409)
  assert.equal(s.getState().viewState.educator.lms, null, 'a refused read stages nothing')
})

test('the composed screens have text in both languages', () => {
  const keys = Object.keys(EDUCATOR_MESSAGES['en-US']).filter((key) => /^(cmp|lms|hist|privacy|api|error\.(LMS|IMPORT|ASSIGNMENT|NOT_CONFIRMED|REASON))/.test(key))
  assert.ok(keys.length > 60)
  for (const key of keys) assert.ok(EDUCATOR_MESSAGES['es-US'][key], `es-US ${key}`)
  assert.equal(adapt(state()).composed, true)
})
