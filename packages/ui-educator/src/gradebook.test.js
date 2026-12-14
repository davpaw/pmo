import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, defineModule, renderAppHtml, roleOf } from '@highered/ui-kernel'
import { requestsPart } from '@highered/ui-requests'
import { educatorModule } from './index.js'
import { GRADES, lockOf, summaryOf } from './gradebook.js'
import { EDUCATOR_MESSAGES as CATALOGS } from './educator-copy.js'

// Step 8.81.3: guided grade entry, the finalize check, finalize and unlock as registrar proposals, and the audit trail.
const clock = () => new Date('2026-10-18T14:00:00Z')
const inbox = defineModule({ id: 'registrar-inbox', role: roleOf('registrar', 'inbox'), routes: [{ id: 'inbox', label: 'Inbox', icon: 'I' }], views: { inbox: () => '' }, parts: [requestsPart], grants: [] })
const other = defineModule({ id: 'other', role: roleOf('advisor', 'x'), routes: [{ id: 'x', label: 'X', icon: 'X' }], views: { x: () => '' }, grants: [] })
const host = (preferences) => { const store = createHost({ modules: [educatorModule, inbox, other], clock, preferences }); store.setRole('educator'); store.navigate('gradebook'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const ID = 'bio-201-p2'
const fill = (store, grade = 'B') => { for (const student of store.getState().roster) assert.equal(store.saveGrade({ id: ID, studentId: student.id, grade, comment: '' }).ok, true) }

test('guided entry saves a grade and comment, advances to the next student, and rejects an invalid grade', () => {
  const store = host(); store.selectClass(ID)
  const [first, second] = store.getState().roster
  assert.equal(store.saveGrade({ id: ID, studentId: first.id, grade: 'A', comment: 'Great work', advance: true }).ok, true)
  assert.equal(store.getState().activeStudentId, second.id)
  assert.deepEqual(store.getState().grades[ID][first.id], { grade: 'A', comment: 'Great work' })
  const bad = store.saveGrade({ id: ID, studentId: second.id, grade: 'Z' })
  assert.equal(bad.ok, false); assert.equal(bad.code, 'GRADE_INVALID')
  assert.equal(store.saveGrade({ id: ID, studentId: 'S-999', grade: 'A' }).code, 'STUDENT_NOT_IN_CLASS')
  assert.match(page(store), /data-gb-current/)
})

test('the finalize check names every ungraded student and blocks finalize until none is missing', () => {
  const store = host(); store.selectClass(ID)
  const [first] = store.getState().roster
  store.saveGrade({ id: ID, studentId: first.id, grade: 'A' })
  const blocked = store.finalizeClass(ID)
  assert.equal(blocked.code, 'GRADES_MISSING')
  const names = store.getState().roster.slice(1).map((student) => student.name)
  const out = page(store)
  for (const name of names) assert.match(out, new RegExp(name))
  assert.match(out, /data-gb-missing/)
  assert.equal(store.getState().finalRequests[ID], undefined)
  fill(store)
  assert.match(page(store), /data-gb-ready/)
})

test('summary counts and the average are derived from the stored grades', () => {
  const roster = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]
  assert.deepEqual(summaryOf(roster, { a: { grade: 'A' }, b: { grade: 'B' }, c: { grade: 'P' } }), { total: 3, graded: 3, missing: [], average: 3.5 })
  assert.deepEqual(summaryOf(roster, { a: { grade: 'C' } }), { total: 3, graded: 1, missing: ['B', 'C'], average: 2 })
  assert.equal(summaryOf(roster, {}).average, null)
  assert.ok(GRADES.includes('NP'))
  const store = host(); store.selectClass(ID); fill(store, 'A')
  assert.match(page(store), /data-card="average">4(\.00|\.0)?</)
})

test('finalize is a proposal the registrar decides; the book is locked until approval, and a decline reopens it', () => {
  const store = host(); store.selectClass(ID); fill(store)
  const sent = store.finalizeClass(ID)
  assert.equal(sent.ok, true)
  assert.equal(lockOf(store.getState().finalRequests[ID], store.getState().proposals).state, 'pending-finalize')
  assert.equal(store.saveGrade({ id: ID, studentId: store.getState().roster[0].id, grade: 'A' }).code, 'CLASS_LOCKED')
  assert.equal(store.finalizeClass(ID).code, 'CLASS_LOCKED')
  const proposal = store.getState().proposals.find((item) => item.id === sent.proposalId)
  assert.equal(proposal.approverRole, 'registrar'); assert.equal(proposal.kind, 'grade-finalize')
  store.setRole('registrar'); assert.equal(store.decide(sent.proposalId, 'reject', 'Two grades look wrong').ok, true)
  store.setRole('educator'); store.navigate('gradebook')
  assert.equal(lockOf(store.getState().finalRequests[ID], store.getState().proposals).state, 'open')
  assert.match(page(store), /Two grades look wrong/)
  const again = store.finalizeClass(ID); assert.equal(again.ok, true)
  store.setRole('registrar'); store.decide(again.proposalId, 'approve', 'Checked')
  store.setRole('educator'); store.navigate('gradebook')
  assert.equal(lockOf(store.getState().finalRequests[ID], store.getState().proposals).state, 'final')
  assert.match(page(store), /data-form="unlock-request"/)
})

test('an unlock needs a reason, is its own request, and is recorded in the audit trail', () => {
  const store = host(); store.selectClass(ID); fill(store)
  assert.equal(store.requestUnlock({ id: ID, reason: 'Not final yet' }).code, 'NOT_FINAL')
  const sent = store.finalizeClass(ID)
  store.setRole('registrar'); store.decide(sent.proposalId, 'approve', 'Checked'); store.setRole('educator')
  assert.equal(store.requestUnlock({ id: ID, reason: ' ' }).code, 'REASON_REQUIRED')
  const unlock = store.requestUnlock({ id: ID, reason: 'A grade was entered for the wrong student' })
  assert.equal(unlock.ok, true)
  const state = store.getState()
  assert.equal(lockOf(state.finalRequests[ID], state.proposals).state, 'pending-unlock')
  assert.equal(state.proposals.find((item) => item.id === unlock.proposalId).kind, 'grade-unlock')
  store.navigate('grade-history')
  const out = page(store)
  assert.match(out, /data-gb-audit/); assert.match(out, /wrong student/)
  store.setRole('registrar'); store.decide(unlock.proposalId, 'approve', 'Fine'); store.setRole('educator')
  assert.equal(store.saveGrade({ id: ID, studentId: store.getState().roster[0].id, grade: 'A' }).ok, true)
})

test('a teacher cannot grade, finalize or unlock another teacher\'s class, and other roles are denied', () => {
  const store = host(); store.selectClass(ID)
  assert.equal(store.saveGrade({ id: 'chem-101-p1', studentId: 'S-301', grade: 'A' }).code, 'NOT_YOUR_CLASS')
  assert.equal(store.finalizeClass('chem-101-p1').code, 'NOT_YOUR_CLASS')
  assert.equal(store.requestUnlock({ id: 'chem-101-p1', reason: 'because' }).code, 'NOT_YOUR_CLASS')
  assert.equal(store.getState().proposals.some((item) => item.kind === 'grade-finalize'), false)
  store.setRole('advisor')
  for (const result of [store.saveGrade({ id: ID, studentId: 'S-1', grade: 'A' }), store.finalizeClass(ID), store.requestUnlock({ id: ID, reason: 'reason' })]) assert.equal(result.code, 'POLICY_DENIED')
})

test('the gradebook speaks Spanish when asked and has no English left', () => {
  const store = host({ language: 'es-US', locale: 'es-US', textSize: 1, dir: 'ltr' }); store.selectClass(ID); fill(store); store.finalizeClass(ID); store.navigate('gradebook')
  const out = page(store)
  assert.match(out, new RegExp(CATALOGS['es-US']['gb.save']))
  assert.doesNotMatch(out, /Save grade|Gradebook for|Finalize/)
})

test('Previous steps back, is disabled at the first student, and each action asks for focus on the grade field', () => {
  const store = host(); store.selectClass(ID)
  const [first, second] = store.getState().roster
  assert.match(page(store), /data-action="prev-student" data-id="" disabled/)
  store.saveGrade({ id: ID, studentId: first.id, grade: 'A', advance: true })
  assert.match(page(store), new RegExp(`data-action="prev-student" data-id="${first.id}"`))
  assert.equal(store.getState().activeStudentId, second.id)
  const asked = []; const ui = { focusAfter: (selector) => asked.push(selector) }
  store.meta.bindings.click['prev-student'](store, { dataset: { id: first.id } }, ui)
  assert.equal(store.getState().activeStudentId, first.id)
  store.meta.bindings.click['select-student'](store, { dataset: { id: second.id } }, ui)
  const form = { dataset: { id: ID, student: second.id }, elements: {} }
  globalThis.FormData = class { constructor() { this.map = new Map([['grade', 'B'], ['comment', '']]) } get(key) { return this.map.get(key) } }
  store.meta.bindings.submit['grade-entry'](store, form, { submitter: { value: 'next' } }, ui)
  assert.deepEqual(asked, ['#gb-grade', '#gb-grade', '#gb-grade'])
})

test('each class shows its graded count and lock state, derived from the stored grades and requests', () => {
  const store = host(); store.navigate('classes')
  assert.match(page(store), /data-class-status="bio-201-p2" data-lock="open"[^]*?0 of 5 graded/)
  store.selectClass(ID); fill(store)
  store.navigate('classes'); assert.match(page(store), /5 of 5 graded/)
  const sent = store.finalizeClass(ID); store.navigate('classes')
  assert.match(page(store), /data-class-status="bio-201-p2" data-lock="pending-finalize"/)
  store.setRole('registrar'); store.decide(sent.proposalId, 'approve', 'Checked'); store.setRole('educator'); store.navigate('classes')
  assert.match(page(store), /data-class-status="bio-201-p2" data-lock="final"/)
  assert.match(page(store), /data-class-status="bio-110-p4" data-lock="open"[^]*?0 of 3 graded/)
  const es = host({ language: 'es-US', locale: 'es-US', textSize: 1, dir: 'ltr' }); es.navigate('classes')
  assert.match(page(es), /0 de 5 calificados/)
})

test('the gradebook is three routes: the finalize check stays with the grades, intake and history stand alone', () => {
  const store = host(); store.selectClass(ID); fill(store)
  store.saveGrade({ id: ID, studentId: store.getState().roster[0].id, grade: 'A', comment: 'Revised' })
  const gradebook = page(store)
  assert.match(gradebook, /data-educator-gradebook/); assert.match(gradebook, /data-gb-finalize/); assert.match(gradebook, /data-gb-guided/)
  assert.doesNotMatch(gradebook, /data-gb-intake|data-gb-audit/)
  store.navigate('grade-intake'); const intake = page(store)
  assert.match(intake, /data-educator-intake/); assert.match(intake, /data-gb-intake/); assert.doesNotMatch(intake, /data-gb-finalize|data-gb-table/)
  store.navigate('grade-history'); const history = page(store)
  assert.match(history, /data-educator-history/); assert.match(history, /data-gb-audit/); assert.doesNotMatch(history, /data-gb-finalize|data-gb-intake/)
  const sent = store.finalizeClass(ID)
  store.navigate('grade-intake'); assert.match(page(store), /data-gb-intake-locked/)
  store.setRole('registrar'); store.decide(sent.proposalId, 'approve', 'Checked'); store.setRole('educator')
  store.navigate('gradebook'); assert.match(page(store), /data-form="unlock-request"/)
})

test('each gradebook route asks for a class first and speaks Spanish when asked', () => {
  const fresh = createHost({ modules: [educatorModule, other], clock, preferences: { language: 'es-US', locale: 'es-US', textSize: 1, dir: 'ltr' } }); fresh.setRole('educator')
  for (const [route, text] of [['gradebook', 'Libro de calificaciones'], ['grade-intake', 'Ingreso'], ['grade-history', 'Historial']]) {
    fresh.navigate(route); const out = page(fresh)
    assert.match(out, /data-gb-none/); assert.match(out, new RegExp(text))
  }
  fresh.selectClass(ID); fresh.navigate('grade-history'); assert.match(page(fresh), /Historial de calificaciones de/)
})
