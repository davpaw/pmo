import { validateCampusFeed } from '../../../src/contracts/campus-connections.js'
import { buildMarketCircleRequest } from '../../../src/contracts/marketcircle.js'

/** Recompute the consented audience at delivery, never reuse ids or consent supplied by the caller. */
export const createMarketCircleDelivery = ({ service, send, now = Date.now } = {}) => async ({ proposal, grant } = {}) => {
  const step = proposal?.steps?.find((s) => s.workUnitId === 'highered.recruiting.campaign')
  if (!step || !grant || grant.proposalId !== proposal.id || proposal.status !== 'approved' || grant.status !== 'approved' || !grant.approvedBy?.length || !grant.workUnitIds?.includes(step.workUnitId) || !grant.decision?.executable || !(Date.parse(grant.expiresAt) > now())) return { ok: false, code: 'approval_required' }
  const audience = await service.audience(step.payload?.campaignId)
  if (!audience || !audience.size) return { ok: false, code: 'no_consented_audience' }
  const request = buildMarketCircleRequest({ operation: 'campaign_draft_initialize', campaignContext: { campaignId: audience.campaignId, channel: audience.channel, cohortSummary: { size: audience.size }, approvedAudience: [...audience.prospectIds] } })
  return send('marketcircle', { ...request, approval: grant }, `${proposal.id}:${proposal.version || 1}:marketcircle`)
}

/** A college-owned audience source supplies the current consent per channel, not contact addresses. */
export const createRecruitingAudienceFeed = ({ read, now = Date.now } = {}) => ({
  audience: async (campaignId) => {
    try {
      const snapshot = await read()
      if (!snapshot?.ok || validateCampusFeed('audiences', snapshot.data, { now: now() }).length) return null
      const campaign = snapshot.data.records.find((r) => r.id === campaignId)
      if (!campaign) return null
      const prospects = campaign.prospects.filter((p) => p.consent && !p.duplicate)
      return { campaignId, channel: campaign.channel, size: prospects.length, prospectIds: prospects.map((p) => p.id) }
    } catch { return null }
  },
})
