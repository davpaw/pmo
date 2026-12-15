/**
 * Generated registration options on the student's schedule read (step 8.27.43).
 *
 * `withGeneratedRegistrationOptions` wraps the registration read handlers. The schedule read keeps everything it carried and its
 * `registration` field gains `generated`: options built for this student from the published sections of the term, the college's
 * recorded rules and the student's own registered classes and holds, each saying which rules it meets. The options the college
 * recorded (`registration.options`) are left exactly as they were, so they keep working when nothing can be generated; then
 * `generated.status` is 'unavailable' with the reason, and the read says so rather than showing nothing.
 *
 * The generator is passed in (`generate`, `rulesFrom`; schedule-optimizer's generateStudentOptions and studentRulesFromCalendar), so this
 * package declares no new dependency. Generation only reads: saving a pick stays the schedule-plan request, which saves a plan
 * and registers nothing. The solver proposes; the student picks (G-003).
 */
const SCHEDULE = 'highered.registration.schedule'
const SEARCH = 'highered.registration.course-search'
const run = (entry) => (typeof entry === 'function' ? entry : entry?.run)

/**
 * The published open sections of a term, through the registration module's own course-search read. That read returns a bounded
 * page, so a term with more open sections than the page holds says `truncated` and is generated from the page it has.
 */
export const sectionsFromCourseSearch = (handlers) => async ({ term, context }) => {
  const search = run(handlers[SEARCH])
  if (!search) return { sections: [], truncated: false }
  const found = await search({ ...context, query: { term, status: 'open' } })
  return { sections: found.rows ?? [], truncated: (found.total ?? 0) > (found.rows?.length ?? 0) }
}

export const withGeneratedRegistrationOptions = (handlers, { generate, rulesFrom, calendarSource, creditsOf = () => null, sectionsOf = sectionsFromCourseSearch(handlers) } = {}) => {
  if (typeof generate !== 'function' || typeof rulesFrom !== 'function') throw new TypeError('withGeneratedRegistrationOptions needs generate and rulesFrom')
  const inner = run(handlers[SCHEDULE])
  if (!inner) return handlers
  const wrapped = async (context) => {
    const result = await inner(context)
    const registration = result?.registration
    if (!registration?.term) return result
    const source = typeof calendarSource === 'function' ? calendarSource() : calendarSource
    let generated
    try {
      const { sections, truncated } = await sectionsOf({ term: registration.term, context })
      const meetings = (result.meetings ?? []).filter((item) => !item.term || item.term === registration.term)
      generated = await generate({
        term: registration.term, sections, creditsOf, rules: rulesFrom(source, registration.term),
        registered: meetings.map((item) => ({ courseId: item.courseId, days: item.days, start: item.start, end: item.end, credits: item.credits })),
        waitlist: result.waitlist ?? [], holds: result.holds ?? [],
      })
      if (truncated) generated = { ...generated, sectionsTruncated: true }
    } catch {
      // A failure never breaks the schedule read or the college's own options; it is stated.
      generated = { status: 'unavailable', reason: 'error', proposal: true, options: [], withheldOptions: [] }
    }
    return { ...result, registration: { ...registration, generated } }
  }
  const entry = handlers[SCHEDULE]
  return Object.freeze({ ...handlers, [SCHEDULE]: typeof entry === 'function' ? Object.assign(wrapped, entry.loaded ? { loaded: entry.loaded } : {}) : { ...entry, run: wrapped } })
}
