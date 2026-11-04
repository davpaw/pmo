import { createServiceFacade, defaultDataset, planFor, PITT_CATALOG, schoolOfSubject } from '@highered/synthetic-data'

export const WORKSPACE_ID = 'academics'

const NOT_PASSED = new Set(['F', 'W', 'I'])

/**
 * The assumptions behind every projection. They are labelled modeled wherever
 * they are shown, and an office can pass its own.
 */
export const DEFAULT_PROGRESS_RULES = Object.freeze({
  creditsToGraduate: 120,
  creditsPerTerm: 15,
  yearsToDegree: 4,
  termsPerYear: 2,
  asOfYear: 2026,
})

export const programProgressRules = (major) => {
  const program = PITT_CATALOG.major(major)
  const school = program ? schoolOfSubject(program.homeSubject) : ''
  const intensive = school === 'School of Nursing' || school === 'Swanson School of Engineering'
  return { ...DEFAULT_PROGRESS_RULES, creditsToGraduate: intensive ? 128 : 120, creditsPerTerm: intensive ? 16 : 15, source: 'published-program-rule' }
}

const ceilDiv = (a, b) => Math.ceil(a / b)

/**
 * `requirementsFor(major)` says what a major needs; the default is the demonstration plan. A college's own data has no
 * requirements until they are loaded (step 4.7.7), so its reader passes one that returns null: the service then reports
 * the requirements as not loaded instead of showing a demonstration major's courses as the student's own.
 */
export const demonstrationRequirements = (major) => planFor(major)

export const createAcademicsService = (dataset = defaultDataset(), rules = null, {
  requirementsFor = demonstrationRequirements, transferCredits = [], waivers = [], programRulesFor = programProgressRules,
} = {}) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { students, transcripts, advisorRelationships, staff } = base.tables
  const student = (id) => students.find((item) => item.id === id) || null
  const passed = (studentId) => transcripts.filter((row) => row.studentId === studentId && !NOT_PASSED.has(row.grade))

  const requirements = (major) => {
    const plan = requirementsFor(major)
    return plan ? { core: plan.core, electives: plan.electives } : null
  }

  const progressOf = (studentId, targetMajor = null) => {
    const item = student(studentId)
    if (!item) return null
    const major = targetMajor || item.major
    const effectiveRules = { ...programRulesFor(major), ...(rules || {}) }
    const done = passed(studentId)
    const transfers = transferCredits.filter((row) => row.studentId === studentId && row.status !== 'rejected')
    const waived = waivers.filter((row) => row.studentId === studentId && row.status === 'approved')
    const doneIds = new Set([...done.map((row) => row.courseId), ...transfers.map((row) => row.equivalentCourseId || row.courseId), ...waived.map((row) => row.courseId)])
    const plan = requirements(major)
    const credits = new Map(done.map((row) => [row.courseId, Number(row.credits) || 0]))
    for (const row of transfers) if (!credits.has(row.equivalentCourseId || row.courseId)) credits.set(row.equivalentCourseId || row.courseId, Number(row.credits) || 0)
    const earned = [...credits.values()].reduce((total, value) => total + value, 0)
    const creditsLeft = Math.max(0, effectiveRules.creditsToGraduate - earned)
    const termsNeeded = ceilDiv(creditsLeft, effectiveRules.creditsPerTerm)
    // Without a known start year nothing is said about being on time: unknown is not the same as late.
    const known = Number.isFinite(item.cohortYear)
    const termsAvailable = known ? Math.max(0, (item.cohortYear + effectiveRules.yearsToDegree - effectiveRules.asOfYear) * effectiveRules.termsPerYear) : null
    return {
      studentId, major, currentMajor: item.major, cohortYear: known ? item.cohortYear : null,
      creditsEarned: earned, transferCreditsApplied: transfers.reduce((total, row) => total + (Number(row.credits) || 0), 0), waiversApplied: waived.length,
      creditsToGraduate: effectiveRules.creditsToGraduate, creditsLeft,
      ...(plan
        ? {
          coreRequired: plan.core.length, coreDone: plan.core.filter((course) => doneIds.has(course.id)).length,
          coreRemaining: plan.core.filter((course) => !doneIds.has(course.id)).map((course) => ({ id: course.id, code: course.code, title: course.title, credits: course.credits })),
          electiveOptions: plan.electives.length,
        }
        : { coreRequired: null, coreDone: null, coreRemaining: null, electiveOptions: null, requirements: 'not loaded' }),
      projection: { basis: 'modeled', termsNeeded, termsAvailable, onTrack: known ? termsNeeded <= termsAvailable : null, assumes: `${effectiveRules.creditsPerTerm} credits a term, ${effectiveRules.creditsToGraduate} to graduate`, ruleSource: effectiveRules.source || 'office-rule' },
    }
  }

  return Object.freeze({
    ...base,
    rules: { ...(rules || DEFAULT_PROGRESS_RULES) },
    student: (id) => { const item = student(id); return item ? { id: item.id, major: item.major, school: item.school, cohortYear: item.cohortYear } : null },
    advisor: (studentId) => {
      const item = student(studentId)
      const relationship = advisorRelationships.find((row) => row.studentId === studentId && row.status === 'active')
      const advisorId = relationship?.advisorId || item?.advisorId
      const person = staff.find((row) => row.id === advisorId)
      return person ? { id: person.id, name: `${person.name.first} ${person.name.last}`, interim: Boolean(relationship) } : null
    },
    /** Core courses done and left, credits earned, and a modeled graduation projection. */
    degreeProgress: (studentId) => progressOf(studentId),
    majorChangeProjection: (studentId, targetMajor) => {
      const current = progressOf(studentId)
      const proposed = progressOf(studentId, targetMajor)
      if (!current || !proposed || !requirements(targetMajor)) return null
      return { studentId, from: current.major, to: targetMajor, current, proposed, additionalTerms: proposed.projection.termsNeeded - current.projection.termsNeeded }
    },
    /** Whether a course counts toward the student's major, and whether it is already passed. */
    courseFit: (studentId, courseId) => {
      const item = student(studentId)
      if (!item) return null
      const plan = requirements(item.major)
      const inCore = plan?.core.find((course) => course.id === courseId)
      const inElectives = plan?.electives.find((course) => course.id === courseId)
      const requiredId = PITT_CATALOG.prerequisiteOf(courseId)
      const transfers = transferCredits.filter((row) => row.studentId === studentId && row.status !== 'rejected').map((row) => row.equivalentCourseId || row.courseId)
      const waived = waivers.filter((row) => row.studentId === studentId && row.status === 'approved').map((row) => row.courseId)
      const completed = new Set([...passed(studentId).map((row) => row.courseId), ...transfers, ...waived])
      return {
        studentId, courseId, major: item.major,
        // With no requirements loaded the answer is unknown, not "no".
        countsTowardMajor: plan ? Boolean(inCore || inElectives) : null,
        as: inCore ? 'core' : inElectives ? 'elective' : null,
        ...(plan ? {} : { requirements: 'not loaded' }),
        alreadyPassed: passed(studentId).some((row) => row.courseId === courseId),
        prerequisites: requiredId ? { met: completed.has(requiredId), required: [{ courseId: requiredId, met: completed.has(requiredId) }], source: 'derived-catalog-rule' } : { met: true, required: [], source: 'derived-catalog-rule' },
      }
    },
    /** Active students whose modeled projection cannot finish in time: a count, never a list. */
    offTrackCount: () => students.filter((item) => item.status === 'active' && progressOf(item.id).projection.onTrack === false).length,
    /**
     * Where to ask for an official transcript. Academics does not export one: records owns the export, the signing and
     * the audit event, so this only points the student at the request that records starts.
     */
    transcriptLink: (studentId) => (student(studentId)
      ? { studentId, ownedBy: 'records', workUnitId: 'highered.records.record-request', official: false, note: 'An official transcript is requested from records, which signs it and records who it was sent to.' }
      : null),
  })
}

/**
 * Read handlers for the platform API: a student reaches only their own
 * progress; the platform resolves `subject`.
 */
export const createAcademicsReadHandlers = (service = createAcademicsService()) => Object.freeze({
  'highered.academics.degree-progress': ({ subject }) => {
    const progress = service.degreeProgress(subject)
    if (!progress) return { found: false, message: 'No academic record is on file for this person.' }
    return { found: true, ...progress, advisor: service.advisor(subject) }
  },
  'highered.academics.course-fit': ({ subject, query = {} }) => {
    const courseId = typeof query.courseId === 'string' ? query.courseId.toUpperCase().replace(/[^A-Z0-9]/g, '') : ''
    if (!courseId) return { found: false, message: 'Name a course to check, for example MATH0220.' }
    const fit = service.courseFit(subject, courseId)
    if (!fit) return { found: false, message: 'No academic record is on file for this person.' }
    return { found: true, ...fit }
  },
})
