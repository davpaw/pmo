import { WIZARD_MESSAGES, createWizard, html, wizardActionType, wizardActions, wizardView } from '@highered/shared-ui'
import { acceptanceText, acceptanceView } from './acceptance-copy.js'
import { GUESTS, SLEEP } from './acceptance-model.js'
import { residencesOf } from './housing-model.js'
import { formattersFor } from './schedule-model.js'
import { plainOf } from './schedule-copy.js'

/**
 * The Housing preferences form as a wizard (step 8.2.25), built on the shared wizard pattern: one question or group per step,
 * option buttons, progress, a Review step with Edit, and Skip for now. The questions, the saved fields, the deadline rule and the
 * consent are the old form's: `valuesFromAnswers` produces exactly what `housingValues` read from the form, and the caller saves
 * them through the same `saveHousing`. The consent step exists only when an accessible room is asked for, as before, and cannot
 * be passed with Next. Answers stay in the view state until Submit; Skip for now saves nothing. The AI explains a question and
 * never answers it (G-037). Words are in housing-copy.js (G-036); this file holds no text.
 *
 * The wizard's state is plain data, `{ step, answers, error, help }`, kept in the acceptance view state; the wizard object is
 * rebuilt from it on every render, so it survives a re-render and is easy to test.
 */
export const WIZARD_ID = 'housing-wizard'
/** The wizard's buttons are namespaced housing-wz-* (step 8.2.58), so they cannot clash with the profile wizard's. */
export const HOUSING_NAMESPACE = 'housing'
export const WIZARD_ACTIONS = Object.freeze(wizardActions(HOUSING_NAMESPACE).filter((action) => !/-(later|submit)$/.test(action)))
const REVIEW = 'review'
const localeOf = (state) => (String(state.preferences?.language ?? state.preferences?.locale ?? 'en').toLowerCase().startsWith('es') ? 'es-US' : 'en-US')

/** The answers a saved or half-finished request gives the wizard, so Change my preferences starts from what was saved. */
export const answersFromValues = (values) => {
  if (!values) return {}
  const answers = {}
  if (values.sleep) answers.sleep = String(values.sleep)
  if (values.guests) answers.guests = String(values.guests)
  if (values.cleanliness !== undefined && values.cleanliness !== '') answers.tidy = String(values.cleanliness)
  if (values.smokes) answers.smokes = String(values.smokes)
  if (values.needsAccessibleRoom) answers.accessible = 'yes'
  if (values.accessibleRoomConsent) answers.consent = 'yes'
  ;(values.ranks ?? []).slice(0, 3).forEach((id, index) => { answers[`choice${index + 1}`] = String(id) })
  return answers
}

/** What the old form's `housingValues` produced, so one `saveHousing` and one `checkHousing` still judge every save. */
export const valuesFromAnswers = (answers) => {
  const needs = answers.accessible === 'yes'
  return {
    sleep: answers.sleep ?? '', guests: answers.guests ?? '', cleanliness: answers.tidy ?? '', smokes: answers.smokes ?? '',
    needsAccessibleRoom: needs, accessibleRoomConsent: needs && answers.consent === 'yes',
    ranks: ['choice1', 'choice2', 'choice3'].map((id) => answers[id] ?? '').filter(Boolean),
  }
}

// Button events carry the raw state, which has no offer in the connected view; only the words need the date, never the logic.
const deadlineText = (state) => (state.acceptance?.deadline ? plainOf(formattersFor(state).date(state.acceptance.deadline, { dateStyle: 'long' })) : '')

/** The steps for the answers so far: the consent step appears only with an accessible room, and the choices only with residences. */
export const housingSteps = (state, answers = {}) => {
  const text = (id, values) => acceptanceText(state, id, values)
  const deadline = deadlineText(state)
  const option = (value, label) => ({ value, label })
  const yes = [option('yes', text('housing.accessible'))]
  const steps = [
    { id: 'sleep', kind: 'choice', required: true, label: text('housing.wz.label.sleep'), question: text('housing.sleep'), note: text('housing.wz.note', { deadline }), help: true, options: SLEEP.map((id) => option(id, text(`sleep.${id}`))) },
    { id: 'guests', kind: 'choice', required: true, label: text('housing.wz.label.guests'), question: text('housing.guests'), help: true, options: GUESTS.map((id) => option(id, text(`guests.${id}`))) },
    { id: 'tidy', kind: 'scale', required: true, label: text('housing.wz.label.tidy'), question: text('housing.wz.q.tidy'), help: true, scaleEnds: [text('housing.wz.relaxed'), text('housing.wz.veryTidy')], options: [1, 2, 3, 4, 5].map((n) => option(String(n), String(n))) },
    { id: 'smokes', kind: 'choice', required: true, label: text('housing.wz.label.smokes'), question: text('housing.smokes'), help: true, options: [option('no', text('no')), option('yes', text('yes'))] },
    { id: 'accessible', kind: 'check', required: false, label: text('housing.wz.label.accessible'), question: text('housing.wz.q.accessible'), help: true, options: yes },
  ]
  if (answers.accessible === 'yes') steps.push({ id: 'consent', kind: 'check', required: true, label: text('housing.wz.label.consent'), question: text('housing.wz.q.consent'), help: true, options: [option('yes', text('housing.accessibleConsent'))] })
  const residences = residencesOf(state).map((residence) => option(residence.id, residence.name))
  if (residences.length) for (const n of [1, 2, 3]) steps.push({ id: `choice${n}`, kind: 'choice', group: 'residence', required: false, label: text(`housing.wz.label.choice${n}`), question: text(`housing.rank${n}`), help: true, options: residences })
  return steps
}

/** The wizard for the state kept so far, placed on its step. Answers that no longer fit a step are dropped. */
const build = (state, ui) => {
  const kept = ui.wizard ?? {}
  const seed = kept.answers ?? answersFromValues(ui.housing ?? ui.draft?.housing)
  const wizard = createWizard(housingSteps(state, seed), { namespace: HOUSING_NAMESPACE })
  for (const [id, value] of Object.entries(seed)) wizard.answer(id, value)
  const hasErrors = Object.keys(ui.errors ?? {}).length > 0
  const at = kept.step ?? (hasErrors ? REVIEW : null)
  if (at === REVIEW) wizard.goTo(wizard.total - 1)
  else if (at) wizard.goTo(at)
  return wizard
}
const snapshot = (wizard, error = null, help = false) => ({ step: wizard.isReview() ? REVIEW : wizard.current().id, answers: wizard.answers, error, help })

/**
 * The next wizard state for an event from a button: { type: 'pick' | 'next' | 'back' | 'skip' | 'edit' | 'help' | 'help-close', value?, id? }.
 * Next cannot pass a required question or the consent; Skip works only on an optional question.
 */
export const nextWizard = (state, ui, event) => {
  let wizard = build(state, ui)
  const step = wizard.current()
  let error = null, help = ui.wizard?.help === true
  if (event.type === 'pick' && step) {
    const current = wizard.answers[step.id]
    wizard.answer(step.id, step.kind === 'check' && current === String(event.value) ? '' : event.value)
    const answers = wizard.answers
    wizard = createWizard(housingSteps(state, answers), { namespace: HOUSING_NAMESPACE })
    for (const [id, value] of Object.entries(answers)) wizard.answer(id, value)
    wizard.goTo(step.id)
  } else if (event.type === 'next') { const result = wizard.next(); error = result.ok ? null : result.error; if (result.ok) help = false }
  else if (event.type === 'back') { wizard.back(); help = false }
  else if (event.type === 'skip') { const result = wizard.skip(); error = result.ok ? null : result.error; help = false }
  else if (event.type === 'edit') { wizard.goTo(event.id); help = false }
  else if (event.type === 'help') help = true
  else if (event.type === 'help-close') help = false
  return snapshot(wizard, error, help)
}

/** Submit from Review: the values to save, or the wizard state with the error to show. */
export const submitWizard = (state, ui) => {
  const wizard = build(state, ui)
  wizard.goTo(wizard.total - 1)
  const result = wizard.submit()
  return result.ok ? { ok: true, values: valuesFromAnswers(result.answers) } : { ok: false, wizard: snapshot(wizard, result.error) }
}

/** Whether the button's wizard belongs to an open task, so its top button is Skip for now rather than a way out of editing. */
export const canSkip = (el) => el.closest('[data-housing-wizard]')?.dataset.canSkip === 'true'
export const wizardEvent = (el) => ({ type: wizardActionType(el.dataset.action, HOUSING_NAMESPACE), value: el.dataset.value, id: el.dataset.id })
/** Focus returns to the question after a step changes, so a screen reader hears it. */
export const focusTitle = (ui, event) => { if (['next', 'back', 'skip', 'edit'].includes(event.type)) ui?.focusAfter?.(`#${WIZARD_ID}-title`) }

/** The wizard for the Housing screen; `canSkip` is true while the task is open, so Skip for now saves nothing and leaves it open. */
export const renderHousingWizard = (state, ui, { canSkip }) => {
  const locale = localeOf(state)
  const wizard = build(state, ui)
  const kept = ui.wizard ?? {}
  const messages = { ...WIZARD_MESSAGES[locale], later: acceptanceText(state, canSkip ? 'housing.skip' : 'housing.wz.cancel'), skip: acceptanceText(state, 'housing.wz.skipQuestion') }
  const step = wizard.current()
  const helpKey = step ? (step.id.startsWith('choice') ? 'choice' : step.id) : ''
  const help = kept.help && step ? html`<p>${acceptanceView(state, `housing.wz.help.${helpKey}`)}</p><p>${acceptanceView(state, 'housing.wz.note', { deadline: deadlineText(state) })}</p><p>${acceptanceView(state, 'housing.wz.help.tail')}</p>` : ''
  const failed = Object.keys(ui.errors ?? {}).length > 0
  const error = kept.error ?? (failed && wizard.isReview() ? 'missing' : null)
  return html`<div class="stack" data-housing-wizard data-can-skip="${String(canSkip)}" data-housing-step="${wizard.isReview() ? REVIEW : step.id}">${wizardView({ wizard, locale, messages, heading: acceptanceText(state, 'housing.title'), error, help, id: WIZARD_ID, headingLevel: 2 })}</div>`
}
