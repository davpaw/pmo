/**
 * Contextual read contract (step 8.1.9): the typed inputs a registered read work unit accepts, so the shared intent flow
 * can collect them and the platform can validate them. A parameter is declared against a registered GET unit; nothing
 * here is a URL, a model output or an authority. The platform still applies subject, assignment, purpose, consent and
 * policy checks, and a read never becomes a proposal or a write.
 *
 * Parameters:
 *  - `major`        a named program, as the programs read takes it (bounded name, never an address or markup).
 *  - `revisionId`   a curriculum revision id for the impact report (bounded id).
 *  - `subject`      the person the read is about; self-service reads leave it out and the server binds the caller.
 *  - `accessReason` why a staff member reads about someone else (a purpose, recorded by the server).
 * Labels are message ids (`read.param.<name>`) resolved from the shell catalogue, never English text here (G-036).
 */
export const CONTEXTUAL_READ_VERSION = '2026-12-08.contextual-read.v1'

export const READ_PARAMETER_TYPES = Object.freeze({
  major: Object.freeze({ kind: 'name', pattern: /^[\p{L}\p{N}][\p{L}\p{N} ,.&'()/-]*$/u, minLength: 2, maxLength: 120 }),
  revisionId: Object.freeze({ kind: 'id', pattern: /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/, maxLength: 64 }),
  subject: Object.freeze({ kind: 'id', pattern: /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/, maxLength: 64 }),
  accessReason: Object.freeze({ kind: 'text', minLength: 3, maxLength: 200 }),
})

const param = (name, { required = false } = {}) => Object.freeze({ name, type: name, required, label: `read.param.${name}` })

/** Registered GET work units that take typed inputs. A unit that is not listed accepts the inputs it always did. */
export const CONTEXTUAL_READS = Object.freeze({
  'highered.admissions.requirements': Object.freeze([param('major'), param('subject'), param('accessReason')]),
  'highered.programs.program-details': Object.freeze([param('major'), param('subject'), param('accessReason')]),
  'highered.programs.curriculum-map': Object.freeze([param('revisionId'), param('subject'), param('accessReason')]),
  'highered.admissions.application-status': Object.freeze([param('subject'), param('accessReason')]),
  'highered.enrollment.offer': Object.freeze([param('subject'), param('accessReason')]),
  'highered.enrollment.matriculation': Object.freeze([param('subject'), param('accessReason')]),
  'highered.housing.housing-request': Object.freeze([param('subject'), param('accessReason')]),
})

export const isContextualRead = (unitId) => Object.hasOwn(CONTEXTUAL_READS, unitId)

/** The declared parameters of a unit (a copy), or an empty list. */
export const readParametersFor = (unitId) => (isContextualRead(unitId) ? CONTEXTUAL_READS[unitId].map((item) => ({ ...item })) : [])

const clean = (value) => (typeof value === 'string' ? value.trim() : value)

const check = (spec, value) => {
  if (typeof value !== 'string') return 'READ_PARAMETER_INVALID'
  if (spec.maxLength && value.length > spec.maxLength) return 'READ_PARAMETER_TOO_LONG'
  if (spec.minLength && value.length < spec.minLength) return 'READ_PARAMETER_TOO_SHORT'
  if (spec.pattern && !spec.pattern.test(value)) return 'READ_PARAMETER_INVALID'
  return null
}

/**
 * Validate the inputs for a unit. Only declared names pass; an undeclared name, a missing required one, or a value outside
 * its bounds is refused with a field and a code, never with the value. Units that declare nothing are not validated here.
 * @returns {{ ok: true, query: object } | { ok: false, errors: { field: string, code: string }[] }}
 */
export const validateReadQuery = (unitId, input = {}) => {
  if (!isContextualRead(unitId)) return { ok: true, query: { ...input } }
  const declared = CONTEXTUAL_READS[unitId]
  const names = new Set(declared.map((item) => item.name))
  const errors = []
  const query = {}
  for (const key of Object.keys(input ?? {})) if (!names.has(key)) errors.push({ field: key, code: 'READ_PARAMETER_UNSUPPORTED' })
  for (const item of declared) {
    const value = clean(input?.[item.name])
    if (value === undefined || value === null || value === '') {
      if (item.required) errors.push({ field: item.name, code: 'READ_PARAMETER_REQUIRED' })
      continue
    }
    const code = check(READ_PARAMETER_TYPES[item.type], value)
    if (code) errors.push({ field: item.name, code })
    else query[item.name] = value
  }
  return errors.length ? { ok: false, errors } : { ok: true, query }
}

/** A purpose is needed whenever a subject other than the caller is named; the server decides who the caller is. */
export const subjectNeedsReason = (query = {}) => Boolean(query.subject) && !query.accessReason

/** The path and query string for a registered read: the base path comes from the registry, never from the caller. */
export const readUrl = (basePath, query = {}) => {
  const pairs = Object.entries(query).filter(([, value]) => value !== undefined && value !== '').sort(([a], [b]) => a.localeCompare(b))
  return pairs.length ? `${basePath}?${pairs.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&')}` : basePath
}


/** Immutable submission evidence. It describes the original check, not a new approval or a live simulation. */
export const SCHEDULE_REVIEW_VERSION = '2026-12-21.schedule-review.v1'
export const validScheduleReview = (value) => Boolean(value && value.version === SCHEDULE_REVIEW_VERSION
  && Number.isInteger(value.proposalVersion) && value.proposalVersion > 0
  && typeof value.term === 'string' && value.term.length > 0
  && Number.isInteger(value.demandPct) && value.demandPct >= 50 && value.demandPct <= 200
  && (value.roomOutage === null || typeof value.roomOutage === 'string')
  && Number.isInteger(value.sections) && value.sections > 0
  && Number.isFinite(value.unassignedPct) && value.unassignedPct >= 0 && value.unassignedPct <= 100
  && Number.isInteger(value.hardViolations) && value.hardViolations >= 0
  && value.gate?.maxHardViolations === 0 && Number.isFinite(value.gate.maxUnassignedPct) && value.gate.maxUnassignedPct >= 0 && value.gate.maxUnassignedPct <= 100
  && Number.isFinite(Date.parse(value.recordedAt))
  && Array.isArray(value.policyVersions) && value.policyVersions.length > 0
  && value.policyVersions.every(item => typeof item.id === 'string' && Number.isInteger(item.version)))
export const scheduleReviewFor = (proposal) => {
  const value = proposal?.facts?.scheduleReview
  const step = proposal?.steps?.find(item => item.workUnitId === 'highered.schedule-optimizer.scenario-approval')
  return validScheduleReview(value) && step && (proposal.version ?? 1) === value.proposalVersion
    && step.payload?.term === value.term && (step.payload.demandPct ?? 100) === value.demandPct
    && (step.payload.roomOutage || null) === value.roomOutage ? value : null
}

/** Read-only projections of the existing authorized scenario inspection. They add no new work unit or audience. */
export const scheduleReadProjection = (query = {}) => {
  if (query.view === undefined) return { ok: true, view: 'scenario' }
  if (!['gate', 'rooms'].includes(query.view)) return { ok: false }
  if (Object.keys(query).some(key => !['view', 'subject', 'accessReason'].includes(key))) return { ok: false }
  return { ok: true, view: query.view }
}
