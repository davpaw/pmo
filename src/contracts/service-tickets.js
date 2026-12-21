import { TICKET_WORK_UNIT } from './request-types.js'

/**
 * Service tickets (step 8.10.19): a student tells an office about a problem (a room issue, a device) and follows it.
 *
 * A ticket is personal data. Its text (what is wrong, where, detail, and the office's notes) is read only by the student who raised it
 * and by staff of the one office the ticket's type names; every other role, another office and another student are refused. No model
 * reads it: the ticket service is a platform service with no agent or model route, its text is never in the audit (which records ids,
 * the office, the status and the reader), and no college policy grants a model access today (G-006). Closed tickets are kept for the
 * college's retention period, set in setup (12 months when none is set), and then removed.
 */
export const SERVICE_TICKET_UNIT = TICKET_WORK_UNIT
export const TICKET_STATUSES = Object.freeze(['open', 'in-progress', 'closed'])
export const TICKET_LIMITS = Object.freeze({ what: 120, where: 120, detail: 500, note: 500, openPerStudent: 10 })
export const DEFAULT_RETENTION_MONTHS = 12
export const MAX_RETENTION_MONTHS = 120
export const MODEL_ACCESS = 'never'
/** What each party may do with a ticket. */
export const TICKET_ACCESS = Object.freeze({
  student: Object.freeze(['create', 'read-own']),
  office: Object.freeze(['read', 'note', 'close']),
  'every-other-role': Object.freeze([]),
  model: Object.freeze([]),
})

const OFFICE = /^[a-z][a-z0-9-]{1,39}$/
const ROLE = /^[a-z][a-z_-]{1,39}$/
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/

/** The text of a field, trimmed, or null when it is missing, too long or holds control characters. */
export const ticketText = (value, max) => {
  const text = typeof value === 'string' ? value.trim() : ''
  return text && text.length <= max && !CONTROL.test(text) ? text : null
}

/** Problems with what a student sends: readable strings, empty when valid. */
export const ticketInputProblems = (input) => {
  const problems = []
  if (!input || typeof input !== 'object' || Array.isArray(input)) return ['Send the ticket as what, where and detail.']
  for (const key of Object.keys(input)) if (!['typeId', 'what', 'where', 'detail'].includes(key)) problems.push(`${key} is not part of a ticket.`)
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(input.typeId ?? '')) problems.push('Choose the kind of ticket.')
  if (ticketText(input.what, TICKET_LIMITS.what) === null) problems.push(`Say what is wrong in up to ${TICKET_LIMITS.what} characters.`)
  if (ticketText(input.where, TICKET_LIMITS.where) === null) problems.push(`Say where, in up to ${TICKET_LIMITS.where} characters.`)
  if (input.detail !== undefined && input.detail !== '' && ticketText(input.detail, TICKET_LIMITS.detail) === null) problems.push(`The detail is up to ${TICKET_LIMITS.detail} characters.`)
  return problems
}

/** Problems with the office-to-role map ({ office: [role, ...] }) and the retention period the college set in setup. */
export const ticketSettingsProblems = ({ offices, retentionMonths } = {}) => {
  const problems = []
  if (!offices || typeof offices !== 'object' || Array.isArray(offices)) problems.push('Offices are a map of office id to the staff roles that read its tickets.')
  else for (const [office, roles] of Object.entries(offices)) {
    if (!OFFICE.test(office)) problems.push(`${office} is not an office id (lowercase words joined by hyphens).`)
    if (!Array.isArray(roles) || !roles.length || roles.some((role) => !ROLE.test(role ?? ''))) problems.push(`${office}: name at least one staff role.`)
  }
  if (retentionMonths !== undefined && (!Number.isInteger(retentionMonths) || retentionMonths < 1 || retentionMonths > MAX_RETENTION_MONTHS)) problems.push(`The retention period is a whole number of months from 1 to ${MAX_RETENTION_MONTHS}.`)
  return problems
}
