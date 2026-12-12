import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

import { observedCohorts, planTerms } from './planning.js'
import { forecastAnswer } from './forecast.js'
export * from './forecast.js'
export * from './forecast-sentence.js'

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
    /** Default scenario remains compatible; explicit options select independent term plans. */
    scenarios: (options = {}) => {
      if (typeof options === 'number' || options.terms !== undefined) return planTerms(applications, offers, base.answer().data.assumptions, options)
      const { assumptions, scenarioA, scenarioB, accepted, open, addedAidCents } = base.answer().data
      return { assumptions, scenarioA, scenarioB, accepted, open, addedAidCents }
    },
    multiTermScenarios: (options = 2) => planTerms(applications, offers, base.answer().data.assumptions, options),
    observedYield: () => ({ cohorts: observedCohorts(applications, offers), asOf: base.asOf }),

  })
}

const ENROLLMENT_ROLES = ['enrollment-manager', 'admissions-director', 'institution-admin']
/** The forecast is aggregate counts and modeled figures only; the executive may run it, and reads no other enrollment unit. */
const FORECAST_ROLES = [...ENROLLMENT_ROLES, 'executive']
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
  'highered.enrollment.forecast': { roles: FORECAST_ROLES, run: ({ query = {} } = {}) => forecastAnswer(query, service.asOf) },
  'highered.enrollment.yield-scenario': { roles: ENROLLMENT_ROLES, run: ({ query = {} } = {}) => query.observed ? service.observedYield() : service.scenarios(query) },
})

export const enrollmentPackage = Object.freeze({
  name: '@highered/enrollment',
  scope: 'institution',
  title: 'Enrollment',
  summary: 'offers, funnel and yield scenarios with stated assumptions.',
  policies: ['Read-only over the synthetic dataset; projections omit what a role is not entitled to see.'],
})

export default enrollmentPackage

export { createEnrollmentLifecycleOwner } from './lifecycle.js'
