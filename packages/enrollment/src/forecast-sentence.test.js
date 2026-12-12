import test from 'node:test'
import assert from 'node:assert/strict'
import { createForecastSentenceReader, SENTENCE_INSTRUCTIONS } from './forecast-sentence.js'
import { createEnrollmentReadHandlers } from './index.js'

const CURRENT = { aidPct: '38', outreach: '1', sections: '0' }
const reader = (reply, seen = [], audits = []) => createForecastSentenceReader({
  complete: async (input) => { seen.push(input); if (reply instanceof Error) throw reply; return reply },
  audit: (entry) => audits.push(entry),
})
const ask = (r, sentence = 'raise aid to 44 and open one more section', extra = {}) => r.run({ actor: { id: 'exec-1' }, query: { sentence, ...CURRENT, ...extra } })

test('a recorded model answer becomes a suggestion with the current settings, the changes and the limits', async () => {
  const seen = [], audits = []
  const out = await ask(reader({ aidPct: 44, sections: 1 }, seen, audits))
  assert.deepEqual(out.settings, { aidPct: 44, outreach: 1, sections: 1 })
  assert.deepEqual(out.changes, ['aidPct', 'sections'])
  assert.equal(out.basis, 'model-suggestion'); assert.deepEqual(out.clamped, [])
  assert.deepEqual(audits.map((a) => [a.outcome, a.controls]), [['suggested', ['aidPct', 'sections']]])
})

test('only the sentence and the three numbers reach the model; no record, name or count from the college', async () => {
  const seen = []
  await ask(reader({ aidPct: 40 }, seen), 'aid 40 please')
  assert.deepEqual(Object.keys(seen[0]).sort(), ['current', 'instructions', 'sentence'])
  assert.deepEqual(seen[0].current, { aidPct: 38, outreach: 1, sections: 0 })
  assert.equal(seen[0].instructions, SENTENCE_INSTRUCTIONS)
})

test('an out-of-range answer is brought to the limits on the server and flagged', async () => {
  const out = await ask(reader({ aidPct: 90, sections: 99 }))
  assert.deepEqual(out.settings, { aidPct: 50, outreach: 1, sections: 6 }); assert.deepEqual(out.clamped, ['aidPct', 'sections'])
})

test('an answer that is not the three numbers is refused as unreadable, and the sentence is not audited', async () => {
  const audits = []
  for (const reply of [null, 'text', [1], { aidPct: '44' }, { aidPct: 44, name: 'Ada' }, { aidPct: NaN }]) {
    const out = await ask(reader(reply, [], audits), 'secret sentence')
    assert.equal(out.found, false); assert.equal(out.code, 'MODEL_UNREADABLE', JSON.stringify(reply))
  }
  assert.ok(!JSON.stringify(audits).includes('secret sentence'))
})

test('an empty answer, an offline model, a refused call, a bad sentence and no actor each end in their own words', async () => {
  assert.equal((await ask(reader({}))).code, 'NO_CONTROL')
  assert.equal((await ask(reader(Object.assign(new Error('x'), { code: 'ASSISTANT_OFFLINE' })))).code, 'ASSISTANT_OFFLINE')
  assert.equal((await ask(reader(new Error('boom')))).code, 'MODEL_REFUSED')
  assert.equal((await ask(reader({ aidPct: 40 }), '   ')).code, 'SENTENCE_INVALID')
  assert.equal((await ask(reader({ aidPct: 40 }), 'x'.repeat(281))).code, 'SENTENCE_INVALID')
  assert.equal((await createForecastSentenceReader({}).run({ actor: { id: 'e' }, query: { sentence: 'aid 40' } })).code, 'ASSISTANT_OFFLINE')
  assert.equal((await reader({ aidPct: 40 }).run({ query: { sentence: 'aid 40' } })).code, 'ACTOR_REQUIRED')
})

test('only the executive reads it, and the standard enrollment read handlers do not carry it', () => {
  assert.deepEqual(reader({}).roles, ['executive'])
  assert.equal(createEnrollmentReadHandlers()['highered.enrollment.forecast-sentence'], undefined)
})
