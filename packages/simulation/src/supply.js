/**
 * Seat supply as the simulators read it. The twin owns the facts; these
 * helpers only turn them into the `(courseId, termId) => seats` function the
 * forecast takes.
 */

const DEFAULT_SECTION_SEATS = 30

/** Seats a course offers in a term, or null when no section is scheduled. */
export const twinSupply = (twin) => (courseId, termId) => {
  const view = twin.getEntity({ type: 'course', id: courseId })?.derived.sectionDemand
  if (!view || view.seats === null) return null
  return view.seats + (view.addedSeatsByTerm?.[termId] || 0)
}

/** The same supply with hypothetical sections added: `[{ courseId, termId, seats }]`. */
export const withAddedSeats = (supply, additions = []) => (courseId, termId) => {
  const base = supply(courseId, termId)
  if (base === null) return null
  return base + additions.filter((item) => item.courseId === courseId && item.termId === termId).reduce((total, item) => total + item.seats, 0)
}

/** The size a newly opened section of a course would have: the average of its existing sections. */
export const twinSectionSeats = (twin) => (courseId) => {
  const view = twin.getEntity({ type: 'course', id: courseId })?.derived.sectionDemand
  if (!view || view.seats === null || !view.sections.length) return DEFAULT_SECTION_SEATS
  return Math.ceil(view.seats / view.sections.length)
}
