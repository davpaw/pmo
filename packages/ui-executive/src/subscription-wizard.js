import { createWizard, wizardActions } from '@highered/shared-ui'
import { subscriptionText as t } from './subscription-copy.js'

/**
 * The report-subscription request as a wizard (step 8.2.31), on the shared wizard pattern: one question per step, option buttons for the
 * change and the channel, progress, a Review step with Edit, and Save and finish later. The fields, their limits and the request the
 * Submit sends are the old form's: `valuesFromAnswers` gives what the form controls held, and api.js sends it through the same
 * governed request. The wizard adds no authority: the approver still decides, and execution keeps its own confirmation. The wizard's
 * state is plain data in the host's view state (in memory, this session only): `{ open, step, answers, error, errorKey, help, actorId }`.
 * Help me choose explains a question and never answers it (G-037).
 */
export const SUBSCRIPTION_WIZARD_ID = 'subscription-wizard'
/** The wizard's buttons are namespaced subscription-wz-* (step 8.2.58), so they cannot clash with another module's wizard. */
export const SUBSCRIPTION_NAMESPACE = 'subscription'
export const SUBSCRIPTION_WIZARD_ACTIONS = Object.freeze([...wizardActions(SUBSCRIPTION_NAMESPACE), 'subscription-wizard-start'])
export const REVIEW = 'review'
export const REPORT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/
export const OPERATIONS = Object.freeze(['subscribe', 'unsubscribe'])
export const CHANNELS = Object.freeze(['inbox', 'email'])
export const DEFAULT_ANSWERS = Object.freeze({ operation: 'subscribe', channel: 'inbox' })
const HELP_KEYS = Object.freeze({ reportId: 'helpReport', operation: 'helpOperation', channel: 'helpChannel', rationale: 'helpReason' })

/** What the old form's controls held, so the same validation and the same request apply. */
export const valuesFromAnswers = (answers) => ({
  reportId: String(answers.reportId ?? '').trim(), operation: String(answers.operation ?? DEFAULT_ANSWERS.operation).trim(),
  channel: String(answers.channel ?? DEFAULT_ANSWERS.channel).trim(), rationale: String(answers.rationale ?? '').trim(),
})
/** The old form's checks: a report reference of the allowed shape, a known operation and channel, a reason of three characters. */
export const invalidValues = (values) => !REPORT_ID_PATTERN.test(values.reportId) || !OPERATIONS.includes(values.operation) || !CHANNELS.includes(values.channel) || values.rationale.length < 3
const formatError = { reportId: (value) => (REPORT_ID_PATTERN.test(value) ? null : 'errReport'), rationale: (value) => (value.length >= 3 ? null : 'errReason') }
const formatOf = (id, value) => (value === undefined || value === '' ? null : formatError[id]?.(String(value).trim()) ?? null)

export const subscriptionSteps = (state) => {
  const option = (value, key) => ({ value, label: t(state, key) })
  return [
    { id: 'reportId', kind: 'text', required: true, label: t(state, 'lReport'), question: t(state, 'qReport'), hint: t(state, 'hReport'), help: true, maxLength: 100, autocomplete: 'off' },
    { id: 'operation', kind: 'choice', required: true, label: t(state, 'lOperation'), question: t(state, 'qOperation'), help: true, options: OPERATIONS.map((value) => option(value, value)) },
    { id: 'channel', kind: 'choice', required: true, label: t(state, 'lChannel'), question: t(state, 'qChannel'), help: true, options: CHANNELS.map((value) => option(value, value)) },
    { id: 'rationale', kind: 'text', required: true, label: t(state, 'lReason'), question: t(state, 'qReason'), hint: t(state, 'hReason'), help: true, maxLength: 2000, autocomplete: 'off' },
  ]
}
export const helpKeyOf = (stepId) => HELP_KEYS[stepId]

const filled = (state, answers) => { const wizard = createWizard(subscriptionSteps(state), { namespace: SUBSCRIPTION_NAMESPACE }); for (const [id, value] of Object.entries(answers)) wizard.answer(id, value); return wizard }
/** The wizard for the state kept so far, placed on its step. The change and the channel start where the old form's lists started. */
export const buildSubscriptionWizard = (state, stored) => {
  const wizard = filled(state, stored?.answers ?? DEFAULT_ANSWERS)
  if (stored?.step === REVIEW) wizard.goTo(wizard.total - 1)
  else if (stored?.step) wizard.goTo(stored.step)
  return wizard
}
const snapshot = (wizard, actorId, extra = {}) => ({ open: true, step: wizard.isReview() ? REVIEW : wizard.current().id, answers: wizard.answers, error: null, errorKey: null, help: false, actorId, ...extra })

/** A kept wizard belongs to the person who started it. */
export const keptSubscriptionWizard = (state, stored) => (stored && stored.answers && stored.actorId === (state.actor?.id ?? null) ? stored : null)

/**
 * The next wizard state for an event from a button: { type: 'start' | 'pick' | 'next' | 'back' | 'skip' | 'edit' | 'help' | 'help-close' | 'later', value?, id?, text? }.
 * `text` is `{ id, value }`, what was typed in the current text step. Next cannot pass a missing or malformed answer.
 */
export const nextSubscriptionWizard = (state, stored, event) => {
  const kept = keptSubscriptionWizard(state, stored), actorId = state.actor?.id ?? null
  let wizard = buildSubscriptionWizard(state, kept)
  const step = wizard.current()
  if (event.text && step?.kind === 'text' && step.id === event.text.id) wizard.answer(step.id, event.text.value)
  let error = null, errorKey = null, help = kept?.help === true, open = true
  if (event.type === 'pick' && step) {
    wizard.answer(step.id, event.value)
    const answers = wizard.answers
    wizard = filled(state, answers)
    wizard.goTo(step.id)
  } else if (event.type === 'next' && step) {
    const bad = step.kind === 'text' ? formatOf(step.id, wizard.answers[step.id]) : null
    if (bad) { error = 'required'; errorKey = bad } else { const result = wizard.next(); error = result.ok ? null : result.error; if (result.ok) help = false }
  } else if (event.type === 'back') { wizard.back(); help = false }
  else if (event.type === 'skip') { const result = wizard.skip(); error = result.ok ? null : result.error; help = false }
  else if (event.type === 'edit') { wizard.goTo(event.id); help = false }
  else if (event.type === 'help') help = true
  else if (event.type === 'help-close') help = false
  else if (event.type === 'later') { open = false; help = false }
  return snapshot(wizard, actorId, { error, errorKey, help, open })
}

/** Submit from Review: the values to send, or the wizard state placed on the first step that needs another answer. */
export const submitSubscriptionWizard = (state, stored) => {
  const wizard = buildSubscriptionWizard(state, keptSubscriptionWizard(state, stored))
  wizard.goTo(wizard.total - 1)
  const result = wizard.submit()
  const actorId = state.actor?.id ?? null
  if (!result.ok) return { ok: false, wizard: snapshot(wizard, actorId, { error: result.error }) }
  const values = valuesFromAnswers(result.answers)
  if (invalidValues(values)) {
    const bad = wizard.steps.find((step) => formatOf(step.id, values[step.id]))
    if (bad) { wizard.goTo(bad.id); return { ok: false, wizard: snapshot(wizard, actorId, { error: 'required', errorKey: formatOf(bad.id, values[bad.id]) }) } }
    return { ok: false, wizard: snapshot(wizard, actorId, { error: 'missing' }) }
  }
  return { ok: true, values, answers: result.answers }
}
