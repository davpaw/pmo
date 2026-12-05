import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export * from './review.js'
export * from './records.js'
export * from './handlers.js'
export * from './shell.js'

export const WORKSPACE_ID = 'compliance'

export const createComplianceService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { obligations, attestations } = base.tables
  return Object.freeze({
    ...base,
    obligations: ({ status, regulation } = {}) => obligations.filter((item) => (!status || item.status === status) && (!regulation || item.regulation === regulation)).map((item) => ({ ...item })),
    attestations: ({ obligationId, staffId, status } = {}) => attestations
      .filter((item) => (!obligationId || item.obligationId === obligationId) && (!staffId || item.staffId === staffId) && (!status || item.status === status))
      .map((item) => ({ ...item })),
    /** Completion counts per obligation, without listing staff. */
    completion: () => obligations.map((item) => {
      const rows = attestations.filter((row) => row.obligationId === item.id)
      const complete = rows.filter((row) => row.status === 'complete').length
      return { obligationId: item.id, name: item.name, assigned: rows.length, complete, outstanding: rows.length - complete, dueAt: item.dueAt }
    }),
    dueBefore: (isoTime) => obligations.filter((item) => item.dueAt <= isoTime).map((item) => ({ ...item })),
  })
}

export const compliancePackage = Object.freeze({
  name: '@highered/compliance',
  scope: 'institution',
  title: 'Compliance',
  summary: 'obligations, attestations and overdue follow-up.',
  policies: [
    'Reads are read-only over the synthetic dataset; projections omit what a role is not entitled to see.',
    'Consent, disclosures, incidents, retention holds and evidence exports change only as the executor of an approved proposal, and every disclosure is audited.',
  ],
})

export default compliancePackage

export * from './published.js'

export * from './actions.js'
