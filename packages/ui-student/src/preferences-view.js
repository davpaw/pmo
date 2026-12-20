import { THEME_OPTIONS } from '@highered/shared-personalization'
import { button, html, raw, toHtml, imageFileToDataUrl, preferencesFeedback, preferencesPanel, preferencesFromForm, checkPreferences, zoneForSearch } from '@highered/shared-ui'
import { GLOBAL_THEME_STORAGE_KEY, PREFERENCES_STORAGE_KEY, applyPreferences, preferenceStorage, readPreferences, storePreferences } from '@highered/shared-personalization'
import { pronounSummary } from './profile.js'
import { discloseBindings, isOpen } from './disclose.js'
import { acceptanceText, acceptanceView } from './acceptance-copy.js'
import { NEED_MAX, deviceRegion, needChanges, regionExample, zoneCity } from './preferences-need.js'
import { OFFER_UNIT, dataOf } from './connected-actions.js'
import { acceptanceFromRead } from './connected-offer.js'

// Keeping preferences on the account needs a platform work unit that does not exist yet. A host that has one registers it here; the
// handler gets the display and notification choices, or null to withdraw them, and answers { ok }. Without it the consent control is
// shown as unavailable and nothing leaves the device.
let accountHandler = null
export const setAccountPreferences = handler => { accountHandler = typeof handler === 'function' ? handler : null }

// Connected to the platform server (8.27.48) the choices are kept by its account-preferences route: saving with the box ticked is the
// consent and stores the copy; unticking, or resetting, deletes it. Nothing is sent unless the student ticks the box.
export const ACCOUNT_PREFERENCES_PATH = '/v1/platform/account-preferences'
export const accountPreferencesResource = Object.freeze({ id: 'account-preferences', label: 'Preferences kept on your account', path: ACCOUNT_PREFERENCES_PATH, quiet: true })
const keptCopy = state => { const data = state.resources?.[accountPreferencesResource.id]?.data; return data?.kept === true && data.preferences ? data : null }
const serverKeep = store => async share => {
  const response = await store.change(ACCOUNT_PREFERENCES_PATH, share === null ? {} : { preferences: share }, share === null ? 'DELETE' : 'PUT')
  return { ok: response?.status === 200 }
}
const keeperFor = store => accountHandler ?? (store.getState().remote ? serverKeep(store) : null)

/** The Preferences screen: the shared panel over the shared preference store. Pronouns are shown here and edited on the profile screen. */
// Connected to the platform server there is no local demo state: the offer read says whether reminders are on, and the screen's own
// notes (saved, blocked) live in the host's view state.
const connectedView = state => {
  if (!state.remote) return state
  const saved = state.viewState ?? {}
  return { ...state, acceptance: acceptanceFromRead(dataOf(state, OFFER_UNIT)), acceptanceConnected: true, prefsStatus: saved.prefsStatus, prefsIssues: saved.prefsIssues, prefsStored: saved.prefsStored, prefsNotify: saved.prefsNotify, prefsOnAccount: saved.prefsOnAccount ?? keptCopy(state) !== null, keptCopy: keptCopy(state) }
}

/**
 * The Preferences screen opens on a short summary of what is set: one line for each choice and two buttons. Change preferences
 * opens the whole form, unchanged, with the need box, the region example and the text reminders under it; Done closes it. The
 * text of the form is the shared panel's, so nothing about saving, previewing or resetting differs once it is open.
 */
const summaryRows = (state) => {
  const prefs = prefsOf(state), say = (id) => acceptanceText(state, id), locale = prefs.locale ?? 'en-US'
  const theme = THEME_OPTIONS.find((item) => item.id === prefs.theme)?.label ?? String(prefs.theme ?? '')
  const language = (() => { try { return new Intl.DisplayNames([prefs.language ?? 'en-US'], { type: 'language' }).of(prefs.language ?? 'en-US') } catch { return String(prefs.language ?? '') } })()
  return [
    [say('prefs.sum.theme'), theme],
    [say('prefs.sum.language'), language],
    [say('prefs.sum.text'), new Intl.NumberFormat(locale, { style: 'percent' }).format((prefs.textSize ?? 100) / 100)],
    [say('prefs.sum.zone'), zoneCity(prefs.timeZone)],
    [say('prefs.sum.motion'), say(prefs.reducedMotion ? 'prefs.sum.yes' : 'prefs.sum.no')],
    [say('prefs.sum.density'), say(`prefs.sum.density.${prefs.density === 'compact' ? 'compact' : 'comfortable'}`)],
  ]
}
const renderSummary = (state, level = 'h1') => html`<div class="stack" data-prefs-summary><section class="card stack">
  ${level === 'h2' ? html`<h2>${view(state, 'prefs.sum.title')}</h2>` : html`<h1>${view(state, 'prefs.sum.title')}</h1>`}
  <dl class="stats">${summaryRows(state).map(([label, value]) => html`<div class="stat"><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>
  <div class="row">${button({ label: acceptanceText(state, 'prefs.sum.change'), kind: 'primary', data: { action: 'disclose', card: 'prefs' } })}${button({ label: acceptanceText(state, 'prefs.sum.reset'), kind: 'quiet', data: { action: 'preferences-reset' } })}</div>
</section>${renderKept(state)}</div>`

/** The student's own preferences as a section of the kernel's single Preferences page (8.2.62): the same summary and form, under an h2. */
export const renderPreferencesSection = shown => { const state = connectedView(shown); const body = toHtml(isOpen(state, 'prefs') ? renderPreferencesForm(state) : renderSummary(state, 'h2'))
  // The shared panel titles itself with an h1; the kernel's page already has the page's h1, so this section's titles step down to h2.
  return html`<section class="pref-section" data-role-preferences>${raw(body.replace(/<h1(?=[\s>])/g, '<h2').replace(/<\/h1>/g, '</h2>'))}</section>` }

export const renderPreferences = shown => { const state = connectedView(shown); return isOpen(state, 'prefs') ? renderPreferencesForm(state) : renderSummary(state) }

const renderPreferencesForm = state => html`<div class="stack"><section class="card">${preferencesPanel({
  preferences: state.preferences ?? readPreferences(),
  issues: state.prefsIssues ?? [],
  status: state.prefsStatus ?? '',
  stored: state.prefsStored !== false,
  notifications: state.prefsNotify ?? undefined,
  // The Home text opt-in is the only way texts are turned on; the panel only says where it stands.
  textOptIn: state.acceptance ? (state.acceptance.sms?.active ? 'on' : 'off') : null,
  accountAvailable: accountHandler !== null || state.remote === true,
  onAccount: state.prefsOnAccount === true,
  pronouns: { summary: pronounSummary(state), route: 'profile' },
})}</section>${renderKept(state)}${renderNeed(state)}${renderRegion(state)}${renderReminderSettings(state)}<p>${button({ label: acceptanceText(state, 'prefs.sum.done'), data: { action: 'preferences-close' } })}</p></div>`

/** When another device kept choices on the account that differ from this one, say so and let the student choose to use them. */
const renderKept = state => {
  const kept = state.keptCopy
  if (!kept) return ''
  const mine = prefsOf(state)
  if (ACCOUNT_FIELDS.every(key => kept.preferences[key] === undefined || kept.preferences[key] === mine[key])) return ''
  return html`<section class="card stack" data-prefs-kept><p>${view(state, 'prefs.kept.notice')}</p><div class="row">${button({ label: acceptanceText(state, 'prefs.kept.use'), data: { action: 'preferences-use-kept' } })}</div></section>`
}

const view = (state, id, values) => acceptanceView(state, id, values)
const prefsOf = (state) => state.preferences ?? readPreferences()

/** The words of the region example for a choice of formats and zone, as plain text, in the chosen language. */
export const regionLines = (state, choice) => {
  const base = prefsOf(state), shown = { ...base, ...choice }
  const lang = { ...state, preferences: { ...base, language: shown.language, locale: shown.locale } }
  const example = regionExample({ locale: shown.locale, language: shown.language, timeZone: shown.timeZone }, state.scheduleNow)
  return {
    date: acceptanceText(lang, 'prefs.region.date', { value: example.date }), time: acceptanceText(lang, 'prefs.region.time', { value: example.time }),
    number: acceptanceText(lang, 'prefs.region.number', { value: example.number }), money: acceptanceText(lang, 'prefs.region.money', { value: example.money }),
    zone: acceptanceText(lang, 'prefs.region.zone', { city: example.city, name: example.zoneName }),
  }
}

const renderNeed = (state) => html`<section class="card stack" aria-labelledby="prefs-need-title" data-prefs-need>
  <h2 id="prefs-need-title">${view(state, 'prefs.need.title')}</h2>
  <p>${view(state, 'prefs.need.intro')}</p>
  <form data-form="preferences-need" class="stack" novalidate>
    <label for="prefs-need-input">${view(state, 'prefs.need.label')}</label>
    <textarea id="prefs-need-input" name="need" rows="3" maxlength="${NEED_MAX}" aria-describedby="prefs-need-hint"></textarea>
    <p class="muted" id="prefs-need-hint">${view(state, 'prefs.need.hint', { max: NEED_MAX })}</p>
    <div class="row">${button({ label: acceptanceText(state, 'prefs.need.button'), kind: 'primary', type: 'submit' })}</div>
    <p id="prefs-need-status" role="status" aria-live="polite"></p>
    <ul class="plain" id="prefs-need-result"></ul>
  </form>
</section>`

const renderRegion = (state) => {
  const prefs = prefsOf(state), lines = regionLines(state, {}), device = deviceRegion()
  const same = device && device.timeZone === prefs.timeZone && device.locale === prefs.locale
  return html`<section class="card stack" aria-labelledby="prefs-region-title" data-prefs-region>
    <h2 id="prefs-region-title">${view(state, 'prefs.region.title')}</h2>
    <p class="muted">${view(state, 'prefs.region.intro')}</p>
    <ul class="plain" aria-live="polite">${['date', 'time', 'number', 'money', 'zone'].map((id) => html`<li data-region="${id}">${lines[id]}</li>`)}</ul>
    ${device ? html`<p data-region-device>${same ? view(state, 'prefs.region.deviceSame') : view(state, 'prefs.region.device', { locale: device.locale, city: zoneCity(device.timeZone) })}</p>
      ${same ? '' : html`<div class="row">${button({ label: acceptanceText(state, 'prefs.region.useDevice'), data: { action: 'preferences-use-device' } })}</div>`}` : ''}
    <p id="prefs-region-status" role="status" aria-live="polite"></p>
  </section>`
}

// Saving and resetting go through the store: the screen then re-renders from what was saved.
// `kept` carries the notification choices and the agreement to keep them on the account; it is omitted when neither changed.
const note = (store, status, issues = [], stored = true, kept = {}) => store.notePreferences ? store.notePreferences({ status, issues, stored, ...kept }) : store.setViewState?.({ prefsStatus: status, prefsIssues: issues, prefsStored: stored, ...(kept.notifications !== undefined ? { prefsNotify: kept.notifications } : {}), ...(kept.onAccount !== undefined ? { prefsOnAccount: kept.onAccount } : {}) })
/** What may leave the device when a student agrees: display and notification choices only. No colors, image, name or record data. */
const ACCOUNT_FIELDS = ['theme', 'language', 'locale', 'timeZone', 'textSize', 'reducedMotion', 'density']
const accountShare = (preferences, notifications) => ({ ...Object.fromEntries(ACCOUNT_FIELDS.map(key => [key, preferences[key]])), notifications })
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
  return { patch: read.patch, issues, notifications: read.notifications, keepOnAccount: read.keepOnAccount }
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
      ? html`<section class="card" aria-labelledby="reminders-title"><h2 id="reminders-title">${acceptanceText(state, 'prefs.sms.title')}</h2><p>${acceptanceText(state, 'sms.statusOn')}</p>${button({ label: acceptanceText(state, 'sms.turnOff'), kind: 'quiet', data: { action: 'sms-off' } })}</section>`
      : html`<section class="card" aria-labelledby="reminders-title"><h2 id="reminders-title">${acceptanceText(state, 'prefs.sms.title')}</h2><p>${acceptanceText(state, 'sms.statusOff')} ${acceptanceText(state, 'connected.smsLater')}</p></section>`
  }
  return acc?.sms?.active
    ? html`<section class="card" aria-labelledby="reminders-title"><h2 id="reminders-title">${acceptanceText(state, 'prefs.sms.title')}</h2><p>${acceptanceText(state, 'sms.statusOn')}</p>${button({ label: acceptanceText(state, 'sms.turnOff'), kind: 'quiet', data: { action: 'sms-off' } })}</section>`
    : html`<section class="card" aria-labelledby="reminders-title"><h2 id="reminders-title">${acceptanceText(state, 'prefs.sms.title')}</h2><form data-form="sms-settings" novalidate><p>${acceptanceText(state, 'sms.statusOff')}</p>
      <fieldset class="field"><legend>${acceptanceText(state, 'sms.legend')}</legend>
        <label><input type="checkbox" name="smsOn" ${draft.smsOn ? 'checked' : ''}> ${acceptanceText(state, 'sms.on')}</label>
        <label for="sms-number-preferences">${acceptanceText(state, 'sms.number')}</label>
        <input id="sms-number-preferences" name="smsNumber" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" value="${draft.smsNumber ?? ''}" aria-invalid="${errors.smsNumber ? 'true' : 'false'}" aria-describedby="${errors.smsNumber ? 'sms-number-preferences-error' : ''}">
        ${errors.smsNumber ? html`<p id="sms-number-preferences-error" role="alert">${acceptanceText(state, 'error.number')}</p>` : ''}
        <p class="muted">${acceptanceText(state, 'sms.hint')}</p>
      </fieldset>
      ${button({ label: acceptanceText(state, 'sms.turnOn'), kind: 'primary', type: 'submit' })}
    </form></section>`
}

const panelOf = (el) => el.ownerDocument.getElementById('preferences-form')
const valueOf = (form, name) => form.elements.namedItem(name)
const currentOf = (form) => ({ theme: valueOf(form, 'theme').value, textSize: Number(valueOf(form, 'textSize').value), reducedMotion: valueOf(form, 'reducedMotion').checked, density: valueOf(form, 'density').value, language: valueOf(form, 'language').value })
const setStatus = (el, text, id = 'prefs-need-status') => { const line = el.ownerDocument.getElementById(id); if (line) line.textContent = text }
const stateWith = (store, form) => ({ ...store.getState(), preferences: { ...prefsOf(store.getState()), language: valueOf(form, 'language').value, locale: valueOf(form, 'locale').value } })
/** Redraws the region example in place from the form, so typing and choosing never reset the form. */
const updateRegion = (store, form) => {
  const lines = regionLines(store.getState(), { language: valueOf(form, 'language').value, locale: valueOf(form, 'locale').value, timeZone: valueOf(form, 'timeZone').value })
  for (const [id, line] of Object.entries(lines)) { const item = form.ownerDocument.querySelector(`[data-region="${id}"]`); if (item) item.textContent = line }
}
const previewAndShow = async (store, form) => { await previewChange(store, form); updateRegion(store, form) }
const choose = (form, name, value) => {
  const field = valueOf(form, name)
  if (!field) return
  if (field.type === 'checkbox') field.checked = value === true
  else { if (field.tagName === 'SELECT' && ![...field.options].some((option) => option.value === String(value))) field.add(new Option(String(value), String(value))); field.value = String(value) }
}
const changeLine = (state, change) => acceptanceText(state, `prefs.need.${change.field}`, { value: change.field === 'textSize' ? new Intl.NumberFormat(state.preferences?.locale ?? 'en-US', { style: 'percent' }).format(change.value) : change.field === 'theme' ? acceptanceText(state, `prefs.theme.${change.value}`) : change.field === 'density' ? acceptanceText(state, `prefs.density.${change.value}`) : change.field === 'language' ? acceptanceText(state, `prefs.language.${change.value}`) : '' })

export const preferencesBindings = {
  change: {
    'preferences-preview': previewAndShow,
    // A typed or chosen city picks its zone in the list. More than one fit, or none, is said aloud rather than guessed.
    'preferences-zone-search': async (store, input) => {
      const form = input.closest('form'), select = form && valueOf(form, 'timeZone'), text = input.value.trim()
      if (!select || !text) return { ok: false }
      const zone = zoneForSearch(text, [...select.options].map(option => option.value))
      if (!zone) { show(store, form, 'blocked', [{ code: 'zoneNoMatch' }]); return { ok: false, code: 'ZONE_NO_MATCH' } }
      select.value = zone; input.value = ''
      await previewAndShow(store, form)
      return { ok: true, zone }
    },
  },
  submit: {
    'preferences-need': async (store, form) => {
      const panel = panelOf(form)
      if (!panel) return { ok: false, code: 'NOT_READY' }
      const changes = needChanges(new FormData(form).get('need'), currentOf(panel)), list = form.ownerDocument.getElementById('prefs-need-result')
      list?.replaceChildren()
      if (changes.length === 0) { setStatus(form, acceptanceText(store.getState(), 'prefs.need.none')); return { ok: true, changes: 0 } }
      for (const change of changes) choose(panel, change.field, change.value)
      await previewAndShow(store, panel)
      const shown = stateWith(store, panel)
      list?.replaceChildren(...changes.map((change) => Object.assign(form.ownerDocument.createElement('li'), { textContent: changeLine(shown, change) })))
      setStatus(form, acceptanceText(shown, 'prefs.need.review', { count: changes.length }))
      return { ok: true, changes: changes.length }
    },
    preferences: async (store, form) => {
      const { patch, issues, notifications, keepOnAccount } = check(store, form)
      if (issues.length) { show(store, form, 'blocked', issues); return { ok: false } }
      const result = storePreferences(patch)
      if (!result.ok) { show(store, form, 'blocked', [{ code: 'badImage' }]); return { ok: false } }
      store.setPreferences(result.preferences)
      // Only with the student's agreement, and only if the host can do it, do the choices leave this device (G-037: the student decides).
      const keep = keeperFor(store), was = store.getState().prefsOnAccount === true
      let status = 'saved', onAccount = was
      if (keepOnAccount && keep) { const sent = await keep(accountShare(result.preferences, notifications)); status = sent?.ok ? 'savedAccount' : 'accountFailed'; onAccount = sent?.ok === true }
      else if (!keepOnAccount && was && keep) { const gone = await keep(null); status = gone?.ok ? 'accountRemoved' : 'accountFailed'; onAccount = gone?.ok ? false : was }
      note(store, status, [], result.persisted, { notifications, onAccount })
      return { ok: true, status }
    },
  },
  click: {
    'preferences-use-kept': async store => {
      const kept = keptCopy(store.getState())
      if (!kept) return
      const patch = Object.fromEntries(ACCOUNT_FIELDS.filter(key => kept.preferences[key] !== undefined).map(key => [key, kept.preferences[key]]))
      const result = storePreferences(patch)
      if (!result.ok) return
      store.setPreferences(result.preferences); applyPreferences(result.preferences)
      note(store, 'saved', [], result.persisted, { notifications: kept.preferences.notifications ?? null, onAccount: true })
    },
    'preferences-use-device': async (store, el) => {
      const panel = panelOf(el), device = deviceRegion()
      if (!panel || !device) return { ok: false, code: 'NOT_READY' }
      choose(panel, 'locale', device.locale); choose(panel, 'timeZone', device.timeZone)
      await previewAndShow(store, panel)
      setStatus(el, acceptanceText(stateWith(store, panel), 'prefs.region.deviceApplied'), 'prefs-region-status')
      return { ok: true }
    },
    // Done closes the form. A preview that was not saved is dropped by drawing the saved choices again.
    'preferences-close': (store) => { applyPreferences(store.getState().preferences ?? readPreferences()); return discloseBindings.click.disclose(store, { dataset: { card: 'prefs' } }) },
    'preferences-reset-colors': (store, el) => { const form = el.closest('form'); form.elements.namedItem('customOn').checked = false; preview(store, form) },
    'preferences-remove-image': (store, el) => {
      const form = el.closest('form'); form.elements.namedItem('backgroundImage').value = ''
      for (const radio of form.querySelectorAll('input[name=background]')) radio.checked = radio.value === 'none'
      preview(store, form)
    },
    'preferences-reset': async (store) => {
      const storage = preferenceStorage()
      try { storage?.removeItem(PREFERENCES_STORAGE_KEY); storage?.removeItem(GLOBAL_THEME_STORAGE_KEY) } catch { /* Blocked storage: the session still resets. */ }
      const fresh = readPreferences({ storage })
      store.setPreferences(fresh); applyPreferences(fresh)
      // Reset means all of it: a copy kept on the account is withdrawn too, when the host can.
      const keep = keeperFor(store), was = store.getState().prefsOnAccount === true
      let status = 'reset', onAccount = was
      if (was && keep) { const gone = await keep(null); status = gone?.ok ? 'reset' : 'accountFailed'; onAccount = gone?.ok ? false : was }
      note(store, status, [], true, { notifications: null, onAccount })
    },
  },
}
