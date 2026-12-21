import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/ui-kernel'
import { PHOTO_LIMITS, cameraReason, fileProblem, fitSize, startCamera, stopCamera, cameraOn, attachCamera } from './id-photo.js'
import { ID_PHOTO_MESSAGES } from './id-photo-copy.js'
import { renderIdPhoto } from './id-photo-view.js'
import { photoActions, PHOTO_PATH } from './id-photo-actions.js'

// Step 8.27.58: the camera is asked for only when chosen, a refused camera falls back to a file, nothing is sent before Send, the stream stops.
const state = (language = 'en-US') => ({ preferences: { language, locale: language } })

test('a file must be a JPEG or PNG of at most 5 MB', () => {
  assert.equal(fileProblem({ type: 'image/jpeg', size: 1000 }), null)
  assert.equal(fileProblem({ type: 'image/png', size: PHOTO_LIMITS.maxBytes }), null)
  assert.equal(fileProblem({ type: 'image/gif', size: 1000 }), 'photo.error.type')
  assert.equal(fileProblem({ type: 'image/jpeg', size: PHOTO_LIMITS.maxBytes + 1 }), 'photo.error.size')
  assert.equal(fileProblem({ type: 'image/jpeg', size: 0 }), 'photo.error.size')
  assert.equal(fileProblem(null), 'photo.error.type')
})

test('a still is resized to at most 1280 pixels on the long side and never enlarged', () => {
  assert.deepEqual(fitSize(4000, 3000), { width: 1280, height: 960 })
  assert.deepEqual(fitSize(3000, 4000), { width: 960, height: 1280 })
  assert.deepEqual(fitSize(640, 480), { width: 640, height: 480 })
  assert.equal(fitSize(0, 10), null)
})

test('each way the camera can fail has its own plain reason', () => {
  assert.equal(cameraReason({ name: 'NotAllowedError' }), 'photo.reason.denied')
  assert.equal(cameraReason({ name: 'NotFoundError' }), 'photo.reason.none')
  assert.equal(cameraReason({ name: 'NotReadableError' }), 'photo.reason.busy')
  assert.equal(cameraReason(new Error('x')), 'photo.reason.unavailable')
})

test('opening the camera asks for video only, and a refusal or a missing camera is reported, not thrown', async () => {
  let asked = null, stopped = 0
  const track = { stop: () => { stopped += 1 } }
  const ok = await startCamera({ mediaDevices: { getUserMedia: async (constraints) => { asked = constraints; return { getTracks: () => [track] } } } })
  assert.deepEqual(ok, { ok: true }); assert.equal(asked.audio, false); assert.ok(asked.video); assert.equal(cameraOn(), true)
  stopCamera()
  assert.equal(stopped, 1); assert.equal(cameraOn(), false)
  assert.deepEqual(await startCamera({ mediaDevices: { getUserMedia: async () => { throw Object.assign(new Error('no'), { name: 'NotAllowedError' }) } } }), { ok: false, reason: 'photo.reason.denied' })
  assert.deepEqual(await startCamera({}), { ok: false, reason: 'photo.reason.unavailable' })
  assert.equal(cameraOn(), false)
})

test('each stage draws its own controls, and the refused stage offers the file first with the reason in words', () => {
  const start = toHtml(renderIdPhoto(state(), { stage: 'start' }))
  assert.match(start, /data-id-photo="start"/); assert.match(start, /Take photo/); assert.match(start, /Choose a file instead/); assert.match(start, /id-photo-file/)
  const refused = toHtml(renderIdPhoto(state(), { stage: 'refused', reason: 'photo.reason.denied' }))
  assert.match(refused, /The camera is blocked/); assert.ok(refused.indexOf('Choose a file instead') < refused.indexOf('Take photo'))
  assert.match(toHtml(renderIdPhoto(state(), { stage: 'sent' })), /Remove photo/)
  assert.match(toHtml(renderIdPhoto(state(), { stage: 'start', error: 'photo.error.size' })), /larger than 5 MB/)
  assert.match(toHtml(renderIdPhoto(state(), { stage: 'preview' })), /data-id-photo="start"/, 'a preview with no held photo goes back to the start')
  assert.match(toHtml(renderIdPhoto(state(), { stage: 'live' })), /data-id-photo="start"/, 'a live view with no camera goes back to the start')
})

test('the photo messages have the same keys in both languages and render in Spanish', () => {
  assert.deepEqual(Object.keys(ID_PHOTO_MESSAGES['es-US']).sort(), Object.keys(ID_PHOTO_MESSAGES['en-US']).sort())
  assert.match(toHtml(renderIdPhoto(state('es-US'), { stage: 'start' })), /Tomar foto/)
})

const fakeStore = (responses = []) => {
  const calls = []; let view = {}
  return { calls, getState: () => ({ viewState: view }), setViewState: (next) => { view = { ...view, ...next }; return { ok: true } }, change: async (path, body, method) => { calls.push({ path, body, method }); return responses.shift() ?? { status: 500, body: {} } } }
}

test('a refused camera moves to the refused stage and sends nothing; cancelling returns to the start', async () => {
  globalThis.navigator ??= undefined
  const store = fakeStore()
  const saved = globalThis.navigator
  Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices: { getUserMedia: async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }) } } }, configurable: true })
  try {
    assert.equal((await photoActions.take(store)).ok, false)
    assert.equal(store.getState().viewState.acceptanceUi.photo.stage, 'refused')
    assert.equal(store.getState().viewState.acceptanceUi.photo.reason, 'photo.reason.denied')
    photoActions.cancel(store)
    assert.equal(store.getState().viewState.acceptanceUi.photo.stage, 'start')
    assert.equal(store.calls.length, 0)
  } finally { Object.defineProperty(globalThis, 'navigator', { value: saved, configurable: true }) }
})

test('Send with no held photo sends nothing, and a remove is refused once the office accepted', async () => {
  const store = fakeStore()
  assert.equal((await photoActions.send(store)).ok, false)
  assert.equal(store.calls.length, 0)
  assert.equal(PHOTO_PATH, '/v1/platform/id-photo')
  assert.equal((await photoActions.remove(fakeStore([{ status: 200, body: { held: false, removed: true } }]))).ok, true)
  const locked = fakeStore([{ status: 409, body: { error: { code: 'ID_PHOTO_LOCKED' } } }])
  assert.equal((await photoActions.remove(locked)).ok, false)
  assert.equal(locked.getState().viewState.acceptanceUi.photo.error, 'photo.error.locked')
})


test('a camera stays attached after a record refresh replaces its video, and stops on navigation', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'document')
  let stopped = 0, played = 0
  const live = { getTracks: () => [{ stop: () => { stopped++ } }] }
  const video = () => ({ srcObject: null, play: () => { played++; return Promise.resolve() } })
  let element = video()
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: () => element } })
  t.after(() => { stopCamera(); if (prior) Object.defineProperty(globalThis, 'document', prior); else delete globalThis.document })
  assert.equal((await startCamera({ mediaDevices: { getUserMedia: async () => live } })).ok, true)
  assert.equal(attachCamera(), true)
  assert.equal(element.srcObject, live)
  element = video()
  t.mock.timers.tick(500)
  assert.equal(element.srcObject, live, 'a fresh video receives the already authorized stream')
  assert.equal(played, 2)
  assert.equal(stopped, 0, 'a refresh does not stop or reopen the camera')
  element = null
  t.mock.timers.tick(500)
  assert.equal(stopped, 1)
  assert.equal(cameraOn(), false)
})
