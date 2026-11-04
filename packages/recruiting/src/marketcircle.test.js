import test from 'node:test'
import assert from 'node:assert/strict'
import { createMarketCircleDelivery, createRecruitingAudienceFeed } from './marketcircle.js'
const now = Date.parse('2026-10-26T12:00:00Z')
test('audience approval uses the MarketCircle draft contract and rechecks source consent before sending', async () => {
  const records = [{ id: 'campaign-1', channel: 'email', prospects: [{ id: 'p1', consent: true, duplicate: false }, { id: 'p2', consent: false, duplicate: false }, { id: 'p3', consent: true, duplicate: true }] }]
  const service = createRecruitingAudienceFeed({ now: () => now, read: async () => ({ ok: true, data: { schema: 'highered.recruiting.audiences.v1', asOf: new Date(now).toISOString(), records } }) })
  const sent = []
  const deliver = createMarketCircleDelivery({ service, now: () => now, send: async (...args) => { sent.push(args); return { ok: true } } })
  const proposal = { id: 'proposal-1', status: 'approved', steps: [{ workUnitId: 'highered.recruiting.campaign', payload: { campaignId: 'campaign-1', prospectIds: ['untrusted'] } }] }
  const grant = { proposalId: proposal.id, status: 'approved', approvedBy: ['manager'], workUnitIds: ['highered.recruiting.campaign'], decision: { executable: true }, expiresAt: new Date(now + 60000).toISOString() }
  assert.equal((await deliver({ proposal, grant: null })).ok, false)
  assert.equal(sent.length, 0)
  assert.equal((await deliver({ proposal, grant })).ok, true)
  assert.equal(sent[0][1].operation, 'campaign_draft_initialize')
  assert.deepEqual(sent[0][1].campaignContext.approvedAudience, ['p1'])
  records[0].prospects[0].consent = false
  assert.equal((await deliver({ proposal, grant })).code, 'no_consented_audience')
  assert.equal(sent.length, 1)
})
