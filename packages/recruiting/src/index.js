import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'
import { DEFAULT_TARGET_KINDS, buildAudience, pipelineFor } from './targets.js'

export * from './targets.js'

export const WORKSPACE_ID = 'recruiting'

// Prospect rows omit names and school; campaigns work from territory, source and consent.
const summary = (prospect) => ({ id: prospect.id, territory: prospect.territory, source: prospect.source, intendedMajor: prospect.intendedMajor, stage: prospect.stage, duplicateOf: prospect.duplicateOf })

export const createRecruitingService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { prospects, campaigns } = base.tables
  return Object.freeze({
    ...base,
    prospects: ({ territory, source, major } = {}) => prospects
      .filter((item) => (!territory || item.territory === territory) && (!source || item.source === source) && (!major || item.intendedMajor.includes(major)))
      .map(summary),
    duplicates: () => prospects.filter((item) => item.duplicateOf).map(summary),
    /** The built-in target kinds. A caller with its own configuration passes that kind to the two methods below. */
    targetKinds: () => DEFAULT_TARGET_KINDS,
    audienceForKind: (kind, channel) => buildAudience(kind, base.tables, channel),
    pipelineForKind: (kind) => pipelineFor(kind, base.tables),
    campaigns: () => campaigns.map((campaign) => ({ ...campaign, filter: { ...campaign.filter } })),
    /** Yield by territory: applications joined to prospects, so planning sees where demand comes from. */
    yieldByTerritory: () => {
      const rows = {}
      for (const prospect of prospects) {
        rows[prospect.territory] ||= { territory: prospect.territory, prospects: 0, applications: 0, admitted: 0, accepted: 0 }
        rows[prospect.territory].prospects += 1
      }
      for (const application of base.tables.applications) {
        const prospect = prospects.find((item) => item.id === application.prospectId)
        if (!prospect) continue
        const row = rows[prospect.territory]
        if (!row) continue
        row.applications += 1
        if (application.stage === 'admitted') row.admitted += 1
      }
      for (const offer of base.tables.offers) {
        const application = base.tables.applications.find((item) => item.id === offer.applicationId)
        const prospect = application ? prospects.find((item) => item.id === application.prospectId) : null
        if (prospect && offer.status === 'accepted') rows[prospect.territory].accepted += 1
      }
      return Object.values(rows)
    },
    funnelByTerritory: function () { return this.yieldByTerritory() },
    territoryYield: function () { return this.yieldByTerritory() },
    /** Who a campaign may contact: its filter, minus duplicates, minus anyone who has not consented to the channel. */
    audience: (campaignId) => {
      const campaign = campaigns.find((item) => item.id === campaignId)
      if (!campaign) return null
      const { majorContains, territory, source } = campaign.filter
      const matched = prospects.filter((item) => (!majorContains || item.intendedMajor.includes(majorContains)) && (!territory || item.territory === territory) && (!source || item.source === source))
      const unique = matched.filter((item) => !item.duplicateOf)
      const consented = unique.filter((item) => item.consent[campaign.channel === 'sms' ? 'sms' : 'email'])
      return { campaignId, channel: campaign.channel, matched: matched.length, excludedDuplicates: matched.length - unique.length, excludedNoConsent: unique.length - consented.length, size: consented.length, prospectIds: consented.map((item) => item.id) }
    },
  })
}

const RECRUITING_ROLES = ['recruiter', 'enrollment-manager', 'institution-admin']

/** Recruiting reads are staff-only. A cohort is a count, and a prospect row has no name or school. */
export const createRecruitingReadHandlers = (service = createRecruitingService()) => Object.freeze({
  'highered.recruiting.prospect-profile': {
    roles: RECRUITING_ROLES,
    run: ({ query = {} }) => {
      const prospect = service.tables.prospects.find((item) => item.id === query.prospectId)
      if (!prospect) return { found: false, message: 'No prospect with that id.' }
      return { found: true, prospect: { id: prospect.id, territory: prospect.territory, source: prospect.source, intendedMajor: prospect.intendedMajor, stage: prospect.stage, duplicateOf: prospect.duplicateOf, consent: { ...prospect.consent } } }
    },
  },
  'highered.recruiting.cohort': {
    roles: RECRUITING_ROLES,
    run: ({ query = {} }) => {
      if (query.campaignId) {
        const audience = service.audience(query.campaignId)
        if (!audience) return { found: false, message: 'No campaign with that id.' }
        const { prospectIds, ...counts } = audience
        return { found: true, ...counts }
      }
      if (query.targetKind) {
        const kind = service.targetKinds().find((item) => item.id === query.targetKind)
        if (!kind) return { found: false, message: 'No target kind with that id.' }
        const channel = query.channel || kind.channels[0]
        const audience = service.audienceForKind(kind, channel)
        if (!audience.ok) return { found: false, message: audience.message }
        const { ids, ...counts } = audience
        return { found: true, ...counts, pipeline: service.pipelineForKind(kind).stages }
      }
      const rows = service.prospects({ territory: query.territory, source: query.source, major: query.major })
      const byStage = {}
      for (const row of rows) byStage[row.stage] = (byStage[row.stage] || 0) + 1
      return { found: true, size: rows.length, byStage }
    },
  },
})

export const recruitingPackage = Object.freeze({
  name: '@highered/recruiting',
  scope: 'institution',
  title: 'Recruiting',
  summary: 'prospects, territories, duplicates and consent-aware campaign audiences.',
  policies: ['Read-only over the synthetic dataset; projections omit what a role is not entitled to see.'],
})

export default recruitingPackage
