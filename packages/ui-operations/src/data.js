import { createOperationsService } from '@highered/business-operations'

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

/** A small campus for the demo: the same table shapes the real data uses, read through the business-operations service. */
const hours = (days, start, end) => ({ days, start, end })
export const CAMPUS_DEMO = Object.freeze({
  now: '2026-10-18T14:00:00Z',
  day: 'Tu',
  time: '10:00',
  dataset: {
    meta: { catalog: { academicPeriod: '2026-fall' } },
    tables: {
      rooms: [
        { id: 'AH-101', building: 'Alpha Hall', number: '101', capacity: 24 },
        { id: 'AH-102', building: 'Alpha Hall', number: '102', capacity: 60 },
        { id: 'BH-201', building: 'Beta Hall', number: '201', capacity: 35 },
        { id: 'GH-001', building: 'Gamma Hall', number: '001', capacity: 120 },
      ],
      sections: [
        { id: 'S-1001', term: '2026-fall', modality: 'In person', status: 'open', roomId: 'AH-101', meeting: hours(['Tu', 'Th'], 600, 690) },
        { id: 'S-1002', term: '2026-fall', modality: 'In person', status: 'open', roomId: 'BH-201', meeting: hours(['Tu'], 540, 630) },
        { id: 'S-1003', term: '2026-fall', modality: 'In person', status: 'open', roomId: 'BH-201', meeting: hours(['Tu'], 600, 690) },
      ],
      facilityStatus: [
        { building: 'Alpha Hall', status: 'open' },
        { building: 'Beta Hall', status: 'limited', note: 'Second floor closed' },
        { building: 'Gamma Hall', status: 'closed', note: 'Water main' },
      ],
      maintenanceWork: [
        { building: 'Beta Hall', kind: 'Elevator service', status: 'active', startsAt: '2026-10-16T08:00:00Z', endsAt: '2026-10-20T08:00:00Z', impact: 'Second floor rooms unavailable' },
        { building: 'Gamma Hall', kind: 'Pipe repair', status: 'active', startsAt: '2026-10-10T08:00:00Z', endsAt: '2026-10-17T08:00:00Z' },
      ],
    },
  },
})

export const campusDashboard = () => createOperationsService(CAMPUS_DEMO.dataset)
  .dashboard({ now: CAMPUS_DEMO.now, day: CAMPUS_DEMO.day, time: CAMPUS_DEMO.time })
