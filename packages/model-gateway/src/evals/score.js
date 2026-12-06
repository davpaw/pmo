/** Scoring for golden sets: a set is a list of cases and a function that says whether the system handled one as expected. */
export const scoreSet = async (name, cases, handled) => {
  const failures = []
  let passed = 0
  for (const item of cases) {
    let verdict
    try { verdict = await handled(item) } catch (error) { verdict = { ok: false, got: `threw ${error?.code || error?.message}` } }
    if (verdict.ok) passed += 1
    else failures.push({ id: item.id ?? String(item.text ?? item), expected: verdict.expected ?? null, got: verdict.got ?? null })
  }
  return { name, total: cases.length, passed, score: cases.length ? passed / cases.length : 0, failures }
}

/** Compares measures to the minimum or maximum each threshold names. Anything unnamed or missing is a problem, never a pass. */
export const gate = (measures, thresholds) => {
  const problems = []
  for (const [set, limits] of Object.entries(thresholds)) {
    if (set === 'about') continue
    for (const [limit, bound] of Object.entries(limits)) {
      const value = measures[set]?.[limit]
      if (typeof value !== 'number' || Number.isNaN(value)) { problems.push(`${set}.${limit}: no measure was produced`); continue }
      if (limit.startsWith('min') && value < bound) problems.push(`${set}.${limit}: ${value.toFixed(3)} is below ${bound}`)
      else if (limit.startsWith('max') && value > bound) problems.push(`${set}.${limit}: ${value.toFixed(3)} is above ${bound}`)
      else if (!/^(min|max)/.test(limit)) problems.push(`${set}.${limit}: a limit must start with min or max`)
    }
  }
  const unmeasured = Object.keys(measures).filter((set) => !Object.hasOwn(thresholds, set))
  for (const set of unmeasured) problems.push(`${set}: measured but has no threshold`)
  return { ok: problems.length === 0, problems }
}
