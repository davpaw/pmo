import { healthAccess } from './access.js'
import { validateHealthRequest } from '../../../src/contracts/student-health.js'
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
  'highered.student-health.immunization': (context) => {
    const refused = healthAccess(context); if (refused) return refused
    const { subject } = context
    const row = service.status(subject)
    if (!row) return { found: false, message: 'No health intake is on file for this person.' }
    const wording = WORDING[row.intakeStatus] || WORDING.pending
    return { found: true, intakeStatus: row.intakeStatus, cleared: wording.cleared, message: wording.message, routedTo: row.routedTo }
  },
  /** Booked times and places only: no reason, clinician or note. The platform limits this workspace to the person and health staff. */
  'highered.student-health.appointment': (context) => {
    const refused = healthAccess(context); if (refused) return refused
    const { subject } = context
    if (!service.status(subject)) return { found: false, message: 'No health intake is on file for this person.' }
    const appointments = service.appointmentsFor(subject)
    if (!appointments) {
      const availability = service.availability()
      return { found: false, message: 'Appointments are not recorded in the data yet, so there is nothing to show.', ...(availability == null ? {} : { availability }) }
    }
    if (!appointments.upcoming.length && !appointments.past.length) return { found: false, message: 'No health appointment is on file for this person.', availability: service.availability() }
    return { found: true, next: appointments.upcoming[0] ?? null, upcoming: appointments.upcoming, past: appointments.past, availability: service.availability() }
  },
})


/** Prepare only. Booking and protected-message execution are delivered separately in 4.7.3. */
export const createStudentHealthWorkUnitHandlers = (service = createStudentHealthService()) => {
  const handlers = { ...createStudentHealthReadHandlers(service) }
  for (const suffix of ['appointment-request', 'secure-message', 'accommodation-note']) {
    const unit = `highered.student-health.${suffix}`
    handlers[unit] = (context) => {
      const refused = healthAccess(context); if (refused) return refused
      const { subject, payload = {} } = context
      const errors = validateHealthRequest(unit, payload, subject)
      if (errors.length) return { ok:false, errors }
      if (suffix === 'appointment-request') {
        if (payload.action !== 'cancel' && !(service.availability() ?? []).some((slot) => slot.id === payload.slotId)) return { ok:false, errors:['That appointment time is not available.'] }
        if (payload.action !== 'book' && !(service.appointmentsFor(subject)?.upcoming ?? []).some((visit) => visit.id === payload.appointmentId)) return { ok:false, errors:['No matching upcoming appointment belongs to this student.'] }
      }
      return { ok:true, recorded:false, proposal:{ workUnitId:unit, payload:{ ...payload, studentId:subject }, requiresApproval: suffix === 'accommodation-note' ? 'health-staff' : null }, message: suffix === 'accommodation-note' ? 'Prepared for health staff review.' : 'Prepared only. Booking and secure-message delivery are not implemented here.' }
    }
  }
  return Object.freeze(handlers)
}
