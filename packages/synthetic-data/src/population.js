/** A deterministic, overlapping synthetic population manifest. Counts are cohort targets, not mutually exclusive people totals. */
export const DEFAULT_POPULATION_TARGETS = Object.freeze({
  students: 30000,
  staff: 1000,
  professors: 2000,
  applicants: 5000,
  workStudy: 500,
  lgbtqPlusOrNonBinary: 3000,
  continuingEducation: 500,
  advancedDegree: 5000,
})

export const POPULATION_CATEGORIES = Object.freeze(Object.keys(DEFAULT_POPULATION_TARGETS))

const integer = (value) => Number.isInteger(value) && value >= 0

export const validatePopulationManifest = (manifest) => {
  if (!manifest || manifest.version !== 1 || manifest.mode !== 'synthetic') return { ok: false, code: 'INVALID_POPULATION_MANIFEST', reason: 'Population manifests must be synthetic and use contract version 1.' }
  if (!integer(manifest.seed) || typeof manifest.asOf !== 'string') return { ok: false, code: 'INVALID_POPULATION_MANIFEST', reason: 'A seed and as-of timestamp are required.' }
  const targets = manifest.targets || {}
  for (const category of POPULATION_CATEGORIES) if (!integer(targets[category]) || targets[category] > 1000000) return { ok: false, code: 'INVALID_POPULATION_TARGET', reason: `Population target ${category} must be an integer from 0 to 1000000.` }
  return { ok: true }
}

const primaryKind = (category) => ({ students: 'student', staff: 'staff', professors: 'professor', applicants: 'applicant' }[category] || null)

const serial = (kind, index) => `${kind === 'student' ? 'SYN-S' : kind === 'staff' ? 'SYN-E' : kind === 'professor' ? 'SYN-P' : 'SYN-A'}-${String(index + 1).padStart(7, '0')}`

export const createPopulationManifest = ({ seed = 2026, asOf = '2026-10-18T14:00:00.000Z', targets = DEFAULT_POPULATION_TARGETS } = {}) => {
  const normalized = Object.fromEntries(POPULATION_CATEGORIES.map((category) => [category, Object.hasOwn(targets, category) ? targets[category] : DEFAULT_POPULATION_TARGETS[category]]))
  if (normalized.workStudy > normalized.students) throw new Error('Population target workStudy cannot exceed students.')
  if (normalized.continuingEducation > normalized.students) throw new Error('Population target continuingEducation cannot exceed students.')
  if (normalized.advancedDegree > normalized.students) throw new Error('Population target advancedDegree cannot exceed students.')
  const primaryPeople = normalized.students + normalized.staff + normalized.professors + normalized.applicants
  if (normalized.lgbtqPlusOrNonBinary > primaryPeople) throw new Error('Population target lgbtqPlusOrNonBinary cannot exceed primaryPeople.')
  const manifest = { version: 1, mode: 'synthetic', disclaimer: 'Synthetic data only. No real person or institution data is represented.', seed, asOf, overlap: 'independent-category-memberships', targets: normalized, cohorts: {}, rows: [] }
  const valid = validatePopulationManifest(manifest)
  if (!valid.ok) throw new Error(valid.reason)

  const rows = []
  for (const category of ['students', 'staff', 'professors', 'applicants']) {
    const kind = primaryKind(category)
    for (let i = 0; i < normalized[category]; i += 1) {
      const memberships = [category]
      if (category === 'students') {
        if (i < normalized.workStudy) memberships.push('workStudy')
        if (i < normalized.continuingEducation) memberships.push('continuingEducation')
        if (i < normalized.advancedDegree) memberships.push('advancedDegree')
      }
      rows.push({ id: serial(kind, i), primaryRole: kind, memberships: [...new Set(memberships)], synthetic: true })
    }
  }
  const lgbtqCount = normalized.lgbtqPlusOrNonBinary
  for (let i = 0; i < lgbtqCount; i += 1) {
    const rowIndex = Math.floor((i * rows.length) / lgbtqCount)
    rows[rowIndex].memberships.push('lgbtqPlusOrNonBinary')
  }
  for (const category of ['workStudy', 'continuingEducation', 'advancedDegree', 'lgbtqPlusOrNonBinary']) {
    const count = normalized[category]
    manifest.cohorts[category] = {
      target: count,
      assigned: count,
      overlap: 'independent',
    }
  }
  manifest.rows = rows
  manifest.counts = {
    primaryPeople: rows.length,
    uniqueCategoryTargets: Object.values(normalized).reduce((sum, value) => sum + value, 0),
  }
  return manifest
}

export const adjustPopulationManifest = (manifest, adjustments = {}) => {
  const validation = validatePopulationManifest(manifest)
  if (!validation.ok) throw new Error(validation.reason)
  if (!adjustments || typeof adjustments !== 'object' || Array.isArray(adjustments)) throw new Error('Population adjustments must be an object.')
  const targets = { ...manifest.targets }
  for (const [category, delta] of Object.entries(adjustments)) {
    if (!POPULATION_CATEGORIES.includes(category)) throw new Error(`Unknown population category: ${category}`)
    if (!Number.isInteger(delta)) throw new Error(`Adjustment for ${category} must be an integer.`)
    targets[category] = targets[category] + delta
  }
  return createPopulationManifest({ seed: manifest.seed, asOf: manifest.asOf, targets })
}

export const filterPopulationManifest = (manifest, { role = 'all', cohort = 'all', threshold = 0 } = {}) => {
  const validation = validatePopulationManifest(manifest)
  if (!validation.ok) throw new Error(validation.reason)
  const suppressed = !integer(threshold) ? 0 : threshold
  const rows = manifest.rows.filter((row) => (role === 'all' || row.primaryRole === role)
    && (cohort === 'all' || row.memberships.includes(cohort)))
  return {
    ok: true,
    role,
    cohort,
    threshold: suppressed,
    count: suppressed > 0 && rows.length < suppressed ? 0 : rows.length,
    suppressed: suppressed > 0 && rows.length < suppressed,
    rows: suppressed > 0 && rows.length < suppressed ? [] : rows.slice(0, 12),
  }
}

export const populationVariance = (manifest, baseline = DEFAULT_POPULATION_TARGETS) => {
  const validation = validatePopulationManifest(manifest)
  if (!validation.ok) throw new Error(validation.reason)
  return Object.fromEntries(POPULATION_CATEGORIES.map((category) => [category, { target: manifest.targets[category], baseline: baseline[category], delta: manifest.targets[category] - baseline[category] }]))
}
