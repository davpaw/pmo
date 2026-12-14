import { renderServerSchedule } from './schedule-view.js'
import { renderConnectedOffer, renderHousingRequest } from './connected-offer.js'
import { ACTION_PATHS, connectedBindings } from './connected-actions.js'
import { html, raw } from '@highered/shared-ui'
import { apiRequests } from '@highered/ui-requests'
import { DEFAULT_VISIBILITY, LIMITS, NAME_USE_RULES, PERSON_VOCABULARIES, VISIBILITY_LEVELS, mayView, validatePersonProfile } from '../../../src/contracts/person-profile.js'
import { resolveDisplayName } from '../../../src/contracts/person-display-name.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { profileMessage as t } from './profile-copy.js'

export const profileResource = Object.freeze({ id: 'my-profile', label: 'My profile', path: '/v1/platform/profile' })
export const profileAccessResource = Object.freeze({ id: 'profile-access', label: 'Who accessed my record', path: '/v1/platform/access-log' })
const option = (id, label, selected) => html`<option value="${id}" ${selected === id ? raw('selected') : ''}>${label}</option>`
const visibilityLabels = ['only', 'staff', 'instructors', 'everyone']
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
export const fillCell = (span, text, state) => {
  span.replaceChildren()
  if (text) { span.textContent = text; return }
  const dash = Object.assign(span.ownerDocument.createElement('span'), { textContent: '—', className: 'muted' }), words = Object.assign(span.ownerDocument.createElement('span'), { textContent: t(state, 'hidden'), className: 'sr-only' })
  dash.setAttribute('aria-hidden', 'true'); span.append(dash, words)
}
const previewTable = (profile, state, draft = false) => html`<p>${t(state, 'previewHelp')}</p><p>${t(state, 'previewLegend')}</p><p>${t(state, 'previewScroll')}</p><div tabindex="0" role="region" aria-label="${t(state, 'previewTitle')}" style="overflow-x:auto"><table aria-label="${t(state, 'previewTitle')}" style="min-inline-size:42rem"><thead><tr><th scope="col">${t(state, 'surface')}</th><th scope="col">${t(state, 'name')}</th><th scope="col">${t(state, 'pronounsShown')}</th><th scope="col">${t(state, 'pronunciationShown')}</th></tr></thead><tbody>${audiencePreview(profile).map(row => html`<tr><th scope="row">${t(state, row.context)}</th><td>${cell(row.displayName, state, draft ? html`data-preview-name="${row.context}"` : '')}</td><td>${cell(shownPronouns(row.pronouns, state), state, draft ? html`data-preview-pronouns="${row.context}"` : '')}</td><td>${cell(heldValue(row.pronunciation)?.text, state, draft ? html`data-preview-pronunciation="${row.context}"` : '')}</td></tr>`)}</tbody></table></div>`

export const renderProfile = (record, state) => {
  if (!record?.profile || !Number.isSafeInteger(record.version) || !validatePersonProfile(record.profile).ok) return html`<p role="status">${t(state, 'unavailable')}</p>`
  const { profile } = record
  const disabled = !editable(state)
  const visibility = (key, label) => html`<label for="profile-visibility-${key}">${t(state, label)}</label><select id="profile-visibility-${key}" name="${key === 'pronunciation' ? 'pronunciationVisibility' : key}">${VISIBILITY_LEVELS.map((id, index) => option(id, t(state, visibilityLabels[index]), profile.visibility?.[key] || DEFAULT_VISIBILITY))}</select>`
  const choice = profile.pronouns?.state === 'provided' ? profile.pronouns.value.kind : profile.pronouns?.state || 'not-asked'
  const notice = state.remote ? state.viewState?.profileNotice : null
  return html`<div class="stack" style="overflow-wrap:anywhere">${notice ? html`<p role="${notice === 'saved' ? 'status' : 'alert'}" data-profile-notice="${notice}"><strong>${t(state, notice === 'stale' ? 'noticeStale' : notice === 'saved' ? 'noticeSaved' : 'noticeFailed')}</strong></p>` : ''}<p>${t(state, 'intro')}</p>${!state.remote ? html`<p class="notice">${t(state, 'demo')}</p>` : ''}
    <p>${t(state, 'legal')}: <strong>${profile.names.legal.full}</strong></p><p>${t(state, 'version')}</p>
    ${disabled ? html`<p role="status">${t(state, 'readOnly')}</p>` : ''}
    <form data-form="student-profile" data-version="${record.version}" autocomplete="off"><fieldset class="stack field" style="min-inline-size:0" ${disabled ? raw('disabled') : ''}><legend>${t(state, 'section')}</legend>
      <label for="profile-chosen">${t(state, 'chosen')}</label><input id="profile-chosen" name="chosen" value="${heldValue(profile.names.chosen)}" maxlength="${LIMITS.namePart}" aria-describedby="profile-chosen-help" autocomplete="off"><p id="profile-chosen-help">${t(state, 'chosenHelp')}</p>
      <label for="profile-pronunciation">${t(state, 'pronunciation')}</label><input id="profile-pronunciation" name="pronunciation" value="${heldValue(profile.names.pronunciation)?.text || ''}" maxlength="${LIMITS.pronunciation}" aria-describedby="profile-pronunciation-help" autocomplete="off"><p id="profile-pronunciation-help">${t(state, 'pronunciationHelp')}</p>
      <fieldset style="min-inline-size:0"><legend>${t(state, 'pronouns')}</legend><label for="profile-pronoun-choice">${t(state, 'choice')}</label><select id="profile-pronoun-choice" name="pronounChoice">${[['not-asked', 'notAsked'], ['listed', 'listed'], ['free-text', 'free'], ['name-only', 'nameOnly'], ['declined', 'declined'], ['unknown', 'unknown']].map(([id, label]) => option(id, t(state, label), choice))}</select>
        <fieldset><legend>${t(state, 'sets')}</legend>${PERSON_VOCABULARIES['pronoun-set'].values.map(item => html`<label><input type="checkbox" name="pronounSet" value="${item.id}" ${profile.pronouns?.value?.sets?.includes(item.id) ? raw('checked') : ''}>${item.label}</label>`)}</fieldset>
        <label for="profile-pronoun-text">${t(state, 'own')}</label><input id="profile-pronoun-text" name="pronounText" value="${profile.pronouns?.value?.text || ''}" maxlength="${LIMITS.pronounText}" aria-describedby="profile-pronoun-help" autocomplete="off"><p id="profile-pronoun-help">${t(state, 'ownHelp')}</p>
      </fieldset>
      <fieldset class="stack" style="min-inline-size:0"><legend>${t(state, 'visibility')}</legend><p>${t(state, 'visibilityHelp')}</p><p>${t(state, 'visibilityExamples')}</p>${visibility('chosenName', 'chosenVisibility')}${visibility('pronouns', 'pronounVisibility')}${visibility('pronunciation', 'pronunciationVisibility')}
        <label><input id="profile-proxy" name="proxy" type="checkbox" ${profile.visibility?.shareWithProxy === true ? raw('checked') : ''} aria-describedby="profile-proxy-help">${t(state, 'proxy')}</label><p id="profile-proxy-help">${t(state, 'proxyHelp')}</p>
      </fieldset><p id="profile-error" role="alert"></p><button class="btn btn--primary" type="submit">${t(state, 'preview')}</button>
      <dialog id="profile-preview" class="card" style="max-inline-size:min(90vw,60rem);max-block-size:80dvh;overflow:auto;color:var(--text)" aria-labelledby="profile-preview-title" aria-describedby="profile-sharing-warning">
        <h2 id="profile-preview-title">${t(state, 'previewTitle')}</h2><button class="btn" type="button" data-action="profile-cancel" autofocus>${t(state, 'cancel')}</button><p id="profile-sharing-warning"></p>${previewTable(profile, state, true)}<button class="btn btn--primary" type="button" data-action="profile-save">${t(state, 'save')}</button>
      </dialog>
    </fieldset></form><details data-profile-saved-preview><summary>${t(state, 'savedPreview')}</summary>${previewTable(profile, state)}</details></div>`
}

export const renderProfileAccess = (data, state) => {
  const format = new Intl.DateTimeFormat(state.preferences?.locale || state.locale || 'en', { dateStyle: 'medium', timeStyle: 'short' })
  return html`<p>${t(state, 'accessHelp')}</p>${data.accesses?.length ? html`<ul>${data.accesses.map(entry => html`<li><dl><dt>${t(state, 'who')}</dt><dd>${entry.byActorId}</dd><dt>${t(state, 'service')}</dt><dd>${GW_MCP_WORK_UNIT_REGISTRY.find(unit => unit.id === entry.workUnitId)?.label || entry.workUnitId}</dd><dt>${t(state, 'when')}</dt><dd>${Number.isFinite(Date.parse(entry.at)) ? format.format(new Date(entry.at)) : t(state, 'unknown')}</dd><dt>${t(state, 'why')}</dt><dd>${entry.reason || t(state, 'notAsked')}</dd></dl></li>`)}</ul>` : html`<p>${t(state, 'emptyAccess')}</p>`}`
}

// Only a mounted form holds an unsubmitted draft. No profile values enter host preferences,
// browser storage, URLs or the AI request. Detached forms are weakly held and cannot save.
const previews = new WeakMap()
export const profileChanges = (form, profile) => {
  const value = name => form.elements.namedItem(name)?.value?.trim() || ''
  const stateValue = text => text ? { state: 'provided', value: text } : { state: 'not-asked' }
  const kind = value('pronounChoice')
  const pronouns = ['declined', 'unknown', 'not-asked'].includes(kind) ? { state: kind } : { state: 'provided', value: kind === 'listed' ? { kind, sets: [...form.querySelectorAll('[name=pronounSet]:checked')].map(input => input.value) } : kind === 'free-text' ? { kind, text: value('pronounText') } : { kind } }
  const pronunciation = value('pronunciation')
  const changes = { names: { chosen: stateValue(value('chosen')), pronunciation: pronunciation ? { state: 'provided', value: { text: pronunciation, ...(heldValue(profile.names.pronunciation)?.audioRef ? { audioRef: profile.names.pronunciation.value.audioRef } : {}) } } : { state: 'not-asked' } }, pronouns, visibility: { chosenName: value('chosenName'), pronouns: value('pronouns'), pronunciation: value('pronunciationVisibility'), shareWithProxy: form.elements.namedItem('proxy').checked } }
  // The pronunciation field and its visibility have distinct form names.
  return changes
}
export const applyProfileChanges = (profile, changes) => ({ ...profile, names: { ...profile.names, ...changes.names }, pronouns: changes.pronouns, visibility: changes.visibility })
export const widensVisibility = (before, after) => ['chosenName', 'pronouns', 'pronunciation'].some(key => VISIBILITY_LEVELS.indexOf(after?.[key] || DEFAULT_VISIBILITY) > VISIBILITY_LEVELS.indexOf(before?.[key] || DEFAULT_VISIBILITY)) || (after?.shareWithProxy === true && before?.shareWithProxy !== true)
export const requiresSharingReview = (before, after) => widensVisibility(before.visibility, after.visibility) || [
  ['chosenName', profile => profile.names.chosen], ['pronouns', profile => profile.pronouns], ['pronunciation', profile => profile.names.pronunciation],
].some(([field, value]) => value(after)?.state === 'provided' && JSON.stringify(value(before)) !== JSON.stringify(value(after)) && ['staff-with-need', 'instructor-of-my-courses', 'campus', 'proxy'].some(viewer => mayView({ viewer, visibility: after.visibility?.[field], shareWithProxy: after.visibility?.shareWithProxy })))
const draftFor = (store, form) => {
  const state = store.getState(), record = profileRecord(state)
  if (!editable(state) || !record?.profile || String(record.version) !== form.dataset.version) return null
  const changes = profileChanges(form, record.profile), profile = applyProfileChanges(record.profile, changes)
  if (!validatePersonProfile(profile).ok) return null
  return { actor: state.remote ? state.actor.id : 'local-prototype', version: record.version, changes, profile, wider: requiresSharingReview(record.profile, profile) }
}
// A save the server refuses as stale is never retried or forced: the newer record is read, shown, and the student decides again.
const saveRemote = async (store, draft) => {
  const response = await store.change(profileResource.path, { changes: draft.changes, expectedVersion: draft.version }, 'PUT')
  if (response?.status === 200) store.setViewState({ profileNotice: 'saved' })
  else if (response?.status === 409) { await store.load(); store.setViewState({ profileNotice: 'stale' }) }
  else if (response?.status >= 400) store.setViewState({ profileNotice: 'failed' })
  return response
}
export const profileBindings = {
  submit: { 'student-profile': (store, form) => {
    const state = store.getState(), draft = draftFor(store, form), error = form.querySelector('#profile-error')
    if (!draft) { error.textContent = t(state, 'invalid'); error.tabIndex = -1; error.focus(); return { ok: false } }
    error.textContent = ''
    for (const row of audiencePreview(draft.profile)) {
      fillCell(form.querySelector(`[data-preview-name="${row.context}"]`), row.displayName, state)
      fillCell(form.querySelector(`[data-preview-pronouns="${row.context}"]`), shownPronouns(row.pronouns, state), state)
      fillCell(form.querySelector(`[data-preview-pronunciation="${row.context}"]`), heldValue(row.pronunciation)?.text, state)
    }
    form.querySelector('#profile-sharing-warning').textContent = t(state, draft.wider ? 'wider' : 'unchanged')
    form.querySelector('[data-action=profile-save]').textContent = t(state, draft.wider ? 'confirmWider' : 'save')
    previews.set(form, draft)
    form.querySelector('dialog').showModal()
    return { ok: true }
  } },
  click: {
    'profile-cancel': (_store, el) => { const form = el.closest('form'); previews.delete(form); form.querySelector('dialog').close() },
    'profile-save': (store, el) => {
      const form = el.closest('form'), preview = previews.get(form), draft = draftFor(store, form)
      if (!form.isConnected || !form.querySelector('dialog').open || !preview || !draft || JSON.stringify(preview) !== JSON.stringify(draft)) return { ok: false }
      previews.delete(form); form.querySelector('dialog').close()
      return store.getState().remote ? saveRemote(store, draft) : store.saveLocalProfile(draft.changes)
    },
  },
}
// The registration schedule read: the student's week as designed views (schedule-view.js), not the record fallback.
const SCHEDULE_UNIT = 'highered.registration.schedule'
const OFFER_UNIT = 'highered.enrollment.offer'
const HOUSING_UNIT = 'highered.housing.housing-request'
const ACTION_POSTS = new Set(Object.values(ACTION_PATHS))
export const studentProfileDomain = Object.freeze({
  ...apiRequests,
  viewState: true,
  allows: (path, method) => (path === profileResource.path && method === 'PUT') || (method === 'POST' && ACTION_POSTS.has(path)) || apiRequests.allows(path, method),
  render: (id, data, state) => id === profileResource.id ? renderProfile(data, state) : id === profileAccessResource.id ? renderProfileAccess(data, state) : id === SCHEDULE_UNIT ? renderServerSchedule(data?.data ?? data, state) : id === OFFER_UNIT ? renderConnectedOffer(data?.data ?? data, state) : id === HOUSING_UNIT ? renderHousingRequest(data?.data ?? data, state) : apiRequests.render(id, data, state),
  bindings: { click: { ...apiRequests.bindings.click, ...profileBindings.click, ...connectedBindings.click }, submit: { ...apiRequests.bindings.submit, ...profileBindings.submit, ...connectedBindings.submit } },
})
