import { createWizard, wizardActions } from '@highered/shared-ui'
import { DEFAULT_VISIBILITY, LIMITS, PERSON_VOCABULARIES, VISIBILITY_LEVELS } from '../../../src/contracts/person-profile.js'
import { profileMessage as t } from './profile-copy.js'

/**
 * The student profile form as a wizard (step 8.2.27), built on the shared wizard pattern: one question or group per step, option
 * buttons, progress, a Review step with Edit, and Save and finish later. The questions, the saved fields, the visibility rules and
 * the proxy consent are the old form's: `valuesFromAnswers` produces exactly what the old form read from its controls, and
 * profile.js turns those values into the same `changes` and saves them through the same versioned PUT (or the local prototype
 * save). The proxy step has no default and cannot be passed with Next, so sharing is always a deliberate answer. Answers stay in
 * the view state, in memory, until Submit; nothing is persisted, sent or given to the AI. The AI explains a question and never
 * answers it (G-037). Words are in profile-copy.js (G-036); this file holds no text.
 *
 * The wizard's state is plain data, `{ open, step, answers, error, help, version, personId }`; the wizard object is rebuilt
 * from it on every render, so it survives a re-render and is easy to test.
 */
export const PROFILE_WIZARD_ID = 'profile-wizard'
/** The wizard's buttons are namespaced profile-wz-* (step 8.2.58), so they cannot clash with the Housing wizard's. */
export const PROFILE_NAMESPACE = 'profile'
export const PROFILE_WIZARD_ACTIONS = Object.freeze([...wizardActions(PROFILE_NAMESPACE), 'profile-wizard-start'])
export const REVIEW = 'review'
const CHOICES = Object.freeze([['not-asked', 'notAsked'], ['listed', 'listed'], ['free-text', 'free'], ['name-only', 'nameOnly'], ['declined', 'declined'], ['unknown', 'unknown']])
const VISIBILITY_KEYS = Object.freeze([['chosenName', 'chosenVis', 'chosenVisibility'], ['pronouns', 'pronounVis', 'pronounVisibility'], ['pronunciationVisibility', 'pronunciationVis', 'pronunciationVisibility']])
const visibilityLabels = ['only', 'staff', 'instructors', 'everyone']
const held = (field) => (field?.state === 'provided' ? field.value : '')

/** The answers a saved profile gives the wizard, so Change my name and pronouns starts from what was saved. */
export const answersFromProfile = (profile = {}) => {
  const answers = {}
  const chosen = held(profile.names?.chosen), pronunciation = held(profile.names?.pronunciation)?.text
  if (chosen) answers.chosen = String(chosen)
  if (pronunciation) answers.pronunciation = String(pronunciation)
  answers.pronounChoice = profile.pronouns?.state === 'provided' ? profile.pronouns.value.kind : profile.pronouns?.state || 'not-asked'
  if (profile.pronouns?.value?.sets?.length) answers.pronounSets = profile.pronouns.value.sets.join(',')
  if (profile.pronouns?.value?.text) answers.pronounText = String(profile.pronouns.value.text)
  for (const [key, id] of VISIBILITY_KEYS) answers[id] = profile.visibility?.[key === 'pronunciationVisibility' ? 'pronunciation' : key] || DEFAULT_VISIBILITY
  if (typeof profile.visibility?.shareWithProxy === 'boolean') answers.proxy = profile.visibility.shareWithProxy ? 'yes' : 'no'
  return answers
}

/** What the old form's controls held, so one `changesFromValues` still builds every save. */
export const valuesFromAnswers = (answers) => ({
  chosen: answers.chosen ?? '', pronunciation: answers.pronunciation ?? '', pronounChoice: answers.pronounChoice ?? 'not-asked',
  sets: String(answers.pronounSets ?? '').split(',').filter(Boolean), pronounText: answers.pronounText ?? '',
  chosenName: answers.chosenVis ?? DEFAULT_VISIBILITY, pronouns: answers.pronounVis ?? DEFAULT_VISIBILITY, pronunciationVisibility: answers.pronunciationVis ?? DEFAULT_VISIBILITY,
  proxy: answers.proxy === 'yes',
})

/** The steps for the answers so far: the pronoun sets only when listed is chosen, the own words only when writing them. */
export const profileSteps = (state, answers = {}) => {
  const option = (value, label) => ({ value, label })
  const levels = VISIBILITY_LEVELS.map((id, index) => option(id, t(state, visibilityLabels[index])))
  const steps = [
    { id: 'chosen', kind: 'text', required: false, label: t(state, 'wzLChosen'), question: t(state, 'wzQChosen'), hint: t(state, 'chosenHelp'), help: true, maxLength: LIMITS.namePart, autocomplete: 'off' },
    { id: 'pronunciation', kind: 'text', required: false, label: t(state, 'wzLPronunciation'), question: t(state, 'wzQPronunciation'), hint: t(state, 'pronunciationHelp'), help: true, maxLength: LIMITS.pronunciation, autocomplete: 'off' },
    { id: 'pronounChoice', kind: 'choice', required: true, label: t(state, 'wzLChoice'), question: t(state, 'choice'), help: true, options: CHOICES.map(([id, key]) => option(id, t(state, key))) },
  ]
  if (answers.pronounChoice === 'listed') steps.push({ id: 'pronounSets', kind: 'multi', required: true, label: t(state, 'wzLSets'), question: t(state, 'wzQSets'), hint: t(state, 'sets'), help: true, options: PERSON_VOCABULARIES['pronoun-set'].values.map((item) => option(item.id, item.label)) })
  if (answers.pronounChoice === 'free-text') steps.push({ id: 'pronounText', kind: 'text', required: true, label: t(state, 'wzLOwn'), question: t(state, 'wzQOwn'), hint: t(state, 'ownHelp'), help: true, maxLength: LIMITS.pronounText, autocomplete: 'off' })
  for (const [, id] of VISIBILITY_KEYS) steps.push({ id, kind: 'choice', required: true, label: t(state, `wzL${id[0].toUpperCase()}${id.slice(1)}`), question: t(state, `wzQ${id[0].toUpperCase()}${id.slice(1)}`), hint: t(state, 'visibilityHelp'), help: true, options: levels })
  steps.push({ id: 'proxy', kind: 'choice', required: true, label: t(state, 'wzLProxy'), question: t(state, 'wzQProxy'), hint: t(state, 'proxyHelp'), help: true, options: [option('yes', t(state, 'wzProxyYes')), option('no', t(state, 'wzProxyNo'))] })
  return steps
}
export const helpKeyOf = (stepId) => ({ chosen: 'Chosen', pronunciation: 'Pronunciation', pronounChoice: 'Choice', pronounSets: 'Sets', pronounText: 'Own', proxy: 'Proxy' })[stepId] ?? 'Visibility'

const filled = (state, answers) => { const wizard = createWizard(profileSteps(state, answers), { namespace: PROFILE_NAMESPACE }); for (const [id, value] of Object.entries(answers)) wizard.answer(id, value); return wizard }
/** The wizard for the state kept so far, placed on its step. Answers that no longer fit a step are dropped. */
export const buildProfileWizard = (state, record, stored) => {
  const kept = stored ?? {}
  const wizard = filled(state, kept.answers ?? answersFromProfile(record?.profile))
  if (kept.step === REVIEW) wizard.goTo(wizard.total - 1)
  else if (kept.step) wizard.goTo(kept.step)
  return wizard
}
const snapshot = (wizard, record, extra = {}) => ({ open: true, step: wizard.isReview() ? REVIEW : wizard.current().id, answers: wizard.answers, error: null, help: false, version: record.version, personId: record.profile?.personId ?? null, ...extra })

/** A kept wizard belongs to this exact saved record; a newer version or another person starts afresh, so no draft outlives its record. */
export const keptWizard = (record, stored) => (stored && record && stored.version === record.version && stored.personId === (record.profile?.personId ?? null) && stored.answers ? stored : null)

/**
 * The next wizard state for an event from a button: { type: 'start' | 'pick' | 'next' | 'back' | 'skip' | 'edit' | 'help' | 'help-close' | 'later', value?, id?, text? }.
 * `text` is `{ id, value }`, what was typed in the current text step, folded in first. Next cannot pass a required question;
 * Skip works only on an optional one; the proxy question has no default and cannot be passed or skipped.
 */
export const nextProfileWizard = (state, record, stored, event) => {
  const kept = keptWizard(record, stored)
  let wizard = buildProfileWizard(state, record, kept)
  const step = wizard.current()
  if (event.text && step?.kind === 'text' && step.id === event.text.id) wizard.answer(step.id, event.text.value)
  let error = null, help = kept?.help === true, open = true
  if (event.type === 'pick' && step) {
    if (step.kind === 'multi') wizard.toggle(step.id, event.value); else wizard.answer(step.id, event.value)
    const answers = wizard.answers
    wizard = filled(state, answers)
    wizard.goTo(step.id)
  } else if (event.type === 'next') { const result = wizard.next(); error = result.ok ? null : result.error; if (result.ok) help = false }
  else if (event.type === 'back') { wizard.back(); help = false }
  else if (event.type === 'skip') { const result = wizard.skip(); error = result.ok ? null : result.error; help = false }
  else if (event.type === 'edit') { wizard.goTo(event.id); help = false }
  else if (event.type === 'help') help = true
  else if (event.type === 'help-close') help = false
  else if (event.type === 'later') { open = false; help = false }
  return snapshot(wizard, record, { error, help, open })
}

/** Submit from Review: the values to turn into a save, or the wizard state with the error to show. */
export const submitProfileWizard = (state, record, stored) => {
  const wizard = buildProfileWizard(state, record, keptWizard(record, stored))
  wizard.goTo(wizard.total - 1)
  const result = wizard.submit()
  return result.ok ? { ok: true, values: valuesFromAnswers(result.answers), answers: result.answers } : { ok: false, wizard: snapshot(wizard, record, { error: result.error }) }
}
