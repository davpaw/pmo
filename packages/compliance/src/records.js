/**
 * The compliance record: the disclosure log, incidents, retention holds and
 * evidence exports. Entries are appended and never edited; a hold is released
 * by adding a release time, not by deleting it.
 *
 * Nothing here decides whether an action may happen. The proposal service does
 * that, and handlers.js refuses to call these functions without an approved
 * proposal. The shapes follow findings F-01 (a disclosure log a student can
 * be shown) and F-05 (free text stays in the record, out of the audit log).
 *
 * Storage is injected as { getItem, setItem }. A store that cannot be read is
 * an error, never an empty record: forgetting a legal hold would be wrong.
 */
export const COMPLIANCE_RECORDS_KEY = 'compliance-records-v1'

export const DISCLOSURE_BASES = Object.freeze([
  'student-consent', 'directory-information', 'school-official', 'health-or-safety-emergency', 'legal-order', 'other',
])
export const INCIDENT_CATEGORIES = Object.freeze(['privacy', 'security', 'records', 'accessibility', 'other'])
export const INCIDENT_SEVERITIES = Object.freeze(['low', 'medium', 'high'])
export const HOLD_REASONS = Object.freeze(['litigation', 'audit', 'investigation', 'regulatory', 'other'])

export class ComplianceRecordError extends Error {
  constructor(message, code = 'COMPLIANCE_RECORD_INVALID') {
    super(message)
    this.name = 'ComplianceRecordError'
    this.code = code
  }
}

const fail = (message, code) => { throw new ComplianceRecordError(message, code) }
const ID = /^[A-Za-z0-9][A-Za-z0-9._:@+-]{0,127}$/
const CLASS = /^[a-z][a-z0-9-]{0,63}$/

const id = (value, label) => {
  if (typeof value !== 'string' || !ID.test(value)) fail(`${label} must be an identifier.`)
  return value
}
const words = (value, label, max) => {
  if (typeof value !== 'string' || !value.trim()) fail(`${label} is required.`)
  if (value.length > max) fail(`${label} must be ${max} characters or fewer.`)
  return value.trim()
}
const oneOf = (value, allowed, label) => {
  if (!allowed.includes(value)) fail(`${label} must be one of: ${allowed.join(', ')}.`)
  return value
}
const list = (value, label, { min = 0, max = 50, item }) => {
  if (!Array.isArray(value) || value.length < min || value.length > max) fail(`${label} must be a list of ${min} to ${max} items.`)
  return [...new Set(value.map(item))]
}
const recordClass = (value, label = 'A record class') => {
  if (typeof value !== 'string' || !CLASS.test(value)) fail(`${label} must be a short lower-case name such as transcript.`)
  return value
}

const memoryStorage = () => {
  const values = new Map()
  return { getItem: (key) => (values.has(key) ? values.get(key) : null), setItem: (key, value) => { values.set(key, String(value)) } }
}

const EMPTY = () => ({ disclosures: [], incidents: [], holds: [], exports: [] })

const clone = (value) => JSON.parse(JSON.stringify(value))

export const createComplianceRecords = ({ storage = memoryStorage(), key = COMPLIANCE_RECORDS_KEY, now = () => new Date().toISOString() } = {}) => {
  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return EMPTY()
    let parsed
    try { parsed = JSON.parse(raw) } catch { fail('The compliance record is unreadable. Restore it from backup before starting.', 'COMPLIANCE_STORE_CORRUPT') }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) fail('The compliance record is not in the expected shape.', 'COMPLIANCE_STORE_CORRUPT')
    const restored = { ...EMPTY(), ...parsed }
    if (Object.keys(EMPTY()).some(section => !Array.isArray(restored[section]))) fail('The compliance record lists cannot be read; refusing to start.', 'COMPLIANCE_STORE_CORRUPT')
    return restored
  }
  let state = load()

  // Persist first: if the write fails, memory still matches storage and the caller sees the error.
  const commit = (section, entries) => {
    const candidate = { ...state, [section]: entries }
    storage.setItem(key, JSON.stringify(candidate))
    state = candidate
  }
  const nextId = (prefix, section) => `${prefix}-${String(state[section].length + 1).padStart(5, '0')}`
  const append = (section, prefix, entry) => {
    const stored = { id: nextId(prefix, section), ...entry }
    commit(section, [...state[section], stored])
    return clone(stored)
  }

  return {
    /** An accounting of one disclosure of a student's records (FERPA 34 CFR 99.32). */
    logDisclosure({ studentId, recipient, purpose, records, basis, consentScope = null, proposalId, approvedBy }) {
      const entry = {
        studentId: id(studentId, 'The student'),
        recipient: words(recipient, 'The recipient', 200),
        purpose: words(purpose, 'The purpose', 300),
        records: list(records, 'The records disclosed', { min: 1, max: 20, item: (value) => recordClass(value) }),
        basis: oneOf(basis, DISCLOSURE_BASES, 'The basis'),
        consentScope: null,
        disclosedAt: now(),
        proposalId: id(proposalId, 'The proposal'),
        approvedBy: list(approvedBy, 'The approvers', { min: 1, max: 10, item: (value) => id(value, 'An approver') }),
      }
      if (entry.basis === 'student-consent') {
        if (!consentScope) fail('A disclosure on the student\'s consent names the consent scope it relies on.', 'CONSENT_SCOPE_REQUIRED')
        entry.consentScope = words(consentScope, 'The consent scope', 100)
      }
      return append('disclosures', 'disc', entry)
    },
    /** What the student may be shown about who has received their records. */
    disclosuresFor: (studentId) => clone(state.disclosures.filter((entry) => entry.studentId === studentId)),

    /** The summary is free text and is kept here only; events carry the id and category. */
    openIncident({ category, severity, summary, reportedBy, studentIds = [], proposalId }) {
      return append('incidents', 'inc', {
        category: oneOf(category, INCIDENT_CATEGORIES, 'The category'),
        severity: oneOf(severity, INCIDENT_SEVERITIES, 'The severity'),
        summary: words(summary, 'The summary', 2000),
        reportedBy: id(reportedBy, 'The reporter'),
        studentIds: list(studentIds, 'The students involved', { max: 200, item: (value) => id(value, 'A student') }),
        status: 'open',
        openedAt: now(),
        proposalId: id(proposalId, 'The proposal'),
      })
    },
    incidents: ({ status } = {}) => clone(state.incidents.filter((entry) => !status || entry.status === status)),

    /** A hold suspends disposal of what it covers until it is released. */
    placeHold({ recordClass: heldClass = null, studentId = null, reason, placedBy, proposalId }) {
      if (!heldClass && !studentId) fail('A hold names a record class, a student, or both.', 'HOLD_SCOPE_REQUIRED')
      return append('holds', 'hold', {
        scope: { recordClass: heldClass ? recordClass(heldClass) : null, studentId: studentId ? id(studentId, 'The student') : null },
        reason: oneOf(reason, HOLD_REASONS, 'The reason'),
        placedBy: id(placedBy, 'The person placing the hold'),
        placedAt: now(),
        proposalId: id(proposalId, 'The proposal'),
        releasedAt: null,
        releasedBy: null,
        releaseProposalId: null,
      })
    },
    releaseHold(holdId, { releasedBy, proposalId }) {
      const index = state.holds.findIndex((hold) => hold.id === holdId)
      if (index === -1) fail(`There is no hold ${String(holdId).slice(0, 40)}.`, 'HOLD_NOT_FOUND')
      if (state.holds[index].releasedAt) fail('That hold is already released.', 'HOLD_ALREADY_RELEASED')
      const released = { ...state.holds[index], releasedAt: now(), releasedBy: id(releasedBy, 'The person releasing the hold'), releaseProposalId: id(proposalId, 'The proposal') }
      commit('holds', state.holds.map((hold, position) => (position === index ? released : hold)))
      return clone(released)
    },
    activeHolds: () => clone(state.holds.filter((hold) => !hold.releasedAt)),
    /** True when an active hold covers this class of record, this student, or both. Disposal checks it. */
    isHeld({ recordClass: candidateClass = null, studentId = null } = {}) {
      return state.holds.some((hold) => !hold.releasedAt
        && (!hold.scope.recordClass || hold.scope.recordClass === candidateClass)
        && (!hold.scope.studentId || hold.scope.studentId === studentId))
    },

    /** Notes that an export was produced and what it contained, by count. The export holds no personal content (F-23). */
    recordExport({ kind, range, counts, requestedBy, proposalId }) {
      return append('exports', 'exp', {
        kind: words(kind, 'The export kind', 80),
        range: { from: words(range?.from, 'The start of the range', 40), to: words(range?.to, 'The end of the range', 40) },
        counts: clone(counts || {}),
        requestedBy: id(requestedBy, 'The requester'),
        producedAt: now(),
        proposalId: id(proposalId, 'The proposal'),
      })
    },
    exports: () => clone(state.exports),

    /** Counts only, for evidence exports. A range limits each count to entries made in it. */
    counts({ from = null, to = null } = {}) {
      const within = (at) => (!from || at >= from) && (!to || at <= to)
      const disclosures = state.disclosures.filter((entry) => within(entry.disclosedAt))
      const incidents = state.incidents.filter((entry) => within(entry.openedAt))
      const holds = state.holds.filter((hold) => within(hold.placedAt))
      return {
        disclosures: disclosures.length,
        incidents: { open: incidents.filter((entry) => entry.status === 'open').length, total: incidents.length },
        holds: { active: holds.filter((hold) => !hold.releasedAt).length, total: holds.length },
        exports: state.exports.filter((entry) => within(entry.producedAt)).length,
      }
    },
  }
}
