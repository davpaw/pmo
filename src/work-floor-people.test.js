import assert from 'node:assert/strict'
import test from 'node:test'
import { toHtml } from '@highered/shared-ui'
import { GW_MCP_WORK_UNIT_REGISTRY } from './contracts/gw-mcp-work-units.js'
import { PEOPLE, canSeePerson, peopleText, personById, renderPersonCard } from './work-floor-people.js'
import { SKELETONS, stepAnswer, stepAsk } from './work-floor-skeletons.js'
import { answerText } from './work-floor-answers.js'
import { renderAnswerView } from './work-floor-answers-view.js'
import { FLOOR_TEXT } from './work-floor-model.js'

const FILLER = new Set(['what', 'which', 'with', 'from', 'that', 'this', 'have', 'does', 'show', 'when', 'your', 'about', 'there', 'their', 'need', 'give', 'make', 'much', 'many', 'into', 'been', 'asks', 'reads', 'then', 'them', 'each', 'only', 'says', 'sees', 'finds', 'opens', 'checks', 'draws', 'lists', 'looks', 'keeps', 'turns', 'writes', 'explains', 'proposes', 'sends', 'compares', 'moves', 'records', 'reviews', 'assembles', 'person', 'staff', 'student'])
const stems = (text) => [...new Set((String(text).toLowerCase().match(/[a-z0-9]{4,}/g) || []).filter((term) => !FILLER.has(term)).map((term) => term.slice(0, 4)))]
const unitOf = (id) => GW_MCP_WORK_UNIT_REGISTRY.find((unit) => unit.id === id)

test('every read step of every skeleton answers the question it shows, with its own result', () => {
  let checked = 0
  for (const skeleton of SKELETONS) skeleton.workflow.forEach((step, index) => {
    if (!step.unitId || unitOf(step.unitId).effect !== 'read') return
    checked += 1
    const answer = stepAnswer(step)
    assert.deepEqual(answer.lines, step.result, `${skeleton.id} #${index} must answer with its own result`)
    const wanted = stems(`${stepAsk(step)} ${step.text}`), got = answerText(answer).toLowerCase()
    assert.ok(wanted.some((stem) => got.includes(stem)), `${skeleton.id} #${index} "${stepAsk(step)}" is not answered by "${got.slice(0, 90)}"`)
  })
  assert.ok(checked > 20)
})

test('the Org chart step answers the chair and who the chair reports to, and links the chair', () => {
  const step = SKELETONS.find((item) => item.id === 'org-chart').workflow[0]
  assert.equal(stepAsk(step), 'Who does the Biology department chair report to?')
  assert.match(answerText(stepAnswer(step)), /Whitfield.*Chair of Biology.*reports to.*Alvarez/)
  const view = toHtml(renderAnswerView(stepAnswer(step), 'registrar'))
  assert.match(view, /<a href="#floor"[^>]*data-person="whitfield"/)
  assert.doesNotMatch(view, /floor-map/)
})

test('people are unique and a name is linked only when the viewer may see that person', () => {
  assert.equal(new Set(PEOPLE.map((person) => person.name)).size, PEOPLE.length)
  assert.equal(new Set(PEOPLE.map((person) => person.id)).size, PEOPLE.length)
  for (const person of PEOPLE) if (person.reportsTo) assert.ok(personById(person.reportsTo), `${person.id} reports to someone who is not on the list`)
  const brooks = PEOPLE.find((person) => person.audience === 'staff')
  assert.equal(canSeePerson(brooks, 'student'), false)
  assert.equal(canSeePerson(brooks, 'registrar'), true)
  assert.match(toHtml(peopleText(`Reports to ${brooks.name}`, 'registrar')), /data-person/)
  assert.doesNotMatch(toHtml(peopleText(`Reports to ${brooks.name}`, 'student')), /data-person/)
  assert.equal(toHtml(peopleText('No one here', 'registrar')), 'No one here')
})

test('the About card shows role, unit and contact to everyone and the internal fields to staff only, and escapes', () => {
  const student = toHtml(renderPersonCard('whitfield', 'student'))
  assert.match(student, /Chair of Biology/); assert.match(student, /biology-chair@example\.edu/)
  assert.doesNotMatch(student, /Reports to/); assert.doesNotMatch(student, /Two role requests/)
  const staff = toHtml(renderPersonCard('whitfield', 'registrar'))
  assert.match(staff, /Reports to/); assert.match(staff, /data-person="alvarez"/); assert.match(staff, /Two role requests/)
  assert.match(toHtml(renderPersonCard('brooks', 'student')), new RegExp(FLOOR_TEXT.aboutHidden))
  assert.doesNotMatch(toHtml(renderPersonCard('brooks', 'student')), /Student Affairs/)
  assert.match(toHtml(renderPersonCard('nobody', 'registrar')), new RegExp(FLOOR_TEXT.aboutHidden))
  assert.doesNotMatch(toHtml(peopleText('<script>1</script> Dr. Henry Alvarez', 'registrar')), /<script>/)
})
