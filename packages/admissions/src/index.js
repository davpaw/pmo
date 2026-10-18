import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const WORKSPACE_ID = 'admissions'
const OPEN_STAGES = ['in-review', 'decision-ready', 'missing-documents']

// Applicant names are left out of queue rows; a reader opens one file at a time.
const summary = (app) => ({ id: app.id, stage: app.stage, term: app.term, intendedMajor: app.intendedMajor, submittedAt: app.submittedAt, missing: [...app.missing], readerId: app.readerId })

export const createAdmissionsService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { applications, decisions, offers } = base.tables
  return Object.freeze({
    ...base,
    queue: ({ stage, readerId } = {}) => applications.filter((app) => (!stage || app.stage === stage) && (!readerId || app.readerId === readerId)).map(summary),
    application: (id) => {
      const app = applications.find((item) => item.id === id)
      if (!app) return null
      return { ...summary(app), documents: { ...app.documents }, decision: decisions.find((item) => item.applicationId === id) || null, offer: offers.find((item) => item.applicationId === id) || null }
    },
    missingDocuments: () => applications.filter((app) => app.missing.length).map((app) => ({ applicationId: app.id, missing: [...app.missing], readerId: app.readerId })),
    readerLoad: () => {
      const load = {}
      for (const app of applications.filter((item) => OPEN_STAGES.includes(item.stage))) load[app.readerId] = (load[app.readerId] || 0) + 1
      return load
    },
  })
}
