import test from 'node:test'
import assert from 'node:assert/strict'
import { installSurfaceFeedback } from './feedback.js'

test('demo feedback stays absent without runtime configuration or for another audience', () => {
  const doc = { getElementById() { throw Error('Installer reached the DOM') } }
  for (const config of [null, undefined, {}, { environment: 'pilot' }, { environment: 'prod', endpoint: '/api/feedback' }]) assert.equal(installSurfaceFeedback(config, doc), null)
})
