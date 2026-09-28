/** Controlled natural-language proposals for Degree Audit policy authoring. */
const slug = (value = '') => String(value).toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
const nextId = (ruleset, prefix) => `${prefix}_${(ruleset.audit || []).length + 1}`
const planForId = (ruleset, academicPlanId) => (ruleset.academicPlans || []).find((plan) => plan.id === academicPlanId)
  || (ruleset.academicPlans || [])[0]
const counterFor = (ruleset, phrase, { academicPlanId, counterId } = {}) => {
  const wanted = slug(phrase)
  const plans = academicPlanId ? [planForId(ruleset, academicPlanId)].filter(Boolean) : (ruleset.academicPlans || [])
  return plans.flatMap((plan) => (plan.counters || []).map((counter) => ({ plan, counter })))
    .find(({ counter }) => counter.id === counterId)
    || plans.flatMap((plan) => (plan.counters || []).map((counter) => ({ plan, counter })))
    .find(({ counter }) => slug(counter.id) === wanted || slug(counter.label) === wanted)
}
const courseFor = (ruleset, phrase, courseId) => {
  const wanted = String(phrase || '').trim().toUpperCase().replace(/\s+/g, '-')
  return (ruleset.catalogReleaseSnapshot?.courses || [])
    .find((course) => course.id === courseId)
    || (ruleset.catalogReleaseSnapshot?.courses || [])
    .find((course) => [course.id, course.code].some((value) => String(value || '').trim().toUpperCase() === wanted))
}
const planForCourse = (ruleset, courseId) => (ruleset.academicPlans || []).find((plan) =>
  (plan.requirements || []).some((requirement) => (requirement.courseIds || []).includes(courseId)))
const planProposal = ({ ruleset, plan, prefix, label, rule, source, requirement }) => ({
  id: nextId(ruleset, prefix), target: 'plan_requirement', academicPlanId: plan.id, label, source,
  requirement: requirement || { id: nextId(ruleset, 'requirement'), label, type: 'rule', rule },
})
const counterChoices = (ruleset, academicPlanId) => (planForId(ruleset, academicPlanId)?.counters || [])
  .map((counter) => ({ value: counter.id, label: counter.label || counter.id }))
const courseChoices = (ruleset) => (ruleset.catalogReleaseSnapshot?.courses || [])
  .map((course) => ({ value: course.id, label: course.code || course.id }))
const counterClarification = ({ ruleset, academicPlanId, phrase }) => ({
  proposal: null,
  clarification: `I do not know which ${planForId(ruleset, academicPlanId)?.title || 'program'} category “${phrase.trim()}” means. Which existing counter should I use?`,
  question: { key: 'counterId', label: 'Program counter', options: counterChoices(ruleset, academicPlanId) },
})
const courseClarification = ({ ruleset, phrase }) => ({
  proposal: null,
  clarification: `I could not match “${phrase.trim()}” to this ruleset’s catalog snapshot. Which published catalog course should I use?`,
  question: { key: 'courseId', label: 'Published catalog course', options: courseChoices(ruleset) },
})
const counterProposal = ({ ruleset, academicPlanId, answers, phrase, prefix, label, rule, source }) => {
  const matched = counterFor(ruleset, phrase, { academicPlanId, counterId: answers?.counterId })
  if (!matched) return counterClarification({ ruleset, academicPlanId, phrase })
  return { proposal: planProposal({ ruleset, plan: matched.plan, prefix, label, rule: { ...rule, counterId: matched.counter.id }, source }), clarification: null }
}

/** Parse a deliberately small, auditable language surface; never infer a missing category. */
export const interpretDegreeAuditRuleLanguage = ({ message = '', ruleset, academicPlanId, answers = {} } = {}) => {
  const source = String(message).trim()
  const text = source.toLowerCase()
  const selectedPlan = planForId(ruleset || {}, academicPlanId)
  if (!text) return { proposal: null, clarification: 'What policy should this rule express?' }
  if (!selectedPlan) return { proposal: null, clarification: 'Which academic program should own this rule?' }
  const cumulativeCredits = text.match(/(?:set\s+)?(?:the\s+)?(?:minimum|at least|require|requires)\s+(?:a\s+)?(\d+(?:\.\d+)?)\s+(?:cumulative|program(?:-wide)?|total|overall)\s+credits?/)
    || text.match(/(?:set\s+)?(?:the\s+)?cumulative\s+(?:minimum\s+)?(?:to\s+)?(\d+(?:\.\d+)?)\s+credits?/)
  if (cumulativeCredits) {
    const minimumCredits = Number(cumulativeCredits[1])
    const label = `${minimumCredits} cumulative program credits`
    return { proposal: planProposal({ ruleset, plan: selectedPlan, prefix: 'nlp_cumulative_credits', label, source, requirement: { id: nextId(ruleset, 'requirement'), label, type: 'credit_minimum', minimumCredits } }), clarification: null }
  }
  const scopedGpa = text.match(/(?:minimum|at least|require) +(\d(?:\.\d+)?) +gpa +(?:in|for) +(.+)/)
  if (scopedGpa) {
    const [, minimum, phrase] = scopedGpa
    const matched = counterFor(ruleset, phrase, { academicPlanId, counterId: answers.counterId })
    if (!matched) return counterClarification({ ruleset, academicPlanId, phrase })
    return { proposal: planProposal({ ruleset, plan: matched.plan, prefix: 'nlp_scoped_gpa', label: `${matched.counter.label} GPA of ${minimum}`, rule: { type: 'gpa_minimum', ...matched.counter.scope, minimum: Number(minimum) }, source }), clarification: null }
  }
  const gpa = text.match(/(?:minimum|at least|require) +(\d(?:\.\d+)?) +(?:overall\s+)?gpa/)
  if (gpa) return { proposal: { id: nextId(ruleset, 'nlp_gpa'), target: 'institution_template', label: `Overall GPA of ${gpa[1]}`, source, rule: { type: 'metric_minimum', metricId: 'gpa', value: Number(gpa[1]) } }, clarification: null }
  const failed = text.match(/(?:no more than|at most|maximum) +(\d+(?:\.\d+)?) +failed\s+credits?/)
  if (failed) return { proposal: { id: nextId(ruleset, 'nlp_failed'), target: 'institution_template', label: `No more than ${failed[1]} failed credits`, source, rule: { type: 'metric_maximum', metricId: 'credits_failed', value: Number(failed[1]) } }, clarification: null }
  const totalCredits = text.match(/(?:minimum|at least|require) +(\d+(?:\.\d+)?) +(?:total|overall)\s+credits?/)
  if (totalCredits) return { proposal: { id: nextId(ruleset, 'nlp_credits'), target: 'institution_template', label: `${totalCredits[1]} total credits`, source, rule: { type: 'metric_minimum', metricId: 'credits_taken', value: Number(totalCredits[1]) } }, clarification: null }
  const grade = text.match(/(?:minimum|at least|require) +(?:a +)?([a-f][+-]?) +(?:or better|or higher) +(?:in|for) +(.+)/)
  if (grade) {
    const [, minimumGrade, phrase] = grade
    const matched = counterFor(ruleset, phrase, { academicPlanId, counterId: answers.counterId })
    if (matched) return { proposal: planProposal({ ruleset, plan: matched.plan, prefix: 'nlp_grade', label: `${minimumGrade.toUpperCase()} or better in ${matched.counter.label}`, rule: { type: 'grade_minimum', ...matched.counter.scope, minimumGrade: minimumGrade.toUpperCase() }, source }), clarification: null }
    const course = courseFor(ruleset, phrase, answers.courseId)
    const plan = course && planForCourse(ruleset, course.id)
    if (course && plan) return { proposal: planProposal({ ruleset, plan, prefix: 'nlp_grade', label: `${minimumGrade.toUpperCase()} or better in ${course.code || course.id}`, rule: { type: 'grade_minimum', courseIds: [course.id], minimumGrade: minimumGrade.toUpperCase() }, source }), clarification: null }
    return { proposal: null, clarification: 'I need the program category for this grade requirement. Which existing program counter should define its scope?', question: { key: 'counterId', label: 'Program counter', options: counterChoices(ruleset, academicPlanId) } }
  }
  const namedCourse = text.match(/(?:complete|require) +([a-z]{2,10}[- ]?\d{2,4}[a-z]?)$/)
  if (namedCourse) {
    const course = courseFor(ruleset, namedCourse[1], answers.courseId)
    if (!course) return courseClarification({ ruleset, phrase: namedCourse[1] })
    const plan = planForCourse(ruleset, course.id)
    if (!plan) return { proposal: null, clarification: `${course.code || course.id} is in the catalog but not yet assigned to an academic-plan requirement. Which plan should own this rule?` }
    return { proposal: planProposal({ ruleset, plan, prefix: 'nlp_course', label: `${course.code || course.id} completed`, rule: { type: 'course_completed', courseId: course.id }, source }), clarification: null }
  }
  const category = text.match(/(?:minimum|at least|require) +(\d+(?:\.\d+)?)\s+(.+?)\s+(courses?|classes?|credits?)/)
  if (category) {
    const [, quantityText, phrase, unit] = category
    const metric = unit.startsWith('credit') ? 'credits' : 'courses'
    const matched = counterFor(ruleset, phrase)
    const label = matched ? `${quantityText} ${matched.counter.label} ${metric}` : `${quantityText} ${phrase.trim()} ${metric}`
    return counterProposal({ ruleset, academicPlanId, answers, phrase, prefix: 'nlp_counter', label, rule: { type: 'counter_minimum', metric, minimum: Number(quantityText) }, source })
  }
  return { proposal: null, clarification: 'Should I set a GPA, grade, named-course, total-credit, failed-credit, or existing-category requirement?' }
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
  next.audit.push({ id: `ruleset-event-${next.audit.length + 1}`, type: 'nlp_rule_proposal_applied', actor, at, detail: proposal.label, source: proposal.source || null })
  return { ruleset: next, errors: [] }
}
