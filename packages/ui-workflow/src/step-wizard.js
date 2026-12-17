import { createWizard, wizardActions } from '@highered/shared-ui'
import { STEP_KIND_OPTIONS, stepKindLabel, stepText } from './step-copy.js'

/**
 * The add-a-step form as a wizard (step 8.2.34), on the shared wizard pattern: one question per step, option buttons for the kind, progress,
 * a Review step with Edit, Skip for now on the two optional questions (owner and description) and Save and finish later. The fields, their
 * limits and the change Submit makes are the old forms': `valuesFromAnswers` gives what the old controls held, and the host applies it as
 * one edit through the same addFlowNode and updateFlowNode checks. The wizard adds no authority: the draft still needs its checks, the
 * registrar's review and an approval before it activates. Editing a step that exists stays inline in the step inspector. The wizard's state
 * is plain data in the workflow part (memory, this session only): `{ open, step, answers, error, help }`. Help me choose explains a
 * question and never answers it (G-037). Words are in step-copy.js (G-036); this file holds no text.
 */
export const STEP_WIZARD_ID = 'step-wizard'
/** The shared wizard's buttons carry this namespace (wf-step-wz-*, step 8.2.58), so they cannot clash with another module's wizard in the same host. */
export const STEP_WIZARD_NAMESPACE = 'wf-step'
export const STEP_WIZARD_PREFIX = `${STEP_WIZARD_NAMESPACE}-wz-`
export const STEP_WIZARD_ACTIONS = wizardActions(STEP_WIZARD_NAMESPACE)
export const STEP_WIZARD_START = 'workflow-step-wizard-start'
export const REVIEW = 'review'
/** The old form's kind list began on Task. */
export const STEP_DEFAULTS = Object.freeze({ kind: 'task' })
const HELP_KEYS = Object.freeze({ label: 'helpLabel', kind: 'helpKind', owner: 'helpOwner', description: 'helpDescription' })

export const stepSteps = (locale) => [
  { id: 'label', kind: 'text', required: true, label: stepText(locale, 'lLabel'), question: stepText(locale, 'qLabel'), hint: stepText(locale, 'hLabel'), help: true, maxLength: 120, autocomplete: 'off' },
  { id: 'kind', kind: 'choice', required: true, label: stepText(locale, 'lKind'), question: stepText(locale, 'qKind'), help: true, options: STEP_KIND_OPTIONS.map((value) => ({ value, label: stepKindLabel(locale, value) })) },
  { id: 'owner', kind: 'text', required: false, label: stepText(locale, 'lOwner'), question: stepText(locale, 'qOwner'), hint: stepText(locale, 'hOwner'), help: true, maxLength: 120, autocomplete: 'off' },
  { id: 'description', kind: 'text', required: false, label: stepText(locale, 'lDescription'), question: stepText(locale, 'qDescription'), hint: stepText(locale, 'hDescription'), help: true, maxLength: 500, autocomplete: 'off' },
]
export const helpKeyOf = (stepId) => HELP_KEYS[stepId]

const filled = (locale, answers) => { const wizard = createWizard(stepSteps(locale), { namespace: STEP_WIZARD_NAMESPACE }); for (const [id, value] of Object.entries(answers)) wizard.answer(id, value); return wizard }
/** The wizard for the state kept so far, placed on its step. The kind starts where the old form's list started. */
export const buildStepWizard = (locale, stored) => {
  const wizard = filled(locale, stored?.answers ?? STEP_DEFAULTS)
  if (stored?.step === REVIEW) wizard.goTo(wizard.total - 1)
  else if (stored?.step) wizard.goTo(stored.step)
  return wizard
}
const snapshot = (wizard, extra = {}) => ({ open: true, step: wizard.isReview() ? REVIEW : wizard.current().id, answers: wizard.answers, error: null, help: false, ...extra })

/**
 * The next wizard state for an event from a button: { type: 'start' | 'pick' | 'next' | 'back' | 'skip' | 'edit' | 'help' | 'help-close' | 'later', value?, id?, text? }.
 * `text` is `{ id, value }`, what was typed in the current text step, folded in first. Next cannot pass a missing name.
 */
export const nextStepWizard = (locale, stored, event) => {
  const kept = stored?.answers ? stored : null
  let wizard = buildStepWizard(locale, kept)
  const step = wizard.current()
  if (event.text && step?.kind === 'text' && step.id === event.text.id) wizard.answer(step.id, event.text.value)
  let error = null, help = kept?.help === true, open = true
  if (event.type === 'pick' && step) {
    wizard.answer(step.id, event.value)
    const answers = wizard.answers
    wizard = filled(locale, answers)
    wizard.goTo(step.id)
  } else if (event.type === 'next' && step) {
    const result = wizard.next(); error = result.ok ? null : result.error
    if (result.ok) help = false
  } else if (event.type === 'back') { wizard.back(); help = false }
  else if (event.type === 'skip') { const result = wizard.skip(); error = result.ok ? null : result.error; help = false }
  else if (event.type === 'edit') { wizard.goTo(event.id); help = false }
  else if (event.type === 'help') help = true
  else if (event.type === 'help-close') help = false
  else if (event.type === 'later') { open = false; help = false }
  return snapshot(wizard, { error, help, open })
}

/** What the old forms' controls held for these answers. */
export const valuesFromAnswers = (answers) => ({
  label: String(answers.label ?? '').trim(), kind: String(answers.kind ?? STEP_DEFAULTS.kind).trim(),
  owner: String(answers.owner ?? '').trim(), description: String(answers.description ?? '').trim(),
})

/** Submit from Review: the values to add, or the wizard state placed on the first question that needs an answer. */
export const submitStepWizard = (locale, stored) => {
  const wizard = buildStepWizard(locale, stored?.answers ? stored : null)
  wizard.goTo(wizard.total - 1)
  const result = wizard.submit()
  return result.ok ? { ok: true, values: valuesFromAnswers(result.answers), answers: result.answers } : { ok: false, wizard: snapshot(wizard, { error: result.error }) }
}
