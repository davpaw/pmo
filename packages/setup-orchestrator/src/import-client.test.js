import test from 'node:test'
import assert from 'node:assert/strict'
import { ImportClientError, chunkRows, createImportClient, parseCsv, stageFile } from './import-client.js'
import { describeSummary, renderImportView } from './import-view.js'
import { toHtml } from '@highered/shared-ui'

test('a CSV file is read with quoted commas, doubled quotes, line breaks inside quotes, and a byte order mark', () => {
  const parsed = parseCsv('\uFEFFTerm Code,Name\r\nF26,"Fall, 2026"\r\nS27,"He said ""hi""\nthere"\r\n\r\n')
  assert.equal(parsed.ok, true)
  assert.deepEqual(parsed.headers, ['Term Code', 'Name'])
  assert.deepEqual(parsed.rows, [{ 'Term Code': 'F26', Name: 'Fall, 2026' }, { 'Term Code': 'S27', Name: 'He said "hi"\nthere' }])
})

test('a file with an unclosed quote, no rows, or repeated headings is refused', () => {
  assert.equal(parseCsv('a,b\n"x,y').ok, false)
  assert.equal(parseCsv('').ok, false)
  assert.equal(parseCsv('a,A\n1,2').ok, false)
  assert.deepEqual(parseCsv('a,b\n1').rows, [{ a: '1', b: '' }])
})

test('batches stay under the row and byte limits and keep every row in order', () => {
  const rows = Array.from({ length: 1000 }, (_, index) => ({ id: String(index), note: 'x'.repeat(100) }))
  const batches = chunkRows(rows, { maxRows: 5000, maxBytes: 10_000 })
  assert.ok(batches.length > 5)
  for (const batch of batches) assert.ok(JSON.stringify(batch).length <= 10_000)
  assert.deepEqual(batches.flat(), rows)
  assert.equal(chunkRows(rows, { maxRows: 300, maxBytes: 1e9 }).length, 4)
  assert.deepEqual(chunkRows([]), [])
  assert.equal(chunkRows([{ big: 'x'.repeat(500) }], { maxBytes: 100 }).length, 1)
})

const fakeFetch = (replies, seen = []) => async (url, options) => {
  seen.push({ url, options })
  const reply = replies.shift()
  return { ok: reply.status < 400, status: reply.status, json: async () => reply.body }
}

test('the client sends the token as a bearer header, to the platform origin only, without cookies', async () => {
  const seen = []
  const client = createImportClient({ baseUrl: 'https://platform.college.edu/some/path', getToken: () => 'tok', fetchImpl: fakeFetch([{ status: 200, body: { entities: [{ entity: 'terms' }] } }], seen) })
  assert.deepEqual(await client.entities(), [{ entity: 'terms' }])
  assert.equal(seen[0].url, 'https://platform.college.edu/v1/platform/imports/entities')
  assert.equal(seen[0].options.headers.authorization, 'Bearer tok')
  assert.equal(seen[0].options.credentials, 'omit')
})

test('a bad address, no token, an unreachable platform and a refusal each give a plain error', async () => {
  assert.throws(() => createImportClient({ baseUrl: 'javascript:alert(1)' }), ImportClientError)
  assert.throws(() => createImportClient({ baseUrl: 'not a url' }), ImportClientError)
  await assert.rejects(createImportClient({ baseUrl: 'https://p.example', getToken: () => '', fetchImpl: fakeFetch([]) }).list(), { code: 'AUTHENTICATION_REQUIRED' })
  await assert.rejects(createImportClient({ baseUrl: 'https://p.example', getToken: () => 't', fetchImpl: async () => { throw new TypeError('network') } }).list(), { code: 'UNREACHABLE' })
  const refused = fakeFetch([{ status: 403, body: { error: { code: 'SEPARATION_OF_DUTIES', message: 'A different person must publish it.' } } }])
  await assert.rejects(createImportClient({ baseUrl: 'https://p.example', getToken: () => 't', fetchImpl: refused }).publish('abc', { rationale: 'ok' }), { status: 403, code: 'SEPARATION_OF_DUTIES' })
})

test('a large file is staged in several parts and stops at the first refusal', async () => {
  const rows = Array.from({ length: 7 }, (_, index) => ({ id: String(index) }))
  const sent = []
  const client = { stage: async (request) => { sent.push(request); if (sent.length === 3) throw new Error('refused'); return { id: String(sent.length) } } }
  await assert.rejects(stageFile(client, { entity: 'terms', headers: ['id'], rows: rows.concat(rows, rows, rows).map((row) => ({ ...row, pad: 'x'.repeat(30_000) })), source: 'terms.csv' }), /refused/)
  assert.equal(sent.length, 3)
  assert.match(sent[0].source, /terms\.csv \(part 1 of \d+\)/)
  const small = await stageFile({ stage: async (request) => request }, { entity: 'terms', headers: ['id'], rows, source: 'terms.csv' })
  assert.equal(small.length, 1)
  assert.equal(small[0].source, 'terms.csv')
})

test('the screen shows counts and reasons, never values, and escapes what it shows', () => {
  assert.equal(describeSummary({ total: 3, accepted: 1, rejected: 2, byError: { bad_date: 1, duplicate_key: 1 } }), '3 rows: 1 accepted, 2 rejected (1 not a valid date, 1 the same record appears twice)')
  const page = toHtml(renderImportView({
    connected: true, baseUrl: 'https://p.example', notice: '<b>done</b>',
    entities: [{ entity: 'terms', title: 'Academic terms', wave: 1 }],
    results: [{ entity: 'terms', summary: { total: 2, accepted: 1, rejected: 1, byError: { bad_date: 1 } }, rejected: [{ row: 2, errors: [{ column: 'start_date', code: 'bad_date' }] }] }],
    imports: [{ id: 'i-1', entity: 'terms', status: 'staged', stagedBy: 'admin<1>', source: 'terms.csv', summary: { total: 2, accepted: 1, rejected: 1, byError: {} } }],
    reconciliation: [{ entity: 'terms', received: 2, rejected: 1, staged: 1, publishedRows: 0 }],
  }))
  assert.match(page, /Row 2: start_date not a valid date/)
  assert.match(page, /acknowledgeRejected/)
  assert.doesNotMatch(page, /<b>done<\/b>|admin<1>/)
  assert.match(page, /Academic terms/)
})

test('the token field is a password field and is never given a value', () => {
  const page = toHtml(renderImportView({ baseUrl: 'https://p.example' }))
  assert.match(page, /name="token" type="password"/)
  assert.doesNotMatch(page, /name="token"[^>]*value=/)
})
