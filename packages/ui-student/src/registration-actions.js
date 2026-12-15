import { emptyRegistrationUi } from './registration-model.js'
import { registrationUiOf } from './registration-view.js'
import { scheduleGroupFor } from './data.js'

/**
 * Picking an option opens a confirmation that states the effect; saving it is the module's choose-option action. Picking
 * and cancelling only change what is shown.
 */
const keep = (store, ui) => (store.getState().remote ? store.setViewState({ registrationUi: ui }) : store.setRegistrationUi(ui))

export const registrationBindings = {
  click: {
    'registration-pick': (store, el) => {
      const state = store.getState()
      if (!scheduleGroupFor(state).options.some((option) => option.id === el.dataset.option)) return { ok: false, code: 'UNKNOWN_OPTION' }
      return keep(store, { ...registrationUiOf(state), pending: el.dataset.option })
    },
    'registration-cancel': (store) => keep(store, emptyRegistrationUi()),
  },
}
