import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const WORKSPACE_ID = 'student-id'

// A published credential has no access-system list: the college did not supply one, which is not the same as none being out of sync.
const copy = (row) => ({ ...row, accessSystems: row.accessSystems ? row.accessSystems.map((entry) => ({ ...entry })) : null })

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
    syncExceptions: ({ system } = {}) => credentials.flatMap((row) => (row.accessSystems || [])
      .filter((entry) => entry.sync !== 'ok' && (!system || entry.system === system))
      .map((entry) => ({ studentId: row.studentId, system: entry.system, sync: entry.sync }))),
  })
}

export * from './service.js'
export * from './published.js'

export const studentIdPackage = Object.freeze({
  name: '@highered/student-id',
  scope: 'institution',
  title: 'Student ID',
  summary: 'credential status, photo review and access-system sync exceptions.',
  policies: ['Read-only over the synthetic dataset; projections omit what a role is not entitled to see.'],
})

export default studentIdPackage
export * from './actions.js'
export * from './events.js'
export * from './decisions.js'
