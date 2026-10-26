import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'
import { resolveConductStandard } from '../../../src/contracts/campus-policies.js'
import { DEFAULT_SCREENING_CONFIG } from './index.js'

export const CAMPUS_LIFE_WORKSPACE_ID = 'campus-life'

export const ANNOUNCEMENT_LIMITS = Object.freeze({ titleMax: 80, bodyMax: 500 })
export const ANNOUNCEMENT_AUDIENCES = Object.freeze(['all-students', 'residents', 'commuters'])

export const validateAnnouncement = ({ title, body, audience } = {}) => {
  const errors = []
  if (!String(title || '').trim()) errors.push('Give the announcement a title.')
  else if (title.length > ANNOUNCEMENT_LIMITS.titleMax) errors.push(`A title is at most ${ANNOUNCEMENT_LIMITS.titleMax} characters.`)
  if (!String(body || '').trim()) errors.push('Write the message.')
  else if (body.length > ANNOUNCEMENT_LIMITS.bodyMax) errors.push(`A message is at most ${ANNOUNCEMENT_LIMITS.bodyMax} characters.`)
  if (!ANNOUNCEMENT_AUDIENCES.includes(audience)) errors.push('Choose who the announcement is for.')
  return errors
}

/** Which review terms a message trips. A hit raises the reviewer's attention; it never publishes or blocks on its own. */
export const screenAnnouncement = ({ title = '', body = '' } = {}, config = DEFAULT_SCREENING_CONFIG) => {
  const text = `${title} ${body}`.toLowerCase()
  const standard = resolveConductStandard({ riskTerms: config.riskTerms, highRiskTermCount: config.highRiskTermCount })
  const hits = standard.riskTerms.filter((term) => text.includes(term))
  return { hits, risk: hits.length > standard.highRiskTermCount ? 'high' : hits.length ? 'low' : 'none' }
}

export const createCampusLifeService = (dataset = defaultDataset(), { conductStandard = {} } = {}) => {
  const standard = resolveConductStandard(conductStandard)
  const base = createServiceFacade(CAMPUS_LIFE_WORKSPACE_ID, dataset)
  const { events, students, housingAssignments, parkingPermits, parkingLots } = base.tables
  const residents = new Set(housingAssignments.map((row) => row.studentId))
  const commuterLots = new Set(parkingLots.filter((lot) => lot.permitType === 'commuter').map((lot) => lot.id))
  const commuters = new Set(parkingPermits.filter((row) => row.status === 'active' && commuterLots.has(row.lotId)).map((row) => row.studentId))
  return Object.freeze({
    ...base,
    screenAnnouncement: (message) => screenAnnouncement(message, standard),
    /** Events a student may see: drafts are internal and never listed. */
    publicEvents: (query = '') => events
      .filter((event) => event.status !== 'draft' && event.name.toLowerCase().includes(String(query).toLowerCase()))
      .map((event) => ({ id: event.id, name: event.name, startsAt: event.startsAt, capacity: event.capacity, full: event.status === 'full' })),
    /**
     * The club and organization directory, from a `clubs` table of { id, name, category, description, status, meets,
     * publicContact } rows. Only active clubs are listed. `publicContact` is whatever the club chose to publish (a
     * shared address or a desk); an officer's own email or phone, an advisor's contact and the member list are never
     * returned, however a row was loaded. Null until a college publishes a directory.
     */
    clubs: ({ q, category } = {}) => {
      const rows = base.tables.clubs
      if (!Array.isArray(rows)) return null
      const text = String(q ?? '').trim().toLowerCase().slice(0, 80)
      const kind = String(category ?? '').trim().toLowerCase().slice(0, 40)
      const clip = (value, length) => (typeof value === 'string' ? value.slice(0, length) : null)
      return rows.filter((row) => row.status === 'active' && row.name)
        .filter((row) => (!kind || String(row.category ?? '').toLowerCase() === kind) && (!text || `${row.name} ${row.description ?? ''} ${row.category ?? ''}`.toLowerCase().includes(text)))
        .sort((a, b) => String(a.name).localeCompare(String(b.name)))
        .map((row) => ({ id: row.id, name: String(row.name).slice(0, 120), category: clip(row.category, 40), description: clip(row.description, 400), meets: clip(row.meets, 160), contact: clip(row.publicContact, 160) }))
    },
    eventSummary: () => ({
      open: events.filter((event) => event.status === 'open').length,
      full: events.filter((event) => event.status === 'full').length,
      draft: events.filter((event) => event.status === 'draft').length,
    }),
    /** How many people an audience would reach; a count, never a list. */
    reach: (audience) => ({ 'all-students': students.length, residents: residents.size, commuters: commuters.size })[audience] ?? 0,
  })
}

export const createCampusLifeReadHandlers = (service = createCampusLifeService()) => Object.freeze({
  'highered.campus-life.event-search': ({ query }) => {
    const found = service.publicEvents(query?.q)
    return { found: found.length > 0, events: found }
  },
  /** Public facts about active clubs, open to any signed-in person. Reads only. */
  'highered.campus-life.club-directory': ({ query }) => {
    const clubs = service.clubs({ q: query?.q, category: query?.category })
    if (clubs === null) return { found: false, message: 'The club directory is not recorded in the data yet, so there is nothing to show.' }
    if (!clubs.length) return { found: false, message: 'No club matches that.' }
    return { found: true, clubs: clubs.slice(0, 50), total: clubs.length, categories: [...new Set(clubs.map((club) => club.category).filter(Boolean))].sort() }
  },
})
