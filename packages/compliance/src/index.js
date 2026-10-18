import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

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
