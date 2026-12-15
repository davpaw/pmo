import assert from 'node:assert/strict'
import test from 'node:test'
import { toHtml } from '@highered/shared-ui'
import { GW_MCP_WORK_UNIT_REGISTRY } from './contracts/gw-mcp-work-units.js'
import { UNIT_ANSWERS, answerFor, answerText, readUnits } from './work-floor-answers.js'
import { renderAnswerView } from './work-floor-answers-view.js'
import { answerWhere } from './work-floor-campus.js'
import { SKELETONS } from './work-floor-skeletons.js'
import { CAPTURED, capturedTarget, demoQuestions } from './work-floor-captured.js'

const FILLER = new Set(['what', 'which', 'with', 'from', 'that', 'this', 'have', 'does', 'show', 'when', 'your', 'about', 'there', 'their', 'need', 'give', 'make', 'much', 'many', 'into', 'been'])
const stems = (text) => [...new Set((String(text).toLowerCase().match(/[a-z0-9]{4,}/g) || []).filter((term) => !FILLER.has(term)).map((term) => term.slice(0, 4)))]

test('every read unit has its own answer for each example ask', () => {
  const units = readUnits()
  assert.equal(units.length, 80)
  for (const unit of units) {
    const answers = UNIT_ANSWERS[unit.id]
    assert.ok(answers?.length, `${unit.id} has no answer`)
    assert.equal(answers.length, unit.examples.length, `${unit.id} answers do not match its examples`)
  }
  const known = new Set(units.map((unit) => unit.id))
  assert.deepEqual(Object.keys(UNIT_ANSWERS).filter((id) => !known.has(id)), [])
})

test('no two answers are the same text', () => {
  const seen = new Map()
  for (const unit of readUnits()) for (const answer of UNIT_ANSWERS[unit.id]) {
    const text = answerText(answer)
    assert.ok(!seen.has(text), `${unit.id} repeats the answer of ${seen.get(text)}`)
    seen.set(text, unit.id)
  }
})

test('each answer speaks to its own ask', () => {
  for (const unit of readUnits()) unit.examples.forEach((example, index) => {
    const text = answerText(UNIT_ANSWERS[unit.id][index]).toLowerCase()
    const wanted = stems(example)
    assert.ok(wanted.length === 0 || wanted.some((stem) => text.includes(stem)), `${unit.id} #${index} "${example}" is not answered by "${text.slice(0, 80)}"`)
  })
})

test('the flagged units answer in the right shape', () => {
  const directory = UNIT_ANSWERS['highered.people.directory']
  assert.ok(directory.some((answer) => answer.kind === 'places' && answer.steps.length), 'office finder shows a map and directions')
  const profile = UNIT_ANSWERS['highered.people.profile']
  assert.ok(profile.some((answer) => answer.kind === 'person' && /reviewer/i.test(answerText(answer))), 'a case reviewer card')
  const curriculum = UNIT_ANSWERS['highered.programs.curriculum-map']
  assert.ok(curriculum.some((answer) => answer.kind === 'sequence'), 'curriculum is a sequence')
})

test('where-is asks answer with a place and directions', () => {
  const next = answerWhere('Where is my next class?')
  assert.equal(next.kind, 'places')
  assert.match(answerText(next), /BIO-?220/)
  const code = answerWhere('Where is class BS101?')
  assert.match(answerText(code), /Langley Lab/)
  const schenley = answerWhere('Where is Schenley Hall?')
  assert.equal(schenley.kind, 'places')
  assert.ok(schenley.steps.length)
  assert.equal(answerWhere('What is my GPA?'), null)
})

test('a friend is placed only when they confirmed sharing', () => {
  const shared = answerWhere('Which building is my friend Ava Chen right now?')
  assert.match(answerText(shared), /Ava Chen/)
  assert.match(answerText(shared), /schedule/i)
  for (const name of ['Marcus Lee', 'Jonah Brooks', 'David Ross', 'Nobody Known']) {
    const answer = answerWhere(`Which building is my friend ${name} right now?`)
    assert.notEqual(answer.kind, 'places', `${name} must not be placed`)
    assert.doesNotMatch(answerText(answer), /Langley|Hillman|Posvar|Sennott|Student Union/, `${name} leaks a location`)
  }
})

test('every question the demo captured has a Work Floor answer or a recorded gap', () => {
  const questions = demoQuestions()
  assert.ok(questions.length >= 70)
  const ids = new Set(GW_MCP_WORK_UNIT_REGISTRY.map((unit) => unit.id))
  for (const question of questions) {
    const target = capturedTarget(question)
    assert.ok(target, `"${question}" has no Work Floor answer or recorded gap`)
    if (target.read) { assert.ok(UNIT_ANSWERS[target.read]?.[target.index], question) }
    else if (target.change) assert.ok(ids.has(target.change), question)
    else if (target.where) assert.ok(answerWhere(question), question)
    else assert.ok(target.gap?.length > 10, `${question} needs a gap reason`)
    if (target.skeleton) assert.ok(SKELETONS.some((skeleton) => skeleton.id === target.skeleton), `${question} names a skeleton that does not exist`)
  }
  assert.equal(capturedTarget('When is add/drop?').skeleton, 'add-drop')
  assert.equal(capturedTarget('Can I drop class?').skeleton, 'add-drop')
  assert.deepEqual(Object.keys(CAPTURED).filter((question) => !questions.includes(question)), [], 'the map lists a question the demo no longer has')
})

test('answers draw safely and the map names its directions', () => {
  const hostile = { kind: 'lines', title: '<img src=x onerror=alert(1)>', lines: ['<script>1</script>'] }
  assert.doesNotMatch(toHtml(renderAnswerView(hostile)), /<img|<script/)
  const map = toHtml(renderAnswerView(answerWhere('Where is Schenley Hall?')))
  assert.match(map, /<svg[^>]*role="img"[^>]*aria-label="[^"]*Schenley Hall/)
  assert.match(map, /<ol/)
  assert.equal(renderAnswerView(null), '')
})

test('asking by a captured question picks the answer mapped to it', () => {
  const unit = GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.id === 'highered.records.transcript')
  assert.equal(answerFor(unit, 'What is my GPA?'), UNIT_ANSWERS[unit.id][0])
})
