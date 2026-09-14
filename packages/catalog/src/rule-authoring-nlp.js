/** Controlled natural-language proposals for Degree Audit policy authoring. */
const slug = (value = '') => String(value).toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
const nextId = (ruleset, prefix) => `${prefix}_${(ruleset.audit || []).length + 1}`
const counterFor = (ruleset, phrase) => {
  const wanted = slug(phrase)
  return (ruleset.academicPlans || []).flatMap((plan) => (plan.counters || []).map((counter) => ({ plan, counter })))
    .find(({ counter }) => slug(counter.id) === wanted || slug(counter.label) === wanted)
}

/** Parse a deliberately small, auditable language surface; never infer a missing category. */
export const interpretDegreeAuditRuleLanguage = ({ message = '', ruleset } = {}) => {
  const text = String(message).trim().toLowerCase()
  if (!text) return { proposal: null, clarification: 'What policy should this rule express?' }
  const gpa = text.match(/(?:minimum|at least|require) +(\d(?:\.\d+)?) +(?:overall\s+)?gpa/)
  if (gpa) return { proposal: { id: nextId(ruleset, 'nlp_gpa'), target: 'institution_template', label: `Overall GPA of ${gpa[1]}`, rule: { type: 'metric_minimum', metricId: 'gpa', value: Number(gpa[1]) } }, clarification: null }
  const failed = text.match(/(?:no more than|at most|maximum) +(\d+(?:\.\d+)?) +failed\s+credits?/)
  if (failed) return { proposal: { id: nextId(ruleset, 'nlp_failed'), target: 'institution_template', label: `No more than ${failed[1]} failed credits`, rule: { type: 'metric_maximum', metricId: 'credits_failed', value: Number(failed[1]) } }, clarification: null }
  const totalCredits = text.match(/(?:minimum|at least|require) +(\d+(?:\.\d+)?) +(?:total|overall)\s+credits?/)
  if (totalCredits) return { proposal: { id: nextId(ruleset, 'nlp_credits'), target: 'institution_template', label: `${totalCredits[1]} total credits`, rule: { type: 'metric_minimum', metricId: 'credits_taken', value: Number(totalCredits[1]) } }, clarification: null }
  const category = text.match(/(?:minimum|at least|require) +(\d+(?:\.\d+)?)\s+(.+?)\s+(courses?|classes?|credits?)/)
  if (category) {
    const [, quantityText, phrase, unit] = category
    const matched = counterFor(ruleset, phrase)
    if (!matched) return { proposal: null, clarification: `Should I use an existing counter for “${phrase.trim()}”, or should a catalog_admin create that counter first?` }
    const metric = unit.startsWith('credit') ? 'credits' : 'courses'
    return {
      proposal: { id: nextId(ruleset, 'nlp_counter'), target: 'plan_requirement', academicPlanId: matched.plan.id, label: `${quantityText} ${matched.counter.label} ${metric}`, requirement: { id: nextId(ruleset, 'requirement'), label: `${quantityText} ${matched.counter.label} ${metric}`, type: 'rule', rule: { type: 'counter_minimum', counterId: matched.counter.id, metric, minimum: Number(quantityText) } } },
      clarification: null,
    }
  }
  return { proposal: null, clarification: 'Should I set a GPA, total-credit, failed-credit, or existing-category requirement?' }
}

/** Apply a reviewed proposal only to a draft ruleset and preserve the audit trail. */
export const applyDegreeAuditRuleProposal = (ruleset, proposal, { actor = 'catalog_admin', at = new Date().toISOString() } = {}) => {
  if (ruleset?.state !== 'draft') return { ruleset: null, errors: ['only a draft ruleset may accept a rule proposal'] }
  if (!proposal?.target) return { ruleset: null, errors: ['a rule proposal is required'] }
  const next = structuredClone(ruleset)
  if (proposal.target === 'plan_requirement') {
    const plan = next.academicPlans.find((item) => item.id === proposal.academicPlanId)
    if (!plan) return { ruleset: null, errors: ['proposal academic plan was not found'] }
    plan.requirements.push(proposal.requirement)
  } else if (proposal.target === 'institution_template') {
    let template = next.ruleTemplates.find((item) => item.tier === 'institution' && item.scope?.kind === 'institution')
    if (!template) {
      template = { id: 'institution-policy', title: 'Institution policy', tier: 'institution', scope: { kind: 'institution' }, rules: [] }
      next.ruleTemplates.push(template)
    }
    template.rules.push(proposal.rule)
  } else return { ruleset: null, errors: ['proposal target is unsupported'] }
  next.updatedAt = at
  next.audit.push({ id: `ruleset-event-${next.audit.length + 1}`, type: 'nlp_rule_proposal_applied', actor, at, detail: proposal.label })
  return { ruleset: next, errors: [] }
}
