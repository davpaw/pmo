import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, defineModule, renderAppHtml, roleOf } from '@highered/ui-kernel'
import { educatorModule } from './index.js'
import { MAX_CHARS, matchStudent, parseDelimited, readGrade, stageRows } from './intake.js'
import { rosterOf } from './data.js'
import { EDUCATOR_MESSAGES } from './educator-copy.js'

// Step 8.81.4: spreadsheet, scan, voice and default-with-exceptions intake. Every row is a proposal until confirmed.
const clock = () => new Date('2026-10-18T14:00:00Z')
const other = defineModule({ id: 'other', role: roleOf('advisor', 'x'), routes: [{ id: 'x', label: 'X', icon: 'X' }], views: { x: () => '' }, grants: [] })
const host = (preferences) => { const store = createHost({ modules: [educatorModule, other], clock, preferences }); store.setRole('educator'); store.navigate('grade-intake'); store.selectClass('bio-201-p2'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const ID = 'bio-201-p2'
const roster = rosterOf('Dr. Elena Park', ID).roster
const [a, b, c] = roster

test('grades are read as typed, as spoken and as probably meant', () => {
  assert.deepEqual(readGrade('b+'), { grade: 'B+' }); assert.deepEqual(readGrade('B plus'), { grade: 'B+' })
  assert.deepEqual(readGrade('no pass'), { grade: 'NP' }); assert.deepEqual(readGrade('A minus'), { grade: 'A-' })
  assert.deepEqual(readGrade('B/B+'), { suggestion: 'B' }); assert.deepEqual(readGrade('8'), { suggestion: 'B' })
  assert.deepEqual(readGrade('banana'), {}); assert.deepEqual(parseDelimited('a,"b,c"\n1\t2'), [['a', 'b,c'], ['1\t2']])
  assert.equal(matchStudent(`${b.name.split(' ').reverse().join(', ')}`, roster).student.id, b.id)
})

test('a spreadsheet import maps rows to the roster and flags unmatched names, invalid and unclear grades and repeats', () => {
  const text = `Name,Grade,Comment\n${a.name},A,Good\nNobody Here,B\n${b.name},banana\n${c.name},B/B+\n${a.name},C`
  const { rows } = stageRows({ method: 'csv', text, roster })
  assert.deepEqual(rows.map((row) => row.status), ['ready', 'unmatched', 'invalid', 'ambiguous', 'duplicate'])
  assert.equal(rows[0].comment, 'Good'); assert.equal(rows[3].suggestion, 'B')
  assert.ok(rows.every((row) => row.confirmed === false))
})

test('nothing is saved until the teacher confirms rows, and only matching rows can be confirmed', () => {
  const store = host()
  assert.equal(store.stageIntake({ id: ID, method: 'csv', text: `${a.name},A\nNobody Here,B\n${b.name},A/A-` }).ok, true)
  assert.deepEqual(store.getState().grades, {})
  assert.equal(store.applyIntake(ID).code, 'NOTHING_CONFIRMED')
  assert.equal(store.toggleIntakeRow('r2').code, 'ROW_NOT_CONFIRMABLE')
  assert.equal(store.toggleIntakeRow('r1').ok, true); assert.equal(store.toggleIntakeRow('r3').ok, true)
  const out = page(store); assert.match(out, /data-status="unmatched"/); assert.match(out, /data-status="ambiguous"/)
  assert.deepEqual(store.getState().grades, {}, 'still nothing saved')
  assert.equal(store.toggleIntakeRow('r3').ok, true)
  assert.equal(store.applyIntake(ID).count, 1)
  assert.deepEqual(store.getState().grades[ID], { [a.id]: { grade: 'A', comment: '' } })
  assert.equal(store.getState().intake, null)
  store.navigate('grade-history'); assert.match(page(store), /saved 1 grade from Spreadsheet/)
})

test('a scan with an ambiguous value is marked and uses the suggestion only when confirmed; voice text is read the same way', () => {
  const store = host()
  store.stageIntake({ id: ID, method: 'ocr', text: `${a.name} 8\n${b.name} A-` })
  const rows = store.getState().intake.rows
  assert.equal(rows[0].status, 'ambiguous'); assert.equal(rows[0].grade, 'B'); assert.equal(rows[1].status, 'ready')
  store.discardIntake(); assert.equal(store.getState().intake, null)
  store.stageIntake({ id: ID, method: 'voice', text: `${a.name} B plus\n${b.name} no pass` })
  assert.deepEqual(store.getState().intake.rows.map((row) => row.grade), ['B+', 'NP'])
  assert.deepEqual(store.getState().grades, {})
})

test('default with exceptions records the starting grade and each named exception in the audit trail', () => {
  const store = host()
  assert.equal(store.stageIntake({ id: ID, method: 'default', defaultGrade: 'B', text: `${b.name}: F` }).ok, true)
  const rows = store.getState().intake.rows
  assert.equal(rows.length, roster.length); assert.equal(rows.find((row) => row.studentId === b.id).grade, 'F')
  for (const row of rows) store.toggleIntakeRow(row.key)
  assert.equal(store.applyIntake(ID).count, roster.length)
  assert.equal(store.getState().grades[ID][b.id].grade, 'F'); assert.equal(store.getState().grades[ID][a.id].grade, 'B')
  const entry = store.getState().changes.find((item) => item.kind === 'intake')
  assert.equal(entry.defaultGrade, 'B'); assert.deepEqual(entry.exceptions, [{ name: b.name, grade: 'F' }])
  store.navigate('grade-history'); assert.match(page(store), new RegExp(`starting grade B. Exceptions: ${b.name} F`))
  assert.equal(host().stageIntake({ id: ID, method: 'default', defaultGrade: 'Z', text: '' }).code, 'GRADE_INVALID')
})

test('pasted content is size limited, escaped, and refused when the class is not yours, locked, or the role is wrong', () => {
  const store = host()
  assert.equal(store.stageIntake({ id: ID, method: 'csv', text: 'x'.repeat(MAX_CHARS + 1) }).code, 'INTAKE_TOO_LARGE')
  assert.equal(store.stageIntake({ id: ID, method: 'csv', text: '  ' }).code, 'INTAKE_EMPTY')
  assert.equal(store.stageIntake({ id: ID, method: 'zip', text: 'a,b' }).code, 'INTAKE_METHOD')
  assert.equal(store.stageIntake({ id: 'chem-101-p1', method: 'csv', text: 'a,A' }).code, 'NOT_YOUR_CLASS')
  store.stageIntake({ id: ID, method: 'csv', text: '<img src=x onerror=alert(1)>,A' })
  const out = page(store); assert.doesNotMatch(out, /<img src=x/); assert.match(out, /&lt;img src=x/)
  store.setRole('advisor'); assert.equal(store.stageIntake({ id: ID, method: 'csv', text: `${a.name},A` }).code, 'POLICY_DENIED')
  assert.equal(store.applyIntake(ID).code, 'POLICY_DENIED')
})

test('the intake screen is in Spanish when asked, and every reason and status has text in both languages', () => {
  const store = host({ language: 'es-US', locale: 'es-US', textSize: 1, dir: 'ltr' })
  store.stageIntake({ id: ID, method: 'csv', text: `${a.name},A\nNadie,B` })
  const out = page(store)
  assert.match(out, /Leer el texto/); assert.match(out, /No se encontró al estudiante/); assert.doesNotMatch(out, /Read the text|Confirm /)
  for (const code of ['NAME_UNMATCHED', 'NAME_FUZZY', 'GRADE_INVALID', 'GRADE_AMBIGUOUS', 'DUPLICATE', 'LINE_UNREADABLE', 'COMMENT_TOO_LONG']) for (const lang of ['en-US', 'es-US']) assert.ok(EDUCATOR_MESSAGES[lang][`intake.reason.${code}`], `${lang} ${code}`)
  for (const status of ['ready', 'ambiguous', 'unmatched', 'invalid', 'duplicate']) assert.ok(EDUCATOR_MESSAGES['es-US'][`intake.status.${status}`])
})
