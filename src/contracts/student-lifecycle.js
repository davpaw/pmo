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
  {
    id: 'denied',
    label: 'Denied',
    owner: 'Admissions',
    summary: 'Application was reviewed and not admitted for the requested term.',
    // Terminal and off the forward path: a denial does not progress toward a
    // term, so it is deliberately absent from orderedStages. Reapplying starts
    // a new cycle at prospect.
    nextAllowed: ['prospect'],
    defaultReadiness: ['decision_issued'],
  },
])

export const STUDENT_LIFECYCLE_WORKFLOW_TYPES = Object.freeze({
  traditional_4_year: {
    id: 'traditional_4_year',
    label: 'Traditional 4-year degree',
    summary: 'Sequence-based degree progression with a term-based registration flow, faculty advising, and a full academic plan.',
    registrationFlow: ['admissions_check', 'matriculation', 'schedule_review', 'submit_registration', 'term_confirmation'],
    fallbackPaths: ['alternate_schedule', 'waitlist_offer', 'advisor_override'],
    readinessChecks: ['offer_accepted', 'matriculation_complete', 'term_schedule_confirmed'],
    nextStepTemplate: 'Review your schedule and submit the preferred academic plan for the term.',
  },
  continuing_education: {
    id: 'continuing_education',
    label: 'Continuing education',
    summary: 'Modular or nontraditional learning path with flexible course timing, employer constraints, and shorter-term registration decisions.',
    registrationFlow: ['eligibility_review', 'course_fit_check', 'schedule_confirmation', 'term_activation'],
    fallbackPaths: ['alternate_course_sequence', 'short_term_swap', 'advisor_exception'],
    readinessChecks: ['program_fit_confirmed', 'timeline_ready', 'course_window_verified'],
    nextStepTemplate: 'Check the next available course window and confirm the short-term plan that fits your schedule.',
  },
  graduate: {
    id: 'graduate',
    label: 'Graduate student',
    summary: 'Program and milestone-driven path with advisor and prerequisite checks before schedule submission.',
    registrationFlow: ['milestone_check', 'advisor_review', 'course_submission', 'term_confirmation'],
    fallbackPaths: ['advisor_recommendation', 'prerequisite_plan', 'waiver_review'],
    readinessChecks: ['milestone_approved', 'advisor_ready', 'prerequisite_clear'],
    nextStepTemplate: 'Confirm the advisor-approved plan and submit the next milestone-aligned course set.',
  },
  transfer: {
    id: 'transfer',
    label: 'Transfer student',
    summary: 'Transcript and credit review path with a strong focus on transfer equivalency and gap-to-degree completion.',
    registrationFlow: ['credit_review', 'plan_alignment', 'schedule_selection', 'registration_submit'],
    fallbackPaths: ['credit_equivalency_check', 'alternate_sequence', 'advisor_review'],
    readinessChecks: ['transcripts_received', 'credit_mapping_reviewed', 'schedule_fit_verified'],
    nextStepTemplate: 'Review transfer credit alignment and confirm the sequence that keeps you on track to graduate.',
  },
  online: {
    id: 'online',
    label: 'Online learner',
    summary: 'Delivery-mode aware path using flexible scheduling, asynchronous options, and course availability checks.',
    registrationFlow: ['delivery_mode_check', 'course_availability', 'schedule_approval', 'term_ready'],
    fallbackPaths: ['async_alternative', 'time_zone_adjustment', 'advisor_review'],
    readinessChecks: ['delivery_mode_confirmed', 'course_window_open', 'technology_access_verified'],
    nextStepTemplate: 'Confirm the online course sequence and choose the best-fit delivery schedule for the term.',
  },
})

export const STUDENT_LIFECYCLE_STATE_MODEL = Object.freeze({
  version: '2026-08-31',
  states: STUDENT_LIFECYCLE_STATES,
  workflowTypes: STUDENT_LIFECYCLE_WORKFLOW_TYPES,
  // The forward progression only. States that are valid but not part of it are
  // listed in terminalStages, so code can tell "not yet there" from "off-path".
  orderedStages: ['prospect', 'applicant', 'more_info_needed', 'admitted', 'waitlisted', 'enrolled', 'registered', 'active_student'],
  terminalStages: ['denied'],
  transitionRules: [
    'Prospect -> Applicant when the student submits an application or self-initiates an inquiry that qualifies for admissions processing.',
    'Applicant -> More info needed when a required asset, transcript, test score, or required detail is missing or under review.',
    'Applicant -> Admitted when a completed file passes admissions rules and a decision is issued.',
    'Admitted -> Waitlisted when a program is capacity-constrained but the student remains eligible for future consideration.',
    'Admitted -> Enrolled after the student accepts the offer and completes matriculation readiness checks.',
    'Enrolled -> Registered after the term schedule is validated, holds are cleared, and the registration plan is submitted.',
    'Registered -> Active student after classes start and the student becomes part of the live academic record.',
    'Applicant -> Denied when a completed file does not pass admissions rules; reapplying starts a new cycle at prospect.',
  ],
  readinessChecks: {
    application_submitted: 'Application or interest form has been submitted and routed to admissions.',
    missing_documents_flagged: 'Admissions has identified what is missing and a student-facing action is queued.',
    offer_accepted: 'Student has accepted the offer or deposit/intent requirement has been satisfied.',
    matriculation_complete: 'Enrollment onboarding tasks, identity, and term activation checks are complete.',
    term_schedule_confirmed: 'Registration submission is accepted and the schedule is active for the term.',
    recorded_active_term: 'The student has a recorded active term and can access academic/support services.',
    program_interest_confirmed: 'Program fit and next-step interest have been confirmed for a guided inquiry or recruitment cycle.',
    decision_issued: 'An admissions decision has been issued and communicated to the student.',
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

export const resolveStudentWorkflowType = ({
  studentType,
  roles = [],
  status = {},
} = {}) => {
  const normalizedType = String(studentType || status.studentType || '').trim().toLowerCase()
  const roleSet = Array.isArray(roles) ? roles.map((role) => String(role).toLowerCase()) : []

  if (normalizedType) {
    const directMatch = Object.keys(STUDENT_LIFECYCLE_WORKFLOW_TYPES).find((type) => type === normalizedType)
    if (directMatch) {
      return directMatch
    }
    const aliasMap = {
      continuing_ed: 'continuing_education',
      continuingeducation: 'continuing_education',
      adulteducation: 'continuing_education',
      undergraduate: 'traditional_4_year',
      traditional: 'traditional_4_year',
      traditional_degree: 'traditional_4_year',
      four_year: 'traditional_4_year',
      fouryear: 'traditional_4_year',
      online_student: 'online',
      onlinelearner: 'online',
      online_degree: 'online',
      grad: 'graduate',
      graduate_student: 'graduate',
      transfer_student: 'transfer',
    }
    const aliasMatch = aliasMap[normalizedType]
    if (aliasMatch) {
      return aliasMatch
    }
  }

  if (roleSet.includes('student-part') || roleSet.includes('student-full')) {
    return status.studyLoad === 'part-time' || roleSet.includes('student-part') ? 'online' : 'traditional_4_year'
  }

  if (roleSet.includes('enrollee')) {
    return 'traditional_4_year'
  }

  if (String(status.studyLoad || '').toLowerCase().includes('continuing') || String(status.studyLoad || '').toLowerCase().includes('adult')) {
    return 'continuing_education'
  }

  return 'traditional_4_year'
}

export const buildStudentLifecycleState = ({
  applicationStatus = 'not_started',
  enrollmentStatus = 'not_started',
  registrationStatus = 'not_started',
  holds = [],
  exceptions = [],
  hasAcceptedOffer = false,
  hasCompletedMatriculation = false,
  hasActiveTerm = false,
  studentType,
  roles = [],
  status = {},
}) => {
  const blockingHolds = holds.filter((hold) => hold.isBlocking)
  const pendingException = exceptions.some((exception) => ['requested', 'approved', 'completed'].includes(exception.status))
  const workflowType = resolveStudentWorkflowType({ studentType, roles, status })
  const workflowProfile = STUDENT_LIFECYCLE_WORKFLOW_TYPES[workflowType] || STUDENT_LIFECYCLE_WORKFLOW_TYPES.traditional_4_year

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

  // Classes have started. This used to read `lifecycleStage !== 'registered'`,
  // which contradicted the contract in both directions: it blocked the one
  // documented transition into this stage ("Registered -> Active student after
  // classes start"), while promoting any *other* stage — a prospect with a
  // stray activeTerm flag included — straight to active_student.
  if (hasActiveTerm && ['enrolled', 'registered'].includes(lifecycleStage)) {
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
    workflowType,
    workflowProfile,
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
        ? 'The system is pausing progression until the active hold is reviewed, cleared, or routed through exception approval. The beneficiary is notified when the status changes.'
        : pendingException
          ? 'The system is routing the case for exception review and will notify the beneficiary when a decision or next step is ready.'
          : registrationStatus === 'ready_to_submit'
            ? `The system is preparing the next valid ${workflowProfile.id === 'continuing_education' ? 'course sequence' : 'registration plan'} and will notify the beneficiary when the review completes.`
            : applicationStatus === 'submitted'
              ? 'The system is waiting on admissions review and will notify the beneficiary when a decision or missing-document request is ready.'
              : workflowProfile.nextStepTemplate || 'The system is continuing the current student journey and will notify the beneficiary when the next required action is ready.',
  }
}

/**
 * Derive the lifecycle from a student record's status flags. This is the one
 * mapping from flags to lifecycle inputs, so the portal and anything that
 * rebuilds state from events agree on a student's stage.
 */
export const buildStudentLifecycleFromRecord = (student = {}) => {
  const status = student.status || {}
  const holdList = Array.isArray(status.holds) ? status.holds : []
  const exceptionList = Array.isArray(status.exceptions) ? status.exceptions : []
  return buildStudentLifecycleState({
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
}
