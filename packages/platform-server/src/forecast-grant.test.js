import test from 'node:test'
import assert from 'node:assert/strict'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { WORKSPACE_ACCESS_BY_ROLE } from './auth.js'
import { createHarness } from './test-harness.js'

/**
 * Step 8.16.4: the executive runs the enrollment forecast and keeps two scenarios of their own, and nothing else in enrollment.
 * Two layers decide: the role's workspace scopes (auth.js) and the published access policy, which names the three units.
 */
const unit = (key) => GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.id === `highered.enrollment.${key}`)
const READS = ['forecast', 'saved-scenarios', 'forecast-sentence']
const harness = () => createHarness({ apiOptions: { readHandlers: Object.fromEntries(GW_MCP_WORK_UNIT_REGISTRY.filter((item) => item.effect === 'read').map((item) => [item.id, () => ({ found: true })])) } })
const read = (h, who, key) => h.call(who, 'GET', unit(key).api.path, { query: { subject: who, accessReason: 'Enrollment planning' } })
const file = (h, who, key, payload) => h.call(who, 'POST', unit(key).api.path, { body: { subject: who, accessReason: 'Enrollment planning', goal: 'Save my scenario', payload } })

test('the three units are registered, the save is self-service for the executive, and the executive holds the enrollment workspace', () => {
  assert.equal(unit('forecast').effect, 'read'); assert.equal(unit('saved-scenarios').effect, 'read'); assert.equal(unit('forecast-scenario').effect, 'propose')
  assert.ok(WORKSPACE_ACCESS_BY_ROLE.executive.includes('enrollment'))
})

test('the executive reads the forecast and their saved scenarios and may file a save', async () => {
  const h = harness()
  for (const key of READS) assert.equal((await read(h, 'exec-1', key)).status, 200, key)
  const saved = await file(h, 'exec-1', 'forecast-scenario', { label: 'More aid', settings: { aidPct: 44, outreach: 1, sections: 0 } })
  assert.equal(saved.status, 202, JSON.stringify(saved.body))
})

test('the executive reaches no other enrollment unit: offers, the yield scenario and every enrollment proposal are refused', async () => {
  const h = harness()
  for (const key of ['offer', 'matriculation', 'yield-scenario']) assert.equal((await read(h, 'exec-1', key)).status, 403, key)
  for (const key of ['offer-strategy', 'acceptance', 'deposit', 'onboarding-task']) assert.equal((await file(h, 'exec-1', key, {})).status, 403, key)
})

test('other roles that are not named by the policy are refused the forecast and the save', async () => {
  const h = harness()
  for (const who of ['author-1', 'dean-1', 'parking-1', 'curriculum-1']) {
    assert.equal((await read(h, who, 'forecast-sentence')).status, 403, `${who} sentence`)
    assert.equal((await read(h, who, 'forecast')).status, 403, `${who} forecast`)
    assert.equal((await file(h, who, 'forecast-scenario', { label: 'x', settings: { aidPct: 38, outreach: 1, sections: 0 } })).status, 403, `${who} save`)
  }
})

test('the executive cannot read another person\'s saved scenarios', async () => {
  const h = harness()
  assert.equal((await h.call('exec-1', 'GET', unit('saved-scenarios').api.path, { query: { subject: 'student-1', accessReason: 'Enrollment planning' } })).status, 403)
})
