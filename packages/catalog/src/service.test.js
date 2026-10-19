import assert from 'node:assert/strict'
import test from 'node:test'
import { createCatalogReadHandlers, createCatalogService, DEFAULT_PUBLICATION_RULES, PUBLICATION_CEILINGS, validatePublicationRules } from './service.js'

const service = createCatalogService()

test('course search matches words in the code and title and can filter by subject', () => {
  const [first] = service.search({ q: 'introduction' })
  assert.ok(first)
  assert.ok(service.search({ q: first.code.toLowerCase() }).some((course) => course.id === first.id))
  assert.ok(service.search({ subject: first.subject }).every((course) => course.subject === first.subject))
  assert.equal(service.search({ q: 'zzzzqqqq' }).length, 0)
})

test('a course shows the programs that use it and the sections this term', () => {
  const [first] = service.search({ q: 'introduction' })
  const detail = service.course(first.id)
  assert.ok(detail.programs.length >= 1)
  assert.equal(typeof detail.sectionsThisTerm, 'number')
  assert.equal(service.course('NOSUCH9999'), null)
})

test('open conflicts block the default publication gate, and a looser rule lets the draft through', () => {
  const blocked = service.publicationGate('v2026.10.18-draft', DEFAULT_PUBLICATION_RULES)
  assert.equal(blocked.allowed, false)
  assert.ok(blocked.blockers.some((item) => item.startsWith('open-conflicts')))
  const loose = service.publicationGate('v2026.10.18-draft', { ...DEFAULT_PUBLICATION_RULES, maxOpenConflicts: 3 })
  assert.equal(loose.allowed, true)
})

test('the published release cannot be proposed again', () => {
  const gate = service.publicationGate('v2026.08.30', { ...DEFAULT_PUBLICATION_RULES, maxOpenConflicts: 3 })
  assert.equal(gate.allowed, false)
  assert.ok(gate.blockers.includes('release-is-published'))
})

test('publication rules stay under their ceilings', () => {
  assert.deepEqual(validatePublicationRules(DEFAULT_PUBLICATION_RULES), [])
  assert.ok(validatePublicationRules({ ...DEFAULT_PUBLICATION_RULES, maxOpenConflicts: PUBLICATION_CEILINGS.maxOpenConflicts + 1 }).length >= 1)
  assert.ok(validatePublicationRules({ maxOpenConflicts: -1, maxCourseDropPct: 1 }).length >= 1)
})

test('handlers return public catalog data and say when nothing matches', () => {
  const handlers = createCatalogReadHandlers(service)
  assert.equal(handlers['highered.catalog.course-detail']({ query: { courseId: 'nosuch9999' } }).found, false)
  assert.equal(handlers['highered.catalog.course-search']({ query: { q: 'introduction' } }).release, 'v2026.08.30')
  const major = service.programs()[0]
  assert.equal(handlers['highered.catalog.program-catalog']({ query: { major } }).found, true)
})

test('a rules change keeps to the ceilings and names what it refuses', async () => {
  const { applyPublicationRulesChange } = await import('./service.js')
  assert.equal(applyPublicationRulesChange(DEFAULT_PUBLICATION_RULES, { maxOpenConflicts: 3 }).ok, true)
  const refused = applyPublicationRulesChange(DEFAULT_PUBLICATION_RULES, { maxOpenConflicts: 9 })
  assert.equal(refused.ok, false)
  assert.equal(refused.rules, DEFAULT_PUBLICATION_RULES)
  assert.equal(applyPublicationRulesChange(DEFAULT_PUBLICATION_RULES, { courseCount: 1 }).ok, false)
})
