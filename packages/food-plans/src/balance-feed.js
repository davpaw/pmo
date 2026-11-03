import { validateCampusFeed } from '../../../src/contracts/campus-connections.js'

/** Card/POS snapshots replace balances; imports never return student data or a preview. */
export const createDiningBalanceFeed = ({ read, now = Date.now } = {}) => ({
  balanceFor: async (studentId, rule) => {
    let snapshot
    try { snapshot = await read() } catch { return { found: false, notLoaded: true, code: 'feed_unavailable' } }
    if (!snapshot?.ok || validateCampusFeed('dining', snapshot.data, { now: now() }).length) return { found: false, notLoaded: true, code: 'feed_unavailable' }
    const row = snapshot.data.records.find((item) => item.studentId === studentId)
    if (!row) return { found: false, message: 'No balance is recorded for this person.' }
    return { found: true, plan: row.planName, swipesRemaining: row.swipesRemaining, swipesInPlan: row.swipesInPlan, flexRemainingCents: row.flexRemainingCents, asOf: snapshot.data.asOf }
  },
})
