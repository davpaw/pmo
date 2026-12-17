import { createWizard, wizardActions } from '@highered/shared-ui'
import { LIFECYCLE_API_ACTIONS } from './api-actions.js'
import { fieldCopy, proposalText as t } from './proposal-copy.js'

/**
 * The lifecycle proposal form as a wizard (step 8.2.32), on the shared wizard pattern: one question per step generated from the action's
 * definition, then the person record and access reason when the action names a subject, then the reason, a Review step with Edit, and
 * Save and finish later. The values Submit sends are the old form's: `valuesFromAnswers` gives what the form's controls held (the
 * revision and the record's own reference stay hidden values taken from the record), and `submitObserved` checks them exactly as before,
 * so a stale revision is still refused. The wizard adds no authority: approval and execution stay separate. Its state is plain data in
 * the host's view state (in memory, this session only):
 * `{ key, open, step, answers, error, errorKey, help, refusal, actorId }`. Help me choose explains a question and never answers it (G-037).
 */
export const PROPOSAL_WIZARD_ID = 'lifecycle-wizard'
/** The wizard's buttons are namespaced lifecycle-wz-* (step 8.2.58), so they cannot clash with another module's wizard. */
export const PROPOSAL_NAMESPACE = 'lifecycle'
export const PROPOSAL_WIZARD_ACTIONS = Object.freeze([...wizardActions(PROPOSAL_NAMESPACE), 'lifecycle-wizard-start'])
export const REVIEW = 'review'
/** The record's own reference is fixed by the form for these actions: a hidden value, never a question. */
const FIXED_FIELD = Object.freeze({ decideApplication: 'applicationId', clearHold: 'holdId' })
const LIMITS = Object.freeze({ field: 200, subject: 100, accessReason: 500, rationale: 2000, minimum: 3 })

export const fixedFieldOf = (actionId) => FIXED_FIELD[actionId] ?? null
export const wizardFieldsOf = (actionId) => (LIFECYCLE_API_ACTIONS[actionId]?.fields ?? []).filter((field) => field.name !== FIXED_FIELD[actionId])

export const proposalSteps = (state, actionId) => {
  const action = LIFECYCLE_API_ACTIONS[actionId]
  if (!action) return []
  const messages = (key) => t(state, key)
  const steps = wizardFieldsOf(actionId).map((field) => {
    const copy = fieldCopy(state, actionId, field.name)
    const base = { id: field.name, required: !field.optional, label: copy.label, question: copy.question, help: true }
    if (field.options) return { ...base, kind: 'choice', options: field.options.map((value) => ({ value, label: messages('options')[value] ?? value })) }
    return { ...base, kind: 'text', hint: copy.hint, maxLength: LIMITS.field, autocomplete: 'off' }
  })
  if (action.subject) {
    steps.push({ id: 'subject', kind: 'text', required: true, label: messages('lSubject'), question: messages('qSubject'), hint: messages('hSubject'), help: true, maxLength: LIMITS.subject, autocomplete: 'off' })
    steps.push({ id: 'accessReason', kind: 'text', required: true, label: messages('lAccess'), question: messages('qAccess'), hint: messages('hAccess'), help: true, maxLength: LIMITS.accessReason, autocomplete: 'off' })
  }
  steps.push({ id: 'rationale', kind: 'text', required: true, label: messages('lReason'), question: messages('qReason'), hint: messages('hReason'), help: true, maxLength: LIMITS.rationale, autocomplete: 'off' })
  return steps
}
/** The sentence that explains a step: its own for the record and the reasons, the field's help otherwise. It explains and never answers. */
export const helpKeyOf = (state, actionId, stepId) => ({ subject: 'helpSubject', accessReason: 'helpAccess', rationale: 'helpReason' })[stepId] ?? fieldCopy(state, actionId, stepId).help

/**
 * What the old form's controls held, so the same `submitObserved` validation and the same governed request apply. `hidden` carries the
 * revision and the record's own reference the form rendered; the revision is left out for a registration change, which never had one.
 */
export const valuesFromAnswers = (actionId, answers, hidden = {}) => {
  const values = {}
  if (actionId !== 'register') values.expectedRevision = String(hidden.expectedRevision ?? '')
  const fixed = FIXED_FIELD[actionId]
  if (fixed) values[fixed] = String(hidden[fixed] ?? '')
  for (const field of wizardFieldsOf(actionId)) values[field.name] = String(answers[field.name] ?? '').trim()
  if (LIFECYCLE_API_ACTIONS[actionId]?.subject) { values.subject = String(answers.subject ?? '').trim(); values.accessReason = String(answers.accessReason ?? '').trim() }
  values.rationale = String(answers.rationale ?? '').trim()
  return values
}
const minimum = (id) => ({ rationale: 'errReason', accessReason: 'errAccess' })[id] ?? null
/** The old form's `minlength` checks, run on Next so a too-short reason cannot be passed. */
const formatOf = (id, value) => (minimum(id) && value !== undefined && value !== '' && String(value).trim().length < LIMITS.minimum ? minimum(id) : null)

const filled = (state, actionId, answers) => { const wizard = createWizard(proposalSteps(state, actionId), { namespace: PROPOSAL_NAMESPACE }); for (const [id, value] of Object.entries(answers)) wizard.answer(id, value); return wizard }
/** The wizard for the state kept so far, placed on its step. */
export const buildProposalWizard = (state, actionId, stored, initial = {}) => {
  const wizard = filled(state, actionId, stored?.answers ?? initial)
  if (stored?.step === REVIEW) wizard.goTo(wizard.total - 1)
  else if (stored?.step) wizard.goTo(stored.step)
  return wizard
}
const snapshot = (wizard, key, actorId, extra = {}) => ({ key, open: true, step: wizard.isReview() ? REVIEW : wizard.current().id, answers: wizard.answers, error: null, errorKey: null, help: false, refusal: null, actorId, ...extra })

/** A kept wizard belongs to the person who started it and to the one form it was started on. */
export const keptProposalWizard = (state, stored, key) => (stored && stored.answers && stored.key === key && stored.actorId === (state.actor?.id ?? null) ? stored : null)

/**
 * The next wizard state for an event from a button: { type: 'start' | 'pick' | 'next' | 'back' | 'skip' | 'edit' | 'help' | 'help-close' | 'later', value?, id?, text?, initial? }.
 * `text` is `{ id, value }`, what was typed in the current text step. `initial` seeds a new wizard (the lookup's record and reason).
 * Next cannot pass a missing or too short answer; Skip works only on the optional amount.
 */
export const nextProposalWizard = (state, actionId, key, stored, event) => {
  const kept = keptProposalWizard(state, stored, key), actorId = state.actor?.id ?? null
  let wizard = buildProposalWizard(state, actionId, kept, event.initial)
  const step = wizard.current()
  if (event.text && step?.kind === 'text' && step.id === event.text.id) wizard.answer(step.id, event.text.value)
  let error = null, errorKey = null, help = kept?.help === true, open = true
  if (event.type === 'pick' && step) {
    wizard.answer(step.id, event.value)
    const answers = wizard.answers
    wizard = filled(state, actionId, answers)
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
  return snapshot(wizard, key, actorId, { error, errorKey, help, open })
}

/** Submit from Review: the values to send, or the wizard state placed on the first step that needs another answer. */
export const submitProposalWizard = (state, actionId, key, stored, hidden) => {
  const wizard = buildProposalWizard(state, actionId, keptProposalWizard(state, stored, key))
  wizard.goTo(wizard.total - 1)
  const result = wizard.submit()
  const actorId = state.actor?.id ?? null
  if (!result.ok) return { ok: false, wizard: snapshot(wizard, key, actorId, { error: result.error }) }
  const values = valuesFromAnswers(actionId, result.answers, hidden)
  const bad = wizard.steps.find((step) => formatOf(step.id, values[step.id]))
  if (bad) { wizard.goTo(bad.id); return { ok: false, wizard: snapshot(wizard, key, actorId, { error: 'required', errorKey: formatOf(bad.id, values[bad.id]) }) } }
  return { ok: true, values, answers: result.answers }
}
