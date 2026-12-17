import { createWizard, wizardActions } from '@highered/shared-ui'
import { plainOf } from './gate-copy.js'
import { reviewMessage } from './source-review-copy.js'

/**
 * The source-review decision form as a wizard (step 8.2.33), built on the shared wizard pattern: choice as option buttons, reason,
 * the confirmation, a Review step with Edit, and Submit. The same questions as the old form (single conflict and the identical-pattern
 * bulk group): `choice` is `approve:<source>` or `send-back`, `reason` is the typed words and `confirm` is the consent. The
 * confirmation is a required `check` step, so Next and Skip cannot pass it and Submit needs it. `submitSourceWizard` returns the
 * arguments of the unchanged `decideConflicts` action, which still decides who may decide, the reason, the confirmation, the ledger
 * record and the decision record. Answers stay in the part state, in memory, until Submit; nothing is stored or sent before.
 * Help me choose explains a question and never answers it (G-037). Words are in source-review-copy.js (G-036).
 *
 * `info` describes what is being decided: `{ key, ids, bulk, count, options, defaultReason }` (see `wizardInfoFor` in source-review-view.js).
 * The wizard's state is plain data, `{ open, step, answers, error, help }`; the wizard object is rebuilt from it on every render.
 */
export const SOURCE_WIZARD_ID = 'source-wizard'
/** The wizard's buttons are namespaced source-wz-* (step 8.2.58), so they cannot clash with another module's wizard. */
export const SOURCE_NAMESPACE = 'source'
export const SOURCE_WIZARD_ACTIONS = Object.freeze(wizardActions(SOURCE_NAMESPACE).filter((action) => action !== 'source-wz-skip'))
export const REVIEW = 'review'
/** The reason is at least this long, as the unchanged action requires. */
export const MIN_REASON = 3

const locales = (locale) => ({ preferences: { language: locale, locale } })
export const wizardText = (locale, id, values) => plainOf(reviewMessage(locales(locale), id, values))

/** The three steps. The confirmation is a required consent, as the old form's checkbox was. */
export const sourceSteps = (locale, info) => {
  const t = (id, values) => wizardText(locale, id, values)
  const kind = info.bulk ? 'bulk' : 'one'
  const words = (id) => ({ label: t(`wz.${id}.l`), question: t(`wz.${id}.q.${kind}`), hint: t(`wz.${id}.n.${kind}`), help: true })
  return [
    { id: 'choice', kind: 'choice', required: true, ...words('choice'), options: info.options },
    { id: 'reason', kind: 'text', required: true, maxLength: 500, autocomplete: 'off', ...words('reason') },
    { id: 'confirm', kind: 'check', required: true, ...words('confirm'), options: [{ value: 'yes', label: t(info.bulk ? 'bulk.confirm' : 'decide.confirm') }] },
  ]
}

/** What a new wizard starts with: the old form's reason box began on the assistant's suggested reason (single conflict only). */
export const sourceStart = (info) => (info.defaultReason ? { reason: info.defaultReason } : {})

export const buildSourceWizard = (locale, info, stored) => {
  const wizard = createWizard(sourceSteps(locale, info), { namespace: SOURCE_NAMESPACE })
  for (const [id, value] of Object.entries(stored?.answers ?? sourceStart(info))) wizard.answer(id, value)
  if (stored?.step === REVIEW) wizard.goTo(wizard.total - 1)
  else if (stored?.step) wizard.goTo(stored.step)
  return wizard
}
const snapshot = (wizard, extra = {}) => ({ open: true, step: wizard.isReview() ? REVIEW : wizard.current().id, answers: wizard.answers, error: null, help: false, ...extra })

/**
 * The next wizard state for an event from a button: { type: 'start' | 'pick' | 'next' | 'back' | 'edit' | 'help' | 'help-close' | 'later', value?, id?, text? }.
 * `text` is `{ id, value }`, what was typed in the current text step, folded in first. Next cannot pass a required question or the confirmation.
 */
export const nextSourceWizard = (locale, info, stored, event) => {
  const kept = stored?.answers ? stored : null
  const wizard = buildSourceWizard(locale, info, kept)
  const step = wizard.current()
  if (event.text && step?.kind === 'text' && step.id === event.text.id) wizard.answer(step.id, event.text.value)
  let error = null, help = kept?.help === true, open = true
  if (event.type === 'pick' && step) wizard.answer(step.id, event.value === wizard.answers[step.id] && step.kind === 'check' ? '' : event.value)
  else if (event.type === 'next') {
    if (step?.id === 'reason' && String(wizard.answers.reason ?? '').length < MIN_REASON && wizard.answers.reason) error = 'required'
    else { const result = wizard.next(); error = result.ok ? null : result.error; if (result.ok) help = false }
  } else if (event.type === 'back') { wizard.back(); help = false }
  else if (event.type === 'edit') { wizard.goTo(event.id); help = false }
  else if (event.type === 'help') help = true
  else if (event.type === 'help-close') help = false
  else if (event.type === 'later') { open = false; help = false }
  return snapshot(wizard, { error, help, open })
}

/** Submit from Review: the arguments for `decideConflicts`, or the wizard state with the error to show. */
export const submitSourceWizard = (locale, info, stored) => {
  const wizard = buildSourceWizard(locale, info, stored?.answers ? stored : null)
  wizard.goTo(wizard.total - 1)
  const result = wizard.submit()
  if (!result.ok) return { ok: false, wizard: snapshot(wizard, { error: result.error }) }
  return { ok: true, args: argsFromAnswers(info.ids, result.answers), answers: result.answers }
}

/** What the old form's controls held for these answers, as the arguments the old submit binding passed to `decideConflicts`. */
export const argsFromAnswers = (ids, answers) => [[...ids], String(answers.choice ?? ''), String(answers.reason ?? ''), answers.confirm === 'yes']
