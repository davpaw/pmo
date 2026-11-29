const freezePolicy = (policy) => Object.freeze({
  ...policy,
  allowedRoles: Object.freeze([...policy.allowedRoles]),
  ...(policy.reviewRoles ? { reviewRoles: Object.freeze([...policy.reviewRoles]) } : {}),
  ...(policy.classifications ? { classifications: Object.freeze([...policy.classifications]) } : {}),
})

/** Effective-dated rules for proposing changes to each dictionary layer. */
export const DICTIONARY_GOVERNANCE_POLICIES = Object.freeze([
  freezePolicy({
    id: 'dictionary.delivered.immutable', version: 1, effectiveFrom: '2026-01-01', effectiveUntil: null,
    layer: 'delivered', allowedRoles: [],
    explanation: 'Delivered definitions are changed only through a reviewed product release; institution actors may not edit them.',
  }),
  freezePolicy({
    id: 'dictionary.institution.change', version: 1, effectiveFrom: '2026-01-01', effectiveUntil: null,
    layer: 'institution', allowedRoles: ['data-steward', 'institution-admin'],
    explanation: 'A data steward or institution administrator may propose institution-layer definitions for review.',
  }),
  freezePolicy({
    id: 'dictionary.descendant.change', version: 1, effectiveFrom: '2026-01-01', effectiveUntil: null,
    layer: 'descendant', allowedRoles: ['data-steward', 'institution-admin'],
    explanation: 'A data steward or institution administrator may propose descendant definitions for review.',
  }),
  freezePolicy({
    id: 'dictionary.personal-data.review', version: 1, effectiveFrom: '2026-01-01', effectiveUntil: null,
    layer: 'personal-data', allowedRoles: [], classifications: ['identity', 'sensitive', 'restricted'],
    reviewRoles: ['data-steward', 'privacy-officer'],
    explanation: 'A personal-data attribute requires independent data-steward and privacy-officer review before adoption.',
  }),
])

const activeAt = (policy, now) => {
  const at = Date.parse(now)
  const from = Date.parse(policy.effectiveFrom)
  const until = policy.effectiveUntil ? Date.parse(policy.effectiveUntil) : Infinity
  return Number.isFinite(at) && Number.isFinite(from) && (until === Infinity || Number.isFinite(until)) && from <= at && at < until
}
const PERSONAL_CLASSIFICATIONS = ['identity', 'sensitive', 'restricted']

/**
 * Decide whether an actor may propose a dictionary change and which independent reviews it needs.
 * This function never publishes or mutates a dictionary.
 */
export const evaluateDictionaryChange = ({ actor, layer, definition = {}, now = new Date().toISOString(), policies = DICTIONARY_GOVERNANCE_POLICIES } = {}) => {
  const active = policies.filter((policy) => activeAt(policy, now))
  const layerPolicy = active.find((policy) => policy.layer === layer)
  const roles = new Set(Array.isArray(actor?.roles) ? actor.roles : [])
  let allowed = Boolean(layerPolicy && layerPolicy.allowedRoles.some((role) => roles.has(role)))
  const policyVersions = layerPolicy ? [{ id: layerPolicy.id, version: layerPolicy.version }] : []
  const requiredReviews = []
  const personalPolicy = active.find((policy) => policy.layer === 'personal-data')
  const hasReviewPolicy = policies.some((policy) => policy.layer === 'personal-data')
  const attributes = Array.isArray(definition.attributes) ? definition.attributes : []
  for (const attribute of attributes) {
    const personal = attribute?.personalData === true || PERSONAL_CLASSIFICATIONS.includes(attribute?.classification)
    if (!personal) continue
    if (!personalPolicy) {
      allowed = false
      continue
    }
    requiredReviews.push({
      attribute: String(attribute.name || ''),
      roles: [...personalPolicy.reviewRoles],
      distinctReviewers: true,
      policyId: personalPolicy.id,
      policyVersion: personalPolicy.version,
      explanation: personalPolicy.explanation,
    })
  }
  if (personalPolicy && requiredReviews.length) policyVersions.push({ id: personalPolicy.id, version: personalPolicy.version })
  return {
    allowed,
    layer,
    policyVersions,
    requiredReviews,
    explanation: !layerPolicy
      ? `No active dictionary governance policy authorizes changes to the ${String(layer || 'unknown')} layer.`
      : !personalPolicy && hasReviewPolicy && attributes.some((attribute) => attribute?.personalData === true || PERSONAL_CLASSIFICATIONS.includes(attribute?.classification))
        ? 'No active personal-data review policy exists; the change is refused until review requirements are restored.'
        : !personalPolicy && attributes.some((attribute) => attribute?.personalData === true || PERSONAL_CLASSIFICATIONS.includes(attribute?.classification))
          ? 'No personal-data review policy exists; the change is refused until review requirements are defined.'
          : layerPolicy.explanation,
  }
}
