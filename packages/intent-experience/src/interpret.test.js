import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_PROGRAMS, interpretUtterance, parseDeadline } from './interpret.js'

const student = { id: 'student-full', roles: ['student'] }
const registrar = { id: 'reg-1', roles: ['registrar'] }

test('deadlines parse from months, seasons, and bare years', () => {
  assert.equal(parseDeadline('graduate by May 2029'), '2029-05-31')
  assert.equal(parseDeadline('finish by february 2028'), '2028-02-29')
  assert.equal(parseDeadline('by spring 2028'), '2028-05-31')
  assert.equal(parseDeadline('done by fall of 2027'), '2027-12-31')
  assert.equal(parseDeadline('by 2029'), '2029-05-31')
  assert.equal(parseDeadline('as soon as possible'), null)
})

test('a program change needs a program and a deadline, and asks for what is missing', () => {
  assert.deepEqual(interpretUtterance({ utterance: 'Switch me to computer science and graduate by May 2029', subject: student }), {
    kind: 'program-change', toProgramId: 'cs-bs', programLabel: 'BS Computer Science', deadline: '2029-05-31',
  })
  const noDeadline = interpretUtterance({ utterance: 'Switch me to biology', subject: student })
  assert.equal(noDeadline.kind, 'clarify')
  assert.deepEqual(noDeadline.missing, ['deadline'])
  const noProgram = interpretUtterance({ utterance: 'I want to change my major by 2029', subject: student })
  assert.deepEqual(noProgram.missing, ['program'])
  assert.match(noProgram.question, new RegExp(DEFAULT_PROGRAMS[0].label))
  assert.equal(interpretUtterance({ utterance: '   ', subject: student }).kind, 'clarify')
})

test('requests, status checks, and staff questions route to different capabilities', () => {
  assert.equal(interpretUtterance({ utterance: 'Where is my request?', subject: student }).kind, 'status')
  assert.equal(interpretUtterance({ utterance: 'What needs my approval?', subject: registrar }).kind, 'inbox')
  assert.equal(interpretUtterance({ utterance: 'Which students are at risk of missing graduation?', subject: registrar }).kind, 'capacity-review')
  assert.equal(interpretUtterance({ utterance: 'What do I need to do next?', subject: student }).kind, 'answer')
})

test('a student cannot start a capacity review and staff do not change a program for themselves', () => {
  assert.equal(interpretUtterance({ utterance: 'Which students are at risk of missing graduation?', subject: student }).kind, 'answer')
  assert.equal(interpretUtterance({ utterance: 'Switch me to computer science and graduate by May 2029', subject: registrar }).kind, 'answer')
})
