import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const WORKSPACE_ID = 'enrollment'

export const createEnrollmentService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { applications, offers } = base.tables
  return Object.freeze({
    ...base,
    offers: ({ status } = {}) => offers.filter((offer) => !status || offer.status === status).map((offer) => ({ ...offer })),
    funnel: () => {
      const stages = {}
      for (const app of applications) stages[app.stage] = (stages[app.stage] || 0) + 1
      const offerStatus = {}
      for (const offer of offers) offerStatus[offer.status] = (offerStatus[offer.status] || 0) + 1
      return { applications: applications.length, stages, offers: offers.length, offerStatus }
    },
    /** Yield scenarios and the assumptions behind them. These are modeled, not observed. */
    scenarios: () => {
      const { assumptions, scenarioA, scenarioB, accepted, open, addedAidCents } = base.answer().data
      return { assumptions, scenarioA, scenarioB, accepted, open, addedAidCents }
    },
  })
}
