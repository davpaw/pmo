/**
 * Which student or staff record a signed-in person is, from the email the identity provider verified.
 *
 * A provider's subject is opaque, so it cannot be the person's id. The link is the verified email, compared with the
 * email on the published student and staff records, and only when it matches exactly one record:
 *
 *   matched     one record: its id is the person's id for "my" reads, proposals, consent and the access log
 *   none        no record carries that email, or the provider verified none: signed in, with no record
 *   ambiguous   two or more records carry it (two students, or a student and a staff member): nobody is matched
 *
 * Nothing is guessed. The comparison is the whole address, case-folded and nothing else: no trimming of the provider's
 * value, no removal of "+tag", no Unicode folding (a full-width look-alike is a different address), no domain
 * matching, and an address with anything but visible ASCII never matches. The match is made from the published rows on
 * every request, so an email changed at the college stops matching at once. Results carry ids and kinds, never emails.
 */
const MAX_LISTED = 20

/** The address as compared, or null when it is not something to match on. */
export const comparableEmail = (value, { trim = false } = {}) => {
  if (typeof value !== 'string') return null
  const text = trim ? value.trim() : value
  if (!/^[\x21-\x7e]{3,254}$/.test(text)) return null
  const [local, domain, ...rest] = text.split('@')
  if (rest.length || !local || !domain || !domain.includes('.')) return null
  return text.toLowerCase()
}

export const createPersonMatcher = ({ getImports, extraRecords = () => [] } = {}) => {
  let held = { version: null, index: null, ids: null }
  const build = (imports) => {
    const index = new Map()
    const ids = new Set()
    const add = (kind, id, email) => {
      if (id) ids.add(`${kind}:${id}`)
      const key = comparableEmail(email, { trim: true })
      if (!key || !id) return
      const list = index.get(key) || []
      if (!list.some((item) => item.kind === kind && item.id === id)) list.push({ kind, id })
      index.set(key, list)
    }
    if (imports) {
      for (const row of imports.datasetRows('students')) add('student', String(row.student_id), row.email)
      for (const row of imports.datasetRows('staff')) add('staff', String(row.staff_id), row.email)
    }
    for (const row of extraRecords()) add(row.kind, row.id, row.email)
    return { index, ids }
  }
  const current = () => {
    const imports = getImports?.() ?? null
    const version = `${imports ? imports.datasetVersion('students', 'staff') : 'none'}|${extraRecords().length}`
    if (version !== held.version) held = { version, ...build(imports) }
    return held.index
  }
  return Object.freeze({
    /** Whether a published student or staff record with this kind and id exists now (a link to one that has gone must stop matching). */
    has(kind, id) {
      current()
      return held.ids.has(`${kind}:${id}`)
    },
    /** @returns {{ status: 'matched', kind: 'student' | 'staff', id: string } | { status: 'none', reason: string } | { status: 'ambiguous', count: number }} */
    match(email) {
      const key = comparableEmail(email)
      if (!key) return { status: 'none', reason: 'no_verified_email' }
      const found = current().get(key) || []
      if (found.length === 1) return { status: 'matched', ...found[0] }
      return found.length ? { status: 'ambiguous', count: found.length } : { status: 'none', reason: 'no_record' }
    },
    /** Emails carried by more than one record, as the records' ids, for the data steward. Never the email itself. */
    ambiguous() {
      const groups = [...current().values()].filter((list) => list.length > 1)
      return { total: groups.length, groups: groups.slice(0, MAX_LISTED).map((records) => ({ records: records.map((item) => ({ ...item })) })), truncated: groups.length > MAX_LISTED }
    },
  })
}
