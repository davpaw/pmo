/**
 * Retention schedule and report.
 *
 * The periods below are PROPOSED defaults so the mechanism can be exercised.
 * They are not an institutional records schedule: the registrar or records
 * officer must set them, and legal hold and state rules can override them.
 *
 * The report only flags records that are past their period. It never deletes:
 * the audit ledger is a hash chain, so an entry cannot be removed without
 * breaking verification. Personal free text is therefore kept outside the
 * ledger (free-text store) and is what gets redacted; the ledger keeps only a
 * reference and a hash. The disposal process for the ledger is to archive a
 * closed segment together with its head hash, and for records to be redacted
 * or removed by a reviewed job once someone with authority approves the list.
 */
const YEAR_MS = 365 * 24 * 60 * 60 * 1000

export const RETENTION_SCHEDULE = Object.freeze([
  { id: 'proposals.terminal', store: 'records', description: 'Proposals that have finished (observed, rejected, expired, rolled back).', years: 3, disposal: 'redact personal fields, keep decision summary' },
  { id: 'free-text', store: 'records', description: 'Rationales, error messages, outcomes and access reasons kept outside the ledger.', years: 3, disposal: 'redact the text; the ledger keeps only the reference and a hash' },
  { id: 'consent', store: 'records', description: 'Consent grants and withdrawals.', years: 7, disposal: 'archive' },
  { id: 'events', store: 'ledger', description: 'Domain events.', years: 7, disposal: 'archive' },
  { id: 'audit', store: 'ledger', description: 'Hash-chained audit entries.', years: 7, disposal: 'archive closed segment with its head hash; never edit in place' },
  { id: 'policy.history', store: 'policy', description: 'Published policy versions.', years: null, disposal: 'keep: needed to explain any past decision' },
])

const TERMINAL = new Set(['observed', 'rejected', 'expired', 'rolled_back'])

export const retentionReport = ({ now = new Date().toISOString(), proposals = [], events = [], auditEntries = [], freeText = [], schedule = RETENTION_SCHEDULE } = {}) => {
  const rule = (id) => schedule.find((item) => item.id === id)
  const cutoff = (id) => { const years = rule(id)?.years; return years ? Date.parse(now) - years * YEAR_MS : null }
  const overdue = (items, stamp, id) => {
    const limit = cutoff(id)
    return limit === null ? [] : items.filter((item) => Date.parse(stamp(item)) < limit)
  }
  const dueProposals = overdue(proposals.filter((record) => TERMINAL.has(record.status)), (record) => record.history?.at(-1)?.at || record.createdAt, 'proposals.terminal')
  const dueEvents = overdue(events, (event) => event.at, 'events')
  const dueAudit = overdue(auditEntries, (entry) => entry.event.at, 'audit')
  const dueText = overdue(freeText.filter((entry) => entry.status === 'kept'), (entry) => entry.at, 'free-text')
  return {
    generatedAt: now,
    status: 'proposed-schedule-not-approved',
    schedule: schedule.map((item) => ({ ...item })),
    overdue: [
      { ruleId: 'proposals.terminal', count: dueProposals.length, ids: dueProposals.map((record) => record.id).slice(0, 100) },
      { ruleId: 'free-text', count: dueText.length, ids: dueText.map((entry) => entry.ref).slice(0, 100) },
      { ruleId: 'events', count: dueEvents.length, ids: [] },
      { ruleId: 'audit', count: dueAudit.length, ids: [] },
    ],
    totals: { proposals: proposals.length, events: events.length, auditEntries: auditEntries.length, freeText: freeText.length },
  }
}
