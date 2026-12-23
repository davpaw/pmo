/**
 * What must be true before learners can browse the approved catalog (step 8.83.2), described for the person doing setup.
 *
 * Browse needs no new credential, URL or location: it reads data the college already published, through the existing platform
 * connection. What it does need are facts that setup can name and the platform can verify, so this lists them with what is
 * missing and what to do. Nothing here is a secret and nothing is rotated. The campus time zone keys are the ones the
 * campus time zone adapter records (HIGHERED_CAMPUS_TIME_ZONE and HIGHERED_CAMPUS_TIME_ZONE_SOURCE); this module reads no
 * environment itself, the caller passes what it found.
 *
 * Facts are the platform's own: `GET /v1/platform/catalog-release-bindings` reports the verification, the evidence and
 * the reason browse is unavailable; the lists of unavailable facets below are the contract's (highered.catalog.browse.v1).
 */
export const CATALOG_BROWSE_READINESS_STEPS = Object.freeze([
  { id: 'courses_published', label: 'Course catalog published', fix: 'Stage the course file with the importer and have a second person publish it. Add description_format (plain_text or markdown) and description_language only where the source states them; leave them empty otherwise.' },
  { id: 'terms_and_sections_published', label: 'Academic periods and sections published', fix: 'Publish terms, then sections with meeting_days, start_time, end_time, delivery_mode, instructor_id, instructor_name and room_building where the source has them. Missing values stay missing.' },
  { id: 'release_approved', label: 'Catalog release approved', fix: 'Have the registrar approve the catalog release through the release publication request; the approval is recorded by the catalog owner.' },
  { id: 'release_bound', label: 'Approved release bound to the published data', fix: 'The registrar or an administrator binds the approved release decision to the data published now. Publishing again later makes the binding stale until it is bound again.' },
  { id: 'campus_time_zone', label: 'Campus time zone recorded', fix: 'Record the campus time zone in setup (campus time zone step). Without it learners can still search by day, but time-window and date filters are refused. It is copied into the binding, so bind again after changing it.', optional: true },
])

/** Facets the published data cannot answer; shown to the person setting up so nobody expects them. */
export const CATALOG_BROWSE_UNAVAILABLE_FACETS = Object.freeze([
  { field: 'category', reason: 'The import has no source category.' },
  { field: 'program', reason: 'Published programs carry no course requirements.' },
  { field: 'creditType', reason: 'The import states credits only, not noncredit, contact hours or CEUs.' },
  { field: 'campus', reason: 'Sections state a building and room, not a campus.' },
  { field: 'seats', reason: 'Seat inventory is read from registration, never from the catalog.' },
  { field: 'price', reason: 'The import states no price or fees.' },
])

/**
 * @param {{ coursesPublished?: boolean, sectionsPublished?: boolean, termsPublished?: boolean, releaseApproved?: boolean, bound?: boolean, verification?: { ok: boolean, reason?: string } | null, campusTimeZone?: string | null }} facts
 */
export const describeCatalogBrowseReadiness = (facts = {}) => {
  const state = {
    courses_published: Boolean(facts.coursesPublished),
    terms_and_sections_published: Boolean(facts.termsPublished && facts.sectionsPublished),
    release_approved: Boolean(facts.releaseApproved),
    release_bound: Boolean(facts.bound),
    campus_time_zone: Boolean(facts.campusTimeZone),
  }
  const steps = CATALOG_BROWSE_READINESS_STEPS.map((step) => ({ id: step.id, label: step.label, done: state[step.id], optional: Boolean(step.optional), ...(state[step.id] ? {} : { missing: step.fix }) }))
  const blocking = steps.filter((step) => !step.done && !step.optional)
  const verified = facts.verification?.ok === true
  return {
    ready: blocking.length === 0 && verified,
    steps,
    nextStep: blocking[0]?.id ?? (verified ? null : 'verify'),
    verification: facts.verification ? { ok: facts.verification.ok === true, ...(facts.verification.ok ? {} : { reason: facts.verification.reason ?? 'unknown' }) } : { ok: false, reason: 'not_checked' },
    unavailableFacets: CATALOG_BROWSE_UNAVAILABLE_FACETS,
    secrets: 'none: browse uses the existing platform connection and published data; nothing is stored or rotated',
  }
}
