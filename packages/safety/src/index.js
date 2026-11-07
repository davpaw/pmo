import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const WORKSPACE_ID = 'safety'
const CLOSED = new Set(['closed', 'resolved'])

// Restricted projection: category, building and reported time stay in the source record.
const project = (incident) => ({ id: incident.id, severity: incident.severity, status: incident.status, responderId: incident.responderId, followUpDueAt: incident.followUpDueAt, disclosure: incident.disclosure })

export const createSafetyService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { incidents } = base.tables
  const open = () => incidents.filter((incident) => !CLOSED.has(incident.status))
  return Object.freeze({
    ...base,
    openIncidents: ({ severity, responderId } = {}) => open().filter((item) => (!severity || item.severity === severity) && (!responderId || item.responderId === responderId)).map(project),
    overdueFollowUps: () => open().filter((item) => item.followUpDueAt && item.followUpDueAt < base.asOf).map(project),
    responderLoad: () => {
      const load = {}
      for (const incident of open()) load[incident.responderId] = (load[incident.responderId] || 0) + 1
      return load
    },
  })
}
export * from './escalation.js'
export * from './events.js'
export * from './decisions.js'

export const safetyPackage = Object.freeze({
  name: '@highered/safety',
  scope: 'institution',
  title: 'Safety',
  summary: 'incident status and responder follow-up with restricted disclosure; no category or location detail.',
  policies: ['Read-only over the synthetic dataset; projections omit what a role is not entitled to see.'],
})

export default safetyPackage
