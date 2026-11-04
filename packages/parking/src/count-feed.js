import { validateCampusFeed } from '../../../src/contracts/campus-connections.js'
import { lotAvailability, DEFAULT_PARKING_RULE } from './service.js'

/** Absolute lot counts, not increment events: replaying a sensor snapshot cannot double-count a car. */
export const createParkingCountFeed = ({ read, now = Date.now } = {}) => ({
  availability: async (rule = DEFAULT_PARKING_RULE) => {
    let snapshot
    try { snapshot = await read() } catch { return { found: false, notLoaded: true, code: 'feed_unavailable' } }
    if (!snapshot?.ok || validateCampusFeed('parking', snapshot.data, { now: now() }).length) return { found: false, notLoaded: true, code: 'feed_unavailable' }
    const lots = snapshot.data.records.map((row) => ({ id: row.lotId, name: row.name, permitType: row.permitType, capacity: row.capacity, occupancyPct: row.occupied / row.capacity * 100 }))
    return { found: true, ...lotAvailability(lots, rule), asOf: snapshot.data.asOf }
  },
})
