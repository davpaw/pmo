import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { CCAC_CATALOG_SOURCE, createCatalogExtractionProfile } from '@highered/setup-orchestrator'
import { parseCcacCategory, parseCcacDetail } from './extraction/html.js'
import { mapCcacDetail, mapSectionSchedule, parseDelimited, parseMoney, zonedInstant } from './extraction/mapping.js'
import { createAcquirer, robotsAllows, assertRemoteUrl, isPublicAddress, requestPublic } from './extraction/network.js'
import { extractCatalog } from './extraction/run.js'
import { applyCanonicalCatalogImport, createReleaseFromCanonicalImport, stageCanonicalCatalogImport } from './canonical-import.js'
import { mapDownloadOfferings } from './extraction/mapping.js'

const origin = 'https://catalog.example.edu'
const courseUrl = `${origin}/Courses/Academic/Auto.aspx`
const categoryHtml = `<html><a id="dnn_rptCourses_ctl01_hplCourse" href="/Courses/Academic/Auto.aspx">Auto</a><span id="dnn_rptCourses_ctl01_lblPrice">$20.00 (1 section available)</span></html>`
const detailHtml = (extra = '') => `<html><span id="dnn_lblCourseName">Auto Emission Test - ATE 106</span><span id="dnn_lblCourseDesc"><p>Learn &amp; practice.</p></span><table><tr id="dnn_1_trRow"><td><span id="dnn_1_lblSectionName">ATE-006-01</span><input id="dnn_1_hdfSectionID" value="99" /></td><td><a id="dnn_1_hplLocation">South Campus</a></td><td><span id="dnn_1_lblDateRange">1/13/2027</span></td><td><span id="dnn_1_lblDays">W<br></span></td><td><span id="dnn_1_lblTimes">6:30 PM - 8:30 PM<br /></span></td><td class="Price2">$<span>20.00</span></td></tr></table>${extra}</html>`
const profile = (changes = {}) => createCatalogExtractionProfile({ ...structuredClone(CCAC_CATALOG_SOURCE), entryUrl: `${origin}/`, categories: [{ name: 'Academic', url: `${origin}/Courses/Academic.aspx` }], allowedHosts: ['catalog.example.edu'], limits: { ...CCAC_CATALOG_SOURCE.limits, delayMs: 0, retries: 0 }, ...changes }).profile
const response = (body, status = 200, headers = {}) => ({ body: Buffer.from(body), status, headers: { 'content-type': 'text/html', ...headers } })
const tempOut = async () => join(await mkdtemp(join(tmpdir(), 'catalog-extraction-')), 'run')

test('CCAC parses explicit selectors, memberships, entities, pagination and empty markers without mistaking layout failures for empties', () => {
  const parsed = parseCcacCategory(categoryHtml + '<a rel="next" href="?page=2">Next</a>', `${origin}/Courses/Academic.aspx`)
  assert.equal(parsed.courses[0].advertisedSections, 1)
  assert.equal(parsed.next[0], `${origin}/Courses/Academic.aspx?page=2`)
  assert.equal(parseCcacCategory('No courses are available', origin).empty, true)
  assert.throws(() => parseCcacCategory('<h1>Unavailable</h1>', origin), /layout/)
  assert.throws(() => parseCcacDetail('<h1>Error</h1>', origin), /layout/)
  const detail = parseCcacDetail(detailHtml(), courseUrl)
  assert.equal(detail.sections.length, 1)
  assert.equal(detail.description, 'Learn & practice.')
})

test('maps registration codes rather than title references and keeps prices, unknown seats and provenance separate', () => {
  const detail = parseCcacDetail(detailHtml(), courseUrl)
  const mapped = mapCcacDetail(detail, { profile: profile(), evidence: { url: courseUrl, sha256: 'hash' }, categories: ['Academic', 'Technical'] })
  assert.equal(mapped.course.courseCode, 'ATE 006')
  assert.equal(mapped.course.credits, 0)
  assert.equal(mapped.course.acquisition.creditKind, 'derived_profile_assumption')
  assert.equal(mapped.offerings[0].price.amountMinor, 2000)
  assert.equal(mapped.offerings[0].inventory.capacity, null)
  assert.equal(mapped.offerings[0].purchasable, false)
  assert.equal(mapped.offerings[0].occurrences[0].startAt, '2027-01-13T23:30:00.000Z')
  const other = structuredClone(detail); other.sections[0].dates = ['1/20/2027']
  assert.notEqual(mapCcacDetail(other, { profile: profile(), evidence: {}, categories: [] }).offerings[0].id, mapped.offerings[0].id)
  other.sections[0].sectionCode = 'unrecognized'
  assert.equal(mapCcacDetail(other, { profile: profile(), evidence: {}, categories: [] }).findings[0].type, 'course_code_review')
  assert.equal(parseMoney(''), null)
  assert.equal(parseMoney('$1,250.00'), 125000)
  assert.equal(parseMoney('free?'), null)
})

test('multi-meeting recurring schedules use the source timezone and hold ambiguous DST or malformed dates for review', () => {
  const section = { dates: ['3/1/2027 - 3/15/2027', '3/18/2027'], days: ['M', 'R'], times: ['6:30 PM - 8:30 PM', '10:00 AM - 11:00 AM'] }
  const schedule = mapSectionSchedule(section, 'America/New_York')
  assert.equal(schedule.occurrences.length, 4)
  assert.deepEqual(schedule.errors, [])
  assert.equal(schedule.occurrences[0].startAt, '2027-03-01T23:30:00.000Z')
  assert.equal(schedule.occurrences[2].startAt, '2027-03-15T22:30:00.000Z')
  assert.equal(zonedInstant('2027-11-07', '01:30', 'America/New_York'), null)
  assert.equal(zonedInstant('2027-03-14', '02:30', 'America/New_York'), null)
  assert.ok(mapSectionSchedule({ dates: ['2/30/2027'], days: ['T'], times: ['1:00 PM - 2:00 PM'] }, 'America/New_York').errors.length)
  assert.equal(mapSectionSchedule({ dates: ['TBA'], days: [], times: [] }, 'America/New_York').scheduleType, 'arranged')
})

test('URL and DNS checks reject private networks, credentials, carts and off-profile redirects', async () => {
  for (const address of ['127.0.0.1', '10.2.0.1', '169.254.169.254', '100.64.0.1', '::1', '::ffff:127.0.0.1', 'fc00::1', '2001:db8::1']) assert.equal(isPublicAddress(address), false, address)
  assert.equal(isPublicAddress('8.8.8.8'), true)
  for (const url of ['file:///etc/passwd', 'https://evil.example/Courses/', `${origin}/Cart`, `${origin}/Courses/../login`, `https://user:pass@catalog.example.edu/Courses/`, `${origin}/?ctl=AddToCart`, `${origin}:8443/Courses/`]) {
    assert.throws(() => assertRemoteUrl(url, profile()))
  }
  await assert.rejects(requestPublic(new URL(origin), { timeoutMs: 10, maxBytes: 100 }, async () => [{ address: '127.0.0.1', family: 4 }]), /non-public/)
  const get = createAcquirer({ profile: profile(), capture: async (metadata) => metadata, request: async (url) => url.pathname === '/robots.txt' ? response('', 404) : response('', 302, { location: 'https://evil.example/' }), sleep: async () => {} })
  await assert.rejects(get(`${origin}/Courses/test`, 'detail'), /Host/)
})

test('robots rules honor specific groups, longest match, allow ties, wildcard paths and end anchors', () => {
  const rules = 'User-agent: *\nDisallow: /Courses/\nAllow: /Courses/open\nDisallow: /*.pdf$\n'
  assert.equal(robotsAllows(rules, `${origin}/Courses/no`), false)
  assert.equal(robotsAllows(rules, `${origin}/Courses/open`), true)
  assert.equal(robotsAllows(rules, `${origin}/a.pdf`), false)
  assert.equal(robotsAllows(rules, `${origin}/a.pdf?x=1`), true)
  assert.equal(robotsAllows('User-agent: *\nDisallow: /\nUser-agent: HigherEdCatalog\nAllow: /', courseUrl), true)
})

test('acquisition obeys robots, Retry-After, request budget and captures retry responses', async () => {
  let calls = 0; const sleeps = []; const captures = []
  const get = createAcquirer({ profile: profile({ limits: { ...profile().limits, retries: 1 } }), sleep: async (ms) => sleeps.push(ms), capture: async (metadata) => { captures.push(metadata); return metadata }, request: async (url) => {
    if (url.pathname === '/robots.txt') return response('User-agent: *\nDisallow: /Courses/private')
    calls++
    return calls === 1 ? response('slow', 429, { 'retry-after': '1' }) : response('ok')
  } })
  assert.equal((await get(courseUrl, 'detail')).body.toString(), 'ok')
  assert.deepEqual(sleeps, [1000])
  assert.deepEqual(captures.map((item) => item.status), [200, 429, 200])
  await assert.rejects(get(`${origin}/Courses/private`, 'detail'), /robots/)
  assert.equal(calls, 2)
  let attempts = 0
  const retryNetwork = createAcquirer({ profile: profile({ limits: { ...profile().limits, retries: 1 } }), sleep: async () => {}, capture: async (metadata) => metadata, request: async (url) => {
    if (url.pathname === '/robots.txt') return response('', 404)
    if (++attempts === 1) throw new Error('Transient connection failure')
    return response('recovered')
  } })
  assert.equal((await retryNetwork(courseUrl, 'detail')).body.toString(), 'recovered')
  assert.equal(attempts, 2)
})

test('redirect targets also honor robots, long Retry-After stops the run, and request/response budgets are enforced', async () => {
  const make = (changes, request) => createAcquirer({ profile: profile({ limits: { ...profile().limits, ...changes } }), capture: async (metadata) => metadata, request, sleep: async () => {} })
  const redirected = make({}, async (url) => url.pathname === '/robots.txt' ? response('User-agent: *\nDisallow: /Courses/private') : response('', 302, { location: '/Courses/private' }))
  await assert.rejects(redirected(courseUrl, 'detail'), /robots/)
  const longWait = make({ retries: 1 }, async (url) => url.pathname === '/robots.txt' ? response('', 404) : response('slow', 429, { 'retry-after': '120' }))
  await assert.rejects(longWait(courseUrl, 'detail'), /Retry-After/)
  const limited = make({ maxPages: 1 }, async () => response('', 404))
  await assert.rejects(limited(courseUrl, 'detail'), /limit/)
  const huge = make({ maxBytes: 5 }, async (url) => url.pathname === '/robots.txt' ? response('', 404) : response('a'.repeat(6)))
  await assert.rejects(huge(courseUrl, 'detail'), /maxBytes/)
})

test('complete acquisition follows pagination, fetches a shared detail once, stages evidence and replays offline with hash verification', async () => {
  const out = await tempOut(); const calls = []
  const p = profile({ categories: [{ name: 'Academic', url: `${origin}/Courses/Academic.aspx` }, { name: 'Technical', url: `${origin}/Courses/Technical.aspx` }] })
  const result = await extractCatalog({ profile: p, outputDir: out, request: async (url) => {
    calls.push(url.href)
    if (url.pathname === '/robots.txt') return response('', 404)
    if (url.pathname === '/') return response('<h1>Catalog</h1>')
    if (url.pathname.endsWith('Academic.aspx') && !url.search) return response(categoryHtml + '<a rel="next" href="?page=2">Next</a>')
    if (url.search) return response('No courses are available')
    if (url.pathname.endsWith('Technical.aspx')) return response(categoryHtml)
    return response(detailHtml())
  } })
  assert.equal(result.exitCode, 0)
  assert.equal(result.manifest.summary.categoriesSucceeded, 2)
  assert.equal(result.manifest.summary.duplicateMemberships, 1)
  assert.equal(calls.filter((url) => url === courseUrl).length, 1)
  assert.deepEqual(result.facts.courses[0].categories, ['Academic', 'Technical'])
  assert.equal(result.normalized.staged.rows[0].courseExtensions['highered.acquisition'].sha256.length, 64)
  const draft = createReleaseFromCanonicalImport({ stagedImport: result.normalized.staged, id: 'ccac-test', title: 'CCAC', termId: '2027', effectiveFrom: '2027-01-01' }).release
  const applied = applyCanonicalCatalogImport(draft, result.normalized.staged, { review: { mappingApproved: true, duplicateResolutionApproved: true, catalogReleaseApproved: true } })
  assert.equal(applied.release.courses[0].id, result.normalized.offerings[0].courseId)
  assert.equal(result.facts.courses[0].id, result.normalized.offerings[0].courseId)
  const replay = await extractCatalog({ replayDir: out, outputDir: await tempOut(), request: () => { throw new Error('Offline replay used network') } })
  assert.deepEqual(replay.facts, result.facts)
  assert.deepEqual(replay.normalized, result.normalized)
  await assert.rejects(extractCatalog({ replayDir: out, outputDir: out }), /EEXIST/)
  const detail = result.manifest.resources.find((item) => item.role === 'detail')
  await writeFile(join(out, detail.file), gzipSync(Buffer.from('tampered')))
  const corrupt = await extractCatalog({ replayDir: out, outputDir: await tempOut() })
  assert.equal(corrupt.exitCode, 2)
  assert.match(corrupt.manifest.errors.at(-1).message, /integrity/)
})

test('layout failures, section count mismatches and partial fetches are reported instead of silent empty success', async () => {
  const result = await extractCatalog({ profile: profile(), outputDir: await tempOut(), request: async (url) => {
    if (url.pathname === '/robots.txt') return response('', 404)
    if (url.pathname === '/') return response('home')
    if (url.pathname.endsWith('.aspx') && !url.pathname.endsWith('Auto.aspx')) return response(categoryHtml.replace('1 section', '2 sections'))
    return response(detailHtml())
  } })
  assert.equal(result.exitCode, 2)
  assert.equal(result.normalized.findings[0].type, 'section_count_mismatch')
  const broken = await extractCatalog({ profile: profile(), outputDir: await tempOut(), request: async (url) => response(url.pathname === '/robots.txt' ? '' : '<h1>Layout changed</h1>', url.pathname === '/robots.txt' ? 404 : 200) })
  assert.equal(broken.manifest.summary.categoriesFailed, 1)
  assert.equal(broken.manifest.summary.categoriesEmpty, 0)
  assert.equal(broken.exitCode, 2)
  const failedDetail = await extractCatalog({ profile: profile(), outputDir: await tempOut(), request: async (url) => {
    if (url.pathname === '/robots.txt') return response('', 404)
    if (url.pathname === '/') return response('home')
    return url.href === courseUrl ? response('Unavailable', 503) : response(categoryHtml)
  } })
  assert.equal(failedDetail.manifest.summary.uniqueDetailUrls, 1)
  assert.equal(failedDetail.manifest.summary.detailPagesFailed, 1)
  assert.equal(failedDetail.manifest.summary.detailPagesFetched, 0)
  assert.equal(failedDetail.exitCode, 2)
})

test('download parsing handles quoted CSV, TSV and JSON with explicit fields; rejects invalid rows; preserves PDFs for document review', async () => {
  assert.deepEqual(parseDelimited('code,title,credits\r\nA1,"Hello, ""world""\nNext",0\r\n'), [{ code: 'A1', title: 'Hello, "world"\nNext', credits: '0' }])
  assert.throws(() => parseDelimited('code,title\na,"unterminated'), /Unclosed/)
  assert.throws(() => parseDelimited('code,code\na,b'), /duplicate/)
  assert.throws(() => parseDelimited('code,title\na,b,c'), /column count/)
  const root = await mkdtemp(join(tmpdir(), 'catalog-file-'))
  for (const [format, bytes] of [['csv', 'Course,Name,Hours\nCE1,"Test, title",0\n'], ['tsv', 'Course\tName\tHours\nCE1\tTest\t0\n'], ['json', JSON.stringify([{ Course: 'CE1', Name: 'Test', Hours: 0 }])]]) {
    const file = join(root, `source.${format}`); await writeFile(file, bytes)
    const outputDir = await tempOut()
    const result = await extractCatalog({ profile: profile({ transport: 'file', format, fields: { courseCode: 'Course', courseTitle: 'Name', credits: 'Hours' } }), source: file, outputDir })
    assert.equal(result.normalized.staged.rows[0].courseCode, 'CE1')
    assert.equal(result.exitCode, 0)
    const offline = await extractCatalog({ replayDir: outputDir, outputDir: await tempOut() })
    assert.deepEqual(offline.facts, result.facts)
    assert.equal(result.manifest.resources[0].byteCount, Buffer.byteLength(bytes))
  }
  const doc = join(root, 'catalog.pdf'); await writeFile(doc, '%PDF-1.4 test document')
  const document = await extractCatalog({ profile: profile({ transport: 'file', format: 'document_package' }), source: doc, outputDir: await tempOut() })
  assert.equal(document.exitCode, 3)
  assert.equal(document.normalized.documents[0].handoff.owner, '@highered/file-ingestion-manager')
  assert.equal(document.normalized.courses.length, 0)
  const bad = join(root, 'invalid.json'); await writeFile(bad, JSON.stringify([{ code: 'CE1', title: 'Missing credits' }]))
  const invalid = await extractCatalog({ profile: profile({ transport: 'file', format: 'json' }), source: bad, outputDir: await tempOut() })
  assert.equal(invalid.normalized.staged.invalidRows.length, 1)
  assert.equal(invalid.exitCode, 2)
})

test('canonical evidence survives duplicate merging and reviewed application without bypassing approval', () => {
  const staged = stageCanonicalCatalogImport({ source: { id: 'source', name: 'Source', format: 'json' }, rows: ['A', 'B'].map((category) => ({ code: 'CE 1', title: 'Class', credits: 0, tags: [category], acquisition: { url: `https://example.edu/${category}`, sha256: category, categories: [category] } })) })
  assert.equal(staged.rows[0].courseExtensions['highered.acquisition'].observations.length, 2)
  const draft = createReleaseFromCanonicalImport({ stagedImport: staged, id: 'ce', title: 'CE', termId: '2027', effectiveFrom: '2027-01-01' }).release
  assert.equal(applyCanonicalCatalogImport(draft, staged).release, null)
  const result = applyCanonicalCatalogImport(draft, staged, { review: { mappingApproved: true, duplicateResolutionApproved: true, catalogReleaseApproved: true } })
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.release.courses[0].extensions['highered.acquisition'].categories, ['A', 'B'])
})

test('downloaded section facts keep known zero inventory distinct from missing values and retain separate offerings', () => {
  const rows = [{ code: 'CE 1', title: 'Class', credits: 0, acquisition: { sha256: 'test' }, sections: [
    { sectionCode: 'A', dates: ['1/13/2027'], days: ['W'], times: ['6:00 PM - 7:00 PM'], price: '$10.00', capacity: 20, confirmedEnrollments: 0, activeHolds: 0, fees: [] },
    { sectionCode: 'B', dates: ['1/20/2027'], days: ['W'], times: ['6:00 PM - 7:00 PM'] },
  ] }]
  const offerings = mapDownloadOfferings(rows, profile())
  assert.equal(offerings.length, 2)
  assert.equal(offerings[0].inventory.confirmedEnrollments, 0)
  assert.equal(offerings[0].price.amountMinor, 1000)
  assert.equal(offerings[1].inventory.capacity, null)
  assert.equal(offerings[1].price.amountMinor, null)
  assert.notEqual(offerings[0].id, offerings[1].id)
  assert.ok(offerings.every((offering) => offering.purchasable === false))
  const repeated = mapDownloadOfferings([{ ...rows[0], sections: [
    { sectionCode: 'SAME', capacity: false, occurrences: [{ startAt: '2027-01-13T18:00:00Z', endAt: '2027-01-13T19:00:00Z' }] },
    { sectionCode: 'SAME', occurrences: [{ startAt: '2027-02-13T18:00:00Z', endAt: '2027-02-13T19:00:00Z' }] },
  ] }], profile())
  assert.notEqual(repeated[0].id, repeated[1].id)
  assert.equal(repeated[0].inventory.capacity, null)
})

test('a configured suitable download takes precedence over HTML and can be replayed without the network', async () => {
  const calls = []; const outputDir = await tempOut()
  const selected = profile({ preferredDownload: { url: `${origin}/Courses/catalog.csv`, format: 'csv', fields: { courseCode: 'Course', courseTitle: 'Name', credits: 'Credits' } } })
  const result = await extractCatalog({ profile: selected, outputDir, request: async (url) => {
    calls.push(url.pathname)
    return url.pathname === '/robots.txt' ? response('', 404) : response('Course,Name,Credits\nCE 1,Example,0\n', 200, { 'content-type': 'text/csv' })
  } })
  assert.equal(result.manifest.acquisitionStrategy, 'configured_preferred_download')
  assert.equal(result.normalized.staged.snapshot.source.format, 'csv')
  assert.equal(result.normalized.staged.rows[0].courseCode, 'CE 1')
  assert.deepEqual(calls, ['/robots.txt', '/Courses/catalog.csv'])
  const replay = await extractCatalog({ replayDir: outputDir, outputDir: await tempOut() })
  assert.deepEqual(result.normalized, replay.normalized)
})
