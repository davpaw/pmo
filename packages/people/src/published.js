import { defaultDataset } from '@highered/synthetic-data'
import { createPeopleService } from './index.js'
import { createPeopleDirectory, createPeopleReadHandlers } from './service.js'

/**
 * Published staff, role assignments and advising relationships, read by the people service.
 *
 * What a college publishes replaces the demonstration tables for the same entities; a table nothing was published for
 * stays as it was, so a pilot with no loaded data still shows the demonstration data. The staff import carries one
 * `name`, which is split at the first space for the first and last name the directory shows.
 */
const startOfDay = (date) => `${date}T00:00:00.000Z`

export const staffFromPublished = (source) => source.datasetRows('staff').map((row) => {
  const [first, ...rest] = String(row.name).trim().split(/\s+/)
  return { id: String(row.staff_id), name: { first, last: rest.join(' ') }, email: String(row.email), role: String(row.role), school: row.department ? String(row.department) : null }
})

export const roleAssignmentsFromPublished = (source) => source.datasetRows('role_assignments').map((row) => ({
  id: `RA-${row.staff_id}-${row.role}-${row.scope}`, staffId: String(row.staff_id), role: String(row.role), scope: String(row.scope),
  grantedAt: row.granted_date ? startOfDay(row.granted_date) : null, expiresAt: row.expires_date ? startOfDay(row.expires_date) : null, status: String(row.status).toLowerCase(),
}))

export const advisorRelationshipsFromPublished = (source) => source.datasetRows('advising_relationships').map((row) => ({
  id: `AR-${row.student_id}-${row.advisor_id}`, studentId: String(row.student_id), advisorId: String(row.advisor_id),
  reason: row.kind === 'interim' ? 'Interim advising' : 'Advising', expiresAt: row.end_date ? String(row.end_date) : null, status: String(row.status).toLowerCase(),
}))

/** The people tables from what a customer published; null where none of the three was. */
export const peopleTablesFromPublished = (source) => {
  const staff = staffFromPublished(source)
  const roleAssignments = roleAssignmentsFromPublished(source)
  const advisorRelationships = advisorRelationshipsFromPublished(source)
  if (!staff.length && !roleAssignments.length && !advisorRelationships.length) return null
  return { staff, roleAssignments, advisorRelationships }
}

export const PEOPLE_PUBLISHED_ENTITIES = Object.freeze(['staff', 'role_assignments', 'advising_relationships'])

let baseDataset
const demonstrationDataset = () => (baseDataset ||= defaultDataset())

const NOT_LOADED = Object.freeze({ found: false, notLoaded: true, message: 'Staff records are not loaded yet.' })

/** Read handlers over what was published, over the demonstration data, or "not loaded" when demonstration is off. */
export const createPeopleReadHandlersFromPublished = (source, { demonstration = true, dutyMatrix } = {}) => {
  const tables = source ? peopleTablesFromPublished(source) : null
  if (!tables && !demonstration) {
    const shape = createPeopleReadHandlers()
    return Object.freeze({
      'highered.people.directory': { roles: shape['highered.people.directory'].roles, run: () => ({ ...NOT_LOADED, entries: [] }) },
      'highered.people.profile': () => ({ ...NOT_LOADED }),
      'highered.people.review-schedule': { roles: shape['highered.people.review-schedule'].roles, run: () => ({ ...NOT_LOADED, schedule: [], expired: [], expiring: [] }) },
    })
  }
  const base = demonstrationDataset()
  return createPeopleReadHandlers(createPeopleDirectory(createPeopleService(tables ? { ...base, tables: { ...base.tables, ...tables } } : base, { dutyMatrix }), { dutyMatrix }))
}
