import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const WORKSPACE_ID = 'student-id'

const copy = (row) => ({ ...row, accessSystems: row.accessSystems.map((entry) => ({ ...entry })) })

export const createStudentIdService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { credentials } = base.tables
  return Object.freeze({
    ...base,
    credential: (studentId) => {
      const row = credentials.find((item) => item.studentId === studentId)
      return row ? copy(row) : null
    },
    photoQueue: (photoStatus) => credentials.filter((row) => row.photoStatus === photoStatus).map(copy),
    /** One row per access system that is out of sync with the credential. */
    syncExceptions: ({ system } = {}) => credentials.flatMap((row) => row.accessSystems
      .filter((entry) => entry.sync !== 'ok' && (!system || entry.system === system))
      .map((entry) => ({ studentId: row.studentId, system: entry.system, sync: entry.sync }))),
  })
}

export * from './service.js'
