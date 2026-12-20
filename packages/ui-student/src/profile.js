import { renderServerSchedule } from './schedule-view.js'
import { renderScheduleConnected } from './schedule-composed.js'
import { renderConnectedOffer, renderHousingRequest } from './connected-offer.js'
import { ACTION_PATHS, connectedBindings } from './connected-actions.js'
import { PHOTO_PATH, photoBindings } from './id-photo-actions.js'
import { WIZARD_MESSAGES, html, wizardActionType, wizardView } from '@highered/shared-ui'
import { apiRequests, requestResources } from '@highered/ui-requests'
import { DEFAULT_VISIBILITY, LIMITS, NAME_USE_RULES, PERSON_VOCABULARIES, VISIBILITY_LEVELS, mayView, validatePersonProfile } from '../../../src/contracts/person-profile.js'
import { resolveDisplayName } from '../../../src/contracts/person-display-name.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { isOpen } from './disclose.js'
import { profileMessage as t } from './profile-copy.js'
import { PROFILE_NAMESPACE, PROFILE_WIZARD_ACTIONS, PROFILE_WIZARD_ID, buildProfileWizard, helpKeyOf, keptWizard, nextProfileWizard, submitProfileWizard, valuesFromAnswers } from './profile-wizard.js'

export const profileResource = Object.freeze({ id: 'my-profile', label: 'My profile', path: '/v1/platform/profile' })
export const profileAccessResource = Object.freeze({ id: 'profile-access', label: 'Who accessed my record', path: '/v1/platform/access-log' })
const heldValue = field => field?.state === 'provided' ? field.value : ''
const profileRecord = state => state.remote ? state.resources?.[profileResource.id]?.data : state.localProfile
const editable = state => state.role === 'student' && (!state.remote || (state.actor && state.identity?.status === 'loaded' && !state.busy && state.connection?.online && !state.connection.needsRefresh && !state.connection.uncertain && !state.resources?.[profileResource.id]?.stale))
const pronounText = (field, state) => {
  if (!field || field.state !== 'provided') return t(state, field?.state === 'declined' ? 'declined' : 'hidden')
  if (field.value.kind === 'name-only') return t(state, 'nameOnly')
  if (field.value.kind === 'free-text') return field.value.text
  return field.value.sets.map(id => PERSON_VOCABULARIES['pronoun-set'].values.find(item => item.id === id)?.label || id).join(', ')
}
/** The pronouns this person has chosen, as text, or '' when none are shared. Read-only; editing stays on the profile screen. */
export const pronounSummary = state => {
  const field = profileRecord(state)?.profile?.pronouns
  return field?.state === 'provided' ? pronounText(field, state) : ''
}
const shownPronouns = (field, state) => (field?.state === 'provided' ? pronounText(field, state) : '')
export const audiencePreview = profile => Object.keys(NAME_USE_RULES).map(context => resolveDisplayName({ profile, context }))
// A detail that is not shown is a dash for the eye and its words for a screen reader, so the words are not repeated down the table.

const cell = (text, state, attributes) => html`<span ${attributes}>${text ? text : html`<span aria-hidden="true" class="muted">—</span><span class="sr-only">${t(state, 'hidden')}</span>`}</span>`
const previewTable = (profile, state, draft = false) => html`<p>${t(state, 'previewHelp')}</p><p>${t(state, 'previewLegend')}</p><p>${t(state, 'previewScroll')}</p><div tabindex="0" role="region" aria-label="${t(state, 'previewTitle')}" style="overflow-x:auto;position:relative"><table aria-label="${t(state, 'previewTitle')}" style="min-inline-size:42rem"><thead><tr><th scope="col">${t(state, 'surface')}</th><th scope="col">${t(state, 'name')}</th><th scope="col">${t(state, 'pronounsShown')}</th><th scope="col">${t(state, 'pronunciationShown')}</th></tr></thead><tbody>${audiencePreview(profile).map(row => html`<tr><th scope="row">${t(state, row.context)}</th><td>${cell(row.displayName, state, draft ? html`data-preview-name="${row.context}"` : '')}</td><td>${cell(shownPronouns(row.pronouns, state), state, draft ? html`data-preview-pronouns="${row.context}"` : '')}</td><td>${cell(heldValue(row.pronunciation)?.text, state, draft ? html`data-preview-pronunciation="${row.context}"` : '')}</td></tr>`)}</tbody></table></div>`

const localeOf = state => (String(state.preferences?.language ?? state.preferences?.locale ?? state.locale ?? 'en').toLowerCase().startsWith('es') ? 'es-US' : 'en-US')
const storedWizard = state => (state.remote ? state.viewState?.profileWizard : state.profileWizard) ?? null
const answerText = (step, value, state) => {
  if (value === undefined || value === '') return step.id === 'proxy' ? t(state, 'wzProxyNo') : t(state, 'wzNone')
  if (step.kind === 'text') return String(value)
  const label = item => step.options.find(option => String(option.value) === item)?.label ?? item
  return step.kind === 'multi' ? String(value).split(',').filter(Boolean).map(label).join(', ') : label(String(value))
}
// The saved choices, in the wizard's own questions and words, so the screen before and after the wizard says what is on file.
const savedSummary = (record, state, stored) => {
  const wizard = buildProfileWizard(state, record, null), answers = wizard.answers
  return html`<section class="ds-wizard" data-profile-summary aria-labelledby="profile-summary-title"><h2 class="ds-wizard__title" id="profile-summary-title">${t(state, 'wzSummary')}</h2>
    <dl class="ds-wizard__review">${wizard.steps.map(step => html`<div class="ds-wizard__row"><dt>${step.label}</dt><dd>${answerText(step, answers[step.id], state)}</dd></div>`)}</dl>
    ${stored ? html`<p class="ds-wizard__note" data-profile-draft-kept>${t(state, 'wzKept')}</p>` : ''}
    <div class="ds-wizard__actions"><button type="button" class="ds-button ds-button--primary" data-action="profile-wizard-start">${t(state, stored ? 'wzContinue' : 'wzStart')}</button></div></section>`
}
const draftFromAnswers = (state, record, answers) => {
  const changes = changesFromValues(valuesFromAnswers(answers), record.profile), profile = applyProfileChanges(record.profile, changes)
  if (!validatePersonProfile(profile).ok) return null
  return { actor: state.remote ? state.actor.id : 'local-prototype', version: record.version, changes, profile, wider: requiresSharingReview(record.profile, profile) }
}
const wizardPage = (record, state, stored) => {
  const locale = localeOf(state), wizard = buildProfileWizard(state, record, stored), step = wizard.current()
  const draft = wizard.isReview() ? draftFromAnswers(state, record, wizard.answers) : null
  const reviewNote = wizard.isReview() ? (draft ? html`<h3 class="ds-wizard__subtitle">${t(state, 'wzShared')}</h3><p id="profile-sharing-warning" role="status">${t(state, draft.wider ? 'wider' : 'unchanged')}</p>${previewTable(draft.profile, state, true)}` : html`<p id="profile-error" role="alert">${t(state, 'invalid')}</p>`) : ''
  const help = stored.help && step ? html`<p>${t(state, `wzHelp${helpKeyOf(step.id)}`)}</p>` : ''
  const messages = { ...WIZARD_MESSAGES[locale], submit: t(state, draft?.wider ? 'confirmWider' : 'save') }
  return wizardView({ wizard, locale, messages, heading: t(state, 'title'), error: stored.error, help, id: PROFILE_WIZARD_ID, headingLevel: 2, reviewNote })
}

/** Where the saved details may appear: one button opens the preview table, so the screen stays short until it is wanted. */
const savedPreview = (profile, state) => {
  const open = isOpen(state, 'preview')
  return html`<div data-profile-saved-preview data-open="${String(open)}"><p><button type="button" class="ds-button ds-button--quiet" data-action="disclose" data-card="preview" aria-expanded="${String(open)}">${t(state, open ? 'previewHide' : 'previewShow')}</button></p>${open ? previewTable(profile, state) : ''}</div>`
}

export const renderProfile = (record, state) => {
  if (!record?.profile || !Number.isSafeInteger(record.version) || !validatePersonProfile(record.profile).ok) return html`<p role="status">${t(state, 'unavailable')}</p>`
  const { profile } = record
  const disabled = !editable(state)
  const notice = state.remote ? state.viewState?.profileNotice : null
  const stored = keptWizard(record, storedWizard(state))
  return html`<div class="stack" data-profile-wizard data-version="${record.version}" style="overflow-wrap:anywhere;--space-5:var(--space-2)">${notice ? html`<p role="${notice === 'saved' ? 'status' : 'alert'}" data-profile-notice="${notice}"><strong>${t(state, notice === 'stale' ? 'noticeStale' : notice === 'saved' ? 'noticeSaved' : 'noticeFailed')}</strong></p>` : ''}${!state.remote ? html`<p class="notice">${t(state, 'demo')}</p>` : ''}
    <p>${t(state, 'legal')}: <strong>${profile.names.legal.full}</strong></p>
    ${disabled ? html`<p role="status">${t(state, 'readOnly')}</p>` : ''}
    ${disabled ? '' : stored?.open ? html`<div data-profile-wizard-open>${wizardPage(record, state, stored)}</div>` : savedSummary(record, state, stored)}
    ${savedPreview(profile, state)}</div>`
}

export const renderProfileAccess = (data, state) => {
  const format = new Intl.DateTimeFormat(state.preferences?.locale || state.locale || 'en', { dateStyle: 'medium', timeStyle: 'short' })
  return html`<p>${t(state, 'accessHelp')}</p>${data.accesses?.length ? html`<ul>${data.accesses.map(entry => html`<li><dl><dt>${t(state, 'who')}</dt><dd>${entry.byActorId}</dd><dt>${t(state, 'service')}</dt><dd>${GW_MCP_WORK_UNIT_REGISTRY.find(unit => unit.id === entry.workUnitId)?.label || entry.workUnitId}</dd><dt>${t(state, 'when')}</dt><dd>${Number.isFinite(Date.parse(entry.at)) ? format.format(new Date(entry.at)) : t(state, 'unknown')}</dd><dt>${t(state, 'why')}</dt><dd>${entry.reason || t(state, 'notAsked')}</dd></dl></li>`)}</ul>` : html`<p>${t(state, 'emptyAccess')}</p>`}`
}

// Only the wizard's view state holds an unsubmitted draft, in memory, for this session and this saved version. No profile values enter
// host preferences, browser storage, URLs or the AI request.
/** The save's `changes` from the values the wizard's answers give (profile-wizard.js valuesFromAnswers); the same shape the old form built. */
export const changesFromValues = (values, profile) => {
  const text = name => String(values[name] ?? '').trim()
  const stateValue = value => value ? { state: 'provided', value } : { state: 'not-asked' }
  const kind = text('pronounChoice')
  const pronouns = ['declined', 'unknown', 'not-asked'].includes(kind) ? { state: kind } : { state: 'provided', value: kind === 'listed' ? { kind, sets: [...values.sets] } : kind === 'free-text' ? { kind, text: text('pronounText') } : { kind } }
  const pronunciation = text('pronunciation')
  return { names: { chosen: stateValue(text('chosen')), pronunciation: pronunciation ? { state: 'provided', value: { text: pronunciation, ...(heldValue(profile.names.pronunciation)?.audioRef ? { audioRef: profile.names.pronunciation.value.audioRef } : {}) } } : { state: 'not-asked' } }, pronouns, visibility: { chosenName: text('chosenName'), pronouns: text('pronouns'), pronunciation: text('pronunciationVisibility'), shareWithProxy: values.proxy === true } }
}
export const applyProfileChanges = (profile, changes) => ({ ...profile, names: { ...profile.names, ...changes.names }, pronouns: changes.pronouns, visibility: changes.visibility })
export const widensVisibility = (before, after) => ['chosenName', 'pronouns', 'pronunciation'].some(key => VISIBILITY_LEVELS.indexOf(after?.[key] || DEFAULT_VISIBILITY) > VISIBILITY_LEVELS.indexOf(before?.[key] || DEFAULT_VISIBILITY)) || (after?.shareWithProxy === true && before?.shareWithProxy !== true)
export const requiresSharingReview = (before, after) => widensVisibility(before.visibility, after.visibility) || [
  ['chosenName', profile => profile.names.chosen], ['pronouns', profile => profile.pronouns], ['pronunciation', profile => profile.names.pronunciation],
].some(([field, value]) => value(after)?.state === 'provided' && JSON.stringify(value(before)) !== JSON.stringify(value(after)) && ['staff-with-need', 'instructor-of-my-courses', 'campus', 'proxy'].some(viewer => mayView({ viewer, visibility: after.visibility?.[field], shareWithProxy: after.visibility?.shareWithProxy })))
// A save the server refuses as stale is never retried or forced: the newer record is read, shown, and the student decides again.
const saveRemote = async (store, draft) => {
  const response = await store.change(profileResource.path, { changes: draft.changes, expectedVersion: draft.version }, 'PUT')
  if (response?.status === 200) store.setViewState({ profileNotice: 'saved', profileWizard: null })
  else if (response?.status === 409) { await store.load(); store.setViewState({ profileNotice: 'stale', profileWizard: null }) }
  else if (response?.status >= 400) store.setViewState({ profileNotice: 'failed' })
  return response
}
const setWizard = (store, value) => (store.getState().remote ? store.setViewState({ profileWizard: value }) : store.setProfileWizard(value))
const FOCUS_AFTER = ['start', 'next', 'back', 'skip', 'edit']
/** A wizard button on the profile screen: it changes only the wizard's own view state; nothing is saved until Submit on Review. */
const profileWizardClick = (store, el, ui) => {
  const state = store.getState(), record = profileRecord(state), root = el.closest('[data-profile-wizard]')
  if (!root || !record?.profile || !editable(state) || String(record.version) !== root.dataset.version) return { ok: false }
  const type = el.dataset.action === 'profile-wizard-start' ? 'start' : wizardActionType(el.dataset.action, PROFILE_NAMESPACE)
  const stored = keptWizard(record, storedWizard(state)), input = root.querySelector('[data-wizard-input]')
  const text = input ? { id: input.dataset.wizardInput, value: input.value } : undefined
  if (type === 'submit') {
    const submitted = submitProfileWizard(state, record, stored)
    if (!submitted.ok) { setWizard(store, submitted.wizard); return { ok: false, code: 'PROFILE_INVALID' } }
    const draft = draftFromAnswers(state, record, submitted.answers)
    if (!draft) return { ok: false, code: 'PROFILE_INVALID' }
    ui?.focusMain?.()
    if (state.remote) return saveRemote(store, draft)
    const saved = store.saveLocalProfile(draft.changes)
    if (saved.ok) store.setProfileWizard(null)
    return saved
  }
  if (FOCUS_AFTER.includes(type)) ui?.focusAfter?.(`#${PROFILE_WIZARD_ID}-title`)
  return setWizard(store, nextProfileWizard(state, record, stored, { type, value: el.dataset.value, id: el.dataset.id, text }))
}
export const profileBindings = { click: Object.fromEntries(PROFILE_WIZARD_ACTIONS.map((action) => [action, profileWizardClick])) }
// The registration schedule read: the student's week as designed views (schedule-view.js), not the record fallback.
const SCHEDULE_UNIT = 'highered.registration.schedule'
const OFFER_UNIT = 'highered.enrollment.offer'
const HOUSING_UNIT = 'highered.housing.housing-request'
const ACTION_POSTS = new Set(Object.values(ACTION_PATHS))
export const studentProfileDomain = Object.freeze({
  ...apiRequests,
  viewState: true,
  allows: (path, method) => (path === profileResource.path && method === 'PUT') || (path === PHOTO_PATH && (method === 'PUT' || method === 'DELETE')) || (path === requestResources.requestTypes.path && method === 'GET') || (method === 'POST' && ACTION_POSTS.has(path)) || apiRequests.allows(path, method),
  render: (id, data, state) => id === profileResource.id ? renderProfile(data, state) : id === profileAccessResource.id ? renderProfileAccess(data, state) : id === SCHEDULE_UNIT ? renderScheduleConnected(state, data?.data ?? data, renderServerSchedule(data?.data ?? data, state)) : id === OFFER_UNIT ? renderConnectedOffer(data?.data ?? data, state) : id === HOUSING_UNIT ? renderHousingRequest(data?.data ?? data, state) : apiRequests.render(id, data, state),
  bindings: { click: { ...apiRequests.bindings.click, ...profileBindings.click, ...connectedBindings.click, ...photoBindings.click }, submit: { ...apiRequests.bindings.submit, ...connectedBindings.submit }, change: { ...photoBindings.change } },
})
