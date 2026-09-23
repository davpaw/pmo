import test from 'node:test'
import assert from 'node:assert/strict'
import { createCatalogSourceSetup, getCatalogSourceSetupPrompts } from './catalog-source-setup.js'

test('catalog source setup asks for one source decision at a time', () => {
  let answers = {}
  assert.equal(getCatalogSourceSetupPrompts(answers)[0].id, 'catalog_source_transport')
  answers = { catalog_source_transport: 'file' }
  assert.equal(getCatalogSourceSetupPrompts(answers)[0].id, 'catalog_source_reference')
  answers.catalog_source_reference = 'Registrar export'
  assert.equal(getCatalogSourceSetupPrompts(answers)[0].id, 'catalog_source_profile')
})

test('catalog source setup records a review-first, immutable-snapshot policy', () => {
  const result = createCatalogSourceSetup({
    catalog_source_transport: 'query', catalog_source_reference: 'https://query.example',
    catalog_source_profile: 'preprocessed_catalog_json', catalog_refresh_cadence: 'termly', catalog_query_indexing: 'yes',
  })
  assert.deepEqual(result.errors, [])
  assert.equal(result.sourceSetup.queryIndexing, true)
  assert.equal(result.sourceSetup.publicationPolicy, 'stage_review_publish')
})
