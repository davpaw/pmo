import { WIZARD_MESSAGES, createWizard, html, wizardAction, wizardActionType, wizardActions, wizardView } from '@highered/shared-ui'
import { CAMPAIGN_CHANNELS, CHANNELS, POOLS } from '@highered/recruiting'
import { MEDIA, ORG_LABEL, SECTIONS } from './campaign-fixtures.js'
import { LIST_FILTERS, lookupCatalog } from './catalog.js'
import { audienceOf } from './data.js'
import { campaignLocale, campaignText as T, codeText } from './campaign-copy.js'

/**
 * The three recruiting forms as wizards (step 8.2.29): the package compose form, the target settings form and the campaign create
 * form. `stepsFor` gives each form's questions, `seedFor` the answers it starts with, and `inputOf` turns the answers into exactly
 * what the old form handed to the same store action (the old FormData reading, kept here as pure functions the tests compare
 * against the old form's own field reader). The wizard adds no authority: Submit calls the old action, which still checks permission,
 * policy, consent and approval, and a campaign that needs approval still goes to the approver's queue. Words are in wizard-copy.js.
 *
 * Keys: `package`, `campaign:<kindId>`, `target:<kindId>`.
 */
export const wizardKey = Object.freeze({ package: 'package', campaign: (kindId) => `campaign:${kindId}`, target: (kindId) => `target:${kindId}` })
export const parseKey = (key) => {
  const [form, ...rest] = String(key ?? '').split(':')
  return ['package', 'campaign', 'target'].includes(form) ? { form, kindId: rest.join(':') } : null
}


/**
 * The wizard engine is the shared one (shared-ui wizard.js, 8.2.24 with the text and multi kinds of 8.2.27); this file keeps only what is
 * the recruiting forms' own: their questions, and a plain-data snapshot `{ step, answers, error, help }` in the host state that is turned into a
 * shared wizard for each event and each render. A step is `{ id, kind: 'text' | 'textarea' | 'choice' | 'multi', required, label, question,
 * note?, emptyNote?, emptyShown?, hint?, help?, maxlength?, rows?, options? }`. Typed text is kept as typed and cut at its limit, a multi answer is
 * a list in option order, and the shared wizard's buttons are namespaced `recruiting-wz-*` so they cannot clash with another module's wizard.
 */
export const REVIEW = 'review'
export const WIZARD_NAMESPACE = 'recruiting'
export const WIZARD_ACTIONS = Object.freeze(wizardActions(WIZARD_NAMESPACE).filter((action) => !action.endsWith('-submit')))
export const WIZARD_SUBMIT = wizardAction(WIZARD_NAMESPACE, 'submit')
export const WIZARD_PREVIEW = wizardAction(WIZARD_NAMESPACE, 'preview')
/** Chosen values are joined with a character no option holds (a major's name has commas), and read back as lists. */
const SEPARATOR = '\u001f'
const isTyped = (step) => step.kind === 'text' || step.kind === 'textarea'
const sharedStep = (step) => ({
  id: step.id, kind: isTyped(step) ? 'text' : step.kind, required: step.required, label: step.label, question: step.question,
  ...(step.note ? { note: step.note } : {}), ...(step.hint ? { hint: step.hint } : {}), ...(step.help ? { help: step.help } : {}),
  ...(step.emptyShown !== undefined ? { emptyShown: step.emptyShown } : {}),
  ...(isTyped(step)
    ? { verbatim: true, form: true, ...(step.kind === 'textarea' ? { multiline: true, rows: step.rows ?? 5 } : {}), ...(step.maxlength ? { maxLength: Number(step.maxlength) } : {}) }
    : { options: step.options ?? [], emptyNote: step.emptyNote ?? '', scroll: (step.options?.length ?? 0) > 12, ...(step.kind === 'multi' ? { separator: SEPARATOR, conjunction: true } : {}) }),
})
const asList = (value) => [].concat(value ?? []).map(String)

/** The shared wizard for these steps with the snapshot's answers and place restored. */
const wizardOf = (steps, snapshot) => {
  const wizard = createWizard(steps.map(sharedStep), { namespace: WIZARD_NAMESPACE })
  for (const step of steps) {
    const value = snapshot.answers?.[step.id]
    if (value !== undefined) wizard.answer(step.id, step.kind === 'multi' ? asList(value) : value)
  }
  const found = steps.findIndex((step) => step.id === snapshot.step)
  wizard.goTo(snapshot.step === REVIEW ? steps.length : found < 0 ? 0 : found)
  return wizard
}
/** The answers as the snapshot keeps them: lists for multi steps, and any answer of a step that is not shown now (a channel left out) is kept. */
const answersOf = (steps, wizard, before = {}) => {
  const out = {}
  const shown = new Set(steps.map((step) => step.id))
  for (const [id, value] of Object.entries(before)) if (!shown.has(id)) out[id] = value
  const now = wizard.answers
  for (const step of steps) {
    if (step.kind === 'multi') { const chosen = wizard.values(step.id); if (chosen.length) out[step.id] = chosen } else if (now[step.id] !== undefined) out[step.id] = now[step.id]
  }
  return out
}
const snapshotFrom = (steps, wizard, before, error = null, help = false) => ({ step: wizard.isReview() ? REVIEW : wizard.current().id, answers: answersOf(steps, wizard, before), error, help })
/** Typed text is read from the page only when a button is pressed, so typing never re-renders and never loses the caret. */
const applyField = (steps, wizard, field) => {
  const step = field && steps.find((candidate) => candidate.id === field.id)
  if (step && isTyped(step)) wizard.answer(step.id, field.value)
}

/** The starting state: the first step, with the answers the caller seeds. */
export const startWizard = (steps, answers = {}) => ({ step: steps[0].id, answers, error: null, help: false })

/**
 * The next state for a button event `{ type: 'pick' | 'next' | 'back' | 'skip' | 'edit' | 'help' | 'help-close', value?, id?, field? }`.
 * `field` is the typed text on the page. Next cannot pass a required question; Skip works only on an optional one.
 */
export const stepWizard = (steps, snapshot, event) => {
  const wizard = wizardOf(steps, snapshot)
  applyField(steps, wizard, event.field)
  const step = wizard.current()
  let error = null
  let help = snapshot.help === true
  if (event.type === 'pick' && step && (step.kind === 'choice' || step.kind === 'multi')) {
    const value = String(event.value)
    if (step.kind === 'multi') wizard.toggle(step.id, value)
    else wizard.answer(step.id, wizard.answers[step.id] === value || !step.options.some((option) => String(option.value) === value) ? '' : value)
  } else if (event.type === 'next') {
    if (step) { const moved = wizard.next(); if (moved.ok) help = false; else error = moved.error }
  } else if (event.type === 'back') { wizard.back(); help = false }
  else if (event.type === 'skip') {
    const skipped = wizard.skip()
    if (skipped.ok) help = false; else error = skipped.error
  } else if (event.type === 'edit') { wizard.goTo(event.id); help = false }
  else if (event.type === 'help') help = true
  else if (event.type === 'help-close') help = false
  return snapshotFrom(steps, wizard, snapshot.answers, error, help)
}

/** Submit works only from Review with nothing required missing; otherwise it stays on Review with the error. */
export const submitWizard = (steps, snapshot, field) => {
  const wizard = wizardOf(steps, snapshot)
  applyField(steps, wizard, field)
  wizard.goTo(steps.length)
  const result = wizard.submit()
  const answers = answersOf(steps, wizard, snapshot.answers)
  if (!result.ok) return { ok: false, snapshot: { step: REVIEW, answers, error: 'missing', help: false } }
  const kept = {}
  for (const step of steps) if (answers[step.id] !== undefined) kept[step.id] = answers[step.id]
  return { ok: true, answers: kept, snapshot: { step: REVIEW, answers, error: null, help: false } }
}

/** The page's button event: the action, the option or step it names, and the typed text on the page. */
export const wizardEventOf = (el) => {
  const root = el.closest?.('[data-form-wizard]')
  const input = root?.querySelector?.('[data-wizard-input]')
  return {
    key: root?.dataset?.formWizard ?? '',
    event: { type: wizardActionType(el.dataset.action, WIZARD_NAMESPACE), value: el.dataset.value, id: el.dataset.id, ...(input ? { field: { id: input.dataset.wizardInput, value: input.value } } : {}) },
  }
}
/** Focus returns to the question after a step changes, so a screen reader hears it. */
export const focusAfterStep = (ui, id, event) => { if (['next', 'back', 'skip', 'edit'].includes(event.type)) ui?.focusAfter?.(`#${id}-title`) }
export const wizardIdOf = (key) => `wz-${String(key).replace(/[^a-z0-9]+/gi, '-')}`

const asArray = (value) => (Array.isArray(value) ? value : value ? [value] : [])
const localeOf = (state) => (String(campaignLocale(state)).toLowerCase().startsWith('es') ? 'es-US' : 'en-US')
const kindOf = (state, id) => (state.targetKinds ?? []).find((kind) => kind.id === id) ?? null
const ownerOf = (state, id) => (Object.hasOwn(ORG_LABEL, id) ? codeText(state, 'org', id) : id)
const option = (value, label) => ({ value, label })
const helpOf = (state, id) => (id ? html`<p>${T(state, id)}</p><p>${T(state, 'wz.helpTail')}</p>` : '')

const packageSteps = (state, answers) => {
  const cohorts = state.publishedCohorts ?? []
  const steps = [
    { id: 'cohort', kind: 'choice', required: true, label: T(state, 'pkg.cohort'), question: T(state, 'wz.package.q.cohort'), help: 'wz.package.help.cohort', emptyNote: T(state, 'pkg.noCohort'), options: cohorts.map((cohort) => option(cohort.id, T(state, 'pkg.cohortOption', { name: cohort.name, id: cohort.id, version: cohort.version, count: cohort.count }))) },
    { id: 'channels', kind: 'multi', required: false, label: T(state, 'pkg.channels'), question: T(state, 'wz.package.q.channels'), help: 'wz.package.help.channels', hint: T(state, 'wz.pickMany'), emptyShown: T(state, 'wz.none'), options: CAMPAIGN_CHANNELS.map((channel) => option(channel, codeText(state, 'channel', channel))) },
    { id: 'sections', kind: 'multi', required: false, label: T(state, 'pkg.sections'), question: T(state, 'wz.package.q.sections'), help: 'wz.package.help.sections', hint: T(state, 'pkg.optOut'), emptyShown: T(state, 'wz.none'), options: Object.values(SECTIONS).map((section) => option(section.id, T(state, 'wz.package.sectionOption', { title: codeText(state, 'section', section.id), owner: ownerOf(state, section.ownerOrg), notApproved: section.status === 'approved' ? '' : T(state, 'pkg.notApproved') }))) },
  ]
  // Media is asked once for each channel chosen, as the old form's per-channel groups were read.
  for (const channel of CAMPAIGN_CHANNELS.filter((item) => asArray(answers.channels).includes(item))) {
    steps.push({ id: `media-${channel}`, kind: 'multi', required: false, label: T(state, 'pkg.mediaLegend', { channel: codeText(state, 'channel', channel) }), question: T(state, 'wz.package.q.media', { channel: codeText(state, 'channel', channel) }), help: 'wz.package.help.media', hint: T(state, 'wz.pickMany'), emptyShown: T(state, 'wz.none'), options: Object.values(MEDIA).map((asset) => option(asset.id, T(state, 'wz.package.mediaOption', { title: codeText(state, 'media', asset.id), kind: codeText(state, 'kind', asset.kind), owner: ownerOf(state, asset.ownerOrg) }))) })
  }
  return steps
}

const filterStep = (state, kind, key, draft) => {
  const catalog = lookupCatalog()
  const values = [...new Set([...(catalog[key] ?? []), ...asArray(draft.filter[key])])]
  const list = LIST_FILTERS.includes(key)
  return { id: `filter-${key}`, kind: list ? 'multi' : 'choice', required: false, label: T(state, `filter.${key}`), question: T(state, 'wz.target.q.filter', { filter: T(state, `filter.${key}`) }), help: 'wz.target.help.filter', hint: T(state, list ? 'wz.pickMany' : 'wz.pickOne'), emptyShown: T(state, 'settings.any'), emptyNote: T(state, 'settings.any'), options: values.map((value) => option(value, value)) }
}

const targetDraft = (state, kind) => (state.targetPreview?.kindId === kind.id ? { ...kind, ...state.targetPreview.patch } : kind)

const targetSteps = (state, kind) => {
  const draft = targetDraft(state, kind)
  return [
    { id: 'label', kind: 'text', required: true, maxlength: 60, label: T(state, 'settings.label'), question: T(state, 'wz.target.q.label'), help: 'wz.target.help.label' },
    { id: 'summary', kind: 'text', required: false, label: T(state, 'settings.summary'), question: T(state, 'wz.target.q.summary'), help: 'wz.target.help.summary' },
    ...POOLS[kind.pool].filters.map((key) => filterStep(state, kind, key, draft)),
    { id: 'channels', kind: 'multi', required: false, label: T(state, 'settings.channels'), question: T(state, 'wz.target.q.channels'), help: 'wz.target.help.channels', hint: T(state, 'wz.pickMany'), emptyShown: T(state, 'wz.none'), options: kind.limits.channels.map((channel) => option(channel, codeText(state, 'channel', channel))) },
    { id: 'notices', kind: 'textarea', required: false, rows: 3, label: T(state, 'settings.notices'), question: T(state, 'wz.target.q.notices'), help: 'wz.target.help.notices' },
  ]
}

const campaignSteps = (state, kind) => [
  { id: 'name', kind: 'text', required: true, maxlength: 80, label: T(state, 'wz.campaign.label.name'), question: T(state, 'wz.campaign.q.name'), help: 'wz.campaign.help.name' },
  { id: 'channel', kind: 'choice', required: true, label: T(state, 'wz.campaign.label.channel'), question: T(state, 'wz.campaign.q.channel'), help: 'wz.campaign.help.channel', options: kind.channels.map((channel) => option(channel, codeText(state, 'channel', channel))) },
  { id: 'subject', kind: 'text', required: true, maxlength: 200, label: T(state, 'wz.campaign.label.subject'), question: T(state, 'wz.campaign.q.subject'), help: 'wz.campaign.help.subject' },
  { id: 'body', kind: 'textarea', required: true, maxlength: 2100, rows: 5, label: T(state, 'wz.campaign.label.body'), question: T(state, 'wz.campaign.q.body'), help: 'wz.campaign.help.body' },
]

/** The questions for a form and the answers so far. Null when the form's target kind no longer exists. */
export const stepsFor = (state, key, answers = {}) => {
  const parsed = parseKey(key)
  if (!parsed) return null
  if (parsed.form === 'package') return packageSteps(state, answers)
  const kind = kindOf(state, parsed.kindId)
  if (!kind) return null
  return parsed.form === 'target' ? targetSteps(state, kind) : campaignSteps(state, kind)
}

/** What the old form showed when it first opened: a campaign's channel from its draft or the kind's first, a target's saved settings. */
export const seedFor = (state, key) => {
  const parsed = parseKey(key), kind = parsed?.kindId ? kindOf(state, parsed.kindId) : null
  if (parsed?.form === 'campaign' && kind) {
    const draft = state.campaignDraft?.kindId === kind.id && kind.channels.includes(state.campaignDraft.channel) ? state.campaignDraft : null
    return { channel: draft?.channel ?? kind.channels[0] }
  }
  if (parsed?.form === 'target' && kind) {
    const draft = targetDraft(state, kind), answers = {}
    if (draft.label) answers.label = String(draft.label)
    if (draft.summary) answers.summary = String(draft.summary)
    for (const key of POOLS[kind.pool].filters) {
      const chosen = asArray(draft.filter[key]).map(String)
      if (chosen.length) answers[`filter-${key}`] = LIST_FILTERS.includes(key) ? chosen : chosen[0]
    }
    if (draft.channels?.length) answers.channels = draft.channels.filter((channel) => kind.limits.channels.includes(channel))
    if (draft.notices?.length) answers.notices = draft.notices.join('\n')
    return answers
  }
  return {}
}

const snapshotOf = (state, key) => state.wizards?.[key] ?? null
/** The wizard for a key as kept so far, or its start. The steps are rebuilt from the answers, so they follow what was chosen. */
const current = (state, key) => {
  const kept = snapshotOf(state, key)
  const answers = kept?.answers ?? seedFor(state, key)
  const steps = stepsFor(state, key, answers)
  if (!steps) return null
  return { steps, snapshot: kept ? { ...kept, answers } : startWizard(steps, answers) }
}

/** The next kept state for a button event, or null for an unknown form. `later` discards the answers. */
export const nextFormWizard = (state, key, event) => {
  const found = current(state, key)
  if (!found) return null
  if (event.type === 'later') return { discard: true }
  const next = stepWizard(found.steps, found.snapshot, event)
  // A step that the new answers remove (a channel left out) is no longer a place to stand.
  return { snapshot: next }
}

/** Submit: the answers as the old form's action takes them, or the state to show (Review with what is missing). */
export const submitFormWizard = (state, key, field) => {
  const found = current(state, key)
  if (!found) return null
  const result = submitWizard(found.steps, found.snapshot, field)
  return result.ok ? { ok: true, answers: result.answers, snapshot: result.snapshot } : { ok: false, snapshot: result.snapshot }
}

/** The input the old package form gave `composePackage`. */
export const packageInput = (answers) => {
  const channels = asArray(answers.channels)
  return { cohortId: answers.cohort ?? '', channels, sectionIds: asArray(answers.sections), mediaByChannel: Object.fromEntries(channels.map((channel) => [channel, asArray(answers[`media-${channel}`])])) }
}

/** The input the old campaign form gave `createCampaign`: its fields as FormData read them. */
export const campaignInput = (answers) => ({ name: answers.name ?? '', channel: answers.channel ?? '', subject: answers.subject ?? '', body: answers.body ?? '' })

/** The fields the old target form gave `patchFromFields` (its FormData, with the list filters read with getAll). */
export const targetFields = (kind, answers) => {
  const fields = { label: answers.label ?? '', summary: answers.summary ?? '', notices: answers.notices ?? '' }
  for (const key of POOLS[kind.pool].filters) fields[key] = LIST_FILTERS.includes(key) ? asArray(answers[`filter-${key}`]) : (answers[`filter-${key}`] ?? '')
  for (const channel of CHANNELS) if (asArray(answers.channels).includes(channel)) fields[`channel-${channel}`] = 'on'
  return fields
}

/** The shared wizard view over a snapshot, with the recruiting forms' layout (hint under the field, note above the answers). */
export const formWizardView = ({ steps, snapshot, formKey, locale = 'en-US', messages = {}, heading = '', help = '', reviewNote = '', previewLabel = '' }) => wizardView({
  wizard: wizardOf(steps, snapshot), locale, messages: { ...(WIZARD_MESSAGES[locale] ?? WIZARD_MESSAGES['en-US']), ...messages }, heading, error: snapshot.error, help, reviewNote, previewLabel,
  headingLevel: 3, plainHeading: true, hintBelow: true, reviewNoteFirst: true, id: wizardIdOf(formKey), formKey,
})

/** The wizard for a form, ready to place on its screen. `extra` carries what only that screen knows (the submit label, the Check button). */
export const renderFormWizard = (state, key, { heading, submit, reviewNote = '', previewLabel = '' }) => {
  const found = current(state, key)
  if (!found) return ''
  const { steps, snapshot } = found
  const step = snapshot.step === REVIEW ? null : steps.find((candidate) => candidate.id === snapshot.step)
  const help = snapshot.help && step ? helpOf(state, step.help) : ''
  const locale = localeOf(state)
  const messages = { later: T(state, 'wz.later'), skip: T(state, 'wz.skip'), ...(submit ? { submit } : {}) }
  return formWizardView({ steps, snapshot, formKey: key, locale, messages, heading, help, reviewNote, previewLabel })
}

/** Review's note: says what Submit does and what it does not do. */
export const noteOf = (state, id) => html`<p class="ds-wizard__note" data-wizard-note>${T(state, id)}</p>`
export const audienceLine = (state, kind, channel) => {
  const audience = audienceOf(kind, channel)
  return { audience, text: T(state, 'wz.campaign.audience', { count: audience.size, channel: codeText(state, 'channel', channel), reason: audience.approval.reason }) }
}
