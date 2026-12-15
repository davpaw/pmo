import { SUPPORT_TYPES } from './support-model.js'

/**
 * The Support screen's booking rules, with no markup (8.27.30). Connected only: the times are the platform's open slots for
 * one kind of support, a booking, a reschedule and a cancel are each a request the student confirms and the office decides,
 * and the student's appointments are what the platform holds for them. Nothing here invents a time: with no slot read there
 * is nothing to offer, and the screen says so. The demonstration offers no times and sends nothing.
 */
export const SLOTS_PATH = '/v1/platform/support-slots'
export const APPOINTMENTS_PATH = '/v1/platform/support-appointments'
export const slotsResource = Object.freeze({ id: 'support-slots', label: 'Open support times', path: `${SLOTS_PATH}?type=${SUPPORT_TYPES[0]}` })
export const appointmentsResource = Object.freeze({ id: 'support-appointments', label: 'Your support appointments', path: APPOINTMENTS_PATH })
export const SUPPORT_BOOKING_READS = Object.freeze([slotsResource, appointmentsResource])

const ID = /^sa-[0-9]{6}$/
export const emptyBookingUi = () => ({ type: SUPPORT_TYPES[0], mode: null, appointmentId: null, slotId: null, notice: null })
export const bookingUiOf = (state) => ({ ...emptyBookingUi(), ...(state.viewState?.supportBookingUi ?? {}) })

/** The path the slots read uses for the kind of support the student is looking at. */
export const slotsPathFor = (type) => `${SLOTS_PATH}?type=${SUPPORT_TYPES.includes(type) ? type : SUPPORT_TYPES[0]}`
export const isSlotsPath = (path) => SUPPORT_TYPES.some((type) => path === slotsPathFor(type))
/** What the connected domain accepts: the slots read for a known type, and the three requests on one's own appointment. */
export const bookingAllows = (path, method) => (method === 'GET' && isSlotsPath(path))
  || (method === 'POST' && (path === APPOINTMENTS_PATH || new RegExp(`^${APPOINTMENTS_PATH}/sa-[0-9]{6}/(reschedule|cancel)$`).test(path)))
export const appointmentPath = (id, action) => (ID.test(String(id)) && ['reschedule', 'cancel'].includes(action) ? `${APPOINTMENTS_PATH}/${id}/${action}` : null)

const bodyOf = (held) => (held?.data?.data ?? held?.data) ?? null
const ready = (held) => ['loaded', 'partial', 'no-result'].includes(held?.status)
export const SLOT_STATES = Object.freeze({ loading: 'loading', ready: 'ready', unavailable: 'unavailable' })

/** The open slots the platform returned for the kind shown, soonest first. The state says whether they were read at all. */
export const slotsOf = (state, type) => {
  const held = state.resources?.[slotsResource.id]
  if (!held || held.status === 'loading') return { state: SLOT_STATES.loading, slots: [] }
  const body = bodyOf(held)
  if (!ready(held) || !Array.isArray(body?.slots) || body.type !== type) return { state: SLOT_STATES.unavailable, slots: [] }
  return { state: SLOT_STATES.ready, slots: body.slots.filter((slot) => slot?.type === type && typeof slot.id === 'string' && Number.isFinite(Date.parse(slot.startAt))).map((slot) => ({ id: slot.id, startAt: slot.startAt, endAt: slot.endAt })).sort((a, b) => a.startAt.localeCompare(b.startAt)) }
}

/** The student's own appointments as the platform holds them, soonest first. */
export const appointmentsOf = (state) => {
  const held = state.resources?.[appointmentsResource.id]
  if (!held || held.status === 'loading') return { state: SLOT_STATES.loading, items: [] }
  const body = bodyOf(held)
  if (!ready(held) || !Array.isArray(body?.appointments)) return { state: SLOT_STATES.unavailable, items: [] }
  return { state: SLOT_STATES.ready, items: body.appointments.filter((item) => item && ID.test(String(item.id)) && SUPPORT_TYPES.includes(item.type) && Number.isFinite(Date.parse(item.slot?.startAt))) }
}
export const upcomingOf = (state) => appointmentsOf(state).items.filter((item) => ['requested', 'confirmed'].includes(item.status))

/** Events for the Schedule screen: the student's requested and confirmed appointments, in the student's time zone. */
export const appointmentEvents = (state, timeZone, localParts, sameZone, text) => upcomingOf(state).map((item) => {
  const from = localParts(item.slot.startAt, timeZone), to = Number.isFinite(Date.parse(item.slot.endAt)) ? localParts(item.slot.endAt, timeZone) : null
  return { id: `support-${item.id}`, kind: 'appointment', day: from.day, start: from.time, end: to && to.day === from.day ? to.time : '', startAt: sameZone ? null : Date.parse(item.slot.startAt), title: text(item), place: '' }
})
