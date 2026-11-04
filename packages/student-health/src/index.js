import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const WORKSPACE_ID = 'student-health'

// Status only. Intake content, diagnoses and visit reasons are never held here.
const status = (row) => ({ studentId: row.studentId, intakeStatus: row.intakeStatus, immunizationCleared: row.immunizationCleared, routedTo: row.routedTo })

const APPOINTMENT_KINDS = Object.freeze(['clinic', 'telehealth', 'immunization'])
const APPOINTMENT_STATUSES = Object.freeze(['scheduled', 'completed', 'cancelled'])
// Time, place, kind and state only. Never a reason, a clinician or a note, whatever a row carries.
const appointment = (row) => ({
  id: row.id,
  startsAt: row.startsAt,
  place: typeof row.place === 'string' ? row.place.slice(0, 120) : null,
  kind: APPOINTMENT_KINDS.includes(row.kind) ? row.kind : 'visit',
  status: APPOINTMENT_STATUSES.includes(row.status) ? row.status : 'scheduled',
})

export const createStudentHealthService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { healthIntakes } = base.tables
  const asOf = Date.parse(dataset.meta?.asOf ?? new Date().toISOString())
  return Object.freeze({
    ...base,
    status: (studentId) => {
      const row = healthIntakes.find((item) => item.studentId === studentId)
      return row ? status(row) : null
    },
    /**
     * Appointments for one student, from a `healthAppointments` table of { id, studentId, startsAt, place, kind, status }
     * rows. The demonstration data has no such table, so this is null until a college publishes one. Nothing about why
     * the visit is booked is held or returned.
     */
    appointmentsFor: (studentId) => {
      const rows = base.tables.healthAppointments
      if (!Array.isArray(rows)) return null
      const mine = rows.filter((row) => row.studentId === studentId && Number.isFinite(Date.parse(row.startsAt))).map(appointment)
      const upcoming = mine.filter((row) => row.status === 'scheduled' && Date.parse(row.startsAt) >= asOf).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
      const past = mine.filter((row) => !upcoming.includes(row)).sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt)).slice(0, 5)
      return { upcoming, past }
    },
    /** Available times contain no person, reason, clinician or clinical note. */
    availability: () => {
      const rows = base.tables.healthAvailability
      if (!Array.isArray(rows)) return null
      return rows.filter((row) => row.available === true && Number.isFinite(Date.parse(row.startsAt)) && Date.parse(row.startsAt) >= asOf && Date.parse(row.endsAt) > Date.parse(row.startsAt))
        .map((row) => ({ id: row.id, startsAt: row.startsAt, endsAt: row.endsAt, place: typeof row.place === 'string' ? row.place.slice(0,120) : null, kind: APPOINTMENT_KINDS.includes(row.kind) ? row.kind : 'visit' }))
        .sort((a,b) => Date.parse(a.startsAt)-Date.parse(b.startsAt))
    },
    /** Counts by intake status, without names or ids. */
    summary: () => {
      const byStatus = {}
      for (const row of healthIntakes) byStatus[row.intakeStatus] = (byStatus[row.intakeStatus] || 0) + 1
      return { byStatus, immunizationOpen: healthIntakes.filter((row) => !row.immunizationCleared).length }
    },
    /** Student ids whose intake is overdue, for staff outreach that already holds access to the roster. */
    overdue: () => healthIntakes.filter((row) => row.intakeStatus === 'overdue').map(status),
  })
}

export * from './handlers.js'
export * from './access.js'
export * from './pilot-data.js'
export * from './pilot-workflow.js'

export const studentHealthPackage = Object.freeze({
  name: '@highered/student-health',
  scope: 'institution',
  title: 'Student health',
  summary: 'intake and immunization status only, with no clinical detail.',
  policies: ['Read-only over the synthetic dataset; projections omit what a role is not entitled to see.'],
})

export default studentHealthPackage
export * from './actions.js'
