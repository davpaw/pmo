import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

import { resolveAdmissionsCriteria } from '../../../src/contracts/front-door-policies.js'
import { ADMISSIONS_EVALUATION_POLICIES, ADMISSIONS_SCHOOLS, admissionsCohortAnalytics, admissionsScoringRubric, admissionsSchoolFor, evaluateAdmissionsApplication, runAdmissionsEvaluationWorkflow } from './evaluation.js'
export { OFFER_COMPOSITION_VERSION, OFFER_STATUSES, composeAdmissionsOffer, offerNextStepsForStatus, validateOfferComposition } from './offer-composition.js'
export { ADMISSIONS_DECISION_UNIT, ADMISSIONS_REVIEW_OUTCOMES, admissionsReviewRubric, cohortDockets, cohortOf, decisionHandoff, openAdmissionsReview } from './review.js'

export const WORKSPACE_ID = 'admissions'
const OPEN_STAGES = ['in-review', 'decision-ready', 'missing-documents']

// Applicant names are left out of queue rows; a reader opens one file at a time.
const summary = (app) => ({ id: app.id, stage: app.stage, term: app.term, intendedMajor: app.intendedMajor, submittedAt: app.submittedAt, missing: [...app.missing], readerId: app.readerId })

export const createAdmissionsService = (dataset = defaultDataset(), { criteria = {} } = {}) => {
  const decisionCriteria = resolveAdmissionsCriteria(criteria)
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { applications, decisions, offers } = base.tables
  return Object.freeze({
    ...base,
    decisionCriteria,
    queue: ({ stage, readerId } = {}) => applications.filter((app) => (!stage || app.stage === stage) && (!readerId || app.readerId === readerId)).map(summary),
    application: (id) => {
      const app = applications.find((item) => item.id === id)
      if (!app) return null
      return { ...summary(app), documents: { ...app.documents }, decision: decisions.find((item) => item.applicationId === id) || null, offer: offers.find((item) => item.applicationId === id) || null }
    },
    missingDocuments: () => applications.filter((app) => app.missing.length).map((app) => ({ applicationId: app.id, missing: [...app.missing], readerId: app.readerId })),
    /** Local hand-off proposals carry no credential, destination URL or delivery claim. */
    handoffs: ({ applicationId } = {}) => applications
      .filter((app) => app.stage === 'admitted' && (!applicationId || app.id === applicationId))
      .map((app) => ({
        applicationId: app.id, term: app.term, status: 'proposal', requiresApproval: true,
        canvas: { purpose: 'Prepare onboarding access after identity and enrollment are confirmed', status: 'not-dispatched', prerequisites: ['confirmed enrollment', 'institution identity'], payload: { applicationId: app.id, term: app.term } },
        credentialEvaluation: { purpose: 'Request a human-reviewed evaluation of submitted credentials', status: 'not-dispatched', prerequisites: ['document access authorization', 'evaluator review'], payload: { applicationId: app.id, term: app.term, documentTypes: Object.keys(app.documents || {}).filter((key) => app.documents[key]) } },
      })),
    readerLoad: () => {
      const load = {}
      for (const app of applications.filter((item) => OPEN_STAGES.includes(item.stage))) load[app.readerId] = (load[app.readerId] || 0) + 1
      return load
    },
    evaluationPolicies: () => ADMISSIONS_EVALUATION_POLICIES.map((policy) => ({ ...policy })),
    scoringRubric: () => admissionsScoringRubric(),
    runScheduledEvaluation: ({ now } = {}) => runAdmissionsEvaluationWorkflow({ applications, schools: ADMISSIONS_SCHOOLS, now }),
    rankedApplicants: ({ limit = 50 } = {}) => applications.map((app) => ({ applicationId: app.id, ...evaluateAdmissionsApplication(app) })).sort((a, b) => b.score - a.score || String(a.applicationId).localeCompare(String(b.applicationId))).slice(0, limit),
    cohortAnalytics: ({ minimumVisibleCount = 10 } = {}) => admissionsCohortAnalytics({ applications, minimumVisibleCount }),
  })
}

const QUEUE_ROLES = ['admissions-reader', 'admissions-director', 'institution-admin']
const QUEUE_ROW_LIMIT = 50
const findFor = (applications, subject) => applications.find((app) => app.prospectId === subject || app.id === subject) || null

/**
 * Read handlers for the platform API, keyed by work-unit id. An applicant reaches
 * only their own file (the platform resolves `subject`); the queue is staff-only and
 * carries no applicant names.
 */
export const createAdmissionsReadHandlers = (service = createAdmissionsService()) => {
  const { applications, decisions } = service.tables
  return Object.freeze({
    'highered.admissions.application-status': ({ subject }) => {
      const app = findFor(applications, subject)
      if (!app) return { found: false, message: 'No application is on file for this person.' }
      const decision = decisions.find((item) => item.applicationId === app.id)
      return {
        found: true, applicationId: app.id, term: app.term, intendedMajor: app.intendedMajor, stage: app.stage, submittedAt: app.submittedAt,
        missing: [...app.missing], decision: decision ? { outcome: decision.outcome, decidedAt: decision.decidedAt } : null,
        nextStep: app.missing.length ? `Upload your ${app.missing.join(' and ')}.` : decision ? 'Your decision is recorded.' : 'Your file is complete and waiting for review.',
      }
    },
    'highered.admissions.requirements': ({ subject }) => {
      const app = findFor(applications, subject)
      const requiredDocuments = Object.keys((app || applications[0])?.documents || {})
      return { decisionCriteria: service.decisionCriteria, term: (app || applications[0])?.term || null, requiredDocuments, received: app ? requiredDocuments.filter((doc) => app.documents[doc]) : [], missing: app ? [...app.missing] : [] }
    },
    'highered.admissions.queue': {
      roles: QUEUE_ROLES,
      run: ({ query = {} }) => {
        const stages = {}
        for (const app of applications) stages[app.stage] = (stages[app.stage] || 0) + 1
        const stage = typeof query.stage === 'string' && query.stage ? query.stage : 'decision-ready'
        const rows = service.queue({ stage })
        return { ...(query.handoffs ? { handoffs: service.handoffs({ applicationId: query.applicationId }).slice(0, QUEUE_ROW_LIMIT) } : {}), stages, stage, total: rows.length, rows: rows.slice(0, QUEUE_ROW_LIMIT), readerLoad: service.readerLoad(), missingDocuments: service.missingDocuments().length }
      },
    },
  })
}

export const admissionsPackage = Object.freeze({
  name: '@highered/admissions',
  scope: 'institution',
  title: 'Admissions',
  summary: 'application queue, completeness, decisions and reader load.',
  policies: ['Read-only over the synthetic dataset; projections omit what a role is not entitled to see.'],
})

export default admissionsPackage

export { createAdmissionsLifecycleOwner } from './lifecycle.js'
