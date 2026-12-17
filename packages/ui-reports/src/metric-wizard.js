import { createWizard, wizardActions } from '@highered/shared-ui'
import { DIMENSIONS } from '@highered/reports'
import { METRIC_OPS, METRIC_TABLES, metricProposalFromForm } from './data.js'
import { metricDimensionLabel, metricMeasureLabel, metricOpLabel, metricStepText } from './metric-copy.js'

/**
 * The metric proposal form as a wizard (step 8.2.30), built on the shared wizard pattern: one question or small group per step,
 * option buttons, progress, a Review step with Edit, and Skip for now on the optional questions. The questions and the proposal
 * are the old form's: the answers are named as the old form's fields were, and `proposalFromAnswers` reads them through the same
 * `metricProposalFromForm`, so the proposal, its validation by the metric registry and its approval by a data steward are
 * unchanged. The measure, table and test have the old form's defaults. The number field appears only to add up, and the rate's
 * condition only for a rate; a condition's test and value appear only once its field is named. Answers stay in the part state,
 * in memory, until Submit; nothing is stored or sent before. Help me choose explains a question and never answers it (G-037).
 * Words are in metric-copy.js (G-036); this file holds no text.
 *
 * The wizard's state is plain data, `{ step, answers, error, help }`; the wizard object is rebuilt from it on every render.
 */
export const METRIC_WIZARD_ID = 'metric-wizard'
/** The wizard's buttons are namespaced metric-wz-* (step 8.2.58), so they cannot clash with another module's wizard. */
export const METRIC_NAMESPACE = 'metric'
export const METRIC_WIZARD_ACTIONS = wizardActions(METRIC_NAMESPACE)
export const REVIEW = 'review'
export const METRIC_DEFAULTS = Object.freeze({ measure: 'count', table: METRIC_TABLES[0], 'where-op': METRIC_OPS[0], 'numerator-op': METRIC_OPS[0] })
/** What a new wizard starts with: the old form's selects began on these. The tests' defaults are added when a field is named. */
export const METRIC_START = Object.freeze({ measure: METRIC_DEFAULTS.measure, table: METRIC_DEFAULTS.table })
const camel = (id) => id.replace(/-(\w)/g, (_, letter) => letter.toUpperCase())

/** The steps for the answers so far. */
export const metricSteps = (locale, answers = {}) => {
  const option = (value, label) => ({ value, label })
  const words = (id) => { const text = metricStepText(locale, camel(id)); return { label: text.l, question: text.q, hint: text.n, help: true } }
  const text = (id, required, maxLength, extra = {}) => ({ id, kind: 'text', required, maxLength, autocomplete: 'off', ...words(id), ...extra })
  const ops = METRIC_OPS.map((op) => option(op, metricOpLabel(locale, op)))
  const clause = (prefix) => (answers[`${prefix}-field`] ? [
    { id: `${prefix}-op`, kind: 'choice', required: true, ...words(`${prefix}-op`), options: ops },
    text(`${prefix}-value`, true, 80),
  ] : [])
  const steps = [
    text('id', true, 80, { autocomplete: 'off' }),
    text('label', true, 80),
    { id: 'measure', kind: 'choice', required: true, ...words('measure'), options: ['count', 'sum', 'ratio'].map((id) => option(id, metricMeasureLabel(locale, id))) },
    { id: 'table', kind: 'choice', required: true, ...words('table'), options: METRIC_TABLES.map((table) => option(table, table)) },
  ]
  if (answers.measure === 'sum') steps.push(text('valueField', true, 40))
  steps.push(text('where-field', false, 40), ...clause('where'))
  if (answers.measure === 'ratio') steps.push(text('numerator-field', false, 40), ...clause('numerator'))
  steps.push(
    { id: 'dimensions', kind: 'multi', required: false, ...words('dimensions'), options: Object.keys(DIMENSIONS).map((id) => option(id, metricDimensionLabel(locale, id))) },
    text('synonyms', false, 200),
    text('rationale', true, 500),
  )
  return steps
}
export const helpKeyOf = (stepId) => camel(stepId)

const filled = (locale, answers) => {
  // Steps depend on earlier answers, so settle until no answer appears or disappears.
  let kept = { ...answers }
  for (let i = 0; i < 4; i++) {
    for (const prefix of ['where', 'numerator']) if (kept[`${prefix}-field`] && !kept[`${prefix}-op`]) kept[`${prefix}-op`] = METRIC_DEFAULTS[`${prefix}-op`]
    const wizard = createWizard(metricSteps(locale, kept), { namespace: METRIC_NAMESPACE })
    for (const [id, value] of Object.entries(kept)) wizard.answer(id, value)
    const next = wizard.answers
    if (Object.keys(next).length === Object.keys(kept).length) return wizard
    kept = next
  }
  return createWizard(metricSteps(locale, kept), { namespace: METRIC_NAMESPACE })
}
/** A fresh wizard has the old form's defaults for the measure, table and tests. */
export const buildMetricWizard = (locale, stored) => {
  const wizard = filled(locale, stored?.answers ?? { ...METRIC_START })
  if (stored?.step === REVIEW) wizard.goTo(wizard.total - 1)
  else if (stored?.step) wizard.goTo(stored.step)
  return wizard
}
const snapshot = (wizard, extra = {}) => ({ open: true, step: wizard.isReview() ? REVIEW : wizard.current().id, answers: wizard.answers, error: null, help: false, ...extra })

/**
 * The next wizard state for an event from a button: { type: 'start' | 'pick' | 'next' | 'back' | 'skip' | 'edit' | 'help' | 'help-close' | 'later', value?, id?, text? }.
 * `text` is `{ id, value }`, what was typed in the current text step, folded in first. Next cannot pass a required question.
 */
export const nextMetricWizard = (locale, stored, event) => {
  const kept = stored?.answers ? stored : null
  let wizard = buildMetricWizard(locale, kept)
  const step = wizard.current()
  if (event.text && step?.kind === 'text' && step.id === event.text.id) wizard.answer(step.id, event.text.value)
  let error = null, help = kept?.help === true, open = true
  if (event.type === 'pick' && step) {
    if (step.kind === 'multi') wizard.toggle(step.id, event.value); else wizard.answer(step.id, event.value)
    const answers = wizard.answers
    wizard = filled(locale, answers)
    wizard.goTo(step.id)
  } else if (event.type === 'next') {
    const result = wizard.next(); error = result.ok ? null : result.error
    if (result.ok) { help = false; const answers = wizard.answers, at = wizard.index; wizard = filled(locale, answers); wizard.goTo(Math.min(at, wizard.total - 1)) }
  } else if (event.type === 'back') { wizard.back(); help = false }
  else if (event.type === 'skip') { const result = wizard.skip(); error = result.ok ? null : result.error; help = false }
  else if (event.type === 'edit') { wizard.goTo(event.id); help = false }
  else if (event.type === 'help') help = true
  else if (event.type === 'help-close') help = false
  else if (event.type === 'later') { open = false; help = false }
  return snapshot(wizard, { error, help, open })
}

/** What the old form's controls held for these answers, as one proposal through the same `metricProposalFromForm`. */
export const proposalFromAnswers = (answers) => metricProposalFromForm((name) => answers[name], (name) => String(answers[name] ?? '').split(',').filter(Boolean))

/** Submit from Review: the proposal, or the wizard state with the error to show. */
export const submitMetricWizard = (locale, stored) => {
  const wizard = buildMetricWizard(locale, stored?.answers ? stored : null)
  wizard.goTo(wizard.total - 1)
  const result = wizard.submit()
  return result.ok ? { ok: true, proposal: proposalFromAnswers(result.answers), answers: result.answers } : { ok: false, wizard: snapshot(wizard, { error: result.error }) }
}
