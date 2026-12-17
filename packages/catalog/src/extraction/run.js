import { mkdir, readFile, writeFile, stat } from 'node:fs/promises'
import { resolve, join, basename } from 'node:path'
import { gzipSync, gunzipSync } from 'node:zlib'
import { CCAC_CATALOG_SOURCE, createCatalogExtractionProfile, createCatalogImportHandoff } from '@highered/setup-orchestrator'
import { parseCcacCategory, parseCcacDetail, readHtml, sourceLinks } from './html.js'
import { mapCcacDetail, mapDownloadOfferings, parseDelimited, sha256, stageExtractedRows } from './mapping.js'
import { createAcquirer, assertRemoteUrl } from './network.js'

const json = (value) => `${JSON.stringify(value, null, 2)}\n`
const unique = (items) => [...new Set(items)]
const documentUrl = (url) => /\.(?:pdf|docx?|xlsx?)(?:\?|$)/i.test(url)
const evidenceFor = (response) => ({ url: response.url, sha256: response.record.sha256, fetchedAt: response.record.fetchedAt, parserVersion: response.record.parserVersion, snapshot: response.record.file })

const readDownload = (response, profile) => {
  const text = response.body.toString('utf8').replace(/^\uFEFF/, '')
  let rows
  if (profile.format === 'json') {
    const data = JSON.parse(text)
    rows = Array.isArray(data) ? data : data.catalogCourses || data.rows
    if (!Array.isArray(rows)) throw new Error('JSON requires an array, rows, or catalogCourses')
  } else rows = parseDelimited(text, profile.format === 'tsv' ? '\t' : ',')
  return rows.map((row, index) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return { sourceRecordId: `invalid-${index}`, acquisition: evidenceFor(response) }
    const mapped = profile.fields ? Object.fromEntries(Object.entries(profile.fields).map(([target, field]) => [target, row[field]])) : { ...row }
    return { ...mapped, sourceRecordId: mapped.sourceRecordId || mapped.id || String(index + 1), acquisition: { ...evidenceFor(response), contactHours: mapped.contactHours ?? null, ceus: mapped.ceus ?? null, creditKind: mapped.credits === undefined && mapped.creditHours === undefined && mapped.credit_hours === undefined ? 'not_disclosed' : 'source_fact' } }
  })
}

/** Output directory must be new. All network results and normalized facts remain review-only. */
export const extractCatalog = async ({ profile: suppliedProfile = CCAC_CATALOG_SOURCE, source, outputDir, replayDir, request, sleep } = {}) => {
  if (!outputDir) throw new Error('A new outputDir is required')
  let replay = null
  if (replayDir) replay = JSON.parse(await readFile(join(replayDir, 'manifest.json'), 'utf8'))
  const validation = createCatalogExtractionProfile(replay?.profile || suppliedProfile)
  if (validation.errors.length) throw new Error(validation.errors.join('; '))
  const profile = validation.profile
  if (!replay && profile.transport === 'website' && source) throw new Error('Website entry/category URLs belong in the profile; --source is for files/downloads')
  if (!replay && profile.transport === 'download' && (source || profile.source || profile.entryUrl)) assertRemoteUrl(source || profile.source || profile.entryUrl, profile)
  const out = resolve(outputDir)
  await mkdir(out, { recursive: false })
  await mkdir(join(out, 'raw'))
  const startedAt = new Date().toISOString()
  const manifest = { version: 1, mode: replay ? 'offline_replay' : 'capture', profile, source: source || replay?.source || null, startedAt, resources: [], requests: [], errors: [], status: 'running' }
  const rawFiles = new Set()
  const capture = async (metadata, bytes) => {
    const hash = sha256(bytes)
    const file = `raw/${hash}.bin.gz`
    if (!rawFiles.has(file)) { await writeFile(join(out, file), gzipSync(bytes), { flag: 'wx' }); rawFiles.add(file) }
    const record = { ...metadata, parserVersion: profile.parserVersion, sha256: hash, byteCount: bytes.length, file }
    manifest.resources.push(record)
    return record
  }
  const network = createAcquirer({ profile, capture, request, sleep })
  const get = async (url, role) => {
    try {
      let response
      if (replay) {
        const item = replay.requests.find((entry) => entry.url === url && entry.role === role)
        if (!item || item.error) throw new Error(item?.error || 'Replay has no recorded response for this request')
        const record = replay.resources.find((entry) => entry.sha256 === item.sha256 && entry.finalUrl === item.finalUrl && entry.role === role)
        if (!record || !/^raw\/[a-f0-9]{64}\.bin\.gz$/.test(record.file)) throw new Error('Replay snapshot reference is invalid')
        const bytes = gunzipSync(await readFile(join(replayDir, record.file)), { maxOutputLength: profile.limits.maxBytes })
        if (sha256(bytes) !== record.sha256 || bytes.length !== record.byteCount) throw new Error('Replay snapshot integrity check failed')
        response = { body: bytes, status: record.status, url: record.finalUrl, record: await capture(record, bytes), headers: { 'content-type': record.mediaType } }
      } else if (profile.transport === 'file') {
        const info = await stat(url)
        if (!info.isFile() || info.size > profile.limits.maxBytes) throw new Error('Local source must be a regular file within maxBytes')
        const bytes = await readFile(url)
        if (bytes.length > profile.limits.maxBytes) throw new Error('Local source exceeds maxBytes')
        response = { body: bytes, status: 200, url: basename(url), record: await capture({ requestedUrl: basename(url), finalUrl: basename(url), role, status: 200, mediaType: profile.format, fetchedAt: startedAt }, bytes), headers: { 'content-type': profile.format } }
      } else response = await network(url, role)
      manifest.requests.push({ url, role, sha256: response.record.sha256, finalUrl: response.url })
      return response
    } catch (error) {
      manifest.requests.push({ url, role, error: error.message })
      throw error
    }
  }
  const rows = []; const offerings = []; const findings = []; const categories = []; const documents = []; const downloads = new Set()
  const details = new Map(); const visitedCategories = new Set()
  let mappingProfile = profile
  const recordError = (url, role, error) => manifest.errors.push({ url, role, message: error.message })
  try {
    let preferred = false
    if (profile.transport === 'website' && profile.preferredDownload) {
      try {
        const descriptor = profile.preferredDownload
        const response = await get(descriptor.url, 'preferred_download')
        mappingProfile = { ...profile, format: descriptor.format, fields: descriptor.fields, entryUrl: descriptor.url }
        const downloaded = readDownload(response, mappingProfile)
        rows.push(...downloaded); offerings.push(...mapDownloadOfferings(downloaded, mappingProfile))
        preferred = true; manifest.acquisitionStrategy = 'configured_preferred_download'
      } catch (error) { mappingProfile = profile; recordError(profile.preferredDownload.url, 'preferred_download', error) }
    }
    if (!preferred && profile.transport === 'website') {
      if (profile.entryUrl) {
        try {
          const home = await get(profile.entryUrl, 'entry')
          for (const link of sourceLinks(readHtml(home.body.toString('utf8')), home.url)) if (/\.(?:pdf|docx?|xlsx?|json|csv|tsv)(?:\?|$)/i.test(link.url)) downloads.add(link.url)
        } catch (error) { recordError(profile.entryUrl, 'entry', error) }
      }
      for (const seed of profile.categories) {
        const category = { name: seed.name, url: seed.url, status: 'complete', pages: 0, courseLinks: 0, advertisedSections: 0, sectionCountKnown: true }
        categories.push(category)
        const queue = [seed.url]; const localSeen = new Set()
        while (queue.length) {
          const url = queue.shift()
          if (localSeen.has(url)) continue
          localSeen.add(url)
          if (visitedCategories.size >= profile.limits.maxPages) { category.status = 'failed'; recordError(url, 'category', new Error('Pagination limit exceeded')); break }
          visitedCategories.add(url)
          try {
            const response = await get(url, 'category')
            const parsed = parseCcacCategory(response.body.toString('utf8'), response.url)
            category.pages++
            for (const course of parsed.courses) {
              assertRemoteUrl(course.url, profile)
              category.courseLinks++
              if (course.advertisedSections === null) category.sectionCountKnown = false
              else category.advertisedSections += course.advertisedSections
              const entry = details.get(course.url) || { categories: new Set(), advertisedSections: new Set() }
              entry.categories.add(seed.name)
              if (course.advertisedSections !== null) entry.advertisedSections.add(course.advertisedSections)
              details.set(course.url, entry)
            }
            for (const next of parsed.next) { assertRemoteUrl(next, profile); queue.push(next) }
            for (const link of parsed.downloads) downloads.add(link.url)
          } catch (error) { category.status = 'failed'; recordError(url, 'category', error) }
        }
        if (category.status !== 'failed' && !category.courseLinks) category.status = 'empty'
      }
      for (const [url, membership] of details) {
        try {
          const response = await get(url, 'detail')
          const detail = parseCcacDetail(response.body.toString('utf8'), response.url)
          const mapped = mapCcacDetail(detail, { profile, evidence: evidenceFor(response), categories: [...membership.categories].sort() })
          rows.push(mapped.course); offerings.push(...mapped.offerings); findings.push(...mapped.findings)
          if (membership.advertisedSections.size && (membership.advertisedSections.size !== 1 || !membership.advertisedSections.has(detail.sections.length))) findings.push({ type: 'section_count_mismatch', sourceUrl: url, advertised: [...membership.advertisedSections], parsed: detail.sections.length })
        } catch (error) { recordError(url, 'detail', error) }
      }
      for (const url of downloads) {
        try {
          assertRemoteUrl(url, profile)
          const response = await get(url, 'document')
          documents.push({ url, evidence: evidenceFor(response), handoff: createCatalogImportHandoff({ sourceName: `${profile.name}: ${url}`, format: 'document_package', createdAt: startedAt }).handoff, reason: 'Discovered download preserved for term/content review; no silent cross-term merge or document text extraction.' })
        } catch (error) { findings.push({ type: 'download_review', sourceUrl: url, reason: error.message }) }
      }
    } else if (!preferred) {
      const reference = source || replay?.source || profile.source || profile.entryUrl
      if (!reference) throw new Error('File or download source is required')
      const response = await get(reference, 'input')
      if (profile.format === 'document_package' || documentUrl(reference) || /pdf|officedocument|msword/i.test(response.record.mediaType)) {
        documents.push({ url: response.url, evidence: evidenceFor(response), handoff: createCatalogImportHandoff({ sourceName: profile.name, format: 'document_package', createdAt: startedAt }).handoff, reason: 'Document extraction unsupported: review the preserved document package.' })
      } else {
        const downloaded = readDownload(response, profile)
        rows.push(...downloaded)
        offerings.push(...mapDownloadOfferings(downloaded, profile))
      }
    }
  } catch (error) { recordError(source || profile.entryUrl || profile.id, 'source', error) }
  const staged = stageExtractedRows(rows, mappingProfile, replay?.startedAt || startedAt)
  const deduplicatedOfferings = []
  for (const group of Map.groupBy(offerings, (offering) => offering.id).values()) {
    const first = group[0]
    const variants = unique(group.map((item) => JSON.stringify({ ...item, source: null })))
    if (variants.length > 1) findings.push({ type: 'conflicting_offering_definition', offeringId: first.id })
    deduplicatedOfferings.push({ ...first, source: { ...first.source, categories: unique(group.flatMap((item) => item.source.categories)).sort(), observations: group.map((item) => item.source) } })
  }
  const mappingGaps = { invalidCourses: staged.invalidRows.length, conflictingCourses: staged.reviewRequired.length, offeringReview: deduplicatedOfferings.filter((item) => item.reviewReasons.length).length, findings: findings.length }
  const summary = { categoriesRequested: categories.length, categoriesSucceeded: categories.filter((item) => item.status !== 'failed').length, categoriesEmpty: categories.filter((item) => item.status === 'empty').length, categoriesFailed: categories.filter((item) => item.status === 'failed').length, courseLinkMemberships: categories.reduce((sum, item) => sum + item.courseLinks, 0), uniqueDetailUrls: details.size, detailPagesFetched: manifest.requests.filter((item) => item.role === 'detail' && !item.error).length, detailPagesFailed: manifest.errors.filter((item) => item.role === 'detail').length, duplicateMemberships: categories.reduce((sum, item) => sum + item.courseLinks, 0) - details.size, sourceCourseRows: rows.length, canonicalCourses: staged.rows.length, parsedSections: offerings.length, uniqueOfferings: deduplicatedOfferings.length, schedulesRequiringReview: deduplicatedOfferings.filter((item) => item.errors.length).length, pricesNotDisclosed: deduplicatedOfferings.filter((item) => item.price.amountMinor === null).length, inventoryNotDisclosed: deduplicatedOfferings.filter((item) => item.inventory.capacity === null).length, documents: documents.length, mappingGaps }
  const partial = manifest.errors.length > 0 || staged.invalidRows.length > 0 || staged.reviewRequired.length > 0 || findings.some((item) => ['section_count_mismatch', 'conflicting_offering_definition', 'download_review'].includes(item.type))
  const exitCode = partial ? 2 : documents.length && !rows.length ? 3 : 0
  manifest.status = partial ? 'partial' : documents.length && !rows.length ? 'document_review_required' : 'acquired_review_required'
  manifest.completedAt = new Date().toISOString(); manifest.summary = summary
  const normalized = { version: 1, courses: rows, offerings: deduplicatedOfferings, findings, staged, categories, documents }
  const facts = { version: 1, source: { id: profile.id, institution: profile.institution, name: profile.name, parserVersion: profile.parserVersion, capturedAt: replay?.startedAt || startedAt, coverageNotice: profile.coverageNotice || 'Source snapshot; source completeness requires review.', runManifest: 'manifest.json' }, courses: staged.rows.map((row) => ({ id: row.courseCode, code: row.courseCode, title: row.courseTitle, subject: row.subject, description: row.description, credits: row.credits, categories: row.courseExtensions['highered.catalog'].tags, provenance: row.courseExtensions['highered.acquisition'] })), offerings: deduplicatedOfferings.filter((offering) => staged.rows.some((row) => row.courseCode === offering.courseCode)) }
  await writeFile(join(out, 'normalized.json'), json(normalized), { flag: 'wx' })
  await writeFile(join(out, 'catalog-facts.json'), json(facts), { flag: 'wx' })
  manifest.artifacts = Object.fromEntries(['normalized.json', 'catalog-facts.json'].map((file) => [file, null]))
  for (const file of Object.keys(manifest.artifacts)) manifest.artifacts[file] = sha256(await readFile(join(out, file)))
  await writeFile(join(out, 'manifest.json'), json(manifest), { flag: 'wx' })
  const report = `# ${profile.name}\n\nStatus: ${manifest.status}. Exit code: ${exitCode}.\n\n${profile.coverageNotice || 'Snapshot completeness requires source review.'}\n\nSource captured: ${replay?.startedAt || startedAt}. Parser: ${profile.parserVersion}.\n\n\`\`\`json\n${json(summary)}\`\`\`\n\n| Category | State | Detail links | Advertised sections |\n| --- | --- | ---: | ---: |\n${categories.map((item) => `| ${item.name} | ${item.status} | ${item.courseLinks} | ${item.sectionCountKnown ? item.advertisedSections : 'unknown'} |`).join('\n')}\n\nAll offerings are staged and non-purchasable. Missing inventory, ambiguous schedules and fees require review. No catalog release was created or published.\n\nErrors: ${manifest.errors.length}. Findings: ${findings.length}. See normalized.json for row-level rejects, conflicts and offering review reasons; manifest.json binds raw snapshots and artifact hashes.\n`
  await writeFile(join(out, 'report.md'), report, { flag: 'wx' })
  return { exitCode, manifest, normalized, facts }
}
