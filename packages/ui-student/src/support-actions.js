import { ACTION_PATHS } from './connected-actions.js'
import { NEED_MAX, checkSupport, emptySupportUi, suggestType } from './support-model.js'
import { supportUiOf } from './support-view.js'

/**
 * The Support screen's actions. Connected, a request is a governed proposal the student then confirms under Your requests
 * (the same gate every request uses); in the demonstration it is a local list item and nothing is sent. The draft lives in
 * the host's view state, which holds no record data and is cleared with the session.
 */
const GOAL = 'Request a support appointment'
const keep = (store, ui) => (store.getState().remote ? store.setViewState({ supportUi: ui }) : store.setSupportUi(ui))
const valuesOf = (form) => { const data = new FormData(form); return { type: String(data.get('type') ?? '') || null, need: String(data.get('need') ?? '').slice(0, NEED_MAX + 200), share: data.get('share') === 'on' || data.get('share') === true } }

export const supportBindings = {
  submit: {
    'support-request': (store, form, event) => {
      const values = valuesOf(form), step = event?.submitter?.value
      if (step === 'suggest') {
        const suggestion = suggestType(values.need)
        return keep(store, { ...emptySupportUi(), ...values, type: values.type ?? suggestion, suggestion })
      }
      const checked = checkSupport(values)
      if (!checked.ok) return keep(store, { ...emptySupportUi(), ...values, errors: { form: checked.code } })
      return keep(store, { ...emptySupportUi(), ...values, confirm: true })
    },
  },
  click: {
    'support-edit': (store) => keep(store, { ...supportUiOf(store.getState()), confirm: false, notice: null }),
    'support-send': async (store) => {
      const ui = supportUiOf(store.getState()), checked = checkSupport(ui)
      if (!ui.confirm || !checked.ok) return { ok: false, code: checked.code ?? 'NOT_CONFIRMED' }
      if (!store.getState().remote) return store.addSupportRequest(checked.payload)
      const response = await store.change(ACTION_PATHS.appointment, { payload: checked.payload, goal: GOAL })
      const sent = response?.status === 202
      keep(store, sent ? { ...emptySupportUi(), notice: { kind: 'sent' } } : { ...ui, confirm: false, notice: { kind: 'refused', code: response?.body?.error?.code ?? response?.code ?? 'other' } })
      return sent ? { ok: true } : { ok: false, code: response?.body?.error?.code ?? 'other' }
    },
  },
}
