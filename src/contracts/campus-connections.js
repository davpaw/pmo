/** College-owned integration endpoints. Pure validation, shared by setup and server adapters. */
export const CAMPUS_CONNECTIONS = Object.freeze({
  dining: { title: 'Dining card/POS balances', direction: 'read', schema: 'highered.dining.balances.v1' },
  parking: { title: 'Parking gate/sensor counts', direction: 'read', schema: 'highered.parking.counts.v1' },
  calendar: { title: 'Campus calendar', direction: 'read', schema: 'highered.campus.events.v1' },
  organizations: { title: 'Student organizations', direction: 'read', schema: 'highered.campus.clubs.v1' },
  messages: { title: 'GW MCP campus message delivery', direction: 'write', schema: 'highered.campus.delivery.v1' },
  reports: { title: 'GW MCP report delivery', direction: 'write', schema: 'highered.reports.delivery.v1' },
  audiences: { title: 'Recruiting campaign audiences and consent', direction: 'read', schema: 'highered.recruiting.audiences.v1' },
  marketcircle: { title: 'GW MCP MarketCircle campaign drafts', direction: 'write', schema: '2026-08-26.marketcircle.v3' },
})
export const connectionPrefix = (id) => `HIGHERED_${id.toUpperCase()}`
export const connectionEnvKeys = (id) => ['URL', 'TOKEN', 'CONSENT'].map((key) => `${connectionPrefix(id)}_${key}`)
export const isConnectionUrl = (value) => {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash
  } catch { return false }
}
/** Writes must use an installed GW MCP registry binding, never a caller-selected downstream target. */
export const isConnectionEndpoint = (kind, value) => isConnectionUrl(value) && (CAMPUS_CONNECTIONS[kind]?.direction === 'read' || /^\/v1\/registry\/workflows\/[A-Za-z0-9_.-]+\/invoke$/.test(new URL(value).pathname))
const id = (v) => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/.test(v)
const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max
const nat = (v) => Number.isSafeInteger(v) && v >= 0
const date = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) && Number.isFinite(Date.parse(v))
const validators = {
  audiences: (r) => id(r.id) && ['email', 'sms'].includes(r.channel) && Array.isArray(r.prospects) && r.prospects.length <= 10000 && r.prospects.every((p) => id(p.id) && typeof p.consent === 'boolean' && typeof p.duplicate === 'boolean') && new Set(r.prospects.map((p) => p.id)).size === r.prospects.length,
  dining: (r) => id(r.studentId) && id(r.planId) && str(r.planName, 120) && nat(r.swipesInPlan) && nat(r.swipesRemaining) && nat(r.flexRemainingCents),
  parking: (r) => id(r.lotId) && str(r.name, 120) && str(r.permitType, 80) && nat(r.occupied) && nat(r.capacity) && r.capacity > 0 && r.occupied <= r.capacity,
  calendar: (r) => id(r.id) && str(r.name, 120) && date(r.startsAt) && nat(r.capacity) && ['open', 'full', 'draft', 'cancelled'].includes(r.status),
  organizations: (r) => id(r.id) && str(r.name, 120) && ['active', 'inactive'].includes(r.status) && ['category', 'description', 'meets', 'publicContact'].every((key) => r[key] === undefined || (typeof r[key] === 'string' && r[key].length <= 400)),
}
/** Reject a whole snapshot; findings never contain source values or student identifiers. */
export const validateCampusFeed = (kind, envelope, { now = Date.now(), maxAgeMs = 15 * 60000 } = {}) => {
  const errors = []
  if (!validators[kind] || envelope?.schema !== CAMPUS_CONNECTIONS[kind]?.schema) return ['schema']
  const timestamp = Date.parse(envelope?.asOf)
  if (!date(envelope?.asOf) || timestamp > now + 60000 || now - timestamp > maxAgeMs) errors.push('freshness')
  if (!Array.isArray(envelope?.records) || envelope.records.length > 10000) return [...errors, 'records']
  const seen = new Set()
  envelope.records.forEach((r, index) => {
    if (!r || typeof r !== 'object' || !validators[kind](r)) { errors.push(`row ${index + 1}: structure`); return }
    const key = r.studentId || r.lotId || r.id
    if (seen.has(key)) errors.push(`row ${index + 1}: duplicate`)
    seen.add(key)
  })
  return errors
}
