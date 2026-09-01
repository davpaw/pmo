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
            label: 'Resolve hold',
            summary: lifecycle.workflowProfile.label === 'Continuing education'
              ? 'Your course timing is paused until the active hold is cleared or an exception is approved.'
              : 'The next step is to clear the active hold before continuing.',
            tone: 'critical',
          }
        : null,
      lifecycle.readiness.offerAccepted === false && lifecycle.lifecycleStage === 'admitted'
        ? {
            id: 'accept-offer',
            label: 'Accept offer',
            summary: 'Confirm the offer and complete the enrollment steps.',
            tone: 'warning',
          }
        : null,
      lifecycle.lifecycleStage === 'enrolled' && lifecycle.readiness.registrationEligible === false
        ? {
            id: 'register',
            label: 'Review registration plan',
            summary: lifecycle.workflowProfile.id === 'continuing_education'
              ? 'Confirm the next available course sequence and choose the best-fit option for your schedule.'
              : 'Choose a valid schedule, review the waitlist path, and submit the registration plan.',
            tone: 'warning',
          }
        : null,
      lifecycle.lifecycleStage === 'registered' && lifecycle.readiness.registrationEligible
        ? {
            id: 'registered',
            label: 'Registration confirmed',
            summary: 'Your schedule is active and the term is ready for academic work.',
            tone: 'success',
          }
        : null,
      lifecycle.readiness.overrideRequired
        ? {
            id: 'exception-review',
            label: 'Review exception',
            summary: 'A support or admin review may be required.',
            tone: 'support',
          }
        : null,
    ].filter(Boolean),
  }
}

export default buildPortalLifecycleStatus
