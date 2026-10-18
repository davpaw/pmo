import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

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
    campaigns: () => campaigns.map((campaign) => ({ ...campaign, filter: { ...campaign.filter } })),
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
