import test from 'node:test'
import assert from 'node:assert/strict'
import { createModelGateway, resolveModelConfig } from './index.js'

for (const kind of ['direct', 'airouter']) test(`${kind}: structured student records are not implicit gateway context`, async () => {
  const config = resolveModelConfig(kind === 'direct' ? { HIGHERED_AI_PRIMARY_BASE_URL: 'https://provider.invalid/v1', HIGHERED_AI_PRIMARY_API_KEY: 'test-reference-value', HIGHERED_AI_PRIMARY_MODEL: 'test-model', HIGHERED_AI_PRIMARY_AGREEMENT_REFERENCE: 'agreement://test/primary' } : { HIGHERED_AI_AIROUTER_ENABLED: 'true', HIGHERED_AI_AIROUTER_BASE_URL: 'https://router.invalid', HIGHERED_AI_AIROUTER_AGREEMENT_REFERENCE: 'agreement://test/airouter' })
  const bodies = []
  const gateway = createModelGateway({ config, fetch: async (_url, init) => {
    bodies.push(JSON.parse(init.body))
    const text = '{"workUnitId":"schedule","confidence":0.9}'
    return new Response(JSON.stringify(kind === 'direct' ? { choices: [{ message: { content: text } }] } : { text }), { status: 200 })
  } })
  const restricted = { ssn: 'RESTRICTED_SSN_362', health: 'RESTRICTED_MEDICAL_362', email: 'RESTRICTED_CONTACT_362' }
  const catalog = [{ id: 'schedule', label: 'See schedule', examples: ['Show my schedule'], student: restricted, medical: restricted }]
  assert.equal((await gateway.understand({ text: 'Show my schedule', catalog, context: restricted, student: restricted })).ok, true)
  assert.equal((await gateway.route({ text: 'Show my schedule', catalog, context: restricted, student: restricted })).ok, true)
  assert.equal((await gateway.complete({ system: 'Use only the safe request', user: 'Show my schedule', context: restricted, student: restricted })).ok, true)
  assert.equal(bodies.length, 3)
  assert.doesNotMatch(JSON.stringify(bodies), /RESTRICTED_/)
})
