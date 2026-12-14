import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, defineModule, renderAppHtml, roleOf } from '@highered/ui-kernel'
import { SYNTHETIC_CLASSES, classesTaught, rosterOf } from './data.js'
import { educatorModule } from './index.js'

// Step 8.81.2: an instructor sees only their own classes and rosters; setup and roster notes are audited.
const clock = () => new Date('2026-10-18T14:00:00Z')
const other = defineModule({ id: 'other', role: roleOf('advisor', 'x'), routes: [{ id: 'x', label: 'X', icon: 'X' }], views: { x: () => '' }, grants: [] })
const host = () => { const store = createHost({ modules: [educatorModule, other], clock }); store.setRole('educator'); store.navigate('classes'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('the registrar fixture returns only the asking instructor\'s classes and rosters', () => {
  assert.deepEqual(classesTaught('Dr. Elena Park').map((item) => item.id), ['bio-201-p2', 'bio-110-p4'])
  assert.deepEqual(classesTaught('Dr. Marcus Hale').map((item) => item.id), ['chem-101-p1'])
  assert.equal(rosterOf('Dr. Elena Park', 'bio-201-p2').roster.length, 5)
  assert.deepEqual(rosterOf('Dr. Elena Park', 'chem-101-p1'), { ok: false, code: 'NOT_YOUR_CLASS' })
  assert.deepEqual(classesTaught('Nobody'), [])
  assert.ok(SYNTHETIC_CLASSES.every((item) => item.roster.every((student) => /^S-\d+$/.test(student.id))))
})

test('the class list shows only the instructor\'s classes, labelled as synthetic, and opening one shows its roster', () => {
  const store = host()
  let out = page(store)
  assert.match(out, /data-class="bio-201-p2"/); assert.match(out, /data-class="bio-110-p4"/)
  assert.doesNotMatch(out, /chem-101|Chemistry 101|Jonas Weber/)
  assert.match(out, /data-synthetic/); assert.match(out, /data-roster-empty/)
  assert.equal(store.selectClass('bio-201-p2').ok, true)
  out = page(store)
  assert.match(out, /data-roster="bio-201-p2"/)
  for (const name of ['Mateo Santos', 'Riya Patel', 'Noah Green']) assert.match(out, new RegExp(name))
  assert.doesNotMatch(out, /Lena Fischer/, 'another of the instructor\'s classes is not shown')
})

test('another instructor\'s class cannot be opened, and nothing about it leaks', () => {
  const store = host()
  const result = store.selectClass('chem-101-p1')
  assert.equal(result.ok, false); assert.equal(result.code, 'NOT_YOUR_CLASS')
  assert.equal(store.getState().activeClassId, null)
  assert.deepEqual(store.getState().roster, [])
  assert.match(page(store), /You can open only the classes you teach/)
  assert.doesNotMatch(page(store), /Jonas Weber|Gordon Ashby/)
})

test('another role is denied every educator action', () => {
  const store = host(); store.setRole('advisor')
  for (const result of [store.selectClass('bio-201-p2'), store.saveClassSetup({ id: 'bio-201-p2', title: 'X', teacher: 'Y' }), store.reportRosterProblem({ id: 'bio-201-p2', note: 'x' })]) assert.equal(result.code, 'POLICY_DENIED')
  assert.equal(store.getState().changes.length, 0)
})

test('class setup validates its input, renames the class on screen and writes an audit entry', () => {
  const store = host()
  assert.equal(store.saveClassSetup({ id: 'bio-201-p2', title: '', teacher: 'Dr. Park' }).code, 'SETUP_INVALID')
  assert.equal(store.saveClassSetup({ id: 'bio-201-p2', title: 'x'.repeat(81), teacher: 'Dr. Park' }).code, 'SETUP_INVALID')
  assert.equal(store.saveClassSetup({ id: 'chem-101-p1', title: 'Chem', teacher: 'Dr. Park' }).code, 'NOT_YOUR_CLASS')
  assert.equal(store.getState().changes.length, 0, 'a refused change writes nothing')
  assert.equal(store.saveClassSetup({ id: 'bio-201-p2', title: '<b>Biology 201 - Honors</b>', teacher: 'Dr. Park' }).ok, true)
  assert.match(page(store), /Biology 201 - Honors/)
  assert.doesNotMatch(page(store), /<b>Biology 201 - Honors/, 'names are escaped')
  assert.equal(store.getState().changes[0].kind, 'setup')
  store.navigate('class-setup'); store.selectClass('bio-201-p2')
  assert.match(page(store), /data-educator-audit/); assert.match(page(store), /Setup saved by Dr. Park/)
})

test('a roster problem is a note to the registrar, audited, and never edits the roster', () => {
  const store = host(); store.selectClass('bio-201-p2')
  assert.equal(store.reportRosterProblem({ id: 'bio-201-p2', note: '' }).code, 'NOTE_INVALID')
  assert.equal(store.reportRosterProblem({ id: 'bio-201-p2', note: 'x'.repeat(201) }).code, 'NOTE_INVALID')
  const before = store.getState().roster
  assert.equal(store.reportRosterProblem({ id: 'bio-201-p2', note: 'Mateo Santos dropped the class' }).ok, true)
  assert.deepEqual(store.getState().roster, before)
  assert.equal(store.getState().changes[0].kind, 'report')
  store.navigate('class-setup'); assert.match(page(store), /Roster problem sent by Dr. Elena Park: Mateo Santos dropped the class/)
})
