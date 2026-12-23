import { classifyRead } from '@highered/ui-kernel'
import { searchableText } from '../../../src/contracts/catalog-browse.js'
import { initialBrowse } from './query.js'

/**
 * What the screens know, in one place: the person's choices (the browse state) and the server's answers (reads).
 * In a configured page the host keeps the choices in its view state and the answers in its resources; in the standalone
 * fixture page the part keeps both in its own state. Both give the same shapes, so the views never ask which it is.
 */
export const RESOURCE_IDS = Object.freeze({ capabilities: 'catalog-browse-capabilities', results: 'catalog-browse-results', instructors: 'catalog-browse-instructors' })

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

export const browseOf = (state) => {
  const held = state?.remote ? state.viewState?.catalogBrowse : state?.catalogBrowse
  return isObject(held) ? { ...initialBrowse(), ...held } : initialBrowse()
}

/** One platform response as the host records it: a state, the data on success, and a code (with the refusal's reason) otherwise. */
export const recordOf = (response) => {
  const ok = response.status >= 200 && response.status < 300
  const details = response.body?.error?.details
  const refusal = isObject(details) ? Object.fromEntries(['contract', 'reason', 'field'].filter((key) => typeof details[key] === 'string' && details[key]).map((key) => [key, details[key].slice(0, 120)])) : null
  return { ...classifyRead(response), ...(ok ? { data: response.body } : { code: response.body?.error?.code, ...(refusal && Object.keys(refusal).length ? { refusal } : {}) }) }
}

export const readsOf = (state) => {
  if (state?.remote) {
    const resources = state.resources ?? {}
    return { capabilities: resources[RESOURCE_IDS.capabilities], results: resources[RESOURCE_IDS.results], instructors: resources[RESOURCE_IDS.instructors], detail: state.detail ?? undefined }
  }
  return state?.catalogBrowseReads ?? {}
}

/** The browse payload of a loaded read. */
export const payloadOf = (read) => {
  const body = read?.data?.data ?? read?.data
  return isObject(body) && body.available === true ? body : null
}

const REFUSAL_KINDS = Object.freeze({
  BROWSE_UNAVAILABLE: 'unavailable', CURSOR_STALE: 'stale-cursor', CURSOR_INVALID: 'stale-cursor', RELEASE_MISMATCH: 'release-changed',
  QUERY_UNSUPPORTED: 'unsupported', QUERY_INVALID: 'invalid', PERIOD_UNKNOWN: 'invalid', TIME_ZONE_NOT_RECORDED: 'time-zone', NOT_FOUND: 'not-found', CONTRACT_REQUIRED: 'invalid',
})

/**
 * Which state a read is in. Every one has its own words and its own way out; none is shown as another (a refused read is
 * never an empty list, and a denied person is never told the catalog is merely empty).
 */
export const outcomeOf = (read, { requested = true } = {}) => {
  if (!read || read.status === 'idle') return { kind: requested ? 'loading' : 'idle' }
  switch (read.status) {
    case 'loading': return { kind: 'loading' }
    case 'loaded': case 'partial': {
      const payload = payloadOf(read)
      return payload ? { kind: 'ok', payload, stale: Boolean(read.stale) } : { kind: 'error', code: 'UNREADABLE' }
    }
    case 'denied': return { kind: 'denied' }
    case 'not-available': return { kind: 'not-connected' }
    case 'session-expired': case 'step-up-required': return { kind: 'session' }
    case 'not-loaded': case 'no-result': return { kind: 'unavailable', reason: 'not_loaded' }
    default: return { kind: REFUSAL_KINDS[read.code] ?? 'error', code: read.code ?? '', reason: read.refusal?.reason ?? '', field: read.refusal?.field ?? '' }
  }
}

/** The release a loaded answer was read from: the pair that must stay the same for a page, a selection or a comparison to stay valid. */
export const provenanceOf = (payload) => (payload?.provenance ? payload.provenance : null)
export const releaseKeyOf = (provenance) => (provenance ? `${provenance.bindingId}|${provenance.snapshotDigest}` : '')
/** The release the screen is showing now: what the results (or, before them, the capabilities) were read from. */
export const currentReleaseKey = (state) => { const reads = readsOf(state); return releaseKeyOf(provenanceOf(payloadOf(reads.results) ?? payloadOf(reads.capabilities))) }

// ---------------------------------------------------------------------------------------------------------------------
// Rows

export const rowsOf = (state) => payloadOf(readsOf(state).results)?.results ?? []

/** What a comparison keeps of a course: facts the server stated, with the release they were stated for. Built from a loaded detail answer. */
export const compareEntry = (detail) => {
  const course = detail.course, items = detail.classes?.items ?? []
  const text = course.description?.present ? String(course.description.text ?? '') : ''
  return {
    courseId: course.courseId, code: course.code, title: course.title, subject: course.subject ?? null, credits: course.credits ?? null,
    description: { present: Boolean(course.description?.present), format: course.description?.format ?? null, language: course.description?.language ?? null, summary: text ? searchableText(text, course.description.format).slice(0, 200) : null },
    classes: {
      period: detail.classes?.period ?? null, total: detail.classes?.total ?? 0,
      delivery: [...new Set(items.map((section) => section.delivery?.id).filter(Boolean))],
      kinds: [...new Set(items.map((section) => section.schedule?.kind).filter(Boolean))],
      instructors: [...new Map(items.filter((section) => section.instructor?.name).map((section) => [section.instructor.id, section.instructor.name])).values()],
    },
    catalogReleaseId: detail.provenance?.catalogReleaseId ?? null, releaseKey: releaseKeyOf(detail.provenance),
  }
}
