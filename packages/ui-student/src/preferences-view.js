import { html, imageFileToDataUrl, preferencesFeedback, preferencesPanel, preferencesFromForm, checkPreferences } from '@highered/shared-ui'
import { GLOBAL_THEME_STORAGE_KEY, PREFERENCES_STORAGE_KEY, applyPreferences, preferenceStorage, readPreferences, storePreferences } from '@highered/shared-personalization'
import { pronounSummary } from './profile.js'
import { acceptanceText } from './acceptance-copy.js'
import { OFFER_UNIT, dataOf } from './connected-actions.js'
import { acceptanceFromRead } from './connected-offer.js'

/** The Preferences screen: the shared panel over the shared preference store. Pronouns are shown here and edited on the profile screen. */
// Connected to the platform server there is no local demo state: the offer read says whether reminders are on, and the screen's own
// notes (saved, blocked) live in the host's view state.
const connectedView = state => {
  if (!state.remote) return state
  const saved = state.viewState ?? {}
  return { ...state, acceptance: acceptanceFromRead(dataOf(state, OFFER_UNIT)), acceptanceConnected: true, prefsStatus: saved.prefsStatus, prefsIssues: saved.prefsIssues, prefsStored: saved.prefsStored }
}

export const renderPreferences = shown => { const state = connectedView(shown); return html`<div class="stack"><section class="card">${preferencesPanel({
  preferences: state.preferences ?? readPreferences(),
  issues: state.prefsIssues ?? [],
  status: state.prefsStatus ?? '',
  stored: state.prefsStored !== false,
  pronouns: { summary: pronounSummary(state), route: 'profile' },
})}</section>${renderReminderSettings(state)}</div>` }

// Saving and resetting go through the store: the screen then re-renders from what was saved.
const note = (store, status, issues = [], stored = true) => store.notePreferences ? store.notePreferences({ status, issues, stored }) : store.setViewState?.({ prefsStatus: status, prefsIssues: issues, prefsStored: stored })
// Previewing and blocking only touch the page in place. A re-render would reset the form to the saved
// values and throw away what the person is typing.
const show = (store, form, status, issues) => {
  const text = preferencesFeedback({ preferences: store.getState().preferences ?? readPreferences(), issues, status })
  const line = form.querySelector('#preferences-status'), list = form.querySelector('#preferences-issues')
  if (line) line.textContent = text.status
  if (list) list.replaceChildren(...text.issues.map(item => Object.assign(document.createElement('li'), { textContent: item })))
}

/** Reads the form, checks it and shows the result on the page without saving. Returns the checked patch. */
const check = (store, form) => {
  const current = form.elements.namedItem('backgroundImage')?.value ?? ''
  const read = preferencesFromForm(new FormData(form), { currentImage: current })
  const issues = checkPreferences(read)
  const target = store.getState().preferences ?? readPreferences()
  applyPreferences({ ...target, ...(issues.length ? {} : read.patch) })
  return { patch: read.patch, issues }
}

const preview = (store, form) => {
  const { issues } = check(store, form)
  show(store, form, issues.length ? 'blocked' : 'previewing', issues)
}

const seen = new WeakMap()
/** A chosen file is shrunk and stored in the form first; the preview then runs on the result. */
const previewChange = async (store, form) => {
  const input = form.elements.namedItem('backgroundFile'), file = input?.files?.[0]
  const key = file ? `${file.name}:${file.size}:${file.lastModified}` : ''
  if (file && seen.get(form) !== key) {
    seen.set(form, key)
    const result = await imageFileToDataUrl(file)
    if (!result.ok) { show(store, form, 'blocked', [{ code: result.code }]); return }
    form.elements.namedItem('backgroundImage').value = result.dataUrl
    for (const radio of form.querySelectorAll('input[name=background]')) radio.checked = radio.value === 'image'
  }
  preview(store, form)
}

const renderReminderSettings = state => {
  // Connected, the card waits for the offer read; drawing it earlier would say reminders are off when they are on.
  if (state.remote && ['loading', undefined].includes(state.resources?.[OFFER_UNIT]?.status)) return ''
  const acc = state.acceptance
  const ui = state.acceptanceUi ?? {}
  const draft = ui.draft ?? { smsOn: acc?.sms?.active === true, smsNumber: acc?.sms?.number ?? '' }
  const errors = ui.errors ?? {}
  if (state.acceptanceConnected) {
    return acc?.sms?.active
      ? html`<section class="card" aria-labelledby="reminders-title"><h2 id="reminders-title">Text reminders</h2><p>${acceptanceText(state, 'sms.statusOn')}</p><button type="button" class="btn btn--quiet" data-action="sms-off">${acceptanceText(state, 'sms.turnOff')}</button></section>`
      : html`<section class="card" aria-labelledby="reminders-title"><h2 id="reminders-title">Text reminders</h2><p>${acceptanceText(state, 'sms.statusOff')} ${acceptanceText(state, 'connected.smsLater')}</p></section>`
  }
  return acc?.sms?.active
    ? html`<section class="card" aria-labelledby="reminders-title"><h2 id="reminders-title">Text reminders</h2><p>${acceptanceText(state, 'sms.statusOn')}</p><button type="button" class="btn btn--quiet" data-action="sms-off">${acceptanceText(state, 'sms.turnOff')}</button></section>`
    : html`<section class="card" aria-labelledby="reminders-title"><h2 id="reminders-title">Text reminders</h2><form data-form="sms-settings" novalidate><p>${acceptanceText(state, 'sms.statusOff')}</p>
      <fieldset class="field"><legend>${acceptanceText(state, 'sms.legend')}</legend>
        <label><input type="checkbox" name="smsOn" ${draft.smsOn ? 'checked' : ''}> ${acceptanceText(state, 'sms.on')}</label>
        <label for="sms-number-preferences">${acceptanceText(state, 'sms.number')}</label>
        <input id="sms-number-preferences" name="smsNumber" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" value="${draft.smsNumber ?? ''}" aria-invalid="${errors.smsNumber ? 'true' : 'false'}" aria-describedby="${errors.smsNumber ? 'sms-number-preferences-error' : ''}">
        ${errors.smsNumber ? html`<p id="sms-number-preferences-error" role="alert">${acceptanceText(state, 'error.number')}</p>` : ''}
        <p class="muted">${acceptanceText(state, 'sms.hint')}</p>
      </fieldset>
      <button type="submit" class="btn btn--primary">${acceptanceText(state, 'sms.turnOn')}</button>
    </form></section>`
}

export const preferencesBindings = {
  change: { 'preferences-preview': previewChange },
  submit: {
    preferences: (store, form) => {
      const { patch, issues } = check(store, form)
      if (issues.length) { show(store, form, 'blocked', issues); return { ok: false } }
      const result = storePreferences(patch)
      if (!result.ok) { show(store, form, 'blocked', [{ code: 'badImage' }]); return { ok: false } }
      store.setPreferences(result.preferences)
      note(store, 'saved', [], result.persisted)
      return { ok: true }
    },
  },
  click: {
    'preferences-reset-colors': (store, el) => { const form = el.closest('form'); form.elements.namedItem('customOn').checked = false; preview(store, form) },
    'preferences-remove-image': (store, el) => {
      const form = el.closest('form'); form.elements.namedItem('backgroundImage').value = ''
      for (const radio of form.querySelectorAll('input[name=background]')) radio.checked = radio.value === 'none'
      preview(store, form)
    },
    'preferences-reset': (store) => {
      const storage = preferenceStorage()
      try { storage?.removeItem(PREFERENCES_STORAGE_KEY); storage?.removeItem(GLOBAL_THEME_STORAGE_KEY) } catch { /* Blocked storage: the session still resets. */ }
      const fresh = readPreferences({ storage })
      store.setPreferences(fresh); applyPreferences(fresh)
      note(store, 'reset')
    },
  },
}
