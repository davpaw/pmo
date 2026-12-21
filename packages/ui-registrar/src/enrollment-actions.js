import { draftReason, emptyEnrollmentUi, enrollmentUiOf, findHold, ownedElsewhere } from './enrollment-model.js'

/**
 * Choosing a program, term or filter, drafting a reason and reviewing it only change what is shown. A hold clears only
 * from the confirmation, after the registrar ticks the effect statement, through the module's existing `clearHold` action
 * (which still needs the reason, the grant and the ledger). A hold another office owns is refused here as well as hidden.
 */
const keep = (store, ui) => store.setEnrollmentUi(ui)
const uiOf = (store) => enrollmentUiOf(store.getState())

export const enrollmentBindings = {
  click: {
    // Opening a student shows the checklist and, for a hold this office owns, the reason form. It only changes what is shown.
    'enrollment-open': (store, el) => { const ui = uiOf(store); return keep(store, { ...ui, open: ui.open === el.dataset.id ? null : String(el.dataset.id ?? '') || null, error: null }) },
    'enrollment-draft': (store, el) => {
      const state = store.getState(), found = findHold(state, el.dataset.id, el.dataset.hold), ui = uiOf(store)
      if (!found || ownedElsewhere(found.hold)) return { ok: false, code: 'NOT_AVAILABLE' }
      const text = draftReason(state, found.app, found.hold)
      // The host keeps what is typed in a box across a redraw, so the box itself is given the draft too.
      const box = el.closest?.('form')?.elements?.reason
      if (box) box.value = text
      return keep(store, { ...ui, error: null, drafts: { ...ui.drafts, [found.hold.id]: text } })
    },
    'enrollment-back': (store) => {
      const ui = uiOf(store)
      if (!ui.pending) return { ok: true }
      return keep(store, { ...ui, error: null, pending: null, drafts: { ...ui.drafts, [ui.pending.holdId]: ui.pending.reason } })
    },
  },
  change: {
    'enrollment-select': (store, el) => {
      if (!['program', 'term'].includes(el.name)) return { ok: false, code: 'UNKNOWN_FIELD' }
      return keep(store, { ...uiOf(store), [el.name]: String(el.value), pending: null, error: null })
    },
    'enrollment-holds-only': (store, el) => keep(store, { ...uiOf(store), holdsOnly: Boolean(el.checked) }),
  },
  submit: {
    // Step one: the reason is read and kept; nothing is cleared.
    'clear-hold': (store, form) => {
      const state = store.getState(), ui = uiOf(store), found = findHold(state, form.dataset.id, form.dataset.hold)
      if (!found || ownedElsewhere(found.hold)) return keep(store, { ...ui, pending: null, error: { holdId: form.dataset.hold, code: 'unavailable' } })
      const reason = String(form.elements.reason.value ?? '').trim()
      if (reason.length < 3) return keep(store, { ...ui, drafts: { ...ui.drafts, [found.hold.id]: reason }, error: { holdId: found.hold.id, code: 'reason' } })
      return keep(store, { ...ui, error: null, pending: { appId: found.app.id, holdId: found.hold.id, reason } })
    },
    // Step two: only after the effect statement is confirmed does the existing action run.
    'confirm-clear-hold': (store, form) => {
      const state = store.getState(), ui = uiOf(store), found = findHold(state, form.dataset.id, form.dataset.hold)
      const pending = ui.pending
      if (!found || ownedElsewhere(found.hold) || !pending || pending.appId !== found.app.id || pending.holdId !== found.hold.id) return keep(store, { ...ui, pending: null, error: { holdId: form.dataset.hold, code: 'unavailable' } })
      if (!form.elements.effect?.checked) return keep(store, { ...ui, error: { holdId: found.hold.id, code: 'effect' } })
      const result = store.clearHold(found.app.id, found.hold.id, pending.reason)
      if (result?.ok === false) return keep(store, { ...uiOf(store), error: { holdId: found.hold.id, code: result.code === 'ACCESS_REASON_REQUIRED' ? 'reason' : 'unavailable' }, pending: result.code === 'ACCESS_REASON_REQUIRED' ? null : pending })
      const { [found.hold.id]: _used, ...drafts } = uiOf(store).drafts
      return keep(store, { ...uiOf(store), pending: null, error: null, drafts })
    },
  },
}

export { emptyEnrollmentUi }
