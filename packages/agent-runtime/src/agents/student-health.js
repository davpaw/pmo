import { AgentRuntimeError } from '../errors.js'
import { defineAgent, readTool, stepTool } from '../runtime.js'
import { recordCitation } from './evidence.js'

const APPOINTMENT = 'highered.student-health.appointment'
const IMMUNIZATION = 'highered.student-health.immunization'
const APPOINTMENT_REQUEST = 'highered.student-health.appointment-request'
const SECURE_MESSAGE = 'highered.student-health.secure-message'
const ACCOMMODATION_NOTE = 'highered.student-health.accommodation-note'

/** The student agrees, in their own intent, that this agent may look at their health status. */
export const STUDENT_HEALTH_CONSENT_SCOPE = 'student-health:agent'

const ACTIONS = Object.freeze(['book', 'move', 'cancel'])
const NOTE_KINDS = Object.freeze(['absence-note', 'accommodation'])
const IMMUNIZATION_STATUSES = Object.freeze(['complete', 'pending', 'overdue'])

/**
 * Clinical detail stays with health staff, so a step carries only the fields named
 * here. Anything else, a reason, a note or a message body, is refused.
 */
const onlyFields = (payload, allowed) => Object.keys(payload).filter((field) => !allowed.includes(field)).map((field) => `${field} is not an allowed field; clinical detail stays with health staff`)
const needsStudent = (payload) => (payload.studentId ? [] : ['studentId is required'])

const hasConsent = (ctx) => (ctx.intent.consentScopes || []).includes(STUDENT_HEALTH_CONSENT_SCOPE)

/** Only a student, about their own record. Health staff read another student's status directly, with a reason. */
const assertOwnRecord = (ctx, studentId) => {
  if (!studentId) throw new AgentRuntimeError('STUDENT_REQUIRED', 'studentId is required.')
  if (ctx.intent.subject.id !== studentId || !(ctx.intent.subject.roles || []).includes('student')) {
    throw new AgentRuntimeError('NOT_YOUR_RECORD', 'The health agent only works on the requesting student’s own record.')
  }
}

/** Own record and consent held. Every read tool checks it again, so a capability cannot skip it. */
const assertOwnRecordWithConsent = (ctx, studentId) => {
  assertOwnRecord(ctx, studentId)
  if (!hasConsent(ctx)) throw new AgentRuntimeError('CONSENT_REQUIRED', `Consent scope ${STUDENT_HEALTH_CONSENT_SCOPE} is needed before health status is read.`)
}

/**
 * Student health. Appointment and availability facts and an overall immunization
 * status are all this agent reads; it never sees a diagnosis, a visit reason or a
 * message body, and it never carries one. Everything that changes a record is a
 * proposal for the student's own request, or for health staff to decide.
 *
 * Every capability starts with two checks, before any read: the intent holds the
 * student-health consent scope, and the request is about the subject's own record.
 * Without consent a capability answers that consent is needed and does nothing else.
 */
const guarded = (run) => async (ctx, args = {}) => {
  assertOwnRecord(ctx, args.studentId)
  if (!hasConsent(ctx)) {
    return {
      findings: { consentRequired: true, consentScope: STUDENT_HEALTH_CONSENT_SCOPE, proposed: false },
      rationale: 'Consent to use health status is needed before anything is read or prepared.',
    }
  }
  return run(ctx, args)
}

export const studentHealthAgent = defineAgent({
  id: 'student-health-agent',
  tools: [
    // each read tool names the fields it passes on, so a richer service cannot widen what the agent sees
    readTool(APPOINTMENT, ({ studentId }, ctx) => {
      assertOwnRecordWithConsent(ctx, studentId)
      const { hasUpcoming, date, location } = ctx.services.health.appointment(studentId)
      return {
        data: { studentId, hasUpcoming: hasUpcoming === true, ...(hasUpcoming === true ? { date, location } : {}) },
        citations: [recordCitation(`health-appointment:${studentId}`, 'Health appointment on file')],
      }
    }),
    readTool(IMMUNIZATION, ({ studentId }, ctx) => {
      assertOwnRecordWithConsent(ctx, studentId)
      const { status, outstandingCount } = ctx.services.health.immunization(studentId)
      return {
        data: { studentId, status: IMMUNIZATION_STATUSES.includes(status) ? status : 'unknown', outstandingCount: Number.isInteger(outstandingCount) && outstandingCount > 0 ? outstandingCount : 0 },
        citations: [recordCitation(`health-immunization:${studentId}`, 'Immunization status')],
      }
    }),
    stepTool(APPOINTMENT_REQUEST, (payload) => [
      ...needsStudent(payload), ...onlyFields(payload, ['studentId', 'action']), ...(ACTIONS.includes(payload.action) ? [] : [`action must be one of ${ACTIONS.join(', ')}`]),
    ]),
    stepTool(SECURE_MESSAGE, (payload) => [...needsStudent(payload), ...onlyFields(payload, ['studentId'])]),
    stepTool(ACCOMMODATION_NOTE, (payload) => [
      ...needsStudent(payload), ...onlyFields(payload, ['studentId', 'kind']), ...(NOTE_KINDS.includes(payload.kind) ? [] : [`kind must be one of ${NOTE_KINDS.join(', ')}`]),
    ]),
  ],

  capabilities: {
    /** Appointment and immunization status in one read, with no clinical detail. Proposes nothing. */
    'health-status': guarded(async (ctx, { studentId }) => {
      const appointment = await ctx.read(APPOINTMENT, { studentId })
      const immunization = await ctx.read(IMMUNIZATION, { studentId })
      return {
        findings: {
          proposed: false,
          hasUpcomingAppointment: appointment.hasUpcoming,
          appointmentDate: appointment.date ?? null,
          appointmentLocation: appointment.location ?? null,
          immunizationStatus: immunization.status,
          outstandingRecords: immunization.outstandingCount,
        },
        rationale: `${appointment.hasUpcoming ? `A visit is booked for ${appointment.date}.` : 'No visit is booked.'} Immunization status is ${immunization.status}${immunization.outstandingCount ? `, with ${immunization.outstandingCount} record${immunization.outstandingCount === 1 ? '' : 's'} outstanding` : ''}.`,
      }
    }),

    /** Book, move or cancel a clinic visit: the student's own request. Moving or cancelling needs a visit to change. */
    'appointment-request': guarded(async (ctx, { studentId, action = 'book' }) => {
      if (!ACTIONS.includes(action)) throw new AgentRuntimeError('ACTION_UNKNOWN', `action must be one of ${ACTIONS.join(', ')}.`)
      const appointment = await ctx.read(APPOINTMENT, { studentId })
      if (action !== 'book' && !appointment.hasUpcoming) {
        return { findings: { proposed: false, action, hasUpcomingAppointment: false }, rationale: `There is no booked visit to ${action}, so nothing is proposed.` }
      }
      ctx.step(APPOINTMENT_REQUEST, { studentId, action }, { summary: `${action[0].toUpperCase()}${action.slice(1)} a clinic visit for ${studentId}` })
      return { findings: { proposed: true, action, hasUpcomingAppointment: appointment.hasUpcoming }, rationale: `A request to ${action} a clinic visit is proposed. The student confirms the time.` }
    }),

    /** Open a protected message to health staff. The agent never writes or carries the message itself. */
    'message-health-staff': guarded(async (ctx, { studentId }) => {
      ctx.step(SECURE_MESSAGE, { studentId }, { summary: `Open a protected message to health staff for ${studentId}` })
      return { findings: { proposed: true }, rationale: 'A protected message to health staff is proposed. The student writes it in the secure thread, not here.' }
    }),

    /** Ask health staff to decide an absence note or accommodation. The agent carries no reason; staff read the record. */
    'absence-note': guarded(async (ctx, { studentId, kind = 'absence-note' }) => {
      if (!NOTE_KINDS.includes(kind)) throw new AgentRuntimeError('KIND_UNKNOWN', `kind must be one of ${NOTE_KINDS.join(', ')}.`)
      ctx.step(ACCOMMODATION_NOTE, { studentId, kind }, { summary: `Ask health staff to decide an ${kind} for ${studentId}` })
      return { findings: { proposed: true, kind }, rationale: `A request for an ${kind} is proposed for health staff to decide on their own reading of the record.` }
    }),
  },
})
