/** What Operations watches: the platform services and the limits they run under. */
export const SERVICES = Object.freeze([
  { id: 'policy-engine', name: 'Policy engine', latencyMs: 12 },
  { id: 'proposals', name: 'Proposal store', latencyMs: 18 },
  { id: 'consent', name: 'Consent store', latencyMs: 9 },
  { id: 'ledger', name: 'Audit ledger', latencyMs: 21 },
  { id: 'events', name: 'Event backbone', latencyMs: 34 },
  { id: 'agents', name: 'Agent registry', latencyMs: 15 },
])

export const serviceHealth = (mode) => SERVICES.map((service) => {
  if (mode === 'degraded' && service.id === 'ledger') return { ...service, status: 'failed', note: 'Chain verification failed.' }
  if (mode === 'degraded' && ['proposals', 'policy-engine'].includes(service.id)) return { ...service, status: 'read-only', note: 'Writes are blocked until the ledger is recovered.' }
  return { ...service, status: 'up', note: '' }
})

export const PLATFORM_FACTS = Object.freeze({
  registry: { actions: 126, proposeOnly: 74, notConnected: 45 },
  rateLimit: { perActorPerMinute: 60, writesPerMinute: 20, throttled24h: 3 },
  events: { published24h: 1284, backlog: 0 },
})
