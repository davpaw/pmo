import {
  buildStudentLifecycleState,
  resolveStudentWorkflowType,
  STUDENT_LIFECYCLE_STATE_MODEL,
} from '../../../src/contracts/student-lifecycle.js'

export const buildPortalLifecycleStatus = (student = {}) => {
  const status = student.status || {}
  const workflowType = resolveStudentWorkflowType({ studentType: student.studentType, roles: student.roles, status })
  const holdList = Array.isArray(status.holds) ? status.holds : []
  const exceptionList = Array.isArray(status.exceptions) ? status.exceptions : []
  const lifecycle = buildStudentLifecycleState({
    applicationStatus: status.applicationStatus || status.admissionStatus || 'not_started',
    enrollmentStatus: status.enrollmentStatus || 'not_started',
    registrationStatus: status.registrationStatus || 'not_started',
    holds: holdList.length ? holdList : [{
      id: 'student-account-hold',
      type: (status.holdSeverity && status.holdSeverity !== 'none') ? 'financial' : 'administrative',
      severity: status.holdSeverity || 'none',
      owner: 'finance',
      isBlocking: Number(status.activeHolds || 0) > 0,
      status: Number(status.activeHolds || 0) > 0 ? 'active' : 'cleared',
    }],
    exceptions: exceptionList,
    hasAcceptedOffer: Boolean(status.offerAccepted || status.offerAcceptedByStudent),
    hasCompletedMatriculation: Boolean(status.matriculationComplete || status.enrollmentComplete),
    hasActiveTerm: Boolean(status.activeTerm || status.activeStudent),
    studentType: student.studentType || status.studentType,
    roles: Array.isArray(student.roles) ? student.roles : [],
    status,
  })

  const stageMeta = STUDENT_LIFECYCLE_STATE_MODEL.states.find((entry) => entry.id === lifecycle.lifecycleStage) || STUDENT_LIFECYCLE_STATE_MODEL.states[0]

  return {
    workflowType,
    lifecycle,
    stageMeta,
    actionCards: [
      lifecycle.holds.some((hold) => hold.isBlocking)
        ? {
            id: 'resolve-hold',
            label: 'Hold resolution',
            summary: lifecycle.workflowProfile.label === 'Continuing education'
              ? 'The system is pausing progression until the active hold is reviewed, cleared, or routed through exception approval. The beneficiary is notified as soon as the status changes.'
              : 'The system is pausing progression until the active hold is reviewed, cleared, or routed through exception approval. The beneficiary is notified as soon as the status changes.',
            tone: 'critical',
          }
        : null,
      lifecycle.readiness.offerAccepted === false && lifecycle.lifecycleStage === 'admitted'
        ? {
            id: 'accept-offer',
            label: 'Offer tracking',
            summary: 'The system is tracking offer acceptance and the enrollment handoff for the student record. A status update is sent when the offer completes the enrollment step.',
            tone: 'warning',
          }
        : null,
      lifecycle.lifecycleStage === 'enrolled' && lifecycle.readiness.registrationEligible === false
        ? {
            id: 'register',
            label: 'Registration review',
            summary: lifecycle.workflowProfile.id === 'continuing_education'
              ? 'The system is checking the next available course sequence and preparing the best-fit registration path, with a fallback plan if a preferred option is blocked.'
              : 'The system is checking academic eligibility and preparing the next valid registration plan, including fallback or waitlist routing when needed.',
            tone: 'warning',
          }
        : null,
      lifecycle.lifecycleStage === 'registered' && lifecycle.readiness.registrationEligible
        ? {
            id: 'registered',
            label: 'Registration status',
            summary: 'The system has confirmed the active schedule and is publishing the current term status to the student record.',
            tone: 'success',
          }
        : null,
      lifecycle.readiness.overrideRequired
        ? {
            id: 'exception-review',
            label: 'Exception routing',
            summary: 'The system is routing the case for exception review and will notify the beneficiary when a decision or next step is ready.',
            tone: 'support',
          }
        : null,
    ].filter(Boolean),
  }
}

export default buildPortalLifecycleStatus
