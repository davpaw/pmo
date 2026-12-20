// Test helper (8.27.60): the Schedule screen opens on the class list; tests of the calendar open it first, as a student would.
export const showCalendar = (store) => {
  const state = store.getState(), ui = { ...(state.resources ? state.viewState?.registrationUi : state.registrationUi), classView: 'calendar' }
  return state.remote ? store.setViewState({ registrationUi: ui }) : store.setRegistrationUi(ui)
}
