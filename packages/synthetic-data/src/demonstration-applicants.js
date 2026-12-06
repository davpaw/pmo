/**
 * A small, fixed set of demonstration applicants at each stage of the front door, for the platform server's demonstration
 * mode only (scripts/serve-platform.mjs seeds the admissions and enrollment lifecycle sources from it when demonstration
 * data is on). Nothing is generated: the rows, dates and amounts are constants, so two captures are identical.
 *
 * Each applicant is keyed to a student record id, so a person who signs in as that student reads their own file through the
 * existing work units. S1000001 to S1000003 are the demo's simulated student sign-ins; S1000004 has no sign-in. Rows have
 * the shape the lifecycle owners write (admissions: `documents` is a list, `decision` is the outcome; enrollment: an offer
 * is keyed by `studentId`). Nothing here names a person.
 */
const TERM = '2027-fall'
const MAJOR = 'Mathematics, BS'

export const DEMONSTRATION_APPLICANT_STAGES = Object.freeze({
  S1000004: 'submitted',
  S1000003: 'in-review',
  S1000002: 'admitted',
  S1000001: 'matriculated',
})

const application = (n, prospectId, submittedAt, extra = {}) => ({
  id: `application-demo-${n}`, prospectId, term: TERM, intendedMajor: MAJOR, submittedAt, evidenceRef: `demonstration:application-${n}`, documents: [], decision: null, ...extra,
})

export const demonstrationApplicants = () => ({
  applications: [
    application(1, 'S1000001', '2026-09-07T14:00:00.000Z', { documents: ['demonstration:transcript-1', 'demonstration:essay-1'], decision: 'admit', decidedAt: '2026-10-14T14:00:00.000Z' }),
    application(2, 'S1000002', '2026-09-09T14:00:00.000Z', { documents: ['demonstration:transcript-2', 'demonstration:essay-2'], decision: 'admit', decidedAt: '2026-10-15T14:00:00.000Z' }),
    application(3, 'S1000003', '2026-09-12T14:00:00.000Z', { documents: ['demonstration:transcript-3'], interview: { scheduledAt: '2026-12-15T15:00:00.000Z', evidenceRef: 'demonstration:interview-3', status: 'requested' } }),
    application(4, 'S1000004', '2026-10-01T14:00:00.000Z'),
  ],
  offers: [
    { id: 'offer-demo-1', studentId: 'S1000001', applicationId: 'application-demo-1', status: 'accepted', depositCents: 50000, deadline: '2027-05-01', updatedAt: '2026-10-15T14:00:00.000Z', respondedAt: '2026-10-20T14:00:00.000Z',
      deposit: { status: 'prepared', evidenceRef: 'demonstration:deposit-1', at: '2026-10-21T14:00:00.000Z', amountCents: 50000 },
      tasks: {
        'immunization-record': { status: 'completed', evidenceRef: 'demonstration:task-immunization-1', at: '2026-10-25T14:00:00.000Z' },
        'housing-preference': { status: 'completed', evidenceRef: 'demonstration:task-housing-1', at: '2026-10-26T14:00:00.000Z' },
      } },
    { id: 'offer-demo-2', studentId: 'S1000002', applicationId: 'application-demo-2', status: 'open', depositCents: 50000, deadline: '2027-05-01', updatedAt: '2026-10-16T14:00:00.000Z' },
  ],
})
