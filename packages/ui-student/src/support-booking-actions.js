import { SUPPORT_TYPES } from './support-model.js'
import { APPOINTMENTS_PATH, appointmentPath, appointmentsOf, bookingUiOf, emptyBookingUi, slotsOf } from './support-booking-model.js'

/**
 * Booking actions on the connected Support screen (8.27.30). A pick only opens the review; nothing is sent until the
 * student confirms, and each confirmation is one request the platform checks and the office decides. The server answers
 * whether it was taken; a time that was taken meanwhile is refreshed, never assumed. State lives in the host's view state.
 */
const keep = (store, patch) => store.setViewState({ supportBookingUi: { ...bookingUiOf(store.getState()), ...patch } })
const codeOf = (response) => response?.body?.error?.code ?? response?.code ?? 'other'

export const supportBookingBindings = {
  click: {
    'booking-type': async (store, el) => {
      if (!store.getState().remote || !SUPPORT_TYPES.includes(el.dataset.type)) return { ok: false, code: 'NOT_ALLOWED' }
      store.setViewState({ supportBookingUi: { ...emptyBookingUi(), type: el.dataset.type } })
      return store.load()
    },
    'booking-pick': (store, el) => {
      const state = store.getState(), ui = bookingUiOf(state)
      if (!state.remote || !slotsOf(state, ui.type).slots.some((slot) => slot.id === el.dataset.slot)) return { ok: false, code: 'NOT_OFFERED' }
      return keep(store, { slotId: el.dataset.slot, mode: ui.mode === 'reschedule' ? 'reschedule' : 'book', notice: null })
    },
    'booking-reschedule': async (store, el) => {
      const item = appointmentsOf(store.getState()).items.find((candidate) => candidate.id === el.dataset.appointment)
      if (!store.getState().remote || item?.status !== 'confirmed' || item.pending) return { ok: false, code: 'NOT_ALLOWED' }
      store.setViewState({ supportBookingUi: { ...emptyBookingUi(), type: item.type, mode: 'reschedule', appointmentId: item.id } })
      return store.load()
    },
    'booking-cancel': (store, el) => {
      const item = appointmentsOf(store.getState()).items.find((candidate) => candidate.id === el.dataset.appointment)
      if (!store.getState().remote || !item || !['requested', 'confirmed'].includes(item.status) || item.pending) return { ok: false, code: 'NOT_ALLOWED' }
      return keep(store, { mode: item.status === 'confirmed' ? 'cancel' : 'withdraw', appointmentId: item.id, slotId: null, notice: null })
    },
    'booking-back': (store) => keep(store, { mode: null, appointmentId: null, slotId: null }),
    'booking-confirm': async (store) => {
      const state = store.getState(), ui = bookingUiOf(state)
      if (!state.remote || !ui.mode) return { ok: false, code: 'NOT_CONFIRMED' }
      const slot = ui.slotId ? slotsOf(state, ui.type).slots.find((item) => item.id === ui.slotId) : null
      const appointment = ui.appointmentId ? appointmentsOf(state).items.find((item) => item.id === ui.appointmentId) : null
      let path, body, done
      if (ui.mode === 'book' && slot) { path = APPOINTMENTS_PATH; body = { type: ui.type, slotId: slot.id, confirmed: true }; done = { kind: 'booked', type: ui.type, at: slot.startAt } }
      else if (ui.mode === 'reschedule' && slot && appointment) { path = appointmentPath(appointment.id, 'reschedule'); body = { slotId: slot.id, confirmed: true }; done = { kind: 'reschedule', type: appointment.type, at: slot.startAt } }
      else if (['cancel', 'withdraw'].includes(ui.mode) && appointment) { path = appointmentPath(appointment.id, 'cancel'); body = { confirmed: true }; done = { kind: ui.mode === 'withdraw' ? 'withdrawn' : 'cancel', type: appointment.type, at: appointment.slot.startAt } }
      if (!path) return { ok: false, code: 'NOT_CONFIRMED' }
      const response = await store.change(path, body, 'POST')
      if ([201, 202].includes(response?.status)) { store.setViewState({ supportBookingUi: { ...emptyBookingUi(), type: ui.type, notice: done } }); return response }
      // Refused: nothing changed. A time that was taken is dropped by re-reading the open times.
      store.setViewState({ supportBookingUi: { ...emptyBookingUi(), type: ui.type, notice: { kind: 'refused', code: codeOf(response) } } })
      await store.load()
      return response
    },
  },
}
