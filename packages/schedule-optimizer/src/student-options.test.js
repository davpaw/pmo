import test from 'node:test'
import assert from 'node:assert/strict'
import { generateStudentOptions, parseStudentRule, planMeetsRule, studentRulesFromCalendar, STUDENT_OPTION_SOLVER } from './student-options.js'

const sec = (id, courseId, days, start, end, extra = {}) => ({ id, courseId, number: id.slice(-2), days, start, end, modality: 'in-person', status: 'open', seatsOpen: 5, ...extra })
const CREDITS = { A: 3, B: 3, C: 4, D: 3, E: 3 }
const creditsOf = (id) => CREDITS[id] ?? null
const SECTIONS = [
  sec('F26-A-01', 'A', ['M', 'W'], '09:00', '10:15'), sec('F26-A-02', 'A', ['Tu', 'Th'], '15:00', '16:15'),
  sec('F26-B-01', 'B', ['M', 'W'], '09:30', '10:45'), sec('F26-B-02', 'B', ['Tu', 'Th'], '13:00', '14:15'),
  sec('F26-C-01', 'C', ['F'], '10:00', '12:30'), sec('F26-D-01', 'D', ['Tu', 'Th'], '09:00', '10:15'),
  sec('F26-E-01', 'E', ['M'], '18:00', '20:30', { status: 'full', seatsOpen: 0 }),
]
const rule = (raw) => parseStudentRule({ level: 'must', label: raw.id, ...raw })
const credits = rule({ id: 'credits', kind: 'credits', min: 6, max: 9 })

test('a student rule is checkable only when its kind and numbers are recorded; nothing is guessed', () => {
  assert.equal(parseStudentRule({ id: 'x', level: 'must', label: 'x' }).check, null)
  assert.equal(parseStudentRule({ id: 'x', level: 'must', label: 'x', kind: 'credits' }).check, null, 'a credits rule with no numbers')
  assert.equal(parseStudentRule({ id: 'x', level: 'must', label: 'x', kind: 'credits', min: 9, max: 6 }).check, null)
  assert.equal(parseStudentRule({ id: 'x', level: 'nice', label: 'x', kind: 'days-off', days: ['Xx'] }).check, null)
  assert.equal(parseStudentRule({ id: 'x', level: 'nice', label: 'x', kind: 'earliest-start', time: '9am' }).check, null)
  assert.equal(parseStudentRule({ id: 'x', level: 'bogus', label: 'x' }), null)
})

test('rules are read from the calendar setting for one term, first statement of a rule id wins', () => {
  const source = JSON.stringify({ terms: [{ term: 'F26', options: [{ rules: [{ id: 'credits', level: 'must', label: 'c', kind: 'credits', max: 9 }] }, { rules: [{ id: 'credits', level: 'must', label: 'other', kind: 'credits', max: 99 }, { id: 'fri', level: 'nice', label: 'Friday off', kind: 'days-off', days: ['F'] }] }] }, { term: 'S27', options: [{ rules: [{ id: 'z', level: 'note', label: 'z' }] }] }] })
  assert.deepEqual(studentRulesFromCalendar(source, 'F26').map((item) => [item.id, item.check?.kind ?? null]), [['credits', 'credits'], ['fri', 'days-off']])
  assert.equal(studentRulesFromCalendar(source, 'F26')[0].check.max, 9)
  assert.deepEqual(studentRulesFromCalendar('not json', 'F26'), [])
})

test('options are built from published open sections and the student\'s limits, and each says which rules it meets', async () => {
  const result = await generateStudentOptions({
    term: 'F26', sections: SECTIONS, creditsOf, rules: [credits, rule({ id: 'friday', level: 'nice', kind: 'days-off', days: ['F'] }), rule({ id: 'advice', level: 'note' })],
    registered: [{ courseId: 'Z', days: ['M', 'W'], start: '09:00', end: '10:15', credits: 3 }],
  })
  assert.equal(result.status, 'generated')
  assert.equal(result.proposal, true, 'a proposal: the student picks (G-003)')
  assert.equal(result.solver.id, STUDENT_OPTION_SOLVER.id)
  assert.equal(result.solver.realServiceStep, '4.4.7')
  assert.ok(result.options.length >= 1)
  for (const option of result.options) {
    const ids = option.courses.map((course) => course.sectionId)
    assert.ok(!ids.includes('F26-E-01'), 'a full section is never offered')
    assert.ok(!ids.includes('F26-A-01') && !ids.includes('F26-B-01'), 'nothing overlapping the registered class is offered')
    assert.equal(new Set(option.courses.map((course) => course.courseId)).size, option.courses.length, 'one section per course')
    assert.ok(option.termCredits >= 6 && option.termCredits <= 9, 'within the college\'s credit rule, counting registered credits')
    assert.equal(option.termCredits, 3 + option.credits)
    const verdict = Object.fromEntries(option.rules.map((item) => [item.id, item]))
    assert.equal(verdict.credits.met, true)
    assert.equal(verdict.advice.met, null); assert.equal(verdict.advice.checked, false, 'a rule that cannot be checked says so, not "met"')
    assert.equal(verdict.friday.met, !option.courses.some((course) => course.days.includes('F')), 'nice-to-have is reported per option')
    assert.equal(verdict.friday.label, 'friday', 'the college\'s own wording is held')
  }
})

test('an option that would break a must-meet rule is never offered, and is counted as withheld', async () => {
  const result = await generateStudentOptions({
    term: 'F26', sections: SECTIONS, creditsOf, registered: [],
    rules: [credits, rule({ id: 'friday', level: 'must', kind: 'days-off', days: ['F'] })],
  })
  assert.equal(result.status, 'generated')
  for (const option of result.options) assert.ok(option.courses.every((course) => !course.days.includes('F')), 'no offered option has a Friday class')
  for (const option of result.options) assert.ok(option.rules.filter((item) => item.level === 'must').every((item) => item.met === true))
  const none = await generateStudentOptions({ term: 'F26', sections: [sec('F26-C-01', 'C', ['F'], '10:00', '12:30')], creditsOf, registered: [], rules: [rule({ id: 'credits', kind: 'credits', min: 4, max: 9 }), rule({ id: 'friday', kind: 'days-off', days: ['F'] })] })
  assert.equal(none.status, 'unavailable')
  assert.deepEqual(none.options, [])
  assert.equal(none.reason, 'none_meets_rules')
  assert.ok(none.withheldOptions.length >= 1 && none.withheldOptions[0].brokenRuleIds.includes('friday'))
})

test('a registered class that already breaks a must rule leaves nothing to offer', async () => {
  const result = await generateStudentOptions({ term: 'F26', sections: SECTIONS, creditsOf, rules: [credits, rule({ id: 'friday', kind: 'days-off', days: ['F'] })], registered: [{ courseId: 'Z', days: ['F'], start: '14:00', end: '15:00', credits: 3 }] })
  assert.equal(result.status, 'unavailable')
  assert.deepEqual(result.options, [])
})

test('a start and end time rule is checked against the whole schedule', () => {
  const plan = [{ days: ['M'], startMin: 540, endMin: 600, credits: 3 }, { days: ['Tu'], startMin: 480, endMin: 1020, credits: 3 }]
  assert.equal(planMeetsRule(rule({ id: 'a', kind: 'earliest-start', time: '08:00' }), plan), true)
  assert.equal(planMeetsRule(rule({ id: 'a', kind: 'earliest-start', time: '08:30' }), plan), false)
  assert.equal(planMeetsRule(rule({ id: 'a', kind: 'latest-end', time: '17:00' }), plan), true)
  assert.equal(planMeetsRule(rule({ id: 'a', kind: 'latest-end', time: '16:59' }), plan), false)
})

test('no limit is invented: no rules, an unverifiable must rule, no recorded credit maximum, a hold or no sections each say so and offer nothing', async () => {
  const base = { term: 'F26', sections: SECTIONS, creditsOf, registered: [] }
  const reason = async (extra) => { const result = await generateStudentOptions({ ...base, ...extra }); assert.deepEqual(result.options, []); assert.equal(result.status, 'unavailable'); return result.reason }
  assert.equal(await reason({ rules: [] }), 'no_rules')
  assert.equal(await reason({ rules: [credits, rule({ id: 'vague', level: 'must' })] }), 'unverifiable_rule')
  assert.equal(await reason({ rules: [rule({ id: 'credits', kind: 'credits', min: 6 })] }), 'no_credit_limit')
  assert.equal(await reason({ rules: [rule({ id: 'friday', kind: 'days-off', days: ['F'] })] }), 'no_credit_limit')
  assert.equal(await reason({ rules: [credits], holds: [{ blocksRegistration: true }] }), 'hold')
  assert.equal(await reason({ rules: [credits], sections: [] }), 'no_sections')
  const noCredits = await generateStudentOptions({ ...base, rules: [credits], creditsOf: () => null })
  assert.equal(noCredits.reason, 'no_sections'); assert.equal(noCredits.withoutCredits, 6, 'sections whose credits the college did not record are left out and counted')
  const nonBlocking = await generateStudentOptions({ ...base, rules: [credits], holds: [{ blocksRegistration: false }] })
  assert.equal(nonBlocking.status, 'generated', 'a hold that does not block registration does not stop generation')
})

test('generation is deterministic and never mutates its inputs', async () => {
  const input = { term: 'F26', sections: SECTIONS, creditsOf, registered: [], rules: [credits] }
  const before = JSON.stringify(input)
  const one = await generateStudentOptions(input), two = await generateStudentOptions(input)
  assert.equal(JSON.stringify(input), before)
  assert.deepEqual(one, two)
})
