export const STUDENT_LIFECYCLE_STATES = Object.freeze([
  {
    id: 'prospect',
    label: 'Prospect',
    owner: 'Recruiting',
    summary: 'Student is exploring programs and has not yet applied.',
    nextAllowed: ['applicant'],
    defaultReadiness: ['program_interest_confirmed'],
  },
  {
    id: 'applicant',
    label: 'Applicant',
    owner: 'Admissions',
    summary: 'Application is in progress or awaiting review.',
    nextAllowed: ['admitted', 'more_info_needed', 'denied'],
    defaultReadiness: ['application_submitted'],
  },
  {
    id: 'more_info_needed',
    label: 'More info needed',
    owner: 'Admissions',
    summary: 'File is paused until a missing requirement is provided.',
    nextAllowed: ['applicant', 'admitted'],
    defaultReadiness: ['missing_documents_flagged'],
  },
  {
    id: 'admitted',
    label: 'Admitted',
    owner: 'Enrollment',
    summary: 'Student has an offer and can move toward matriculation.',
    nextAllowed: ['enrolled', 'waitlisted'],
    defaultReadiness: ['offer_accepted'],
  },
  {
    id: 'waitlisted',
    label: 'Waitlisted',
    owner: 'Enrollment',
    summary: 'Student remains eligible but is not yet confirmed in a seat-bearing term.',
    nextAllowed: ['admitted', 'enrolled'],
    defaultReadiness: ['waitlist_decision_pending'],
  },
  {
    id: 'enrolled',
    label: 'Enrolled',
    owner: 'Registrar',
    summary: 'Student has completed enrollment and is ready to register.',
    nextAllowed: ['registered'],
    defaultReadiness: ['matriculation_complete'],
  },
  {
    id: 'registered',
    label: 'Registered',
    owner: 'Registrar',
    summary: 'Student has a valid academic schedule for the term.',
    nextAllowed: ['active_student'],
    defaultReadiness: ['term_schedule_confirmed'],
  },
  {
    id: 'active_student',
    label: 'Active student',
    owner: 'Student Success',
    summary: 'Student is attending and supported across academic and service workflows.',
    nextAllowed: ['registered'],
    defaultReadiness: ['recorded_active_term'],
  },
])

export const STUDENT_LIFECYCLE_STATE_MODEL = Object.freeze({
  version: '2026-08-31',
  states: STUDENT_LIFECYCLE_STATES,
  orderedStages: ['prospect', 'applicant', 'more_info_needed', 'admitted', 'waitlisted', 'enrolled', 'registered', 'active_student'],
  transitionRules: [
    'Prospect -> Applicant when the student submits an application or self-initiates an inquiry that qualifies for admissions processing.',
    'Applicant -> More info needed when a required asset, transcript, test score, or required detail is missing or under review.',
    'Applicant -> Admitted when a completed file passes admissions rules and a decision is issued.',
    'Admitted -> Waitlisted when a program is capacity-constrained but the student remains eligible for future consideration.',
    'Admitted -> Enrolled after the student accepts the offer and completes matriculation readiness checks.',
    'Enrolled -> Registered after the term schedule is validated, holds are cleared, and the registration plan is submitted.',
    'Registered -> Active student after classes start and the student becomes part of the live academic record.',
  ],
  readinessChecks: {
    application_submitted: 'Application or interest form has been submitted and routed to admissions.',
    missing_documents_flagged: 'Admissions has identified what is missing and a student-facing action is queued.',
    offer_accepted: 'Student has accepted the offer or deposit/intent requirement has been satisfied.',
    matriculation_complete: 'Enrollment onboarding tasks, identity, and term activation checks are complete.',
    term_schedule_confirmed: 'Registration submission is accepted and the schedule is active for the term.',
    recorded_active_term: 'The student has a recorded active term and can access academic/support services.',
    program_interest_confirmed: 'Program fit and next-step interest have been confirmed for a guided inquiry or recruitment cycle.',
    waitlist_decision_pending: 'The student is on a waitlist or hold path pending a later decision or seat offer.',
  },
  holdPolicy: [
    'Holds can block registration, waitlist changes, or term activation without changing the underlying admissions or academic state.',
    'A hold is considered blocking only when it prevents the next required action or a contractually required check.',
    'Financial, academic, health, and residence-related holds must remain separate from the lifecycle stage so students can see cause and owner clearly.',
  ],
  overridePolicy: [
    'Overrides should be explicit, time-bound, and owner-specific; they must never silently bypass a blocking stage check.',
    'An override may temporarily allow registration review or a case-handled exception while preserving the original hold state and audit trail.',
    'Any override should require a business owner and a reason code, then be visible in the student status and support flow.',
  ],
  exceptionPolicy: [
    'Exceptions should move through a structured workflow: requested -> approved/rejected -> completed.',
    'The student must receive the resulting action and expected timing in plain-language next steps.',
    'Exception handling must preserve both the original hold and the final resolution so follow-up can be audited.',
  ],
})

export const STUDENT_LIFECYCLE_CONTRACT = Object.freeze({
  studentId: 'string',
  lifecycleStage: 'prospect|applicant|more_info_needed|admitted|waitlisted|enrolled|registered|active_student',
  parentLifecycleState: 'prospect|admitted|enrolled|registered|active_student',
  readiness: {
    applicationSubmitted: 'boolean',
    offerAccepted: 'boolean',
    matriculationComplete: 'boolean',
    holdsCleared: 'boolean',
    registrationEligible: 'boolean',
    overrideRequired: 'boolean',
  },
  holds: [
    {
      id: 'string',
      type: 'financial|academic|residency|health|administrative',
      severity: 'low|medium|high',
      owner: 'finance|registrar|admissions|student-success',
      isBlocking: 'boolean',
      status: 'active|reviewing|cleared',
    },
  ],
  exceptions: [
    {
      id: 'string',
      type: 'override|manual_review|waiver',
      status: 'requested|approved|rejected|completed',
      owner: 'string',
      reasonCode: 'string',
    },
  ],
  nextAction: 'string',
})

export const buildStudentLifecycleState = ({
  applicationStatus = 'not_started',
  enrollmentStatus = 'not_started',
  registrationStatus = 'not_started',
  holds = [],
  exceptions = [],
  hasAcceptedOffer = false,
  hasCompletedMatriculation = false,
  hasActiveTerm = false,
}) => {
  const blockingHolds = holds.filter((hold) => hold.isBlocking)
  const pendingException = exceptions.some((exception) => ['requested', 'approved', 'completed'].includes(exception.status))

  let lifecycleStage = 'prospect'

  if (registrationStatus === 'registered') {
    lifecycleStage = 'registered'
  } else if (registrationStatus === 'ready_to_submit' || registrationStatus === 'pending_submission') {
    lifecycleStage = 'enrolled'
  } else if (enrollmentStatus === 'enrolled' || hasCompletedMatriculation) {
    lifecycleStage = 'enrolled'
  } else if (hasAcceptedOffer || applicationStatus === 'admitted') {
    lifecycleStage = 'admitted'
  } else if (applicationStatus === 'under_review' || applicationStatus === 'submitted') {
    lifecycleStage = 'applicant'
  } else if (applicationStatus === 'more_info_needed') {
    lifecycleStage = 'more_info_needed'
  }

  if (hasActiveTerm && lifecycleStage !== 'registered') {
    lifecycleStage = 'active_student'
  }

  const parentLifecycleState = {
    prospect: 'prospect',
    applicant: 'prospect',
    more_info_needed: 'prospect',
    admitted: 'admitted',
    waitlisted: 'admitted',
    enrolled: 'enrolled',
    registered: 'registered',
    active_student: 'active_student',
  }[lifecycleStage]

  const readiness = {
    applicationSubmitted: ['applicant', 'more_info_needed', 'admitted', 'enrolled', 'registered', 'active_student'].includes(lifecycleStage),
    offerAccepted: hasAcceptedOffer || ['admitted', 'enrolled', 'registered', 'active_student'].includes(lifecycleStage),
    matriculationComplete: hasCompletedMatriculation || ['enrolled', 'registered', 'active_student'].includes(lifecycleStage),
    holdsCleared: blockingHolds.length === 0,
    registrationEligible: registrationStatus === 'ready_to_submit' || ['registered', 'active_student'].includes(lifecycleStage),
    overrideRequired: blockingHolds.length > 0 || pendingException,
  }

  return {
    lifecycleStage,
    parentLifecycleState,
    readiness,
    holds: holds.map((hold) => ({
      ...hold,
      isBlocking: Boolean(hold.isBlocking),
      status: hold.status || 'active',
    })),
    exceptions: exceptions.map((exception) => ({
      ...exception,
      status: exception.status || 'requested',
    })),
    nextAction:
      blockingHolds.length > 0
        ? 'Resolve the blocking hold before continuing the student lifecycle.'
        : pendingException
          ? 'A case exception is being reviewed; keep the student informed of the next decision window.'
          : registrationStatus === 'ready_to_submit'
            ? 'Review and submit the registration plan.'
            : applicationStatus === 'submitted'
              ? 'Wait for admissions review or provide any missing documents.'
              : 'Continue the current student journey and monitor the next required action.',
  }
}
