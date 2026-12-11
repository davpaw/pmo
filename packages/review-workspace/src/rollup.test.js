import test from 'node:test'
import assert from 'node:assert/strict'
import { exampleDocket } from '../../../src/contracts/review-workspace.js'
import { ROLLUP_LIMIT, createReviewWorkspace, maskCells, rollupFrom } from './index.js'

// Step 4.8.5: dockets roll up by scope attributes only, with scope-based access and masked small counts.
const make = () => {
  const workspace = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z' })
  const { id: _id, panel, rubric, outcomes } = exampleDocket()
  const docket = (title, scope, cases) => {
    const made = workspace.openDocket({ title, scope, panel, rubric, outcomes, actorId: 'p-staff' })
    assert.equal(made.ok, true, JSON.stringify(made))
    for (let i = 0; i < cases; i += 1) assert.equal(workspace.addCase({ docketId: made.docketId, subject: { type: 'applicant', ref: `applicant-secret-${title}-${i}`, preparedBy: 'p-prep' }, actorId: 'p-staff' }).ok, true)
    return made.docketId
  }
  const ids = {
    bio: docket('Biology', { term: '2027-fall', school: 'arts', campus: 'main', major: 'biology' }, 12),
    chem: docket('Chemistry', { term: '2027-fall', school: 'arts', campus: 'main', major: 'chemistry' }, 3),
    eng: docket('Engineering', { term: '2027-fall', school: 'engineering', campus: 'north', major: 'civil' }, 7),
    spring: docket('Spring', { term: '2028-spring', school: 'arts', campus: 'main', major: 'biology' }, 6),
    wide: docket('Term-wide', { term: '2027-fall' }, 5),
  }
  return { workspace, ids, all: Object.values(ids) }
}
const ALL = [{ term: '2027-fall' }, { term: '2028-spring' }]
const roll = (made, options) => rollupFrom(made.workspace, { docketIds: made.all, authorities: ALL, ...options })
const cellsOf = (groups, key) => Object.fromEntries(groups.map((group) => [group.value, group[key]]))

test('the roll-up drills from term to school, campus, major, docket and case by scope attributes alone', () => {
  const made = make()
  const terms = roll(made)
  assert.deepEqual([terms.level, terms.path], ['term', []])
  assert.deepEqual(terms.groups.map((group) => group.value), ['2027-fall', '2028-spring'])
  assert.deepEqual(cellsOf(terms.groups, 'cases'), { '2027-fall': { value: 27 }, '2028-spring': { value: 6 } })
  const schools = roll(made, { path: ['2027-fall'] })
  assert.equal(schools.level, 'school')
  assert.deepEqual(schools.groups.map((group) => group.value), ['arts', 'engineering'])
  assert.deepEqual(schools.dockets.map((docket) => docket.title), ['Term-wide'], 'a docket with no school sits at the term level')
  const campuses = roll(made, { path: ['2027-fall', 'arts'] })
  assert.deepEqual([campuses.level, campuses.groups.map((group) => group.value)], ['campus', ['main']])
  const majors = roll(made, { path: ['2027-fall', 'arts', 'main'] })
  assert.deepEqual([majors.level, majors.groups.map((group) => group.value)], ['major', ['biology', 'chemistry']])
  const dockets = roll(made, { path: ['2027-fall', 'arts', 'main', 'biology'] })
  assert.deepEqual([dockets.level, dockets.dockets.map((docket) => docket.title)], ['docket', ['Biology']])
  assert.deepEqual(dockets.dockets[0].cases, { value: 12 })
  const cases = roll(made, { path: ['2027-fall', 'arts', 'main', 'biology'], docketId: made.ids.bio, viewerId: 'p-one' })
  assert.equal(cases.level, 'case')
  assert.equal(cases.cases.length, 12)
  assert.deepEqual(Object.keys(cases.cases[0]).sort(), ['id', 'stage'])
})

test('a role sees only the scopes it holds, and a hidden scope is absent, not empty', () => {
  const made = make()
  const arts = roll(made, { authorities: [{ term: '2027-fall', school: 'arts' }] })
  assert.deepEqual(arts.groups.map((group) => group.value), ['2027-fall'])
  assert.deepEqual(cellsOf(arts.groups, 'cases'), { '2027-fall': { value: 15 } }, 'the total counts only visible dockets')
  const schools = roll(made, { authorities: [{ term: '2027-fall', school: 'arts' }], path: ['2027-fall'] })
  assert.deepEqual(schools.groups.map((group) => group.value), ['arts'])
  assert.equal(JSON.stringify(schools).includes('engineering'), false)
  assert.equal(JSON.stringify(schools).includes('Engineering'), false)
  // asking for a scope the role lacks answers exactly as asking for one that does not exist
  const hidden = roll(made, { authorities: [{ term: '2027-fall', school: 'arts' }], path: ['2027-fall', 'engineering'] })
  const missing = roll(made, { authorities: [{ term: '2027-fall', school: 'arts' }], path: ['2027-fall', 'no-such-school'] })
  assert.deepEqual(hidden, missing)
  assert.deepEqual(hidden, { ok: false, code: 'NOT_FOUND' })
  assert.deepEqual(roll(made, { authorities: [] }), { ok: false, code: 'NO_SCOPE' })
  assert.deepEqual(roll(made, { authorities: [{}] }), { ok: true, level: 'term', path: [], total: { value: 0 }, groups: [], dockets: [] })
  assert.deepEqual(roll(made, { path: ['a', 'b', 'c', 'd', 'e'] }), { ok: false, code: 'PATH_INVALID' })
  assert.deepEqual(roll(made, { path: [''] }), { ok: false, code: 'PATH_INVALID' })
  assert.deepEqual(roll(made, { path: ['2027-fall'], docketId: made.ids.spring }), { ok: false, code: 'NOT_FOUND' })
})

test('counts under five are masked in every cell, and a lone masked cell takes a neighbour with it', () => {
  assert.equal(ROLLUP_LIMIT, 5)
  assert.deepEqual(maskCells([12, 3, 0]), [{ value: 12 }, { few: true }, { value: 0 }].map((cell, index) => (index === 0 ? { withheld: true } : cell)))
  assert.deepEqual(maskCells([12, 3, 4]), [{ value: 12 }, { few: true }, { few: true }])
  assert.deepEqual(maskCells([5, 9, 20]), [{ value: 5 }, { value: 9 }, { value: 20 }])
  assert.deepEqual(maskCells([2]), [{ few: true }])
  const made = make()
  const majors = roll(made, { path: ['2027-fall', 'arts', 'main'] })
  // Biology has 12 and Chemistry 3: Chemistry is masked, and Biology is withheld so the total cannot give Chemistry away
  assert.deepEqual(cellsOf(majors.groups, 'cases'), { biology: { withheld: true }, chemistry: { few: true } })
  const dockets = roll(made, { path: ['2027-fall', 'arts', 'main', 'chemistry'] })
  assert.deepEqual(dockets.dockets[0].cases, { few: true })
  assert.ok(dockets.dockets[0].stages.every((item) => !(Number.isInteger(item.cell.value) && item.cell.value > 0 && item.cell.value < 5)), 'no stage cell shows a count under five')
  const stages = roll(made, { path: ['2027-fall', 'arts', 'main', 'biology'] }).dockets[0].stages
  assert.deepEqual(stages.map((item) => item.stage), ['intake', 'assignment', 'scoring', 'reveal', 'discussion', 'decision', 'notice'])
  assert.deepEqual(stages[0].cell, { value: 12 })
})

test('no applicant, subject, preparer or score appears anywhere in a roll-up', () => {
  const made = make()
  made.workspace.submitScore // the workspace could hold scores; the roll-up reads none
  const outputs = [
    roll(made), roll(made, { path: ['2027-fall'] }), roll(made, { path: ['2027-fall', 'arts', 'main', 'biology'] }),
    roll(made, { path: ['2027-fall', 'arts', 'main', 'biology'], docketId: made.ids.bio, viewerId: 'p-one' }),
  ]
  for (const output of outputs) {
    const text = JSON.stringify(output)
    assert.doesNotMatch(text, /applicant-secret|p-prep|preparedBy|subject|score|comment/i)
  }
})

test('the case list is for the panel only, as ids and stages', () => {
  const made = make()
  const path = ['2027-fall', 'arts', 'main', 'biology']
  assert.equal(roll(made, { path, docketId: made.ids.bio, viewerId: 'p-one' }).cases.length, 12)
  assert.deepEqual(roll(made, { path, docketId: made.ids.bio, viewerId: 'p-stranger' }).cases, [])
  assert.deepEqual(roll(made, { path, docketId: made.ids.bio }).cases, [])
  assert.equal(roll(made, { path, docketId: made.ids.bio, viewerId: 'p-stranger' }).total.value, 12, 'the count is a roll-up cell and follows the masking rules')
})
