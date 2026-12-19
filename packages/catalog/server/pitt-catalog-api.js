import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { stagePreprocessedCatalogModel } from '../src/canonical-import.js'

// The course model ships inside this package (gzip); PITT_CATALOG_SOURCE points at another .json or .json.gz file.
const DEFAULT_SOURCE_LABEL = 'packages/catalog/data/pitt-catalog-model.json.gz'
const DEFAULT_SOURCE_PATH = fileURLToPath(new URL('../data/pitt-catalog-model.json.gz', import.meta.url))
const MAX_LIMIT = 100
const STOP_WORDS = new Set(['a', 'an', 'and', 'are', 'for', 'how', 'i', 'in', 'is', 'me', 'of', 'or', 'the', 'to', 'what', 'which', 'with'])
const text = (value) => String(value ?? '').trim()
const normalized = (value) => text(value).toLowerCase()
const unique = (items = []) => [...new Set(items.filter(Boolean))]
const courseKey = (course) => text(course.id || course.code)

const parseNumber = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback
const list = (value) => text(value).split(',').map(text).filter(Boolean)
const courseText = (course) => normalized([
  course.code, course.title, course.subject, course.notes, course.level, course.format,
  ...(course.programEligibility || []), ...(course.requiredFor || []), ...(course.tags || []),
].join(' '))
const filterValue = (course, name) => {
  if (name === 'program' || name === 'major') return course.programEligibility || []
  if (name === 'class' || name === 'course') return [course.code, course.title]
  if (name === 'campus') return [course.campusId, course.campus, course.extensions?.['highered.catalog']?.campusId]
  if (name === 'school') return [course.schoolId, course.school, course.extensions?.['highered.catalog']?.schoolId]
  if (name === 'tag') return course.tags || []
  return [course[name]]
}

const queryTokens = (query) => unique(normalized(query).match(/[a-z0-9]+/g) || []).filter((token) => token.length > 1 && !STOP_WORDS.has(token))
const scoreQuery = (course, query) => {
  const phrase = normalized(query)
  if (!phrase) return 0
  const code = normalized(course.code)
  const title = normalized(course.title)
  const programs = normalized((course.programEligibility || []).join(' '))
  const description = normalized(course.notes)
  const direct = [code, title, programs, description].some((value) => value.includes(phrase)) ? 20 : 0
  return queryTokens(query).reduce((score, token) => score
    + (code.includes(token) ? 8 : 0)
    + (title.includes(token) ? 5 : 0)
    + (programs.includes(token) ? 3 : 0)
    + (description.includes(token) ? 1 : 0), direct)
}

const summary = (course) => ({
  id: courseKey(course), code: course.code, title: course.title, subject: course.subject,
  credits: course.credits, level: course.level, format: course.format, status: course.status,
  academicPeriod: course.academicPeriod, version: course.version,
})

const detail = (course) => ({
  ...summary(course), notes: course.notes, schedule: course.schedule, instructor: course.instructor,
  seats: course.seats, waitlist: course.waitlist, programEligibility: course.programEligibility || [],
  requiredFor: course.requiredFor || [], replaceActions: course.replaceActions || [], tags: course.tags || [],
})

const findUnavailableFilters = (courses, params) => ['campus', 'school']
  .filter((name) => text(params.get(name)) && !courses.some((course) => filterValue(course, name).some((value) => text(value))))

const queryCourses = (model, params) => {
  const offset = Math.max(0, parseNumber(params.get('offset'), 0))
  const limit = Math.min(MAX_LIMIT, Math.max(1, parseNumber(params.get('limit'), 20)))
  const query = text(params.get('q') || params.get('query'))
  const requestedFilters = ['subject', 'program', 'major', 'class', 'course', 'campus', 'school', 'level', 'credits', 'format', 'tag', 'academicPeriod']
  const unavailableFilters = findUnavailableFilters(model.catalogCourses, params)
  const activeFilters = requestedFilters.filter((name) => text(params.get(name)) && !unavailableFilters.includes(name))
  const matching = model.catalogCourses
    .filter((course) => activeFilters.every((name) => {
      const expected = list(params.get(name)).map(normalized)
      return filterValue(course, name).some((value) => expected.some((candidate) => normalized(value).includes(candidate)))
    }))
    .map((course) => ({ course, score: scoreQuery(course, query) }))
    .filter((item) => !query || item.score > 0)
    .sort((left, right) => query ? right.score - left.score || left.course.code.localeCompare(right.course.code) : left.course.code.localeCompare(right.course.code))

  return {
    total: matching.length, offset, limit, unavailableFilters,
    courses: matching.slice(offset, offset + limit).map((item) => summary(item.course)),
  }
}

const metadata = (model, staging, reference) => {
  const values = (name) => unique(model.catalogCourses.flatMap((course) => filterValue(course, name).map(text))).sort((left, right) => left.localeCompare(right))
  const source = model.metadata || {}
  return {
    source: {
      sourceCatalogId: source.sourceCatalogId, sourceCatalogName: source.sourceCatalogName,
      sourceGeneratedAt: source.sourceGeneratedAt, generatedAt: source.generatedAt,
      reference,
    },
    counts: { courses: model.catalogCourses.length, subjects: model.subjects.length, programs: values('program').length },
    facets: {
      subjects: [...model.subjects].sort((left, right) => left.localeCompare(right)),
      levels: values('level'), credits: values('credits'), formats: values('format'),
      programs: values('program').slice(0, 100),
      campus: { available: values('campus').length > 0, values: values('campus') },
      school: { available: values('school').length > 0, values: values('school') },
    },
    importStaging: {
      snapshot: staging.snapshot,
      reviewRequired: staging.reviewRequired,
      invalidRows: staging.invalidRows,
    },
  }
}

/** The model's bytes, from a .json or .json.gz file; a missing file says which setting to change. */
const readModel = async (sourcePath) => {
  let bytes
  try { bytes = await readFile(sourcePath) } catch (error) {
    if (error?.code === 'ENOENT') throw new Error(`The catalog course data was not found at ${sourcePath}. It ships as ${DEFAULT_SOURCE_LABEL}; set PITT_CATALOG_SOURCE to another .json or .json.gz file to use different data.`)
    throw error
  }
  return JSON.parse((bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString('utf8'))
}

export const createPittCatalogStore = async ({ sourcePath = process.env.PITT_CATALOG_SOURCE || DEFAULT_SOURCE_PATH } = {}) => {
  // The response names the data, never where it sits on this machine.
  const reference = sourcePath === DEFAULT_SOURCE_PATH ? DEFAULT_SOURCE_LABEL : basename(sourcePath)
  const model = await readModel(sourcePath)
  const staging = stagePreprocessedCatalogModel(model, { reference, stagedAt: model.metadata?.generatedAt || new Date().toISOString() })
  const byId = new Map(model.catalogCourses.map((course) => [courseKey(course), course]))
  return {
    metadata: () => metadata(model, staging, reference),
    courses: (params) => queryCourses(model, params),
    subject: (subject, params) => queryCourses(model, new URLSearchParams({ ...Object.fromEntries(params), subject })),
    course: (id) => byId.get(id) || null,
  }
}

const sendJson = (response, status, payload) => {
  response.statusCode = status
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.setHeader('cache-control', 'private, max-age=300')
  response.setHeader('access-control-allow-origin', process.env.CATALOG_API_ALLOWED_ORIGIN || '*')
  response.end(JSON.stringify(payload))
}

/** Node/Vite-compatible handler for the server-side Pitt Catalog browse API. */
export const createPittCatalogApi = async (options = {}) => {
  const store = await createPittCatalogStore(options)
  return (request, response, next) => {
    const url = new URL(request.url || '/', 'http://catalog.local')
    const path = url.pathname.replace(/^\/api\/catalog\/?/, '').replace(/^\//, '')
    if (request.method !== 'GET') { sendJson(response, 405, { error: 'method_not_allowed' }); return }
    if (!path || path === 'meta') { sendJson(response, 200, store.metadata()); return }
    if (path === 'courses') { sendJson(response, 200, store.courses(url.searchParams)); return }
    if (path.startsWith('subjects/')) { sendJson(response, 200, store.subject(decodeURIComponent(path.slice('subjects/'.length)), url.searchParams)); return }
    if (path.startsWith('courses/')) {
      const course = store.course(decodeURIComponent(path.slice('courses/'.length)))
      sendJson(response, course ? 200 : 404, course ? detail(course) : { error: 'course_not_found' })
      return
    }
    if (typeof next === 'function') { next(); return }
    sendJson(response, 404, { error: 'not_found' })
  }
}
