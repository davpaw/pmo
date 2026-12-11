import assert from 'node:assert/strict'
import test from 'node:test'
import { createModelGateway, resolveModelConfig } from '@highered/model-gateway'
import { REVIEW_SUMMARY_OPERATION, createReviewSummaryComplete } from './review-summary-model.js'

// Step 4.8.14: the model is reached on the server only, with the token held here, the artifacts masked, and no content in the audit.
const TOKEN = 'airouter-secret-token-4444'
const ENV = { HIGHERED_AI_AIROUTER_ENABLED: 'true', HIGHERED_AI_AIROUTER_BASE_URL: 'https://router.example', HIGHERED_AI_AIROUTER_TOKEN: TOKEN, HIGHERED_AI_AIROUTER_AGREEMENT_REFERENCE: 'agreement://test/airouter' }
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const gateway = (handler, env = ENV) => {
  const seen = []
  return { seen, modelGateway: createModelGateway({ config: resolveModelConfig(env), fetch: async (url, init) => { seen.push({ url, init, body: JSON.parse(init.body) }); return handler() } }) }
}
const request = { instructions: 'Summarize neutrally.', artifacts: [{ id: 'artifact-1', label: 'Essay', content: 'Write to me at ana@example.edu or +1 (555) 867 5309 about robotics.' }] }

test('the token is held on the server, only the artifacts are sent, identifiers are masked and the claims come back', async () => {
  const { seen, modelGateway } = gateway(() => json({ message: 'Here you go: {"claims":[{"text":"It is about robotics.","artifactId":"artifact-1"}]}' }))
  const audits = []
  const complete = createReviewSummaryComplete({ modelGateway, audit: (entry) => audits.push(entry) })
  const reply = await complete(request)
  assert.deepEqual(reply, { claims: [{ text: 'It is about robotics.', artifactId: 'artifact-1' }] })
  assert.equal(seen.length, 1)
  assert.equal(seen[0].init.headers.authorization, `Bearer ${TOKEN}`)
  assert.equal(seen[0].body.operation, REVIEW_SUMMARY_OPERATION)
  assert.deepEqual(Object.keys(seen[0].body).sort(), ['history', 'operation', 'reason', 'route', 'systemPrompt', 'task'], 'no other field leaves')
  assert.doesNotMatch(JSON.stringify(seen[0].body), /ana@example\.edu|867 5309/)
  assert.match(JSON.stringify(seen[0].body), /\[email\]/)
  assert.doesNotMatch(JSON.stringify(reply), new RegExp(TOKEN))
  assert.deepEqual(audits.map((a) => [a.outcome, a.artifactIds]), [['answered', ['artifact-1']]])
  assert.doesNotMatch(JSON.stringify(audits), /robotics|ana@|Essay/, 'the audit holds ids only')
})

test('with nothing to send the model is not called, and an unreadable or refused answer throws', async () => {
  const quiet = gateway(() => json({ message: 'unused' }))
  assert.deepEqual(await createReviewSummaryComplete({ modelGateway: quiet.modelGateway })({ artifacts: [] }), { claims: [] })
  assert.equal(quiet.seen.length, 0)
  const garbled = gateway(() => json({ message: 'no json here' }))
  await assert.rejects(createReviewSummaryComplete({ modelGateway: garbled.modelGateway })(request), /REPLY_UNREADABLE/)
  const down = gateway(() => json({ error: 'busy' }, 503))
  await assert.rejects(createReviewSummaryComplete({ modelGateway: down.modelGateway })(request))
  await assert.rejects(createReviewSummaryComplete({})(request), /MODEL_NOT_CONFIGURED/)
  const unconfigured = gateway(() => json({}), {})
  await assert.rejects(createReviewSummaryComplete({ modelGateway: unconfigured.modelGateway })(request), /AI_NOT_CONFIGURED/)
  assert.equal(unconfigured.seen.length, 0, 'a server with no AIRouter sends nothing')
})
