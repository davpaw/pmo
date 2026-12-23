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

/**
 * What the browse assistant ("Ask about this search", step 8.83.5) needs, described for the person doing setup. It adds no credential,
 * address or location: it reuses the model gateway connection and its recorded agreement (model-agreements adapter), the consented catalog
 * retrieval connection (query-retrieval adapter) and the platform's authorized plan read. Each is optional: without it ordinary browse
 * and search are unchanged and the assistant says what it could not use. Nothing is stored here and nothing is rotated; to rotate the
 * model key or the retrieval token, follow the rotation step of those adapters (the browse assistant holds neither).
 */
export const CATALOG_BROWSE_ASSISTANT_CAPABILITIES = Object.freeze([
  { id: 'rules_reader', label: 'Built-in command reader', always: true, effect: 'Reads days, times, delivery, credits, subject, building, a named instructor, removal and undo without any model.', fix: null },
  { id: 'model_gateway', label: 'Language model for requests the built-in reader does not understand', owner: 'model-agreements', effect: 'Without it only the built-in reader understands a request; the assistant says so.', fix: 'Configure a model connection and record its agreement in setup (model gateway and model agreements steps). A person also has to turn on guidance in their AI settings.' },
  { id: 'catalog_retrieval', label: 'Consented cited catalog document search', owner: 'query-retrieval', effect: 'Without it general questions are answered only from the published course and class data.', fix: 'Connect catalog retrieval in setup (query retrieval step). Passages are shown as quoted, untrusted evidence.' },
  { id: 'plan_read', label: 'Authorized degree-plan read for "my major" and electives', owner: 'academics', effect: 'Without it "only in my major" and "only electives" ask for clarification and use nothing personal.', fix: 'The platform must serve the existing degree-progress read for the signed-in student or the advisor\'s assigned student; setup adds nothing here.' },
  { id: 'course_set_filter', label: 'Catalog read that can filter by a set of courses', owner: 'catalog', effect: 'Until the published catalog read can filter by the courses of a major or by elective status, those two requests are shown with the plan evidence and are NOT applied to the search.', fix: 'A later catalog step adds the capability; no setup is possible today.' },
])

/**
 * @param {{ modelConfigured?: boolean, agreementCurrent?: boolean, retrievalConfigured?: boolean, planReadServed?: boolean, courseSetFilter?: boolean }} facts
 */
export const describeCatalogBrowseAssistantReadiness = (facts = {}) => {
  const state = {
    rules_reader: true,
    model_gateway: Boolean(facts.modelConfigured && facts.agreementCurrent),
    catalog_retrieval: Boolean(facts.retrievalConfigured),
    plan_read: Boolean(facts.planReadServed),
    course_set_filter: Boolean(facts.courseSetFilter),
  }
  const capabilities = CATALOG_BROWSE_ASSISTANT_CAPABILITIES.map((item) => ({ id: item.id, label: item.label, available: state[item.id], effect: item.effect, ...(state[item.id] ? {} : item.fix ? { missing: item.fix } : {}) }))
  return {
    // Browse never depends on the assistant, so the assistant being short of a capability is a limit, not an outage.
    browseIndependent: true,
    capabilities,
    limits: capabilities.filter((item) => !item.available).map((item) => item.id),
    secrets: 'none: the assistant reuses the model gateway and catalog retrieval connections and holds no key or token of its own',
    consent: 'a person turns on guidance in their AI settings before any request text can reach a model or catalog retrieval',
  }
}
