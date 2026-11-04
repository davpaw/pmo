import { validateCampusFeed } from '../../../src/contracts/campus-connections.js'

/** External records are reduced to public fields before any student read. No member/officer data leaves this adapter. */
export const createCampusDirectoryFeeds = ({ read, now = Date.now } = {}) => {
  const load = async (kind, project) => {
    try {
      const result = await read(kind)
      if (!result?.ok || validateCampusFeed(kind, result.data, { now: now() }).length) return { found: false, notLoaded: true, code: 'feed_unavailable' }
      const rows = project(result.data.records)
      return { found: rows.length > 0, asOf: result.data.asOf, [kind === 'calendar' ? 'events' : 'clubs']: rows }
    } catch { return { found: false, notLoaded: true, code: 'feed_unavailable' } }
  }
  return {
    events: (query = '') => load('calendar', (rows) => rows.filter((r) => ['open', 'full'].includes(r.status) && r.name.toLowerCase().includes(String(query).toLowerCase())).map((r) => ({ id: r.id, name: r.name, startsAt: r.startsAt, capacity: r.capacity, full: r.status === 'full' }))),
    clubs: ({ q = '', category = '' } = {}) => load('organizations', (rows) => rows.filter((r) => r.status === 'active' && (!category || r.category === category) && `${r.name} ${r.description || ''}`.toLowerCase().includes(String(q).toLowerCase())).map((r) => ({ id: r.id, name: r.name, category: r.category || null, description: r.description || null, meets: r.meets || null, contact: r.publicContact || null }))),
  }
}
