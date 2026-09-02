/**
 * Header resolution for incoming files.
 *
 * Provider exports rarely match a template's header names exactly: the same
 * column arrives as `student_id`, `Student ID`, `StudentId` or `student-id`
 * depending on who produced the file. Matching was exact-after-lowercase, so
 * any of those variants failed the import and the operator was told which
 * headers were "missing" — leaving them to rename columns by hand in a file
 * they may not own.
 *
 * This resolves what can be resolved deterministically and reports what it
 * did, so a run only stops for a column that genuinely is not present.
 */

/** Collapse a header to its comparable identity: `Student ID` -> `studentid`. */
export const normalizeHeader = (header = '') =>
  String(header).trim().toLowerCase().replace(/[^a-z0-9]/g, '')

/**
 * Column names that mean the same thing across providers. Keys and values are
 * both normalized forms. Extend this rather than special-casing a caller.
 */
export const HEADER_ALIASES = Object.freeze({
  studentid: ['student', 'sid', 'studentnumber', 'studentidnumber', 'personid'],
  externalid: ['id', 'recordid', 'sourceid', 'externalidentifier'],
  termcode: ['term', 'termid', 'academicterm', 'enrollmentterm'],
  programcode: ['program', 'programid', 'major', 'majorcode', 'planofstudy'],
  status: ['recordstatus', 'enrollmentstatus', 'state'],
  amount: ['awardamount', 'disbursementamount', 'value', 'total'],
  processdate: ['date', 'effectivedate', 'postdate', 'transactiondate'],
  filename: ['file', 'document', 'documentname', 'attachment'],
  awardyear: ['aidyear', 'year', 'academicyear'],
  email: ['emailaddress', 'studentemail'],
})

/** normalized alias -> canonical normalized header */
const ALIAS_LOOKUP = Object.freeze(Object.fromEntries(
  Object.entries(HEADER_ALIASES).flatMap(([canonical, aliases]) =>
    aliases.map((alias) => [alias, canonical]))
))

/**
 * Match each expected header to an actual one.
 *
 * @param {string[]} expected header names the template requires
 * @param {string[]} actual header names present in the file
 * @returns {{
 *   resolved: Record<string, string>,
 *   exact: string[],
 *   normalized: Array<{ expected: string, actual: string }>,
 *   aliased: Array<{ expected: string, actual: string }>,
 *   missing: string[],
 *   unused: string[],
 * }}
 */
export const resolveHeaders = (expected = [], actual = []) => {
  const actualByNormal = new Map()
  for (const header of actual) {
    const key = normalizeHeader(header)
    // first occurrence wins, so a duplicate column cannot shadow the original
    if (key && !actualByNormal.has(key)) {
      actualByNormal.set(key, header)
    }
  }

  /** @type {Record<string, string>} */
  const resolved = {}
  const exact = []
  const normalized = []
  const aliased = []
  const missing = []
  const claimed = new Set()

  for (const want of expected) {
    const wantNormal = normalizeHeader(want)

    // 1. the file already uses this exact name
    const exactHit = actual.find((header) => header === want)
    if (exactHit !== undefined) {
      resolved[want] = exactHit
      exact.push(want)
      claimed.add(exactHit)
      continue
    }

    // 2. same identity once case and separators are ignored
    const normalHit = actualByNormal.get(wantNormal)
    if (normalHit !== undefined) {
      resolved[want] = normalHit
      normalized.push({ expected: want, actual: normalHit })
      claimed.add(normalHit)
      continue
    }

    // 3. a known alias for this column, in either direction
    const aliasCandidates = [
      ...(HEADER_ALIASES[wantNormal] || []),
      ...Object.keys(ALIAS_LOOKUP).filter((alias) => ALIAS_LOOKUP[alias] === wantNormal),
    ]
    const aliasHit = aliasCandidates.map((alias) => actualByNormal.get(alias)).find(Boolean)
    if (aliasHit !== undefined) {
      resolved[want] = aliasHit
      aliased.push({ expected: want, actual: aliasHit })
      claimed.add(aliasHit)
      continue
    }

    // 4. the file has a column whose canonical form is what we want
    const canonicalHit = [...actualByNormal.entries()]
      .find(([key]) => ALIAS_LOOKUP[key] === wantNormal)
    if (canonicalHit) {
      resolved[want] = canonicalHit[1]
      aliased.push({ expected: want, actual: canonicalHit[1] })
      claimed.add(canonicalHit[1])
      continue
    }

    missing.push(want)
  }

  // Compared by exact string: a second column with the same identity as one
  // already mapped is unused, and the operator should be able to see that.
  const unused = actual.filter((header) => !claimed.has(header))
  return { resolved, exact, normalized, aliased, missing, unused }
}

/**
 * A one-line account of what was resolved automatically, for the run log.
 * Returns '' when every header matched exactly and there is nothing to report.
 */
export const describeResolution = ({ normalized = [], aliased = [], missing = [] } = {}) => {
  const parts = []
  const auto = [...normalized, ...aliased]
  if (auto.length) {
    parts.push(`Auto-matched ${auto.length} header${auto.length === 1 ? '' : 's'}: `
      + auto.map(({ expected, actual }) => `${actual} → ${expected}`).join(', '))
  }
  if (missing.length) {
    parts.push(`Not present in the file: ${missing.join(', ')}`)
  }
  return parts.join('. ')
}
