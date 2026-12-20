import { NEED_MAX, askTypeFor, checkNeed, emptyRequestsUi, requestsUiOf } from './requests-model.js'

/**
 * The Requests screen's own actions. Drafting only changes what is shown: the draft lives in the host's view state, which
 * holds no record data and is cleared with the session. Sending hands the student's reviewed words to the assistant, which
 * suggests a governed request; the student confirms that suggestion, and a person decides it. Nothing here creates or
 * decides a request (G-037).
 */
const keep = (store, ui) => store.setViewState({ requestsUi: ui })

export const requestsBindings = {
  submit: {
    'requests-draft': (store, form) => {
      const need = String(new FormData(form).get('need') ?? '').slice(0, NEED_MAX + 200)
      const checked = checkNeed(need)
      // The words of an ask type are answered at once from its source; the draft path is for everything else.
      const ask = checked.ok ? askTypeFor(checked.text, store.getState()) : null
      if (ask) { keep(store, emptyRequestsUi()); return store.loadDetail(`/v1/platform/ask-answers/${encodeURIComponent(ask.id)}`) }
      return keep(store, checked.ok ? { ...emptyRequestsUi(), text: checked.text, drafted: true } : { ...emptyRequestsUi(), text: need, error: checked.code })
    },
  },
  click: {
    // An ask is a read: nothing is created or kept about the student. The answer is shown below the list.
    'ask-answer': (store, el) => store.loadDetail(`/v1/platform/ask-answers/${encodeURIComponent(el.dataset.id)}`),
    // Asking something else puts the student back in the question box.
    'ask-close': () => { const field = globalThis.document?.getElementById?.('requests-need'); field?.scrollIntoView?.({ block: 'center' }); field?.focus?.(); return { ok: true } },
    // A drafted reason only fills the form's reason box; the registrar edits it and records it by approving or declining.
    'requests-draft-reason': (_store, el) => {
      const field = el.closest('form')?.elements?.rationale
      if (!field) return { ok: false, code: 'NO_REASON_FIELD' }
      field.value = String(el.dataset.text ?? '').slice(0, 2000)
      field.focus?.()
      return { ok: true }
    },
    'requests-edit': (store) => keep(store, { ...requestsUiOf(store.getState()), drafted: false, error: null, notice: null }),
    'requests-send': async (store) => {
      const ui = requestsUiOf(store.getState()), checked = checkNeed(ui.text)
      if (!ui.drafted || !checked.ok) return { ok: false, code: 'NOT_CONFIRMED' }
      const result = await store.ask(checked.text)
      const sent = result?.ok !== false
      keep(store, sent ? { ...emptyRequestsUi(), notice: { kind: 'sent' } } : { ...ui, drafted: true, notice: { kind: 'refused', code: String(result.code ?? 'other').slice(0, 40) } })
      return sent ? { ok: true } : { ok: false, code: result.code ?? 'other' }
    },
  },
}
