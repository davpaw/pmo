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
})
