import { createStudentHealthService } from './index.js'

/**
 * Status only. The platform already limits this workspace to the person and
 * health staff; the answer below holds no diagnosis, visit reason or note.
 */
const WORDING = Object.freeze({
  complete: { cleared: true, message: 'Your immunization requirement is met.' },
  pending: { cleared: false, message: 'Your immunization record is being reviewed.' },
  overdue: { cleared: false, message: 'A record is still needed to meet the immunization requirement. Student Health Services can tell you which one.' },
})

export const createStudentHealthReadHandlers = (service = createStudentHealthService()) => Object.freeze({
  'highered.student-health.immunization': ({ subject }) => {
    const row = service.status(subject)
    if (!row) return { found: false, message: 'No health intake is on file for this person.' }
    const wording = WORDING[row.intakeStatus] || WORDING.pending
    return { found: true, intakeStatus: row.intakeStatus, cleared: wording.cleared, message: wording.message, routedTo: row.routedTo }
  },
  /** Booked times and places only: no reason, clinician or note. The platform limits this workspace to the person and health staff. */
  'highered.student-health.appointment': ({ subject }) => {
    if (!service.status(subject)) return { found: false, message: 'No health intake is on file for this person.' }
    const appointments = service.appointmentsFor(subject)
    if (!appointments) return { found: false, message: 'Appointments are not recorded in the data yet, so there is nothing to show.' }
    if (!appointments.upcoming.length && !appointments.past.length) return { found: false, message: 'No health appointment is on file for this person.' }
    return { found: true, next: appointments.upcoming[0] ?? null, upcoming: appointments.upcoming, past: appointments.past }
  },
})
