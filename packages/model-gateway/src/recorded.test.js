import test from 'node:test'
import assert from 'node:assert/strict'
import { RECORDING_VERSION, createRecordedGateway, recordingProblems, requestKey } from './recorded.js'

const REQUEST = { system: 'Reply with one JSON object.', user: '{"request":"plan fall"}', task: 'agent' }
const recordings = (extra = {}) => ({
  version: RECORDING_VERSION,
  entries: { [requestKey(REQUEST)]: { source: 'authored-fixture', text: '{"action":"decline","reason":"x"}' }, ...extra },
})

test('the same task, system prompt and user text always find the same recording, and any change finds none', () => {
  assert.equal(requestKey(REQUEST), requestKey({ ...REQUEST }))
  for (const changed of [{ ...REQUEST, user: '{"request":"plan fall!"}' }, { ...REQUEST, system: 'Other.' }, { ...REQUEST, task: 'other' }]) {
    assert.notEqual(requestKey(changed), requestKey(REQUEST))
  }
  assert.match(requestKey(REQUEST), /^[0-9a-f]{64}$/)
})

test('replay answers from the recording and says what kind of recording it is', async () => {
  const gateway = createRecordedGateway({ recordings: recordings() })
  const done = await gateway.complete(REQUEST)
  assert.equal(done.ok, true)
  assert.equal(done.data.text, '{"action":"decline","reason":"x"}')
  assert.equal(done.route.kind, 'recorded')
  assert.equal(done.route.source, 'authored-fixture')
  assert.match(done.route.label, /written for this demo, not from a live model/)
  const live = createRecordedGateway({ recordings: recordings({ [requestKey({ user: 'b' })]: { source: 'live-recording', text: 'hello' } }) })
  assert.match((await live.complete({ user: 'b' })).route.label, /live model, replayed/)
})

test('a request with no recording fails closed and invents nothing', async () => {
  const gateway = createRecordedGateway({ recordings: recordings() })
  const done = await gateway.complete({ ...REQUEST, user: 'something never recorded' })
  assert.equal(done.ok, false)
  assert.equal(done.code, 'RECORDING_MISSING')
  assert.equal(done.data, undefined)
})

test('live passes through and labels the answer; record also keeps each answer as a live recording', async () => {
  const calls = []
  const real = { complete: async (request) => { calls.push(request); return { ok: true, data: { text: 'from the model' }, route: { connection: 'airouter', kind: 'airouter' } } } }
  const live = createRecordedGateway({ gateway: real, mode: 'live' })
  const done = await live.complete(REQUEST)
  assert.equal(done.data.text, 'from the model')
  assert.equal(done.route.label, 'Live model')
  assert.equal(done.route.connection, 'airouter')

  const kept = []
  const record = createRecordedGateway({ gateway: real, mode: 'record', onRecord: (key, entry) => kept.push([key, entry]), now: () => '2026-12-06T00:00:00.000Z' })
  await record.complete(REQUEST)
  assert.equal(kept.length, 1)
  assert.equal(kept[0][0], requestKey(REQUEST))
  assert.deepEqual(kept[0][1], { source: 'live-recording', recordedAt: '2026-12-06T00:00:00.000Z', route: { connection: 'airouter', kind: 'airouter' }, text: 'from the model' })
  assert.equal(calls.length, 2)
})

test('a failed live answer is not recorded, and modes that need a gateway refuse to start without one', async () => {
  const kept = []
  const failing = { complete: async () => ({ ok: false, code: 'AI_UNAVAILABLE', message: 'down' }) }
  const record = createRecordedGateway({ gateway: failing, mode: 'record', onRecord: (key) => kept.push(key) })
  assert.equal((await record.complete(REQUEST)).ok, false)
  assert.deepEqual(kept, [])
  assert.throws(() => createRecordedGateway({ mode: 'live' }), /needs a gateway/)
  assert.throws(() => createRecordedGateway({ mode: 'nope' }), /unknown mode/)
})

test('a malformed recordings file is refused, not half used', () => {
  assert.deepEqual(recordingProblems(recordings()), [])
  assert.match(recordingProblems(null).join(), /missing/)
  assert.match(recordingProblems({ version: 2, entries: {} }).join(), /version 1/)
  assert.match(recordingProblems({ version: 1, entries: { abc: { source: 'authored-fixture', text: 'x' } } }).join(), /not a request hash/)
  assert.match(recordingProblems(recordings({ [requestKey({ user: 'z' })]: { source: 'guess', text: 'x' } })).join(), /source must be one of/)
  assert.match(recordingProblems(recordings({ [requestKey({ user: 'y' })]: { source: 'authored-fixture', text: '' } })).join(), /recorded text is empty/)
  assert.throws(() => createRecordedGateway({ recordings: { version: 1, entries: { abc: {} } } }), /not usable/)
})

test('status reports the mode and how many recordings of each kind there are', () => {
  const gateway = createRecordedGateway({ recordings: recordings({ [requestKey({ user: 'q' })]: { source: 'live-recording', text: 'x' } }) })
  assert.deepEqual(gateway.status(), { mode: 'replay', recordings: 2, bySource: { 'live-recording': 1, 'authored-fixture': 1 } })
})

test('a label the real gateway supplies is kept, so an authoring stand-in is never called a live model', async () => {
  const author = { complete: async () => ({ ok: true, data: { text: 'x' }, route: { connection: 'author', kind: 'author', label: 'Authoring demo fixtures; not a live model' } }) }
  const gateway = createRecordedGateway({ gateway: author, mode: 'record', onRecord: () => {} })
  assert.equal((await gateway.complete(REQUEST)).route.label, 'Authoring demo fixtures; not a live model')
})
