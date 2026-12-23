import { createServiceFacade, defaultDataset, planFor } from '@highered/synthetic-data'
import { prerequisiteExplorer, programLoadRule } from './academic-rules.js'
import { browseRequestKind } from './browse.js'
import { browseRefusal } from '../../../src/contracts/catalog-browse.js'

export const CATALOG_WORKSPACE_ID = 'catalog'

/**
 * When a draft release may go to the registrar. The registrar sets these; the
 * ceilings below are fixed in code, so a catalog manager cannot loosen the
 * gate and nobody can set it beyond what the catalog can absorb.
 */
export const DEFAULT_PUBLICATION_RULES = Object.freeze({ maxOpenConflicts: 0, maxCourseDropPct: 1 })
export const PUBLICATION_CEILINGS = Object.freeze({ maxOpenConflicts: 5, maxCourseDropPct: 5 })

export const validatePublicationRules = (rules = {}) => {
  const errors = []
  for (const [key, ceiling] of Object.entries(PUBLICATION_CEILINGS)) {
    const value = rules[key]
    if (!Number.isInteger(value) || value < 0) errors.push(`${key} must be a whole number of zero or more`)
    else if (value > ceiling) errors.push(`${key} cannot be more than ${ceiling}`)
  }
  return errors
}

/** Changes one or more publication rules. The result is the new rules, or the errors and the old rules. */
export const applyPublicationRulesChange = (rules, patch = {}) => {
  const unknown = Object.keys(patch).filter((key) => !(key in PUBLICATION_CEILINGS))
  if (unknown.length) return { ok: false, rules, errors: unknown.map((key) => `${key} cannot be changed here`) }
  const next = Object.freeze({ ...rules, ...patch })
  const errors = validatePublicationRules(next)
  return errors.length ? { ok: false, rules, errors } : { ok: true, rules: next, errors: [] }
}

const normalise = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()

export const createCatalogService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(CATALOG_WORKSPACE_ID, dataset)
  const { students, sections, catalogReleases, catalogConflicts } = base.tables
  let index = null
  const courses = () => {
    if (index) return index
    index = new Map()
    for (const major of new Set(students.map((student) => student.major))) {
      const { core, electives } = planFor(major)
      for (const [kind, list] of [['core', core], ['elective', electives]]) {
        for (const course of list) {
          const entry = index.get(course.id) || { id: course.id, code: course.code, title: course.title, subject: course.subject, subjectName: course.subjectName, credits: course.credits, level: course.level, programs: [] }
          if (!entry.programs.some((item) => item.major === major)) entry.programs.push({ major, as: kind })
          index.set(course.id, entry)
        }
      }
    }
    return index
  }
  const release = (id) => catalogReleases.find((item) => item.id === id) || null
  const published = () => catalogReleases.find((item) => item.status === 'published') || null

  return Object.freeze({
    ...base,
    releases: () => catalogReleases.map((item) => ({ ...item })),
    release: (id) => { const item = release(id); return item ? { ...item } : null },
    conflicts: ({ status } = {}) => catalogConflicts.filter((item) => !status || item.status === status).map((item) => ({ ...item, values: item.values.map((value) => ({ ...value })) })),
    search: ({ q = '', subject } = {}) => {
      const words = normalise(q).split(' ').filter(Boolean)
      return [...courses().values()].filter((course) => (!subject || course.subject === String(subject).toUpperCase())
        && words.every((word) => normalise(`${course.code} ${course.title} ${course.subjectName}`).includes(word)))
        .map(({ programs, ...course }) => course)
    },
    course: (id) => {
      const course = courses().get(id)
      if (!course) return null
      const offered = sections.filter((item) => item.courseId === id)
      return { ...course, programs: course.programs.map((item) => ({ ...item })), sectionsThisTerm: offered.length, seatsOpen: offered.reduce((total, item) => total + Math.max(0, item.capacity - item.enrolled), 0) }
    },
    prerequisiteExplorer: (id) => prerequisiteExplorer(id),
    programs: () => [...new Set(students.map((student) => student.major))].sort(),
    program: (major) => {
      const { core, electives } = planFor(major)
      return { major, core: core.map((course) => ({ id: course.id, code: course.code, title: course.title, credits: course.credits })), electives: electives.length, coreCredits: core.reduce((total, course) => total + course.credits, 0), loadRule: programLoadRule(major) }
    },
    /** Whether a draft may be proposed for publication, and every reason it may not. */
    publicationGate: (releaseId, rules = DEFAULT_PUBLICATION_RULES) => {
      const draft = release(releaseId)
      const current = published()
      const blockers = []
      if (!draft) return { allowed: false, blockers: ['unknown-release'], rules: { ...rules } }
      if (draft.status !== 'draft') blockers.push(`release-is-${draft.status}`)
      const open = catalogConflicts.filter((item) => item.status === 'review-required').length
      if (open > rules.maxOpenConflicts) blockers.push(`open-conflicts:${open}>${rules.maxOpenConflicts}`)
      if (current) {
        const droppedPct = Math.max(0, ((current.courseCount - draft.courseCount) / current.courseCount) * 100)
        if (droppedPct > rules.maxCourseDropPct) blockers.push(`course-drop:${droppedPct.toFixed(1)}%>${rules.maxCourseDropPct}%`)
      }
      return { allowed: blockers.length === 0, blockers, openConflicts: open, release: draft.id, publishedRelease: current?.id || null, rules: { ...rules } }
    },
  })
}

const RESULT_LIMIT = 40

/** Demonstration data is never an approved release: the browse contract is refused here, and the older reads are unchanged. */
const demonstrationBrowse = (query) => {
  const kind = browseRequestKind(query)
  if (kind.kind === 'refused') return kind.refusal
  return kind.kind === 'browse' ? browseRefusal('BROWSE_UNAVAILABLE', { reason: 'demonstration_data' }) : null
}

/** Read handlers for the platform API. The catalog is public to anyone with the workspace. */
export const createCatalogReadHandlers = (service = createCatalogService()) => Object.freeze({
  'highered.catalog.course-search': ({ query = {} }) => {
    const refused = demonstrationBrowse(query)
    if (refused) return refused
    const rows = service.search({ q: typeof query.q === 'string' ? query.q : '', subject: typeof query.subject === 'string' ? query.subject : undefined })
    return { release: service.releases().find((item) => item.status === 'published')?.id || null, total: rows.length, rows: rows.slice(0, RESULT_LIMIT) }
  },
  'highered.catalog.course-detail': ({ query = {} }) => {
    const refused = demonstrationBrowse(query)
    if (refused) return refused
    const id = typeof query.courseId === 'string' ? query.courseId.toUpperCase().replace(/[^A-Z0-9]/g, '') : ''
    const course = id ? service.course(id) : null
    return course ? { found: true, ...course, prerequisites: service.prerequisiteExplorer(id) } : { found: false, message: 'No course matches that code.' }
  },
  'highered.catalog.program-catalog': ({ query = {} }) => {
    const majors = typeof query.major === 'string' && query.major ? service.programs().filter((name) => normalise(name).includes(normalise(query.major))) : []
    if (!majors.length) return { found: false, programs: service.programs().slice(0, RESULT_LIMIT), message: 'Name a program to see what counts toward it.' }
    return { found: true, programs: majors.slice(0, 5).map((major) => service.program(major)) }
  },
})
