import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'
import { createIdPhotoStore, sniffImage } from './id-photo-store.js'
import { BODY_LIMITS } from './server.js'

// Step 8.27.58: a student's ID card photo is kept by the platform, returned as a reference, readable only by them, never audited by content.
const PATH = '/v1/platform/id-photo'
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)])
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(50, 1)])
const body = (bytes, contentType = 'image/jpeg') => ({ contentType, data: bytes.toString('base64') })
const put = (h, who, payload) => h.call(who, 'PUT', PATH, { body: payload })

test('a student stores a photo and gets a reference, never the image or a URL', async () => {
  const h = createHarness()
  assert.deepEqual((await h.call('student-1', 'GET', PATH)).body, { held: false })
  const saved = await put(h, 'student-1', body(jpeg))
  assert.equal(saved.status, 201)
  assert.match(saved.body.photoRef, /^photos\/[a-f0-9]{24}\.jpg$/)
  assert.equal(JSON.stringify(saved.body).includes(jpeg.toString('base64')), false)
  const read = await h.call('student-1', 'GET', PATH)
  assert.equal(read.body.photoRef, saved.body.photoRef)
  assert.equal(read.body.data, jpeg.toString('base64'))
  assert.equal(h.api.audit.query({ type: 'id_photo.stored' }).length, 1)
  assert.doesNotMatch(JSON.stringify(h.api.audit.query({ type: 'id_photo.stored' })), new RegExp(jpeg.toString('base64').slice(0, 30)))
})

test('only the student reads their own photo; nobody else sees it', async () => {
  const h = createHarness()
  await put(h, 'student-1', body(jpeg))
  assert.deepEqual((await h.call('student-2', 'GET', PATH)).body, { held: false })
  const named = await put(h, 'student-2', { ...body(png, 'image/png'), personId: 'student-1' })
  assert.equal(named.status, 400)
})

test('a file that is not a JPEG or PNG, is too large or is not what it says is refused', async () => {
  const h = createHarness()
  assert.equal((await put(h, 'student-1', body(Buffer.from('hello world, not an image'), 'image/jpeg'))).status, 415)
  assert.equal((await put(h, 'student-1', body(jpeg, 'image/gif'))).status, 415)
  assert.equal((await put(h, 'student-1', body(jpeg, 'image/png'))).status, 415, 'the bytes decide, not the label')
  assert.equal((await put(h, 'student-1', { contentType: 'image/jpeg', data: 'not base64!!' })).status, 400)
  const big = Buffer.concat([jpeg, Buffer.alloc(5 * 1024 * 1024, 1)])
  assert.equal((await put(h, 'student-1', body(big))).status, 413)
  assert.deepEqual((await h.call('student-1', 'GET', PATH)).body, { held: false })
})

test('a new photo replaces the old one; removing it deletes it and the audit keeps only that it happened', async () => {
  const h = createHarness()
  const first = await put(h, 'student-1', body(jpeg))
  const second = await put(h, 'student-1', body(png, 'image/png'))
  assert.notEqual(first.body.photoRef, second.body.photoRef)
  assert.equal((await h.call('student-1', 'GET', PATH)).body.contentType, 'image/png')
  assert.deepEqual((await h.call('student-1', 'DELETE', PATH, { body: {} })).body, { held: false, removed: true })
  assert.deepEqual((await h.call('student-1', 'GET', PATH)).body, { held: false })
  assert.equal(h.api.audit.query({ type: 'id_photo.removed' }).length, 1)
})

test('once the office accepts, the student can no longer replace or remove the photo', () => {
  const data = new Map()
  const store = createIdPhotoStore({ storage: { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) } })
  store.put('s1', { contentType: 'image/jpeg', data: jpeg.toString('base64') })
  assert.equal(store.lock('s1'), true)
  assert.throws(() => store.remove('s1'), { code: 'ID_PHOTO_LOCKED' })
  assert.throws(() => store.put('s1', { contentType: 'image/png', data: png.toString('base64') }), { code: 'ID_PHOTO_LOCKED' })
})

test('the photo route accepts a larger body than other routes, and the sniffer knows both types', () => {
  assert.ok(BODY_LIMITS[PATH] >= 7 * 1024 * 1024)
  assert.equal(sniffImage(jpeg), 'image/jpeg'); assert.equal(sniffImage(png), 'image/png'); assert.equal(sniffImage(Buffer.from('abc')), null)
})
