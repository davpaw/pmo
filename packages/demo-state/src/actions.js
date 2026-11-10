/**
 * Named actions and selectors.
 *
 * The lifecycle stage is *derived* from status flags by
 * src/contracts/student-lifecycle.js, not stored. So advancing a student is a
 * matter of setting the flags the existing derivation already reads — these
 * actions do exactly that and nothing more. No surface gets its own copy of the
 * lifecycle rules.
 */

import { readState, update } from './store.js'

/** Overrides for one student, or an empty object. */
export const getStudentOverride = (studentId, state = readState()) =>
  state.students?.[studentId] || {}

/**
 * Merge a student's overrides over their sample record. Every surface calls
 * this instead of reading sampleUsers directly, so all of them agree.
 *
 * @template {{ id: string, status?: Record<string, unknown> }} S
 * @param {S} student
 * @param {ReturnType<typeof readState>} [state]
 * @returns {S}
 */
export const applyStudentOverride = (student, state = readState()) => {
  if (!student?.id) return student
  const override = getStudentOverride(student.id, state)
  if (!override.status && !override.registrationPlanId) return student
  return {
    ...student,
    // Keep the complete shared payload. `registrationPlanId` is deliberately
    // outside status: it is an action outcome, not a lifecycle input.
    ...override,
    status: { ...(student.status || {}), ...(override.status || {}) },
  }
}

const studentRef = (studentId) => [{ type: 'student', id: studentId }]

/**
 * Every student event carries the status flags it set (`statusPatch`), so a
 * projection can rebuild a student's state by replaying events rather than
 * reading the store.
 */
const patchStudent = (studentId, patch, event) =>
  update((state) => {
    const current = state.students[studentId] || {}
    state.students[studentId] = {
      ...current,
      ...patch,
      status: { ...(current.status || {}), ...(patch.status || {}) },
    }
    return state
  }, {
    ...event,
    entityRefs: studentRef(studentId),
    payload: { statusPatch: patch.status || {}, registrationPlanId: patch.registrationPlanId },
  })

/* ---------------------------------------------------------------- beat 1 */

/**
 * Accept the offer and complete matriculation.
 * Drives `admitted -> enrolled` via offerAccepted + matriculationComplete.
 */
export const acceptOfferAndMatriculate = (studentId, { name = 'Student' } = {}) =>
  patchStudent(studentId, {
    status: {
      offerAccepted: true,
      offerAcceptedByStudent: true,
      matriculationComplete: true,
      enrollmentComplete: true,
      enrollmentStatus: 'complete',
      studyLoad: 'Full-time',
      openTasks: 2,
    },
  }, { type: 'enrollment.accepted', detail: `${name} accepted the offer and completed matriculation` })

/* ---------------------------------------------------------------- beat 2 */

/** A blocking hold, which is what registration and aid read. The opposite of `confirmAid`'s clearing. */
export const placeAidHold = (studentId, { name = 'Student', severity = 'high', reason = 'an account issue' } = {}) =>
  patchStudent(studentId, {
    status: { activeHolds: 1, holdSeverity: severity, holds: [] },
  }, { type: 'aid.hold_placed', detail: `${name} has a ${severity}-severity hold: ${reason}` })

/** Confirm aid and clear the blocking hold, which is what registration checks. */
export const confirmAid = (studentId, { name = 'Student' } = {}) =>
  patchStudent(studentId, {
    status: {
      financialAid: 'Active',
      activeHolds: 0,
      holdSeverity: 'none',
      holds: [],
    },
  }, { type: 'aid.confirmed', detail: `${name}'s aid is active and the registration hold is cleared` })

/* ---------------------------------------------------------------- beat 3 */

/** Record the schedule the student picked. The portal's next-class card reads this. */
export const selectRegistrationPlan = (studentId, planId, { name = 'Student' } = {}) =>
  patchStudent(studentId, { registrationPlanId: String(planId || '') },
    { type: 'registration.plan_selected', detail: `${name} selected plan ${planId}` })

/** Record a time-bound waitlist decision without pretending it is a final roster write. */
export const respondToWaitlistOffer = (studentId, response, { name = 'Student' } = {}) => {
  const normalized = response === 'accept' ? 'accept' : 'decline'
  const offers = Math.max(0, Number(getStudentOverride(studentId).status?.waitlistOffers || 0))
  const statusPatch = {
    waitlistOffers: Math.max(0, offers - 1),
    waitlistExpiryHours: null,
    waitlistResponse: normalized,
  }
  return update((state) => {
    const current = state.students[studentId] || {}
    state.students[studentId] = {
      ...current,
      status: { ...(current.status || {}), ...statusPatch },
    }
    return state
  }, {
    type: `registration.waitlist_${normalized === 'accept' ? 'accepted' : 'declined'}`,
    detail: `${name} ${normalized === 'accept' ? 'accepted' : 'declined'} a waitlist offer; final roster assignment remains governed by registration rules`,
    entityRefs: studentRef(studentId),
    payload: { statusPatch },
  })
}

/* ---------------------------------------------------------------- beat 4 */

/**
 * Submit registration. Drives `enrolled -> registered`, and enrols the student
 * into each course roster — the consequence that makes beat 6 real rather than
 * a separately seeded fixture.
 *
 * @param {string} studentId
 * @param {{ name?: string, planId?: string, courses?: string[] }} [options]
 */
export const submitRegistration = (studentId, { name = 'Student', planId = '', courses = [] } = {}) => {
  const statusPatch = {
    // the contract's `registered` stage keys off exactly this value
    registrationStatus: 'registered',
    termScheduleConfirmed: true,
    openTasks: 1,
  }
  return update((state) => {
    const current = state.students[studentId] || {}
    const resolvedPlanId = planId || current.registrationPlanId || ''
    state.students[studentId] = {
      ...current,
      registrationPlanId: resolvedPlanId,
      submittedAt: new Date().toISOString(),
      status: { ...(current.status || {}), ...statusPatch },
    }
    for (const course of courses) {
      const roster = state.rosters[course] || []
      if (!roster.some((entry) => entry.studentId === studentId)) {
        state.rosters[course] = [...roster, { studentId, name }]
      }
    }
    return state
  }, {
    type: 'registration.submitted',
    detail: `${name} submitted registration${courses.length ? ` for ${courses.join(', ')}` : ''}`,
    entityRefs: [...studentRef(studentId), ...courses.map((course) => ({ type: 'course', id: course }))],
    payload: { statusPatch, planId: (() => {
      const existing = readState().students?.[studentId]?.registrationPlanId || ''
      return planId || existing || ''
    })(), courses },
  })
}

/* ---------------------------------------------------------------- beat 5 */

/** Term starts: `registered -> active_student`. */
export const startTerm = (studentId, { name = 'Student' } = {}) =>
  patchStudent(studentId, {
    status: { activeTerm: true, activeStudent: true, studyLoad: 'Full-time' },
  }, { type: 'term.started', detail: `${name} is an active student for the term` })

/* ---------------------------------------------------------------- beat 6 */

export const getRoster = (course, state = readState()) => state.rosters?.[course] || []

export const getRosters = (state = readState()) => state.rosters || {}

/* ---------------------------------------------------------------- beat 7 */

/**
 * Publish the approved campus messages. campus-life owns authoring and
 * approval; the student portal only reads what cleared review, so an unapproved
 * message can never reach a student surface.
 */
export const publishCampusMessages = (messages = []) =>
  update((state) => {
    state.campusMessages = messages
      .filter((message) => message && message.status === 'approved')
      .map((message) => ({
        id: String(message.id || ''),
        title: String(message.title || ''),
        body: String(message.body || ''),
        type: String(message.type || 'announcement'),
        source: String(message.source || 'campus-office'),
        audience: String(message.audience || 'all-students'),
        status: 'approved',
        startDate: String(message.startDate || ''),
        endDate: String(message.endDate || ''),
      }))
    return state
  }, {
    type: 'campus.published',
    detail: `${messages.filter((m) => m?.status === 'approved').length} approved message(s) published`,
    payload: { messageIds: messages.filter((m) => m?.status === 'approved').map((m) => String(m.id || '')) },
  })

/** Approved, in-window campus messages for a student surface. */
export const getCampusMessages = (state = readState(), now = new Date()) =>
  (state.campusMessages || []).filter((message) => {
    if (!message || message.status !== 'approved') return false

    const startDate = message.startDate ? new Date(`${message.startDate}T00:00:00`) : null
    if (startDate && !Number.isNaN(startDate.getTime()) && startDate > now) return false

    const endDate = message.endDate ? new Date(`${message.endDate}T23:59:59`) : null
    if (endDate && !Number.isNaN(endDate.getTime()) && endDate < now) return false

    return true
  })

/* ---------------------------------------------------------------- trace */

export const getEvents = (state = readState()) => state.events || []
