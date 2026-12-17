import test from 'node:test'
import assert from 'node:assert/strict'
import { CCAC_CATALOG_SOURCE, createCatalogExtractionProfile } from './catalog-extraction-setup.js'

test('CCAC setup declares all nineteen seeds and local manual review boundaries without credentials', () => {
  const { profile, errors } = createCatalogExtractionProfile(CCAC_CATALOG_SOURCE)
  assert.deepEqual(errors, [])
  assert.equal(profile.categories.length, 19)
  assert.equal(new Set(profile.categories.map((category) => category.url)).size, 19)
  assert.equal(profile.timeZone, 'America/New_York')
  assert.equal(profile.refresh, 'manual')
  assert.equal(profile.publicationPolicy, 'stage_review_publish')
  assert.equal(profile.limits.delayMs, 500)
  assert.equal(profile.creditsAssumption.value, 0)
  profile.categories.pop()
  assert.equal(CCAC_CATALOG_SOURCE.categories.length, 19)
})

test('source setup rejects unsupported profiles, bounds, automatic refresh and credential-bearing URLs', () => {
  for (const change of [{ version: 2 }, { refresh: 'scheduled' }, { format: 'pdf' }, { categories: 'invalid' }, { categories: [null] }, { timeZone: 'not-a-zone' }, { currency: 'dollars' }, { entryUrl: 'https://secret:password@shopcommunityed.ccac.edu/' }, { accessToken: 'made-up' }, { limits: { maxBytes: 1e9 } }, { creditsAssumption: { value: 0 } }]) assert.ok(createCatalogExtractionProfile({ ...CCAC_CATALOG_SOURCE, ...change }).errors.length)
  assert.ok(createCatalogExtractionProfile(null).errors.length)
  const download = createCatalogExtractionProfile({ ...CCAC_CATALOG_SOURCE, transport: 'download', format: 'csv', entryUrl: 'https://shopcommunityed.ccac.edu/catalog.csv', allowedPaths: ['/catalog.csv'], categories: [] })
  assert.deepEqual(download.errors, [])
})
