import { emptyPrivacyUi } from './privacy-view.js'

/**
 * The Privacy actions beyond the existing switch. Suggesting a permission only opens this screen with the reason; the
 * permission changes only when the student turns the switch. A report is a local note in the demonstration.
 */
export const privacyBindings = {
  click: {
    'grant-and-ask': (store, el) => {
      if (store.getState().remote) return store.navigate('trust')
      const result = store.suggestPermission(el.dataset.scope, el.dataset.text)
      return result.ok ? store.navigate('trust') : result
    },
    'privacy-ask': (store) => { const item = store.getState().privacySuggestion; if (!item || !store.getState().consent[item.scope]) return { ok: false, code: 'NOT_ALLOWED' }; store.dismissSuggestion(); return store.ask(item.text) },
    'privacy-dismiss': (store) => store.dismissSuggestion(),
    'privacy-report-open': (store, el) => store.setPrivacyUi({ reporting: el.dataset.entry }),
    'privacy-report-cancel': (store) => store.setPrivacyUi(emptyPrivacyUi()),
  },
  submit: {
    'privacy-report': (store, form) => store.reportAccess(form.dataset.entry, String(new FormData(form).get('note') ?? '')),
  },
}
