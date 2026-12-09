import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { renderReadNotice, EMPTY_ANSWERS } from './reads.js'
import { shellMessage as message } from './shell-copy.js'
const shellMessage = (state, key) => toHtml(message(state, key))

// Step 8.1.29: the platform's English empty answers are shown in the person's language; any other message passes through.
const notice = (unitId, message, language, unit = { label: 'your submission' }) => toHtml(renderReadNotice(unit, { status: 'no-result', message }, unitId, { language, locale: language }))

test('each known empty answer is translated into Spanish and keeps English in English', () => {
  for (const [id, { key, source }] of Object.entries(EMPTY_ANSWERS)) {
    const es = notice(id, source, 'es-US'), en = notice(id, source, 'en-US')
    assert.ok(es.includes(shellMessage({ language: 'es-US', locale: 'es-US' }, key)), id)
    assert.ok(!es.includes(source), `${id} still shows English in Spanish`)
    assert.ok(en.includes(source), id)
    assert.notEqual(shellMessage({ language: 'es-US', locale: 'es-US' }, key), source)
  }
})
test('a message that is not the known sentence, or an unknown unit, is shown as the platform sent it', () => {
  assert.ok(notice('highered.programs.program-details', 'Name a program to see what counts toward it.', 'es-US').includes('Name a program to see what counts toward it.'))
  assert.ok(notice('highered.other.unit', 'No application has been submitted.', 'es-US').includes('No application has been submitted.'))
})
test('the work unit on a submission is enough, and a unit that supplies its own wording keeps it', () => {
  assert.ok(!notice('', 'No enrollment offer is on file.', 'es-US', { label: 'x', workUnitId: 'highered.enrollment.offer' }).includes('No enrollment offer'))
  assert.ok(notice('highered.enrollment.offer', 'No enrollment offer is on file.', 'es-US', { label: 'x', noResult: 'Custom' }).includes('Custom'))
})
