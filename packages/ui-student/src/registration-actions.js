import { ACTION_PATHS } from './connected-actions.js'
import { emptyRegistrationUi, generatedOf, registrationOf, serverOptionsOf } from './registration-model.js'
import { registrationUiOf } from './registration-view.js'
import { scheduleGroupFor } from './data.js'

/**
 * Picking an option opens a confirmation that states the effect; saving it is the module's choose-option action. Picking
 * and cancelling only change what is shown. Connected, the options are the college's, and saving is the existing
 * schedule-plan request (a proposal the student confirms under Your requests): it saves a plan and registers nothing.
 */
const keep = (store, ui) => (store.getState().remote ? store.setViewState({ registrationUi: ui }) : store.setRegistrationUi(ui))
const GOAL = 'Save my schedule plan'
const connectedOptions = (state) => { const registration = registrationOf(state); return [...serverOptionsOf(state, registration), ...(generatedOf(state, registration)?.options ?? [])] }

export const registrationBindings = {
  click: {
    'registration-pick': (store, el) => {
      const state = store.getState()
      const options = state.remote ? connectedOptions(state) : scheduleGroupFor(state).options
      if (!options.some((option) => option.id === el.dataset.option)) return { ok: false, code: 'UNKNOWN_OPTION' }
      return keep(store, { ...registrationUiOf(state), pending: el.dataset.option, notice: null })
    },
    'registration-cancel': (store) => { const ui = registrationUiOf(store.getState()); return keep(store, { ...emptyRegistrationUi(), sent: ui.sent, compare: ui.compare, dates: ui.dates, ...(ui.classView ? { classView: ui.classView } : {}) }) },
    // The Schedule screen's list or calendar of my classes. It changes only what is shown.
    'schedule-class-view': (store, el) => { if (!['list', 'calendar'].includes(el.dataset.view)) return { ok: false, code: 'UNKNOWN_VIEW' }; return keep(store, { ...registrationUiOf(store.getState()), classView: el.dataset.view }) },
    // Show or hide the side-by-side table and the full list of dates. They change only what is shown.
    'registration-compare': (store) => { const ui = registrationUiOf(store.getState()); return keep(store, { ...ui, compare: !ui.compare }) },
    'registration-dates': (store) => { const ui = registrationUiOf(store.getState()); return keep(store, { ...ui, dates: !ui.dates }) },
    'registration-plan-send': async (store, el) => {
      const state = store.getState(), ui = registrationUiOf(state), registration = registrationOf(state)
      const option = connectedOptions(state).find((item) => item.id === el.dataset.option)
      if (!state.remote || !registration || !option || ui.pending !== option.id) return { ok: false, code: 'NOT_CONFIRMED' }
      const response = await store.change(ACTION_PATHS.schedulePlan, { payload: { term: registration.term, optionId: option.planId ?? option.id, sections: option.sections, ...(option.credits === null ? {} : { credits: option.credits }) }, goal: GOAL })
      const sent = response?.status === 202, code = response?.body?.error?.code ?? response?.code ?? 'other'
      keep(store, sent ? { pending: null, sent: option.id, notice: { kind: 'sent', id: option.id } } : { ...ui, pending: null, notice: { kind: 'refused', code } })
      return sent ? { ok: true } : { ok: false, code }
    },
  },
}
