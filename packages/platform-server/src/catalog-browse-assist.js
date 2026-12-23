import { createHash } from 'node:crypto'
import {
  ASSIST_INSTRUCTOR_LIST_MAX, ASSIST_TEXT_MAX, BROWSE_ASSIST_CONTRACT_ID, BROWSE_ASSIST_ROLES, BROWSE_ASSIST_VERSION, CATALOG_BROWSE_CONTRACT_ID, PATCH_FIELDS,
  assistQueryKey, assistRefusal, assistReleaseKey, validateAssistResponse, validateQueryPatch,
} from '../../../src/contracts/catalog-browse.js'

/**
 * Governed conversational catalog queries (step 8.83.5, highered.catalog.browse-assist.v1).
 *
 * One person's sentence becomes a PROPOSAL: a typed patch over the search on screen, with the sources behind it. This module
 * changes nothing: it reads (the browse contract's own reads, the person's authorized plan) and answers; the person applies the
 * proposal on their screen, where the same browse read runs again. Every gate is the server's:
 *  - the caller is a signed-in student or advisor (never another role, never anonymous);
 *  - every read goes through the platform's governed read as that person (role, subject access, consent and policy);
 *  - a model, if used, sees the sentence without a name and the current search, only with the person's guidance consent and a
 *    current provider agreement; what it returns is only a reading, checked here, and it can never choose an instructor, a
 *    learner, a role, a release or an action;
 *  - the answer names the approved release it was made for, and a changed release, role or student is STALE_CONTEXT.
 * What was said is never audited; what was read and sent is.
 */

export const ASSIST_BODY_FIELDS = Object.freeze(['contract', 'text', 'query', 'releaseKey', 'learnerId', 'choice', 'focus'])
export const ASSIST_CONSENT = 'ai-context:guidance'
const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/
const COURSE_ID = /^[A-Za-z0-9 ]{1,40}$/
const CHOICE_KINDS = Object.freeze(['instructor', 'major', 'elective', 'learner', 'meridiem'])
const EXCERPT = 300

const text = (value, limit = 120) => String(value ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit)
const words = (value) => String(value ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim()
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const reply = (status, body) => ({ status, body })
/** A refusal in the platform's error envelope, so every screen reads it like any other refusal; the contract names it and says why. */
const refuse = (code, extra = {}) => {
  const { refusal } = assistRefusal(code, extra)
  const { code: name, status, message, ...details } = refusal
  return reply(status, { error: { code: name, message, details: { contract: BROWSE_ASSIST_CONTRACT_ID, ...details } } })
}

/** The person's plan facts as the assistant may use them, or null when the read is not a plan this assistant understands. Nothing is inferred. */
export const planFacts = (data) => {
  if (!isObject(data) || !Array.isArray(data.programs) || !Array.isArray(data.requirements)) return null
  const programs = data.programs.filter((item) => isObject(item) && ID.test(String(item.code ?? ''))).map((item) => ({ code: String(item.code), name: text(item.name ?? item.code), kind: text(item.kind, 20).toLowerCase() }))
  const requirements = data.requirements.filter((item) => isObject(item) && ID.test(String(item.id ?? ''))).map((item) => ({
    id: String(item.id), programCode: String(item.programCode ?? ''), type: text(item.type, 40), label: text(item.label ?? item.id), electiveKind: ['free', 'program'].includes(item.electiveKind) ? item.electiveKind : null,
    courseIds: (Array.isArray(item.courseIds) ? item.courseIds : []).map((id) => text(id, 40)).filter(Boolean).slice(0, 200),
  }))
  return { programs, requirements, audit: isObject(data.audit) ? { id: text(data.audit.id, 80), asOf: text(data.audit.asOf, 40) } : null }
}

/**
 * @param {object} deps
 * @param {{ interpret: Function }} deps.assist  the model gateway's createBrowseAssist (rules reader plus an optional model)
 * @param {(request: { actor: object, channel: any, unit: 'search'|'detail', query: object }) => Promise<{ status: number, body: any }>} deps.readBrowse  the governed browse read, as the person
 * @param {(request: { actor: object, channel: any, learnerId: string|null }) => Promise<{ status: number, body: any }>} deps.readPlan  the governed degree-plan read, as the person, for that student
 * @param {(personId: string) => string[]} deps.consentScopesFor
 * @param {(request: { query: string }) => Promise<{ ok: boolean, results?: object[] }>} [deps.retrieve]  consented, cited catalog retrieval, when configured
 * @param {Function} deps.audit  (type, actor, entityRefs, payload)
 */
export const createCatalogBrowseAssist = ({ assist, readBrowse, readPlan, consentScopesFor, retrieve = null, audit }) => {
  const record = (actor, payload) => audit('platform.catalog_browse_assist', actor, [{ type: 'person', id: actor.id }], payload)

  const parseQuery = (input) => {
    if (input === undefined || input === null) return { query: {} }
    if (!isObject(input)) return { problem: 'query' }
    const ops = []
    for (const [field, value] of Object.entries(input)) {
      if (field === 'instructorName') continue
      if (!PATCH_FIELDS.includes(field)) return { problem: field }
      if (value === '' || value === undefined || value === null || (Array.isArray(value) && !value.length)) continue
      ops.push({ op: 'set', field, value, ...(field === 'instructor' ? { label: input.instructorName } : {}) })
    }
    const done = validateQueryPatch(ops, { query: {} })
    return done.unsupported.length ? { problem: done.unsupported[0].field } : { query: done.query }
  }

  const readInstructors = async (ctx, needle) => {
    const done = await readBrowse({ ...ctx, unit: 'search', query: { contract: CATALOG_BROWSE_CONTRACT_ID, view: 'instructors', limit: String(ASSIST_INSTRUCTOR_LIST_MAX), ...(needle ? { q: needle } : {}) } })
    const body = done.body?.data ?? done.body
    return done.status === 200 && body?.available === true && Array.isArray(body.instructors) ? body : null
  }

  /** A named instructor as one published id, or the question to ask. Only the published list can name an instructor. */
  const resolveInstructor = async (ctx, mention, choice) => {
    const listed = await readInstructors(ctx, mention)
    if (!listed) return { clarify: { reason: 'instructor_missing' } }
    const rows = listed.instructors
    if (choice?.kind === 'instructor') {
      const chosen = rows.find((row) => row.id === choice.id)
      if (chosen) return { instructor: chosen, listed }
      // The choice names someone this list does not show: the published list changed or the choice was invented.
      return { clarify: { reason: 'instructor_unknown' } }
    }
    const wanted = words(mention)
    const exact = rows.filter((row) => words(row.name) === wanted)
    const pool = exact.length ? exact : rows
    if (!pool.length) return { clarify: { reason: 'instructor_unknown' }, listed }
    if (pool.length === 1 && !pool[0].ambiguousName && (pool[0].identified !== false)) return { instructor: pool[0], listed }
    return { clarify: { reason: 'instructor_ambiguous', options: pool.slice(0, 8).map((row) => ({ kind: 'instructor', id: row.id, label: text(row.name ?? row.id), sections: row.sections, courses: row.courses, identified: row.identified !== false })) }, listed }
  }

  /** My major and electives from the person's own authorized plan, or the question to ask. A tag on a course proves nothing. */
  const resolveContext = async (ctx, { scopes, elective, choice, learnerId, actor }) => {
    const advisor = actor.roles.includes('advisor') && !actor.roles.includes('student')
    if (!advisor && learnerId && learnerId !== actor.id) return { refusal: 'CONTEXT_NOT_PERMITTED' }
    if (advisor) {
      if (!learnerId) return { clarify: { reason: 'learner_required' } }
      if (!(choice?.kind === 'learner' && choice.id === learnerId)) return { clarify: { reason: 'advisor_pronoun', options: [{ kind: 'learner', id: learnerId, label: 'selected-student' }] } }
    }
    const done = await readPlan({ ...ctx, learnerId: advisor ? learnerId : null })
    if (done.status === 403) return { refusal: 'CONTEXT_NOT_PERMITTED' }
    const facts = done.status === 200 ? planFacts(done.body?.data) : null
    if (!facts) return { clarify: { reason: 'context_unavailable' } }
    const majors = facts.programs.filter((program) => program.kind === 'major')
    if (!majors.length) return { clarify: { reason: 'major_missing' } }
    let major = majors.length === 1 ? majors[0] : majors.find((item) => choice?.kind === 'major' && choice.id === item.code)
    if (!major) return { clarify: { reason: 'major_multiple', options: majors.map((item) => ({ kind: 'major', id: item.code, label: item.name })) } }
    const plan = { major, audit: facts.audit, electives: [], courseIds: [] }
    if (scopes.includes('my-major')) plan.courseIds = [...new Set(facts.requirements.filter((item) => item.programCode === major.code).flatMap((item) => item.courseIds))]
    if (scopes.includes('electives')) {
      // Only a requirement the audit itself marks as an elective group counts as an elective.
      const groups = facts.requirements.filter((item) => item.programCode === major.code && item.type === 'elective_group')
      if (!groups.length) return { clarify: { reason: 'elective_unclassified' } }
      let picked = groups.length === 1 ? groups : groups.filter((item) => (choice?.kind === 'elective' && choice.id === item.id) || (!choice && elective && item.electiveKind === elective))
      if (!picked.length) return { clarify: { reason: 'elective_ambiguous', options: groups.map((item) => ({ kind: 'elective', id: item.id, label: item.label, courses: item.courseIds.length })) } }
      plan.electives = picked.map((item) => ({ id: item.id, label: item.label, courses: item.courseIds.length }))
      plan.electiveCourseIds = [...new Set(picked.flatMap((item) => item.courseIds))]
    }
    return { plan }
  }

  const answerFor = async (ctx, reading, scope, focus) => {
    const codes = [...new Set([...(reading.courseCodes ?? []), ...(reading.courseCodes?.length ? [] : focus)])].slice(0, 3)
    if (!codes.length) return { clarify: { reason: 'value_missing' } }
    const items = [], citations = []
    for (const code of codes) {
      const done = await readBrowse({ ...ctx, unit: 'detail', query: { contract: CATALOG_BROWSE_CONTRACT_ID, courseId: code } })
      const body = done.body?.data ?? done.body
      if (done.status === 404) return { clarify: { reason: 'course_unknown', detail: text(code, 40) } }
      if (done.status !== 200 || body?.available !== true || assistReleaseKey(body.provenance) !== scope.releaseKey) return { stale: true }
      const course = body.course
      const description = course.description?.present ? { excerpt: text(course.description.text, EXCERPT), format: course.description.format ?? 'unspecified', language: course.description.language ?? null, untrusted: true, truncated: String(course.description.text ?? '').length > EXCERPT } : { excerpt: null, format: null, language: null, untrusted: true, truncated: false }
      const sections = (body.classes?.items ?? []).slice(0, 8).map((section) => ({ sectionId: section.sectionId, code: section.code, term: section.term?.code ?? null, schedule: section.schedule?.kind === 'scheduled' ? { kind: 'scheduled', meetings: section.schedule.meetings, timeZone: section.schedule.timeZone } : { kind: section.schedule?.kind ?? 'unavailable' }, delivery: section.delivery?.id ?? null, instructor: section.instructor ? { id: section.instructor.id, name: text(section.instructor.name) } : null }))
      items.push({ courseId: course.courseId, code: course.code, title: text(course.title, 200), credits: course.credits ?? null, subject: course.subject ?? null, description, classes: { period: body.classes?.period ?? null, total: body.classes?.total ?? 0, sections } })
      citations.push({ type: 'course', releaseId: body.provenance.catalogReleaseId, bindingId: body.provenance.bindingId, courseId: course.courseId, code: course.code })
      for (const section of sections) citations.push({ type: 'section', releaseId: body.provenance.catalogReleaseId, courseId: course.courseId, sectionId: section.sectionId, code: section.code, term: section.term })
    }
    return { items, citations }
  }

  const retrieveFor = async (query, consented) => {
    if (typeof retrieve !== 'function') return { passages: [], limit: 'not_configured' }
    if (!consented) return { passages: [], limit: 'consent' }
    const done = await retrieve({ query })
    if (!done?.ok) return { passages: [], limit: 'unavailable' }
    // Passages are untrusted evidence shown as quoted text; they are never given to a model or followed.
    return { passages: (done.results ?? []).slice(0, 3).map((item) => ({ documentId: text(item.document_id ?? item.documentId, 120), title: text(item.title ?? item.document_title, 160) || null, excerpt: text(item.content ?? item.text ?? item.excerpt, EXCERPT), untrusted: true })).filter((item) => item.documentId && item.excerpt), limit: null }
  }

  const handle = async ({ actor, channel, body }) => {
    const refused = (code, extra) => { record(actor, { kind: 'refusal', refusal: code, role: actor.roles.filter((role) => BROWSE_ASSIST_ROLES.includes(role)) }); return refuse(code, extra) }
    if (!actor?.roles?.some((role) => BROWSE_ASSIST_ROLES.includes(role))) return refused('ROLE_NOT_PERMITTED')
    const input = isObject(body) ? body : {}
    const unknown = Object.keys(input).filter((key) => !ASSIST_BODY_FIELDS.includes(key))
    const asked = typeof input.text === 'string' ? input.text.replace(/\s+/g, ' ').trim() : ''
    const choice = isObject(input.choice) && CHOICE_KINDS.includes(input.choice.kind) && ID.test(String(input.choice.id ?? '')) ? { kind: input.choice.kind, id: String(input.choice.id) } : null
    const focus = (Array.isArray(input.focus) ? input.focus : []).filter((id) => typeof id === 'string' && COURSE_ID.test(id)).slice(0, 3)
    const learnerId = typeof input.learnerId === 'string' && ID.test(input.learnerId) ? input.learnerId : null
    const parsed = parseQuery(input.query)
    if (input.contract !== BROWSE_ASSIST_CONTRACT_ID || unknown.length || !asked || asked.length > ASSIST_TEXT_MAX || parsed.problem || (input.choice !== undefined && !choice) || (input.learnerId !== undefined && !learnerId)) {
      return refused('ASSIST_INPUT_INVALID', { fields: [...unknown, ...(parsed.problem ? [`query.${parsed.problem}`] : [])].slice(0, 8) })
    }
    const ctx = { actor, channel }
    // The release this answer is for: the approved catalog release the browse read is serving now.
    const caps = await readBrowse({ ...ctx, unit: 'search', query: { contract: CATALOG_BROWSE_CONTRACT_ID, view: 'capabilities' } })
    const capsBody = caps.body?.data ?? caps.body
    if (caps.status !== 200 || capsBody?.available !== true || !capsBody.provenance) {
      const details = caps.body?.error?.details ?? {}
      return refused('BROWSE_UNAVAILABLE', { ...(typeof details.reason === 'string' ? { reason: text(details.reason, 60) } : {}), upstream: caps.status })
    }
    const releaseKey = assistReleaseKey(capsBody.provenance)
    const scope = { role: actor.roles.includes('advisor') && !actor.roles.includes('student') ? 'advisor' : 'student', releaseKey, catalogReleaseId: capsBody.provenance.catalogReleaseId, baseQuery: assistQueryKey(parsed.query) }
    if (typeof input.releaseKey === 'string' && input.releaseKey && input.releaseKey !== releaseKey) return refused('STALE_CONTEXT', { reason: 'release_changed' })

    const held = new Set(consentScopesFor(actor.id))
    const useModel = held.has(ASSIST_CONSENT)
    const { reading, model } = await assist.interpret({ text: asked, query: parsed.query, choice, useModel })
    const modelStatus = { used: model.used, ...(model.used ? {} : { reason: model.reason }), ...(model.route?.label ? { label: model.route.label } : {}) }
    const egress = { sent: model.used ? ['request-without-names', 'current-search'] : [], consentScopes: model.used ? [ASSIST_CONSENT] : [] }
    const done = (status, payload, extra = {}) => {
      const problems = validateAssistResponse(payload)
      if (problems.length) { record(actor, { kind: 'error', problems: problems.length }); return reply(500, { error: { code: 'ASSIST_RESPONSE_INVALID', message: 'The assistant could not make a usable answer.' } }) }
      record(actor, { kind: payload.kind, source: reading.source, model: modelStatus, role: scope.role, releaseKey, egress, ...extra })
      return reply(status, payload)
    }
    const base = { contract: BROWSE_ASSIST_CONTRACT_ID, version: BROWSE_ASSIST_VERSION, scope, model: modelStatus }

    if (reading.intent === 'refuse') return refused(reading.refuse === 'INSTRUCTION_OVERRIDE' ? 'INSTRUCTION_OVERRIDE' : 'ACTION_NOT_PERMITTED', { handoff: /\bregister|enrol/i.test(asked) ? 'registration' : null })
    if (reading.intent === 'undo') return done(200, { ...base, kind: 'undo' })
    if (reading.intent === 'clarify') return done(200, { ...base, kind: 'clarify', clarify: reading.clarify, original: asked }, { clarify: reading.clarify.reason })

    if (reading.intent === 'answer') {
      const found = await answerFor(ctx, reading, scope, focus)
      if (found.stale) return refused('STALE_CONTEXT', { reason: 'release_changed' })
      if (found.clarify) return done(200, { ...base, kind: 'clarify', clarify: found.clarify, original: asked }, { clarify: found.clarify.reason })
      const retrieved = reading.question === 'general' ? await retrieveFor(asked, useModel) : { passages: [], limit: null }
      return done(200, { ...base, kind: 'answer', question: reading.question ?? 'describe', items: found.items, passages: retrieved.passages, retrievalLimit: retrieved.limit, citations: found.citations }, { courses: found.items.length, retrieval: retrieved.passages.length })
    }

    // refine: instructor, personal context, then the patch itself.
    const ops = [...reading.ops]
    const sources = [{ type: 'catalog-release', releaseId: scope.catalogReleaseId, bindingId: capsBody.provenance.bindingId, snapshotDigest: capsBody.provenance.snapshotDigest }]
    let instructor = null
    if (reading.instructorText || choice?.kind === 'instructor') {
      const found = await resolveInstructor(ctx, reading.instructorText ?? '', choice)
      if (found.clarify) return done(200, { ...base, kind: 'clarify', clarify: found.clarify, original: asked }, { clarify: found.clarify.reason })
      instructor = found.instructor
      ops.push({ op: 'set', field: 'instructor', value: instructor.id, label: text(instructor.name) })
      sources.push({ type: 'published-instructor', id: instructor.id, name: text(instructor.name), sections: instructor.sections, releaseId: scope.catalogReleaseId })
    }
    let context = null
    if (reading.scopes.length) {
      const found = await resolveContext(ctx, { scopes: reading.scopes, elective: reading.elective, choice, learnerId, actor })
      if (found.refusal) return refused(found.refusal)
      if (found.clarify) return done(200, { ...base, kind: 'clarify', clarify: found.clarify, original: asked }, { clarify: found.clarify.reason })
      const { plan } = found
      context = { major: { code: plan.major.code, name: plan.major.name }, electives: plan.electives, courses: Math.max(plan.courseIds.length, plan.electiveCourseIds?.length ?? 0), audit: plan.audit }
      sources.push({ type: 'degree-plan', programCode: plan.major.code, auditId: plan.audit?.id ?? null, asOf: plan.audit?.asOf ?? null, requirements: plan.electives.map((item) => item.id), courses: context.courses })
      for (const name of reading.scopes) ops.push({ op: 'set', field: 'scope', value: name })
    }
    const checked = validateQueryPatch(ops, { query: parsed.query, capabilities: capsBody })
    const unsupported = [...checked.unsupported, ...(reading.unsupported ?? [])]
    const proposalId = createHash('sha256').update(JSON.stringify([scope.releaseKey, scope.baseQuery, checked.ops])).digest('hex').slice(0, 16)
    return done(200, { ...base, kind: 'proposal', proposalId, source: reading.source, ops: checked.ops, changes: checked.changes, unsupported, query: checked.query, sources, ...(context ? { context } : {}) }, { ops: checked.ops.length, unsupported: unsupported.length, scopes: reading.scopes, instructorResolved: Boolean(instructor), contextRead: Boolean(context) })
  }

  return Object.freeze({ handle })
}
