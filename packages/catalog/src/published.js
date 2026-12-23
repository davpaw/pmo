import { createCatalogReadHandlers } from './service.js'
import { BROWSE_INDEX_ENTITIES, browseDetail, browseRequestKind, browseSearch, buildBrowseIndex } from './browse.js'
import { browseRefusal } from '../../../src/contracts/catalog-browse.js'
import { normaliseDescriptionFormat, normaliseSourceLanguage } from '../../../src/contracts/catalog-browse.js'

/**
 * Published courses, programs, terms and sections, read by the catalog's course search, course detail and
 * program catalog.
 *
 * What a customer loaded is what is shown, and only that. The load has no degree requirements, so a program
 * is listed by title with its requirements marked as not published instead of an empty list that reads as
 * "nothing counts toward it". A course's level and subject name are not in the load and are left empty.
 */

const RESULT_LIMIT = 40
const courseKey = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
const normalise = (text) => String(text ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
/** The description exactly as published, with the format and language the source declared; null fields where it did not. Missing text stays missing. */
const descriptionOf = (row) => {
  const text = String(row.description ?? '').trim()
  return text
    ? { description: text, descriptionFormat: normaliseDescriptionFormat(row.description_format), descriptionLanguage: normaliseSourceLanguage(row.description_language) }
    : { description: null, descriptionFormat: null, descriptionLanguage: null }
}
const ENROLLED = new Set(['enrolled', 'registered'])

export const CATALOG_PUBLISHED_ENTITIES = Object.freeze(['courses', 'programs', 'terms', 'sections', 'enrollments'])

/** The catalog from what a customer published; null where no courses were. */
export const catalogFromPublished = (source) => {
  const courseRows = source.datasetRows('courses')
  if (!courseRows.length) return null
  const courses = new Map(courseRows.map((row) => {
    const id = courseKey(row.course_code)
    return [id, { id, code: String(row.course_code), title: String(row.title), subject: row.subject ? String(row.subject).toUpperCase() : null, subjectName: row.subject ? String(row.subject) : null, credits: Number(row.credits), level: null, ...descriptionOf(row) }]
  }))
  const programs = [...new Set(source.datasetRows('programs').map((row) => String(row.title)))].sort()

  const terms = source.datasetRows('terms')
  const latest = terms.length ? terms.reduce((best, term) => (String(term.start_date) > String(best.start_date) ? term : best)).term_code : null
  const enrollments = source.datasetRows('enrollments')
  const sectionsOf = (courseId) => source.datasetRows('sections').filter((row) => courseKey(row.course_code) === courseId && String(row.term_code) === String(latest))
  const seats = (courseId) => {
    const known = sectionsOf(courseId).filter((row) => Number(row.capacity) > 0)
    if (!known.length) return null
    return known.reduce((total, row) => {
      const taken = enrollments.filter((item) => item.term_code === row.term_code && courseKey(item.course_code) === courseId && item.section_code === row.section_code && ENROLLED.has(String(item.status).toLowerCase())).length
      return total + Math.max(0, Number(row.capacity) - taken)
    }, 0)
  }
  return { courses, programs, latest, sectionCount: (id) => sectionsOf(id).length, seats }
}

/**
 * `bindings` is the platform's proof that an approved catalog release is bound to this exact published snapshot:
 * `bindings.verify(source)` answers `{ ok: true, provenance }` or `{ ok: false, reason }`. Without it, browse refuses.
 * Calls that do not name the browse contract are the older reads and do not depend on it.
 */
export const createCatalogReadHandlersFromPublished = (source, { bindings = null } = {}) => {
  const demonstration = createCatalogReadHandlers()
  const catalog = source ? catalogFromPublished(source) : null
  if (!catalog) return demonstration
  let held = null
  const browseWith = (run) => (query) => {
    const proof = bindings?.verify ? bindings.verify(source) : null
    if (!proof) return browseRefusal('BROWSE_UNAVAILABLE', { reason: 'release_not_bound' })
    if (!proof.ok) return browseRefusal('BROWSE_UNAVAILABLE', { reason: proof.reason })
    const versions = source.datasetVersion(...BROWSE_INDEX_ENTITIES)
    if (!held || held.versions !== versions) held = buildBrowseIndex(source)
    return run({ index: held, proof, input: query, source })
  }
  const browseSearchRead = browseWith(browseSearch)
  const browseDetailRead = browseWith(browseDetail)
  return Object.freeze({
    'highered.catalog.course-search': ({ query = {} }) => {
      const kind = browseRequestKind(query)
      if (kind.kind === 'refused') return kind.refusal
      if (kind.kind === 'browse') return browseSearchRead(query)
      const words = normalise(typeof query.q === 'string' ? query.q : '').split(' ').filter(Boolean)
      const subject = typeof query.subject === 'string' && query.subject ? query.subject.toUpperCase() : null
      const rows = [...catalog.courses.values()]
        .filter((course) => (!subject || course.subject === subject) && words.every((word) => normalise(`${course.code} ${course.id} ${course.title} ${course.subjectName ?? ''}`).includes(word)))
      // A description can be long and a list row never carried one; the detail read returns it.
      return { release: null, total: rows.length, rows: rows.slice(0, RESULT_LIMIT).map(({ description, descriptionFormat, descriptionLanguage, ...row }) => row) }
    },
    'highered.catalog.course-detail': ({ query = {} }) => {
      const kind = browseRequestKind(query)
      if (kind.kind === 'refused') return kind.refusal
      if (kind.kind === 'browse') return browseDetailRead(query)
      const id = typeof query.courseId === 'string' ? courseKey(query.courseId) : ''
      const course = id ? catalog.courses.get(id) : null
      if (!course) return { found: false, message: 'No course matches that code.' }
      return { found: true, ...course, programs: [], sectionsThisTerm: catalog.sectionCount(id), seatsOpen: catalog.seats(id) }
    },
    'highered.catalog.program-catalog': ({ query = {} }) => {
      const match = typeof query.major === 'string' && query.major ? catalog.programs.filter((name) => normalise(name).includes(normalise(query.major))) : []
      if (!match.length) return { found: false, programs: catalog.programs.slice(0, RESULT_LIMIT), message: 'Name a program to see what counts toward it.' }
      return { found: true, programs: match.slice(0, 5).map((major) => ({ major, core: [], electives: 0, coreCredits: 0, requirementsPublished: false })) }
    },
  })
}
