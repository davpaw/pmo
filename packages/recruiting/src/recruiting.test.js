import assert from 'node:assert/strict'
import test from 'node:test'
import { createRecruitingReadHandlers, createRecruitingService } from './index.js'

const service = createRecruitingService()

test('recruiting answers from the synthetic dataset', () => {
  const reply = service.answer()
  assert.match(reply.answer, /prospects are on file/)
  assert.ok(reply.citations.length > 0)
})

test('prospect rows carry no names and filter by territory', () => {
  const rows = service.prospects({ territory: 'Western PA' })
  assert.ok(rows.length > 0 && rows.every((row) => row.territory === 'Western PA' && !('name' in row)))
})

test('duplicates are reported and excluded from every audience', () => {
  const duplicates = service.duplicates()
  assert.equal(duplicates.length, 14)
  const duplicateIds = new Set(duplicates.map((row) => row.id))
  for (const campaign of service.campaigns()) {
    const audience = service.audience(campaign.id)
    assert.equal(audience.size, audience.prospectIds.length)
    assert.ok(audience.prospectIds.every((id) => !duplicateIds.has(id)))
    assert.equal(audience.matched, audience.size + audience.excludedDuplicates + audience.excludedNoConsent)
  }
  assert.equal(service.audience('CMP-0'), null)
})

test('read handlers: cohorts are counts without prospect ids, profiles are staff-only', () => {
  const handlers = createRecruitingReadHandlers()
  assert.ok(!handlers['highered.recruiting.cohort'].roles.includes('student'))
  const cohort = handlers['highered.recruiting.cohort'].run({ query: { campaignId: 'CMP-2' } })
  assert.equal('prospectIds' in cohort, false)
  assert.equal(handlers['highered.recruiting.cohort'].run({ query: { campaignId: 'CMP-404' } }).found, false)
  assert.equal(handlers['highered.recruiting.prospect-profile'].run({ query: { prospectId: 'P-404' } }).found, false)
})
