import test from 'node:test'
import assert from 'node:assert/strict'
import { journeyResponseRecord } from './browser-journey-status.mjs'

test('journey diagnostics retain status and route category without source, credential or identifier text', () => {
  const record = journeyResponseRecord('POST', '/v1/platform/proposals/PRIVATE_PERSON_CANARY?token=PRIVATE_TOKEN_CANARY', 429)
  assert.deepEqual(record, { route: 'proposal', method: 'POST', status: 429 })
  assert.doesNotMatch(JSON.stringify(record), /PRIVATE_|token|person/i)
  assert.deepEqual(journeyResponseRecord('PRIVATE_METHOD_CANARY', '/PRIVATE_RECORD_CANARY', { private: 'PRIVATE_BODY_CANARY' }), { route: 'other', method: 'OTHER', status: null })
  assert.equal(journeyResponseRecord('GET', '/v1/registration/schedule?subject=PRIVATE_SUBJECT_CANARY', 503).route, 'schedule')
})
