/** Status-only health boundary. Reuses the health agent's existing consent scope. */
export const HEALTH_CONSENT_SCOPE = 'student-health:agent'
export const HEALTH_WORK_UNITS = Object.freeze([
  'highered.student-health.appointment', 'highered.student-health.immunization',
  'highered.student-health.appointment-request', 'highered.student-health.secure-message',
  'highered.student-health.accommodation-note',
])
export const HEALTH_READ_CONSENT = Object.freeze(Object.fromEntries(HEALTH_WORK_UNITS.slice(0, 2).map((id) => [id, HEALTH_CONSENT_SCOPE])))
export const HEALTH_ACTIONS = Object.freeze(['book', 'move', 'cancel'])
export const ACCOMMODATION_KINDS = Object.freeze(['absence-note', 'accommodation'])

export const validateHealthRequest = (unit, payload, subject) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return ['A request must be an object.']
  if (!HEALTH_WORK_UNITS.includes(unit)) return ['Unknown health request.']
  const fields = unit.endsWith('.appointment-request') ? ['studentId', 'action', 'slotId', 'appointmentId'] : unit.endsWith('.accommodation-note') ? ['studentId', 'kind'] : unit.endsWith('.secure-message') ? ['studentId'] : null
  if (!fields) return ['Unknown health request.']
  const errors = Object.keys(payload).filter((key) => !fields.includes(key)).map(() => 'Clinical content and unsupported fields are not accepted.')
  if (payload.studentId !== undefined && payload.studentId !== subject) errors.push('The request must concern the consented subject.')
  if (unit.endsWith('.appointment-request')) {
    if (!HEALTH_ACTIONS.includes(payload.action)) errors.push('Choose book, move or cancel.')
    for (const field of payload.action === 'book' ? ['slotId'] : payload.action === 'move' ? ['slotId', 'appointmentId'] : ['appointmentId']) {
      if (typeof payload[field] !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(payload[field])) errors.push(`A valid ${field} is required.`)
    }
  }
  if (unit.endsWith('.accommodation-note') && !ACCOMMODATION_KINDS.includes(payload.kind)) errors.push('Choose absence-note or accommodation.')
  return errors
}
