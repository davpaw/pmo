import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'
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
  const hits = config.riskTerms.filter((term) => text.includes(term))
  return { hits, risk: hits.length > config.highRiskTermCount ? 'high' : hits.length ? 'low' : 'none' }
}

export const createCampusLifeService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(CAMPUS_LIFE_WORKSPACE_ID, dataset)
  const { events, students, housingAssignments, parkingPermits, parkingLots } = base.tables
  const residents = new Set(housingAssignments.map((row) => row.studentId))
  const commuterLots = new Set(parkingLots.filter((lot) => lot.permitType === 'commuter').map((lot) => lot.id))
  const commuters = new Set(parkingPermits.filter((row) => row.status === 'active' && commuterLots.has(row.lotId)).map((row) => row.studentId))
  return Object.freeze({
    ...base,
    /** Events a student may see: drafts are internal and never listed. */
    publicEvents: (query = '') => events
      .filter((event) => event.status !== 'draft' && event.name.toLowerCase().includes(String(query).toLowerCase()))
      .map((event) => ({ id: event.id, name: event.name, startsAt: event.startsAt, capacity: event.capacity, full: event.status === 'full' })),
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
})
