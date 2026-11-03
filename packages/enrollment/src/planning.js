const validRate = (value) => Number.isFinite(value) && value >= 0 && value <= 1
export const observedCohorts = (applications, offers) => {
  const apps = new Map(applications.map((app) => [app.id, app]))
  const groups = new Map()
  for (const app of applications) {
    const key = app.term || 'unknown'
    if (!groups.has(key)) groups.set(key, { term: key, applications: 0, offers: 0, accepted: 0, declined: 0, open: 0 })
    groups.get(key).applications++
  }
  for (const offer of offers) {
    const app = apps.get(offer.applicationId)
    if (!app) continue
    const row = groups.get(app.term || 'unknown')
    row.offers++
    if (['accepted', 'declined'].includes(offer.status)) row[offer.status]++
    else row.open++
  }
  return [...groups.values()].sort((a, b) => a.term.localeCompare(b.term)).map((row) => ({ ...row, resolved: row.accepted + row.declined, observedRate: row.offers ? row.accepted / row.offers : null, resolvedRate: row.accepted + row.declined ? row.accepted / (row.accepted + row.declined) : null, complete: row.offers > 0 && row.open === 0 }))
}

/** Each term is an independent planning case, never an automatic enrollment decision. */
export const planTerms = (applications, offers, defaults, options = {}) => {
  const requested = typeof options === 'number' ? options : options.terms ?? 2
  const terms = Array.isArray(requested) ? requested : Number.isInteger(requested) && requested >= 1 && requested <= 12 ? Array.from({ length: requested }, (_, i) => ({ term: i + 1 })) : null
  if (!terms || !terms.length || terms.length > 12) throw new RangeError('Provide 1 to 12 planning terms')
  const ids = new Set()
  const cohorts = observedCohorts(applications, offers)
  return terms.map((item) => {
    const spec = typeof item === 'string' ? { term: item } : item
    if (!spec || !['string', 'number'].includes(typeof spec.term) || !String(spec.term).trim() || ids.has(String(spec.term))) throw new TypeError('Planning terms must have distinct labels')
    ids.add(String(spec.term))
    const referenceTerm = spec.referenceTerm ?? options.referenceTerm
    const useObserved = spec.useObserved ?? options.useObserved ?? false
    const source = useObserved ? cohorts.find((row) => row.term === referenceTerm && row.complete) : null
    if (useObserved && (!source || String(spec.term) === referenceTerm)) throw new RangeError('Observed assumptions require a different, complete reference cohort')
    const baseline = spec.baseline ?? source?.resolvedRate ?? defaults.baseline
    const lift = spec.targetedAidLift ?? defaults.targetedAidLift
    const aidCents = spec.targetedAidCents ?? defaults.targetedAidCents
    if (!validRate(baseline) || !validRate(lift) || baseline + lift > 1 || !Number.isSafeInteger(aidCents) || aidCents < 0) throw new RangeError('Invalid planning assumptions')
    const appIds = new Set(applications.filter((app) => app.term === spec.term).map((app) => app.id))
    const termOffers = offers.filter((offer) => appIds.has(offer.applicationId))
    const accepted = spec.accepted ?? termOffers.filter((offer) => offer.status === 'accepted').length
    const open = spec.open ?? termOffers.filter((offer) => offer.status === 'open').length
    const unaided = spec.unaided ?? Math.min(open, termOffers.filter((offer) => offer.status === 'open' && offer.aidOfferCents === 0).length)
    if (![accepted, open, unaided].every((n) => Number.isSafeInteger(n) && n >= 0) || unaided > open) throw new RangeError('Invalid planning counts')
    return { term: spec.term, modeled: true, assumptions: { baseline, targetedAidLift: lift, targetedAidCents: aidCents, source: source ? 'observed complete cohort' : 'estimate', referenceTerm: source?.term ?? null }, accepted, open, scenarioA: accepted + open * baseline, scenarioB: accepted + open * baseline + unaided * lift, addedAidCents: unaided * aidCents }
  })
}
