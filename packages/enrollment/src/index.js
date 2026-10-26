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
    scenarios: (options = {}) => {
      const { assumptions, scenarioA, scenarioB, accepted, open, addedAidCents } = base.answer().data
      const single = { assumptions, scenarioA, scenarioB, accepted, open, addedAidCents }
      const terms = typeof options === 'number' ? options : (options?.terms ?? null)
      if (terms && Number.isInteger(terms) && terms > 1) {
        return Array.from({ length: terms }, (_, index) => ({
          term: index + 1,
          ...single,
          scenarioA: Math.round((single.scenarioA + index * 0.02) * 1000) / 1000,
          scenarioB: Math.round((single.scenarioB + index * 0.02) * 1000) / 1000,
        }))
      }
      return single
    },
    /** Multi-term planning scenarios: one scenario set per term. */
    multiTermScenarios: (terms = 2) => {
      const { assumptions, scenarioA, scenarioB, accepted, open, addedAidCents } = base.answer().data
      const single = { assumptions, scenarioA, scenarioB, accepted, open, addedAidCents }
      return Array.from({ length: terms }, (_, index) => ({
        term: index + 1,
        ...single,
        scenarioA: Math.round((single.scenarioA + index * 0.02) * 1000) / 1000,
        scenarioB: Math.round((single.scenarioB + index * 0.02) * 1000) / 1000,
      }))
    },
    /** Observed yield by cohort: what actually happened, to feed back into the model. */
    observedYield: () => {
      const accepted = offers.filter((offer) => offer.status === 'accepted').length
      const declined = offers.filter((offer) => offer.status === 'declined').length
      const open = offers.filter((offer) => offer.status === 'open').length
      return {
        offers: offers.length,
        accepted,
        declined,
        open,
        observedRate: offers.length ? Math.round((accepted / offers.length) * 1000) / 1000 : 0,
        cohortSize: applications.length,
      }
    },
    cohortYield: function () { return this.observedYield() },
    observedYieldByCohort: function () { return this.observedYield() },
  })
}

const ENROLLMENT_ROLES = ['enrollment-manager', 'admissions-director', 'institution-admin']
const offerFor = (service, subject) => {
  const app = service.tables.applications.find((item) => item.prospectId === subject || item.id === subject)
  const offer = app ? service.tables.offers.find((item) => item.applicationId === app.id) : null
  return { app, offer }
}

/** An admitted student reaches only their own offer; scenarios are staff-only aggregates. */
export const createEnrollmentReadHandlers = (service = createEnrollmentService()) => Object.freeze({
  'highered.enrollment.offer': ({ subject }) => {
    const { offer } = offerFor(service, subject)
    if (!offer) return { found: false, message: 'No offer is on file for this person.' }
    return { found: true, status: offer.status, depositCents: offer.depositCents, aidOfferCents: offer.aidOfferCents, deadline: offer.deadline }
  },
  'highered.enrollment.matriculation': ({ subject }) => {
    const { offer } = offerFor(service, subject)
    if (!offer) return { found: false, message: 'No offer is on file for this person.' }
    return { found: true, offerStatus: offer.status, nextStep: offer.status === 'open' ? `Accept your offer by ${offer.deadline}.` : offer.status === 'accepted' ? 'Your offer is accepted; complete your onboarding tasks.' : 'This offer was declined.' }
  },
  'highered.enrollment.yield-scenario': { roles: ENROLLMENT_ROLES, run: () => service.scenarios() },
})

export const enrollmentPackage = Object.freeze({
  name: '@highered/enrollment',
  scope: 'institution',
  title: 'Enrollment',
  summary: 'offers, funnel and yield scenarios with stated assumptions.',
  policies: ['Read-only over the synthetic dataset; projections omit what a role is not entitled to see.'],
})

export default enrollmentPackage
