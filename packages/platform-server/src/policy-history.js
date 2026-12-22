import { PolicyWorkflowError } from './policy-lifecycle.js'

/**
 * Policy history for auditors (8.20.22, G-003, G-037).
 *
 * Two reads over the versions a caller may already read in the policy catalog; neither changes anything and neither grants a power:
 *
 *   export  a policy's published versions with effective dates, author, reviewers, reason and any rollback, as JSON rows or a CSV
 *           file. Bounded to MAX_VERSIONS. Cells a spreadsheet would run as a formula are kept as text. The export is audited with
 *           ids and counts only, never the policy's content.
 *   asOf    "what did this policy say last March": the question is resolved to a date or a month from a closed list of wordings
 *           (English and Spanish month names, ISO dates), and the answer cites the version ids and dates in force then. It states
 *           what was in force by effective date. It never says a policy was or was not complied with, and when the date cannot be
 *           resolved, or no version existed then, it refuses with a code.
 *
 * No policy-authoring work unit is registered for these reads (src/contracts is outside this step), so, like the 8.20.17 assistant, the
 * binding is the local unit below. The limitation is recorded in the step notes.
 */
export const POLICY_HISTORY_UNIT = 'policy-history-read'
export const MAX_VERSIONS = 500
export const QUESTION_MAX = 300
export const EXPORT_COLUMNS = Object.freeze(['Policy ID', 'Version', 'Version ID', 'Effective from', 'Effective until', 'Published', 'Author', 'Reviewers', 'Reason', 'Rolled back from'])

const fold = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const fail = (code, message) => { throw new PolicyWorkflowError(code, message) }
const day = (value) => new Date(value).toISOString().slice(0, 10)
const versionId = (policyId, version) => `${policyId}@v${version}`

const csvCell = (value) => {
  let text = String(value ?? '')
  // A cell a spreadsheet would run as a formula is kept as text.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

const MONTHS = [
  ['january', 'enero'], ['february', 'febrero'], ['march', 'marzo'], ['april', 'abril'], ['may', 'mayo'], ['june', 'junio'],
  ['july', 'julio'], ['august', 'agosto'], ['september', 'septiembre', 'setiembre'], ['october', 'octubre'], ['november', 'noviembre'], ['december', 'diciembre'],
]
const MONTH_WORDS = MONTHS.flatMap((names, index) => names.map((name) => [name, index]))
const MONTH_PATTERN = new RegExp(`\\b(${MONTH_WORDS.map(([name]) => name).join('|')})\\b`, 'g')
const monthIndex = (name) => MONTH_WORDS.find(([word]) => word === name)[1]
const pad = (n) => String(n).padStart(2, '0')
const lastDayOf = (year, month) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate()

/**
 * Resolve the date a question names. Returns { ok: true, from, to, kind: 'day' | 'month' } as ISO days, or { ok: false, code } with
 * NO_DATE, AMBIGUOUS_DATE, DATE_INVALID or DATE_IN_FUTURE. A month with no year is the most recent one that has begun before today
 * ("last March"); "last year" or "año pasado" with a month means that month of the year before. Nothing else is guessed.
 */
export const resolveAsOfDate = (question, today) => {
  const text = fold(question)
  const [ty, tm] = [Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1]
  const iso = [...new Set(text.match(/(?<![\d-])\d{4}-\d{2}-\d{2}(?![\d-])/g) || [])]
  const months = [...text.matchAll(MONTH_PATTERN)].filter((m) => m[1] !== 'may' || /\b(in|of|last|during|en|de|del|el|pasado|since|until)\s+may\b|\bmay\s+(\d{1,2}\b|de\b|of\b|\d{4})/.test(text))
  const names = [...new Set(months.map((m) => monthIndex(m[1])))]
  if (iso.length + names.length === 0) return { ok: false, code: 'NO_DATE' }
  if (iso.length > 1 || (iso.length && names.length) || names.length > 1) return { ok: false, code: 'AMBIGUOUS_DATE' }
  if (iso.length) {
    const [y, m, d] = iso[0].split('-').map(Number)
    if (m < 1 || m > 12 || d < 1 || d > lastDayOf(y, m - 1)) return { ok: false, code: 'DATE_INVALID' }
    if (iso[0] > today) return { ok: false, code: 'DATE_IN_FUTURE' }
    return { ok: true, from: iso[0], to: iso[0], kind: 'day' }
  }
  const month = names[0]
  const word = months[0][1]
  const years = [...new Set((text.match(/(?<![\d.-])(19|20)\d{2}(?![\d-])/g) || []).map(Number))]
  if (years.length > 1) return { ok: false, code: 'AMBIGUOUS_DATE' }
  const days = [...text.matchAll(new RegExp(`(?:\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:de\\s+|of\\s+)?${word}\\b)|(?:\\b${word}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*(?:de|of)?\\s*\\d{3}))`, 'g'))].map((m) => Number(m[1] || m[2]))
  let year = years[0]
  if (year === undefined) {
    // "Last March": the latest one that has ended; with a day named, this month counts.
    year = /\b(last year|previous year|ano pasado|ano anterior)\b/.test(text) ? ty - 1 : month < tm || (month === tm && days.length) ? ty : ty - 1
  }
  if (days.length > 1) return { ok: false, code: 'AMBIGUOUS_DATE' }
  if (days.length === 1) {
    if (days[0] < 1 || days[0] > lastDayOf(year, month)) return { ok: false, code: 'DATE_INVALID' }
    const one = `${year}-${pad(month + 1)}-${pad(days[0])}`
    return one > today ? { ok: false, code: 'DATE_IN_FUTURE' } : { ok: true, from: one, to: one, kind: 'day' }
  }
  const from = `${year}-${pad(month + 1)}-01`
  if (from > today) return { ok: false, code: 'DATE_IN_FUTURE' }
  const end = `${year}-${pad(month + 1)}-${pad(lastDayOf(year, month))}`
  return { ok: true, from, to: end > today ? today : end, kind: 'month' }
}

const tokens = (value) => fold(value).split(/[^a-z0-9]+/).filter((word) => word.length >= 4)

/** The policy a question names: by identifier, else by the title words it shares. Refuses when none or more than one fits. */
export const namePolicy = (question, candidates, policyId) => {
  if (policyId) { const hit = candidates.filter((policy) => policy.id === policyId); return hit.length ? { ok: true, policy: hit[0] } : { ok: false, code: 'NO_POLICY' } }
  const text = fold(question)
  let named = candidates.filter((policy) => fold(policy.id) && text.includes(fold(policy.id)))
  if (!named.length) {
    const scored = candidates.map((policy) => ({ policy, score: tokens(policy.title).filter((word) => text.includes(word)).length })).filter((entry) => entry.score > 0)
    const best = Math.max(0, ...scored.map((entry) => entry.score))
    named = scored.filter((entry) => entry.score === best).map((entry) => entry.policy)
  }
  if (!named.length) return { ok: false, code: 'NO_POLICY' }
  if (named.length > 1) return { ok: false, code: 'AMBIGUOUS_POLICY' }
  return { ok: true, policy: named[0] }
}

/**
 * @param {{ policies: object, catalog: object, now?: () => string, audit?: Function, nameOf?: (actor: object, personId: string) => string | null }} deps
 *   audit(type, actor, payload) records ids, dates and counts only. nameOf returns a display name only where the caller may read
 *   people's names; otherwise null and the id is shown.
 */
export const createPolicyHistory = ({ policies, catalog, now = () => new Date().toISOString(), audit = () => {}, nameOf = () => null }) => {
  const drafts = () => new Map(policies.listDrafts().map((draft) => [draft.id, draft]))
  const readable = (actor, policyId) => policies.history(policyId).filter((policy) => catalog.can(actor, policy)).sort((a, b) => a.version - b.version)
  const rowOf = (actor, policy, byDraft) => {
    const draft = byDraft.get(policy.publication?.draftId)
    const reviewers = (policy.publication?.reviewers || []).map((r) => { const name = nameOf(actor, r.actorId); return { actorId: r.actorId, ...(name ? { name } : {}), at: r.at } })
    return {
      policyId: policy.id, version: policy.version, versionId: versionId(policy.id, policy.version), title: policy.title,
      effectiveFrom: policy.effectiveFrom, effectiveUntil: policy.effectiveUntil ?? null, publishedAt: policy.publication?.at ?? null,
      authorId: draft?.author?.id ?? null, reviewers, reason: draft?.changeNote ?? null,
      rollbackOf: draft?.rollbackOf?.version === undefined ? null : draft.rollbackOf.version,
    }
  }
  const versionsFor = (actor, policyId) => {
    const held = readable(actor, policyId)
    if (!held.length) fail('POLICY_NOT_FOUND', 'No version of that policy is available to you.')
    const byDraft = drafts()
    return held.map((policy) => rowOf(actor, policy, byDraft))
  }
  return {
    /** The versions of one policy a caller may read, oldest first, as rows (JSON) or a CSV document. */
    export(actor, policyId, { format = 'json' } = {}) {
      if (typeof policyId !== 'string' || !policyId) fail('POLICY_INVALID', 'A policy identifier is required.')
      if (!['json', 'csv'].includes(format)) fail('POLICY_INVALID', 'The format is json or csv.')
      const all = versionsFor(actor, policyId)
      const rows = all.slice(-MAX_VERSIONS)
      const exportedAt = now()
      const body = { policyId, format, exportedAt, count: rows.length, truncated: all.length > rows.length, unit: POLICY_HISTORY_UNIT, rows }
      if (format === 'csv') {
        const line = (row) => [row.policyId, row.version, row.versionId, row.effectiveFrom, row.effectiveUntil ?? '', row.publishedAt ?? '', row.authorId ?? '',
          row.reviewers.map((r) => (r.name ? `${r.name} (${r.actorId})` : r.actorId)).join('; '), row.reason ?? '', row.rollbackOf ?? ''].map(csvCell).join(',')
        body.filename = `${policyId.replace(/[^A-Za-z0-9_.-]/g, '_')}-history-${day(exportedAt)}.csv`
        body.csv = [EXPORT_COLUMNS.map(csvCell).join(','), ...rows.map(line)].join('\r\n') + '\r\n'
      }
      audit('policy.history_exported', actor, { policyId, versions: rows.length, format })
      return body
    },
    /** "What did this policy say on a date?" Always returns an answer or a refusal with a code; it never throws for the question itself. */
    asOf(actor, body = {}) {
      const question = String(body.question ?? '').trim().slice(0, QUESTION_MAX)
      const refuse = (code, extra = {}) => {
        audit('policy.history_refused', actor, { code, ...(extra.policyId ? { policyId: extra.policyId } : {}) })
        return { answered: false, code, ...extra }
      }
      if (!question) return refuse('EMPTY')
      const candidates = policies.active().filter((policy) => catalog.can(actor, policy))
      const seen = new Map(candidates.map((policy) => [policy.id, policy]))
      // A policy that is no longer active can still have been in force then.
      for (const policy of policies.history()) if (!seen.has(policy.id) && catalog.can(actor, policy)) seen.set(policy.id, policy)
      const named = namePolicy(question, [...seen.values()], typeof body.policyId === 'string' ? body.policyId : undefined)
      if (!named.ok) return refuse(named.code)
      const today = day(now())
      const when = resolveAsOfDate(question, today)
      if (!when.ok) return refuse(when.code, { policyId: named.policy.id })
      const from = Date.parse(`${when.from}T00:00:00.000Z`), to = Date.parse(`${when.to}T23:59:59.999Z`)
      const versions = readable(actor, named.policy.id).filter((policy) => Date.parse(policy.effectiveFrom) <= to && (!policy.effectiveUntil || Date.parse(policy.effectiveUntil) > from))
      if (!versions.length) return refuse('NO_VERSION', { policyId: named.policy.id, from: when.from, to: when.to })
      audit('policy.history_answered', actor, { policyId: named.policy.id, from: when.from, to: when.to, versions: versions.map((policy) => policy.version) })
      return {
        answered: true, unit: POLICY_HISTORY_UNIT, policyId: named.policy.id, title: named.policy.title, from: when.from, to: when.to, kind: when.kind,
        // Versions are cited by id and effective dates. What was in force is a statement of record, never a finding of compliance.
        versions: versions.map((policy) => ({ version: policy.version, versionId: versionId(policy.id, policy.version), effectiveFrom: policy.effectiveFrom, effectiveUntil: policy.effectiveUntil ?? null, statement: policy.explanation ?? null })),
        basis: 'effective-dates',
      }
    },
  }
}
