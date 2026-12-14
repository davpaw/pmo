import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'
import { DEFAULT_TARGET_KINDS, buildAudience, pipelineFor } from './targets.js'
import { createCohortBuilderService } from './cohort-builder.js'

export * from './targets.js'
export * from './cohort-builder.js'
export * from './campaign-package.js'
export * from './campaign-dispatch.js'
export * from './campaign-library.js'
export * from './campaign-report.js'

export const WORKSPACE_ID = 'recruiting'

// Prospect rows omit names and school; campaigns work from territory, source and consent.
const summary = (prospect) => ({ id: prospect.id, territory: prospect.territory, source: prospect.source, intendedMajor: prospect.intendedMajor, stage: prospect.stage, duplicateOf: prospect.duplicateOf })

export const createRecruitingService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { prospects, campaigns } = base.tables
  const cohorts = createCohortBuilderService({ prospects, termSummaries: base.tables.termSummaries, freshness: () => ({ asOf: base.asOf, dataset: base.dataset }) })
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
    /** Aggregate the application/offer join; orphan records are never invented as conversions. */
    yieldByTerritory: ({ term } = {}) => {
      const rows = new Map()
      const byProspect = new Map(prospects.filter((p) => !p.duplicateOf).map((p) => [p.id, p]))
      for (const p of byProspect.values()) {
        if (!rows.has(p.territory)) rows.set(p.territory, { territory: p.territory, prospects: 0, applications: 0, admitted: 0, offers: 0, accepted: 0 })
        rows.get(p.territory).prospects++
      }
      const byApplication = new Map()
      for (const app of base.tables.applications) {
        const prospect = byProspect.get(app.prospectId)
        if (!prospect || (term && app.term !== term)) continue
        const row = rows.get(prospect.territory)
        row.applications++
        if (app.stage === 'admitted') row.admitted++
        byApplication.set(app.id, row)
      }
      for (const offer of base.tables.offers) {
        const row = byApplication.get(offer.applicationId)
        if (!row) continue
        row.offers++
        if (offer.status === 'accepted') row.accepted++
      }
      return [...rows.values()].sort((a, b) => String(a.territory).localeCompare(String(b.territory))).map((row) => ({ ...row, applicationRate: row.prospects ? row.applications / row.prospects : null, yieldRate: row.offers ? row.accepted / row.offers : null }))
    },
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
    cohortPreview: (input) => cohorts.preview(input),
    publishCohort: (input) => cohorts.publish(input),
    cohortById: (id) => cohorts.byId(id),
    cohorts: () => cohorts.list(),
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
      if (query.yieldByTerritory) return { found: true, rows: service.yieldByTerritory({ term: query.term }) }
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

export { createMarketCircleDelivery, createRecruitingAudienceFeed } from './marketcircle.js'
