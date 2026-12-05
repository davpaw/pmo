import test from 'node:test'
import assert from 'node:assert/strict'
import { crc32, deflateSync } from 'node:zlib'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { validateScreenshot } from './screenshot-validation.js'
import { screenshotArea } from './screenshot.js'
import { createJiraClient, resolveJiraConfig } from './jira.js'
import { createFeedbackHandler } from './handler.js'

const chunk = (type, data) => {
  const payload = Buffer.concat([Buffer.from(type), data]), size = Buffer.alloc(4), crc = Buffer.alloc(4)
  size.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(payload))
  return Buffer.concat([size, payload, crc])
}
const header = Buffer.alloc(13); header.writeUInt32BE(8); header.writeUInt32BE(8, 4); header[8] = 8; header[9] = 6
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('tEXt', Buffer.from('private metadata')), chunk('IDAT', deflateSync(Buffer.alloc(8 * 33))), chunk('IEND', Buffer.alloc(0))])
const screenshot = { mimeType: 'image/png', data: png.toString('base64'), width: 8, height: 8 }
const config = resolveJiraConfig({ JIRA_BASE_URL: 'https://example.atlassian.net', JIRA_EMAIL: 'bot@example.edu', JIRA_API_TOKEN: 'test' })

test('PNG validation bounds pixels, strips metadata and rejects corrupt or disguised files', () => {
  const valid = validateScreenshot(screenshot)
  assert.equal(valid.ok, true)
  assert.equal(valid.bytes.includes(Buffer.from('private metadata')), false)
  assert.deepEqual(validateScreenshot(undefined), { ok: true })
  for (const bad of [null, {}, { ...screenshot, mimeType: 'image/svg+xml' }, { ...screenshot, width: 20000 }, { ...screenshot, data: 'x'.repeat(1500000) }, { ...screenshot, data: Buffer.from('<svg/>').toString('base64') }, { ...screenshot, data: png.subarray(0, 40).toString('base64') }]) assert.equal(validateScreenshot(bad).ok, false)
  const corrupt = Buffer.from(png); corrupt[40] ^= 1
  assert.equal(validateScreenshot({ ...screenshot, data: corrupt.toString('base64') }).ok, false)
})

test('capture area clips to viewport and rejects empty areas', () => {
  assert.deepEqual(screenshotArea({ x: 90, y: 90, width: 100, height: 100 }, { innerWidth: 100, innerHeight: 100 }), { x: 90, y: 90, width: 10, height: 10 })
  assert.throws(() => screenshotArea({ x: 200, y: 0, width: 10, height: 20 }, { innerWidth: 100, innerHeight: 100 }))
})

test('Jira uses a fixed PNG filename and multipart upload without JSON content type', async () => {
  let captured
  const jira = createJiraClient({ config, fetchImpl: async (url, options) => { captured = { url, options }; return new Response('[]', { status: 200 }) } })
  assert.equal((await jira.addAttachment('../other', png)).code, 'bad_key')
  assert.equal((await jira.addAttachment('HEDFB-1', png)).ok, true)
  assert.equal(captured.url, 'https://example.atlassian.net/rest/api/3/issue/HEDFB-1/attachments')
  assert.equal(captured.options.headers['X-Atlassian-Token'], 'no-check')
  assert.equal(captured.options.headers['Content-Type'], undefined)
  const file = captured.options.body.get('file')
  assert.equal(file.name, 'feedback-area.png')
  assert.equal(file.type, 'image/png')
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), png)
})

test('gateway attaches only validated images to its newly created issue and reports partial failure', async (t) => {
  const uploads = [], issues = []
  let uploadOk = true
  const handler = createFeedbackHandler({ config, authorize: async () => ({ id: 'reviewer' }), jira: {
    createIssue: async issue => { issues.push(issue); return { ok: true, key: 'HEDFB-9' } },
    addAttachment: async (key, bytes) => { uploads.push({ key, bytes }); return { ok: uploadOk } },
  } })
  const server = createServer((req, res) => handler(req, res))
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => server.close())
  const note = { environment: 'demo', category: 'bug', comment: 'Move this button', page: { url: 'http://localhost/demo' }, viewport: { width: 800, height: 600 }, screenshot }
  const post = body => fetch(`http://127.0.0.1:${server.address().port}/api/feedback`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  assert.equal((await post(note)).status, 201)
  assert.equal(uploads[0].key, 'HEDFB-9')
  assert.equal(uploads[0].bytes.includes(Buffer.from('private metadata')), false)
  assert.equal(JSON.stringify(issues).includes(screenshot.data), false)
  uploadOk = false
  assert.equal((await (await post(note)).json()).attachmentError, true)
  assert.equal((await post({ ...note, screenshot: { ...screenshot, data: 'bad' } })).status, 400)
  assert.equal(issues.length, 2)
})
