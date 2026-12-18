import { CONSENT_SCOPES } from '@highered/ui-requests'
import { CONNECTED_SCOPES, emptyPrivacyUi } from './privacy-view.js'
import { ACCESS_REPORTS_PATH, CONSENT_PATH, bodyOf, privacyShown } from './privacy-server-view.js'

/**
 * The Privacy actions beyond the existing switch. Suggesting a permission only opens this screen with the reason; the
 * permission changes only when the student turns the switch. A report is a local note in the demonstration; connected, it
 * is a request to the privacy office and the switch saves through the consent endpoint (8.27.33).
 */
const SUGGESTION_MAX = 280
const known = (scope) => CONSENT_SCOPES.some((item) => item.id === scope)
const savable = (scope) => CONNECTED_SCOPES.some((item) => item.id === scope)
const uiOf = (store) => { const state = store.getState(); return { ...emptyPrivacyUi(), ...(state.remote ? state.viewState?.privacyUi : state.privacyUi) } }
const notify = (store, notice) => store.setViewState({ privacyNotice: notice })

export const privacyBindings = {
  click: {
    'grant-and-ask': (store, el) => {
      if (store.getState().remote) {
        // Only the screen opens, with the reason. The permission stays as the server holds it until the student turns the switch.
        if (known(el.dataset.scope)) store.setViewState({ privacySuggestion: { scope: el.dataset.scope, text: String(el.dataset.text ?? '').slice(0, SUGGESTION_MAX) }, privacyNotice: null })
        return store.navigate('trust')
      }
      const result = store.suggestPermission(el.dataset.scope, el.dataset.text)
      return result.ok ? store.navigate('trust') : result
    },
    'privacy-ask': (store) => {
      const state = store.getState(), shown = state.remote ? privacyShown(state) : state, item = shown.privacySuggestion
      if (!item || !shown.consent[item.scope]) return { ok: false, code: 'NOT_ALLOWED' }
      if (state.remote) store.setViewState({ privacySuggestion: null }); else store.dismissSuggestion()
      return store.ask(item.text)
    },
    'privacy-dismiss': (store) => (store.getState().remote ? store.setViewState({ privacySuggestion: null }) : store.dismissSuggestion()),
    'privacy-report-open': (store, el) => (store.getState().remote ? store.setViewState({ privacyUi: { ...uiOf(store), reporting: el.dataset.entry }, privacyNotice: null }) : store.setPrivacyUi({ ...uiOf(store), reporting: el.dataset.entry })),
    'privacy-report-cancel': (store) => (store.getState().remote ? store.setViewState({ privacyUi: { ...uiOf(store), reporting: null } }) : store.setPrivacyUi({ ...uiOf(store), reporting: null })),
    // Show or hide what each permission releases and holds back. It changes only what is shown.
    'privacy-details': (store) => { const ui = { ...uiOf(store), details: !uiOf(store).details }; return store.getState().remote ? store.setViewState({ privacyUi: ui }) : store.setPrivacyUi(ui) },
    // Connected: one switch. The server replaces the person's scopes, so the held scopes the screen does not list are kept.
    'privacy-toggle': async (store, el) => {
      const scope = el.dataset.scope, state = store.getState(), consent = bodyOf(state.resources?.consent)
      if (!state.remote || !savable(scope) || !Array.isArray(consent?.scopes)) return { ok: false, code: 'NOT_ALLOWED' }
      const held = new Set(consent.scopes), enabled = !held.has(scope)
      if (enabled) held.add(scope); else held.delete(scope)
      const response = await store.change(CONSENT_PATH, { scopes: [...held] }, 'PUT')
      notify(store, response?.status === 200 ? { kind: 'saved', scope, enabled } : { kind: 'saveFailed', scope })
      return response
    },
  },
  submit: {
    'privacy-report': (store, form) => store.reportAccess(form.dataset.entry, String(new FormData(form).get('note') ?? '')),
    // Connected: a governed request the privacy office decides; the server says whether it was taken.
    'privacy-report-server': async (store, form) => {
      const entryId = form.dataset.entry, note = String(new FormData(form).get('note') ?? '').slice(0, 500)
      if (!store.getState().remote || !entryId) return { ok: false, code: 'NOT_ALLOWED' }
      const response = await store.change(ACCESS_REPORTS_PATH, { entryId, note }, 'POST')
      const sent = response?.status === 201
      if (sent) store.setViewState({ privacyUi: emptyPrivacyUi(), privacyNotice: { kind: 'reportSent' } })
      else store.setViewState({ privacyNotice: { kind: response?.status === 409 ? 'reportAlready' : 'reportFailed' } })
      return response
    },
  },
}
