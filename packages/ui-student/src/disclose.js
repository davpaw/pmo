/**
 * Show or hide a block on request (step 8.2.38): the saved-details preview on My profile and the whole form on Preferences. The
 * choice only changes what is shown. In the demonstration it is the module's Home-card state; connected, it is the host's view state.
 */
export const DISCLOSE = Object.freeze(['preview', 'prefs'])
export const isOpen = (state, id) => Boolean(state.remote ? state.viewState?.open?.[id] : state.homeOpen?.[id])
export const discloseBindings = {
  click: {
    disclose: (store, el) => {
      const id = el.dataset.card
      if (!DISCLOSE.includes(id)) return { ok: false, code: 'UNKNOWN_CARD' }
      const state = store.getState()
      return state.remote ? store.setViewState({ open: { ...state.viewState?.open, [id]: !state.viewState?.open?.[id] } }) : store.toggleHomeCard(id)
    },
  },
}
