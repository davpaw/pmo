import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

import { resolveAdmissionsCriteria } from '../../../src/contracts/front-door-policies.js'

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
    /** External hand-offs for admitted applicants: Canvas course setup and credential evaluation. */
    handoffs: () => applications
      .filter((app) => app.stage === 'admitted')
      .map((app) => ({ applicationId: app.id, canvas: 'pending', credentialEvaluation: 'pending' })),
    canvasHandoffs: function () { return this.handoffs().map(({ applicationId, canvas }) => ({ applicationId, status: canvas })) },
    credentialEvaluations: function () { return this.handoffs().map(({ applicationId, credentialEvaluation }) => ({ applicationId, status: credentialEvaluation })) },
    readerLoad: () => {
      const load = {}
      for (const app of applications.filter((item) => OPEN_STAGES.includes(item.stage))) load[app.readerId] = (load[app.readerId] || 0) + 1
      return load
    },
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
        return { stages, stage, total: rows.length, rows: rows.slice(0, QUEUE_ROW_LIMIT), readerLoad: service.readerLoad(), missingDocuments: service.missingDocuments().length }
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
