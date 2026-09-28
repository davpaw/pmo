/**
 * Draft next-term plan generation.
 *
 * The generator intentionally stops at an academic plan. It never reserves a
 * seat, changes an enrollment record, or declares a plan eligible to register.
 * Registration is the downstream owner of those decisions.
 */

const DAY_ORDER = Object.freeze(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
const DAY_ALIASES = Object.freeze({
  mon: 'Mon', monday: 'Mon', tue: 'Tue', tues: 'Tue', tuesday: 'Tue', wed: 'Wed', wednesday: 'Wed',
  thu: 'Thu', thur: 'Thu', thurs: 'Thu', thursday: 'Thu', fri: 'Fri', friday: 'Fri',
  sat: 'Sat', saturday: 'Sat', sun: 'Sun', sunday: 'Sun',
})

const hash = (value = '') => [...String(value)].reduce((total, char) => ((total * 31) + char.charCodeAt(0)) >>> 0, 7)
const minutes = (value = '') => {
  const text = String(value).trim().toUpperCase()
  const meridiem = text.match(/^(\d{1,2}):(\d{2})\s?(AM|PM)$/)
  if (meridiem) {
    const [, hourText, minuteText, ampm] = meridiem
    const hour = Number(hourText) % 12 + (ampm === 'PM' ? 12 : 0)
    return hour * 60 + Number(minuteText)
  }
  const twentyFourHour = text.match(/^(\d{1,2}):(\d{2})$/)
  return twentyFourHour ? Number(twentyFourHour[1]) * 60 + Number(twentyFourHour[2]) : null
}

const normalizeClock = (value = '') => {
  const match = String(value).trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/i)
  if (!match) return String(value).trim().toUpperCase()
  return `${match[1]}:${match[2] || '00'} ${match[3].toUpperCase()}`
}

const normalizeDay = (value = '') => DAY_ALIASES[String(value).trim().toLowerCase()] || null
const canonicalDays = (days = []) => [...new Set(days.map(normalizeDay).filter(Boolean))]
const overlaps = (left, right) => left.start < right.end && right.start < left.end
const daysOverlap = (left = [], right = []) => left.some((day) => right.includes(day))

const parseDayRange = (text = '') => {
  const matches = [...String(text).toLowerCase().matchAll(/(mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)(?:\s*-\s*(mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?))?/g)]
  return matches.flatMap(([, start, end]) => {
    const first = normalizeDay(start)
    const last = normalizeDay(end || start)
    const firstIndex = DAY_ORDER.indexOf(first)
    const lastIndex = DAY_ORDER.indexOf(last)
    return firstIndex <= lastIndex ? DAY_ORDER.slice(firstIndex, lastIndex + 1) : [first]
  })
}

const parseWorkBlock = (block = '') => {
  if (typeof block === 'object' && block) {
    return { days: canonicalDays(block.days || []), start: minutes(block.start), end: minutes(block.end) }
  }
  const match = String(block).match(/(\d{1,2}:\d{2}\s?(?:AM|PM))\s*-\s*(\d{1,2}:\d{2}\s?(?:AM|PM))/i)
  return { days: parseDayRange(block), start: match ? minutes(match[1]) : null, end: match ? minutes(match[2]) : null }
}

const sectionMeetings = (section = {}) => (section.meetings || []).map((meeting) => ({
  days: canonicalDays(meeting.days || []),
  start: minutes(meeting.start),
  end: minutes(meeting.end),
})).filter((meeting) => meeting.days.length && meeting.start !== null && meeting.end !== null)

const preferenceModality = (section = {}, preferences = {}) => {
  const preferred = (preferences.preferredModalities || []).map((value) => String(value).toLowerCase())
  return !preferred.length || preferred.includes(String(section.deliveryMode || '').toLowerCase())
}

const normalizedConstraints = ({ student = {}, constraints = {} } = {}) => ({
  ...constraints,
  ...student.schedulePreferences,
  ...constraints,
  excludedDays: canonicalDays(constraints.excludedDays || student.schedulePreferences?.excludedDays || []),
  existingMeetings: constraints.existingMeetings || [],
  workBlocks: (constraints.workBlocks || student.schedulePreferences?.workBlocks || []).map(parseWorkBlock),
})

const completedCourseIds = (student = {}, constraints = {}) => {
  const attempts = [...(student.academicHistory?.attempts || []), ...(student.attempts || []), ...(constraints.attempts || [])]
  return new Set([
    ...(student.completedCourseIds || []),
    ...(constraints.completedCourseIds || []),
    ...attempts.filter((attempt) => ['completed', 'transfer_completed'].includes(String(attempt.status || '').toLowerCase()))
      .map((attempt) => attempt.courseId),
  ].map((id) => String(id || '').trim()).filter(Boolean))
}

const isCompetencyBasedLearner = (student = {}, constraints = {}) =>
  constraints.learningModel === 'competency_based'
  || student.learningModel === 'competency_based'
  || student.academicProfile?.learningModel === 'competency_based'

const progressionSequence = (course = {}, section = {}) => Number(section.progressionSequence ?? course.progressionSequence ?? 0)

/** A same-term prerequisite is valid only when its courses are explicitly sequenced. */
const canTakeAfterSelectedPrerequisites = (course, section, selections, completed, allowSameTermProgression) => {
  const prerequisites = (course.prerequisiteCourseIds || []).map(String)
  if (!prerequisites.length) return true
  const selectedByCourseId = new Map(selections.map((selection) => [selection.course.id, selection]))
  return prerequisites.every((courseId) => {
    if (completed.has(courseId)) return true
    const predecessor = selectedByCourseId.get(courseId)
    if (!allowSameTermProgression || !predecessor) return false
    const predecessorSequence = progressionSequence(predecessor.course, predecessor.section)
    const candidateSequence = progressionSequence(course, section)
    return predecessorSequence > 0 && candidateSequence > predecessorSequence
  })
}

const prerequisiteDepth = (course, courseById, visiting = new Set()) => {
  if (visiting.has(course.id)) return 10_000 // cyclic prerequisites cannot become a same-term progression
  const prerequisites = course.prerequisiteCourseIds || []
  if (!prerequisites.length) return 0
  const nextVisiting = new Set(visiting).add(course.id)
  return 1 + Math.max(...prerequisites.map((id) => courseById.get(id)
    ? prerequisiteDepth(courseById.get(id), courseById, nextVisiting)
    : 0))
}

const isSectionViable = (section, constraints) => {
  if (String(section.availability || 'open').toLowerCase() === 'closed') return false
  const meetings = sectionMeetings(section)
  const earliest = minutes(constraints.earliestClassTime)
  const latest = minutes(constraints.latestClassTime)
  const existing = (constraints.existingMeetings || []).map((meeting) => ({
    days: canonicalDays(meeting.days || []), start: minutes(meeting.start), end: minutes(meeting.end),
  }))
  return meetings.every((meeting) => {
    if (daysOverlap(meeting.days, constraints.excludedDays)) return false
    if (earliest !== null && meeting.start < earliest) return false
    if (latest !== null && meeting.end > latest) return false
    if (existing.some((other) => daysOverlap(meeting.days, other.days) && overlaps(meeting, other))) return false
    return !constraints.workBlocks.some((block) => block.start !== null && block.end !== null
      && daysOverlap(meeting.days, block.days) && overlaps(meeting, block))
  })
}

const planHasConflicts = (selections = []) => {
  const meetings = selections.flatMap((selection) => sectionMeetings(selection.section))
  return meetings.some((meeting, index) => meetings.slice(index + 1)
    .some((other) => daysOverlap(meeting.days, other.days) && overlaps(meeting, other)))
}

/** Validate explicit section choices before a guided interview accepts them. */
export const validateSelectedScheduleSections = ({ selections = [], student = {}, constraints = {} } = {}) => {
  const normalized = normalizedConstraints({ student, constraints })
  const completed = completedCourseIds(student, constraints)
  const allowSameTermProgression = isCompetencyBasedLearner(student, constraints)
    && constraints.allowSameTermProgression !== false
  const errors = []
  const courseIds = new Set()
  for (const selection of selections) {
    if (!selection?.course?.id || !selection?.section?.id) { errors.push('each selected schedule item needs a course and section'); continue }
    if (courseIds.has(selection.course.id)) errors.push(`course ${selection.course.id} is selected more than once`)
    courseIds.add(selection.course.id)
    if (!isSectionViable(selection.section, normalized)) errors.push(`section ${selection.section.id} does not meet the current hard constraints`)
    if (!canTakeAfterSelectedPrerequisites(selection.course, selection.section, selections, completed, allowSameTermProgression)) {
      errors.push(`section ${selection.section.id} does not meet prerequisite progression requirements`)
    }
  }
  if (planHasConflicts(selections)) errors.push('selected sections have a meeting conflict')
  return [...new Set(errors)]
}

const planScore = (selections, constraints, variation) => {
  const requirementScore = selections.reduce((score, selection) => score + Number(selection.course.priority || 0), 0)
  const modalityScore = selections.filter((selection) => preferenceModality(selection.section, constraints)).length * 5
  const availabilityScore = selections.reduce((score, selection) => score + Number(selection.section.openSeats || 0) / 100, 0)
  const signature = selections.map(({ course, section }) => `${course.id}:${section.id}`).sort().join('|')
  // Variation only breaks otherwise similar plans, so a spin presents a truly
  // different viable combination without weakening degree-fit scoring.
  const variationScore = (hash(`${variation}:${signature}`) % 10_000) / 1_000_000
  return requirementScore + modalityScore + availabilityScore + variationScore
}

const candidatePlan = (selections, constraints, variation) => {
  const credits = selections.reduce((total, selection) => total + Number(selection.course.credits || 0), 0)
  const signature = selections.map(({ course, section }) => `${course.id}:${section.id}`).sort().join('|')
  return {
    id: `plan-${hash(signature).toString(36)}`,
    signature,
    courses: selections.map(({ course, section }) => ({
      courseId: course.id,
      courseTitle: course.title,
      credits: course.credits,
      sectionId: section.id,
      deliveryMode: section.deliveryMode,
      meetings: section.meetings || [],
      openSeats: section.openSeats,
      requirementIds: course.requirementIds || [],
    })),
    credits,
    score: planScore(selections, constraints, variation),
    explanation: [
      `${credits} planned credit${credits === 1 ? '' : 's'}`,
      ...selections.filter(({ course }) => (course.prerequisiteCourseIds || []).length)
        .map(({ course }) => `${course.title} follows its competency progression`),
      ...selections.map(({ course }) => course.requirementIds?.length
        ? `${course.title} advances ${course.requirementIds.join(', ')}`
        : `${course.title} is an eligible elective`),
    ],
    status: 'draft',
  }
}

/**
 * Generate concise A/B/C-style draft plans from catalog-provided courses and
 * sections. `courseOptions` is expected to already be eligible for the
 * student’s academic path; this function applies time and preference fit.
 */
export const buildNextTermPlans = ({
  courseOptions = [],
  student = {},
  constraints = {},
  targetCredits = 12,
  minimumCredits = targetCredits,
  planCount = 3,
  variation = 0,
  excludePlanIds = [],
  maxCandidates = 500,
} = {}) => {
  const normalized = normalizedConstraints({ student, constraints })
  const completed = completedCourseIds(student, constraints)
  const allowSameTermProgression = isCompetencyBasedLearner(student, constraints)
    && constraints.allowSameTermProgression !== false
  const choices = courseOptions
    .map((course) => ({ ...course, sections: (course.sections || []).filter((section) => isSectionViable(section, normalized)) }))
    .filter((course) => course.sections.length)
  const courseById = new Map(choices.map((course) => [course.id, course]))
  choices.sort((left, right) => prerequisiteDepth(left, courseById) - prerequisiteDepth(right, courseById)
    || Number(right.priority || 0) - Number(left.priority || 0))
  const candidates = []

  const visit = (index, selections, credits) => {
    if (candidates.length >= maxCandidates || credits > targetCredits) return
    if (credits >= minimumCredits && !planHasConflicts(selections)) candidates.push(candidatePlan(selections, normalized, variation))
    if (index >= choices.length) return

    // Skip makes electives optional and permits several viable load shapes.
    visit(index + 1, selections, credits)
    const course = choices[index]
    for (const section of course.sections) {
      const next = [...selections, { course, section }]
      if (canTakeAfterSelectedPrerequisites(course, section, selections, completed, allowSameTermProgression) && !planHasConflicts(next)) {
        visit(index + 1, next, credits + Number(course.credits || 0))
      }
    }
  }
  visit(0, [], 0)

  const excluded = new Set(excludePlanIds)
  const plans = candidates
    .filter((plan) => !excluded.has(plan.id))
    .sort((left, right) => right.score - left.score || left.signature.localeCompare(right.signature))
    .slice(0, planCount)
    .map((plan, index) => ({ ...plan, label: `Plan ${String.fromCharCode(65 + index)}` }))
  return {
    targetCredits,
    constraints: normalized,
    plans,
    skippedCourseCount: courseOptions.length - choices.length,
    sameTermProgressionEnabled: allowSameTermProgression,
    message: plans.length
      ? `${plans.length} editable next-term plan${plans.length === 1 ? '' : 's'} ready. Registration will validate the selected plan later.`
      : 'No draft plan meets the current hard constraints. Adjust one preference or ask an advisor for help.',
  }
}

/** Request another combination without repeating plans already shown. */
export const spinNextTermPlans = ({ previousPlans = [], variation = 0, ...input } = {}) =>
  buildNextTermPlans({
    ...input,
    variation: variation + 1,
    excludePlanIds: [...(input.excludePlanIds || []), ...previousPlans.map((plan) => plan.id)],
  })

/**
 * Parse a small, auditable set of common student edits. Anything ambiguous is
 * returned as unresolved so AI can ask a single clarifying question instead of
 * guessing or silently relaxing a hard schedule constraint.
 */
export const applyNextTermPlanModification = ({ constraints = {}, message = '' } = {}) => {
  const text = String(message).trim().toLowerCase()
  const next = { ...constraints, excludedDays: [...(constraints.excludedDays || [])] }
  const changes = []
  const unresolved = []

  for (const [alias, day] of Object.entries(DAY_ALIASES)) {
    if (new RegExp(`\\b(no|avoid)\\s+${alias}s?\\b`).test(text) && !next.excludedDays.includes(day)) {
      next.excludedDays.push(day)
      changes.push(`Avoid ${day}`)
      break
    }
  }
  const before = text.match(/(?:no classes? )?before\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm))/)
  if (before) {
    const parsed = normalizeClock(before[1])
    next.earliestClassTime = parsed
    changes.push(`No classes before ${parsed}`)
  }
  const after = text.match(/(?:no classes? )?after\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm))/)
  if (after) {
    const parsed = normalizeClock(after[1])
    next.latestClassTime = parsed
    changes.push(`No classes after ${parsed}`)
  }
  const modality = text.match(/\b(online|hybrid|in[ -]?person)\b/)
  if (modality && /(prefer|only|more|switch)/.test(text)) {
    const value = modality[1].replace(/in[ -]?person/, 'in_person')
    next.preferredModalities = [value]
    changes.push(`Prefer ${value.replace('_', ' ')}`)
  }
  const creditCap = text.match(/(?:at most|up to|maximum)\s+(\d+)\s+credits?/)
  if (creditCap) {
    next.targetCredits = Number(creditCap[1])
    changes.push(`Plan up to ${next.targetCredits} credits`)
  }
  if (!changes.length && text) unresolved.push('Should I adjust the day, time, format, or course load?')

  return { constraints: next, changes, unresolved }
}

/** Minimal view contract for a planner UI: one plan plus two clear controls. */
export const buildNextTermPlannerView = ({ plans = [], prompt = '' } = {}) => ({
  primaryPlan: plans[0] || null,
  alternatePlanCount: Math.max(0, plans.length - 1),
  controls: [
    { id: 'modify_plan', label: 'Tell us what to change', prompt },
    { id: 'spin_plan', label: 'Show another option' },
  ],
  excludedActions: ['reserve_seat', 'submit_registration', 'pay_now'],
})
