const BLOCKED_FIELD_RULES = Object.freeze([
  { pattern: /\b(name|full\s*name|email|phone|address|ssn|social\s*security)\b/i, reason: 'Personal contact fields are not allowed in cohort prompts.' },
  { pattern: /\b(race|ethnicity|disability|diagnos|medication|health\s*record)\b/i, reason: 'Protected or health fields are not allowed in cohort prompts.' },
])

const TERRITORY_POINTS = Object.freeze({
  'Western PA': Object.freeze([-80.0, 40.4]),
  'Eastern PA': Object.freeze([-75.2, 40.0]),
  Maryland: Object.freeze([-76.7, 39.0]),
  Ohio: Object.freeze([-82.8, 40.2]),
  'New Jersey': Object.freeze([-74.5, 40.1]),
  'New York': Object.freeze([-75.5, 42.8]),
  Virginia: Object.freeze([-78.8, 37.7]),
  International: Object.freeze([2.0, 48.0]),
})

const REPORT_FIELD_READERS = Object.freeze({
  term: (row) => row.term,
  headcount: (row) => row.headcount,
  modeled: (row) => row.modeled,
  basis: (row) => row.basis,
})

const RECRUITING_FIELD_READERS = Object.freeze({
  id: (row) => row.id,
  territory: (row) => row.territory,
  source: (row) => row.source,
  intendedMajor: (row) => row.intendedMajor,
  stage: (row) => row.stage,
})

const DEFAULT_RECRUITING_FIELDS = Object.freeze(['id', 'territory', 'source', 'intendedMajor', 'stage'])
const DEFAULT_REPORT_FIELDS = Object.freeze(['term', 'headcount', 'basis'])

const text = (value) => String(value ?? '').trim()
const toLower = (value) => text(value).toLowerCase()
const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value)
const isCoordinatePair = (pair) => Array.isArray(pair) && pair.length === 2 && isFiniteNumber(pair[0]) && isFiniteNumber(pair[1])
const projectionOf = ([lon, lat]) => ({ x: Math.max(0, Math.min(100, ((lon + 180) / 360) * 100)), y: Math.max(0, Math.min(100, ((90 - lat) / 180) * 100)) })

const hashJitter = (seed) => {
  let hash = 0
  for (const char of String(seed)) hash = ((hash << 5) - hash + char.charCodeAt(0)) | 0
  return ((hash % 7) + 7) % 7
}

const coordinateForRow = (row) => {
  if (isCoordinatePair(row?.coordinates)) return row.coordinates
  if (isFiniteNumber(row?.lon) && isFiniteNumber(row?.lat)) return [row.lon, row.lat]
  const anchor = TERRITORY_POINTS[row?.territory]
  if (!anchor) return null
  const jitter = hashJitter(row?.id) * 0.02
  return [anchor[0] + jitter, anchor[1] + jitter]
}

const parsePrompt = (prompt = '') => {
  const input = text(prompt)
  if (!input) return { ok: false, code: 'PROMPT_REQUIRED', reason: 'Enter a cohort request in plain language.' }
  for (const rule of BLOCKED_FIELD_RULES) if (rule.pattern.test(input)) return { ok: false, code: 'POLICY_REFUSAL', reason: rule.reason }
  return { ok: true, input, lowered: input.toLowerCase() }
}

const recruitingFilterFromPrompt = (lowered) => {
  const filter = {}
  if (/international/.test(lowered)) filter.territory = 'International'
  else if (/western\s+pa|western\s+pennsylvania/.test(lowered)) filter.territory = 'Western PA'
  else if (/eastern\s+pa|eastern\s+pennsylvania/.test(lowered)) filter.territory = 'Eastern PA'
  else if (/new\s+york/.test(lowered)) filter.territory = 'New York'
  else if (/new\s+jersey/.test(lowered)) filter.territory = 'New Jersey'
  else if (/maryland/.test(lowered)) filter.territory = 'Maryland'
  else if (/virginia/.test(lowered)) filter.territory = 'Virginia'
  else if (/ohio/.test(lowered)) filter.territory = 'Ohio'

  if (/website/.test(lowered)) filter.source = 'Website inquiry'
  else if (/virtual/.test(lowered)) filter.source = 'Virtual info session'
  else if (/visit/.test(lowered)) filter.source = 'Campus visit'
  else if (/counselor/.test(lowered)) filter.source = 'Counselor referral'
  else if (/common\s*app/.test(lowered)) filter.source = 'Common App'
  else if (/search\s*purchase/.test(lowered)) filter.source = 'Search purchase'

  return filter
}

const rowsForRecruiting = (prospects, filter) => prospects
  .filter((row) => !row.duplicateOf)
  .filter((row) => (!filter.territory || row.territory === filter.territory) && (!filter.source || row.source === filter.source))

const rowsForReports = (termSummaries, lowered) => {
  const termMatch = lowered.match(/\b(fa|sp|su)(\d{2})\b/i)
  const term = termMatch ? `${termMatch[1].toUpperCase()}${termMatch[2]}` : null
  return term ? termSummaries.filter((row) => row.term === term) : [...termSummaries]
}

const normalizeFields = (fields, allowed, defaults) => {
  const pick = Array.isArray(fields) ? fields.map((item) => text(item)).filter(Boolean) : []
  const unique = [...new Set((pick.length ? pick : defaults).filter((field) => allowed.includes(field)))]
  return unique.length ? unique : [...defaults]
}

const sampleRows = (rows, fields, readers) => rows.slice(0, 12).map((row) => Object.fromEntries(fields.map((field) => [field, readers[field](row)])))

const mapTargetsForRows = (rows) => {
  let missing = 0
  const targets = []
  for (const row of rows) {
    const coordinates = coordinateForRow(row)
    if (!coordinates) {
      missing += 1
      continue
    }
    targets.push({
      id: row.id,
      label: `${row.territory || 'Unknown territory'} · ${row.source || 'Unknown source'}`,
      coordinates: { lon: coordinates[0], lat: coordinates[1] },
      projection: projectionOf(coordinates),
    })
  }
  return {
    targets,
    coverage: {
      total: rows.length,
      mapped: targets.length,
      missing,
      note: missing
        ? `${missing} result${missing === 1 ? '' : 's'} have missing or partial location and were not projected to the map.`
        : 'All results include coordinates that can be projected to map surfaces.',
    },
  }
}

export const createCohortBuilderService = ({ prospects = [], termSummaries = [], freshness = () => ({ asOf: null, dataset: 'synthetic' }) } = {}) => {
  const definitions = []
  const definitionByKey = new Map()
  const versionsById = new Map()

  const list = () => definitions.map((item) => ({ ...item, filter: { ...item.filter }, selectedFields: [...item.selectedFields], notices: [...item.notices], mapCoverage: { ...item.mapCoverage } }))

  const preview = ({ domain = 'recruiting', prompt = '', selectedFields = [] } = {}) => {
    const parsed = parsePrompt(prompt)
    if (!parsed.ok) return { ok: false, code: parsed.code, reason: parsed.reason }

    const normalizedDomain = domain === 'reports' ? 'reports' : 'recruiting'
    const notices = ['Preview is masked to governed fields and excludes unrestricted personal detail.']

    if (normalizedDomain === 'recruiting') {
      const filter = recruitingFilterFromPrompt(parsed.lowered)
      const rows = rowsForRecruiting(prospects, filter)
      const fields = normalizeFields(selectedFields, Object.keys(RECRUITING_FIELD_READERS), DEFAULT_RECRUITING_FIELDS)
      const map = mapTargetsForRows(rows)
      const size = rows.length
      const previewRows = sampleRows(rows, fields, RECRUITING_FIELD_READERS)
      const summary = {
        ok: true,
        domain: normalizedDomain,
        prompt: parsed.input,
        filter,
        selectedFields: fields,
        count: size,
        sample: previewRows,
        freshness: freshness(),
        notices: [...notices, 'Audience rows are deduplicated and consent-aware in downstream campaign use.'],
        map,
      }
      return summary
    }

    const rows = rowsForReports(termSummaries, parsed.lowered)
    const fields = normalizeFields(selectedFields, Object.keys(REPORT_FIELD_READERS), DEFAULT_REPORT_FIELDS)
    return {
      ok: true,
      domain: normalizedDomain,
      prompt: parsed.input,
      filter: parsed.lowered.match(/\b(fa|sp|su)(\d{2})\b/i) ? { term: `${RegExp.$1.toUpperCase()}${RegExp.$2}` } : {},
      selectedFields: fields,
      count: rows.length,
      sample: sampleRows(rows, fields, REPORT_FIELD_READERS),
      freshness: freshness(),
      notices: [...notices, 'Report cohorts are aggregate rows and are not map projected.'],
      map: { targets: [], coverage: { total: rows.length, mapped: 0, missing: rows.length, note: 'Map projection is only available for cohort members with coordinates.' } },
    }
  }

  const publish = ({ name = '', previewResult } = {}) => {
    const title = text(name)
    if (!previewResult?.ok) return { ok: false, code: 'PREVIEW_REQUIRED', reason: 'Create a valid preview before publishing.' }
    if (!title) return { ok: false, code: 'NAME_REQUIRED', reason: 'A cohort name is required before publishing.' }
    const key = JSON.stringify([previewResult.domain, previewResult.filter, previewResult.selectedFields])
    let id = definitionByKey.get(key)
    if (!id) {
      id = `CHRT-${String(definitionByKey.size + 1).padStart(4, '0')}`
      definitionByKey.set(key, id)
      versionsById.set(id, 0)
    }
    const version = (versionsById.get(id) || 0) + 1
    versionsById.set(id, version)
    const record = {
      id,
      version,
      name: title,
      domain: previewResult.domain,
      prompt: previewResult.prompt,
      filter: { ...previewResult.filter },
      selectedFields: [...previewResult.selectedFields],
      count: previewResult.count,
      freshness: { ...previewResult.freshness },
      notices: [...previewResult.notices],
      mapCoverage: { ...previewResult.map.coverage },
      publishedAt: new Date().toISOString(),
    }
    definitions.unshift(record)
    return { ok: true, cohort: { ...record } }
  }

  const byId = (id) => {
    const found = definitions.find((item) => item.id === id)
    return found ? { found: true, cohort: { ...found, filter: { ...found.filter }, selectedFields: [...found.selectedFields], notices: [...found.notices], mapCoverage: { ...found.mapCoverage } } } : { found: false, message: 'No published cohort with that id.' }
  }

  return Object.freeze({ preview, publish, byId, list })
}

export const createPopulationCohortService = (populationManifest) => {
  const rows = Array.isArray(populationManifest?.rows) ? populationManifest.rows : []
  const preview = ({ role = 'all', cohort = 'all', threshold = 10 } = {}) => {
    const roleAllowed = role === 'all' || ['student', 'staff', 'professor', 'applicant'].includes(role)
    const cohortAllowed = cohort === 'all' || ['workStudy', 'continuingEducation', 'advancedDegree', 'lgbtqPlusOrNonBinary'].includes(cohort)
    if (!roleAllowed || !cohortAllowed) return { ok: false, code: 'INVALID_COHORT_FILTER', reason: 'Use a supported primary role or population cohort.' }
    const thresholdCount = Number.isInteger(threshold) && threshold >= 0 ? threshold : 10
    const matched = rows.filter((row) => (role === 'all' || row.primaryRole === role) && (cohort === 'all' || row.memberships.includes(cohort)))
    const suppressed = thresholdCount > 0 && matched.length < thresholdCount
    return {
      ok: true,
      domain: 'population',
      filter: { role, cohort },
      count: suppressed ? 0 : matched.length,
      suppressed,
      sample: suppressed ? [] : matched.slice(0, 12).map((row) => ({ id: row.id, primaryRole: row.primaryRole, memberships: [...row.memberships], synthetic: true })),
      notices: [suppressed ? 'Protected or small cohort suppressed below the configured threshold.' : 'Synthetic population cohort preview. No real-person attributes are included.'],
    }
  }
  return Object.freeze({ preview })
}
