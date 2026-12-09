import { STUDENT } from './data.js'

/**
 * The acceptance journey as pure functions, mirroring the rules the owners enforce (enrollment acceptance and onboarding
 * tasks, the dorms housing-preference unit). The screens only ask and show; nothing here reads the DOM or the clock.
 * A housing preference is a request, never a room assignment. The student's number is kept only for the reminder opt-in
 * and is never part of anything a read would show.
 */
export const DAY_MS = 86400000
export const DEMO_OFFER = Object.freeze({ id: 'offer-demo', depositCents: 50000, deadlineDays: 14 })
export const WORDING_VERSION = 'sms-reminders-v1'
export const HOUSING_PURPOSE = 'housing-assignment-request'
export const SLEEP = Object.freeze(['early', 'flexible', 'late'])
export const GUESTS = Object.freeze(['rarely', 'sometimes', 'often'])
export const MAX_RANKS = 3
export const MOBILE = /^\+[1-9]\d{7,14}$/
/** Residence names are records, not copy; the ids are what a request carries. */
export const RESIDENCES = Object.freeze([
  { id: 'oak-hall', name: 'Oak Hall' }, { id: 'elm-house', name: 'Elm House' },
  { id: 'river-court', name: 'River Court' }, { id: 'cedar-lodge', name: 'Cedar Lodge' },
])

const iso = (ms) => new Date(ms).toISOString()

/** The seeded demo offer, due `deadlineDays` after the clock the module was given. */
export const initialAcceptance = (nowIso) => {
  const deadline = iso(Date.parse(nowIso) + DEMO_OFFER.deadlineDays * DAY_MS)
  return { offerId: DEMO_OFFER.id, depositCents: DEMO_OFFER.depositCents, deadline, status: 'open', respondedAt: null, tasks: {}, sms: { active: false, number: null, history: [] }, housing: { skipped: false, request: null } }
}

/** An open offer past its deadline is expired; nothing else changes the stored status. */
export const offerState = (acc, nowMs) => {
  if (!acc) return 'none'
  return acc.status === 'open' && !(Date.parse(acc.deadline) > nowMs) ? 'expired' : acc.status
}

/** Each task as the student sees it: an unfinished task past its date is overdue. */
export const tasksView = (acc, nowMs) => {
  if (!acc || offerState(acc, nowMs) !== 'accepted') return []
  return ['deposit', 'housing'].filter((id) => acc.tasks[id]).map((id) => {
    const task = acc.tasks[id]
    return { id, dueAt: task.dueAt, status: task.status === 'open' && !(Date.parse(task.dueAt) > nowMs) ? 'overdue' : task.status }
  })
}

const refuse = (code, errors = {}) => ({ ok: false, code, errors })

/** Checks the optional SMS opt-in: a yes needs a mobile number in international form. A no records nothing. */
export const checkSms = ({ on, number }) => {
  if (!on) return { ok: true, sms: null }
  const clean = String(number ?? '').replace(/[\s().-]/g, '')
  return MOBILE.test(clean) ? { ok: true, sms: { number: clean, wordingVersion: WORDING_VERSION } } : refuse('SMS_OPT_IN_INVALID', { smsNumber: 'invalid' })
}

const grant = (acc, sms, at) => ({ ...acc, sms: { active: true, number: sms.number, history: [...acc.sms.history, { type: 'granted', at, wordingVersion: sms.wordingVersion }] } })

/** Accept or decline. Declining closes everything; accepting opens the deposit and housing tasks due at the deadline. */
export const respond = (acc, { decision, smsOn = false, smsNumber = '' }, nowMs) => {
  if (!acc || offerState(acc, nowMs) !== 'open') return refuse('OFFER_RESPONSE_INVALID')
  if (!['accept', 'decline'].includes(decision)) return refuse('OFFER_RESPONSE_INVALID')
  const at = iso(nowMs)
  if (decision === 'decline') return { ok: true, acceptance: { ...acc, status: 'declined', respondedAt: at, tasks: {} } }
  const checked = checkSms({ on: smsOn, number: smsNumber })
  if (!checked.ok) return checked
  let next = { ...acc, status: 'accepted', respondedAt: at, tasks: { deposit: { status: 'open', dueAt: acc.deadline }, housing: { status: 'open', dueAt: acc.deadline } } }
  if (checked.sms) next = grant(next, checked.sms, at)
  return { ok: true, acceptance: next }
}

/** Turns the reminder opt-in on (with a number) or off later; the history keeps both events. */
export const setSms = (acc, { on, number }, nowMs) => {
  if (!acc || offerState(acc, nowMs) !== 'accepted') return refuse('OFFER_RESPONSE_INVALID')
  const at = iso(nowMs)
  if (!on) return acc.sms.active ? { ok: true, acceptance: { ...acc, sms: { ...acc.sms, active: false, history: [...acc.sms.history, { type: 'revoked', at }] } } } : refuse('SMS_OPT_IN_NOT_ACTIVE')
  const checked = checkSms({ on: true, number })
  return checked.ok ? { ok: true, acceptance: grant(acc, checked.sms, at) } : checked
}

/** The housing form's values, read from FormData-like entries. Unknown fields are ignored. */
export const housingValues = (form) => ({
  sleep: String(form.get('sleep') ?? ''), guests: String(form.get('guests') ?? ''), cleanliness: String(form.get('cleanliness') ?? ''),
  smokes: String(form.get('smokes') ?? ''), needsAccessibleRoom: form.get('needsAccessibleRoom') === 'on', accessibleRoomConsent: form.get('accessibleRoomConsent') === 'on',
  ranks: [form.get('rank1'), form.get('rank2'), form.get('rank3')].map((value) => String(value ?? '')).filter(Boolean),
})

/** Errors by field; empty when the request can be saved. */
export const checkHousing = (values) => {
  const errors = {}
  if (!SLEEP.includes(values.sleep)) errors.sleep = 'required'
  if (!GUESTS.includes(values.guests)) errors.guests = 'required'
  if (!/^[1-5]$/.test(String(values.cleanliness))) errors.cleanliness = 'invalid'
  if (!['yes', 'no'].includes(values.smokes)) errors.smokes = 'required'
  if (values.needsAccessibleRoom && !values.accessibleRoomConsent) errors.accessibleRoomConsent = 'consent'
  const ranks = values.ranks ?? []
  if (ranks.length > MAX_RANKS || new Set(ranks).size !== ranks.length) errors.ranks = 'duplicate'
  else if (!ranks.every((id) => RESIDENCES.some((residence) => residence.id === id))) errors.ranks = 'invalid'
  return errors
}

/** Saves the request and completes the housing task with an evidence reference, as the owners do. */
export const saveHousing = (acc, values, nowMs) => {
  if (!acc || offerState(acc, nowMs) !== 'accepted' || !acc.tasks.housing) return refuse('OFFER_RESPONSE_INVALID')
  const errors = checkHousing(values)
  if (Object.keys(errors).length) return refuse('PREFERENCE_INVALID', errors)
  const at = iso(nowMs)
  const request = { purpose: HOUSING_PURPOSE, sleep: values.sleep, guests: values.guests, cleanliness: Number(values.cleanliness), smokes: values.smokes === 'yes', needsAccessibleRoom: values.needsAccessibleRoom, ranks: [...values.ranks], status: 'requested', requestedAt: at }
  const evidenceRef = `housing-preference:${STUDENT.id}:${at}`
  return { ok: true, acceptance: { ...acc, housing: { skipped: false, request }, tasks: { ...acc.tasks, housing: { ...acc.tasks.housing, status: 'completed', evidenceRef, at } } } }
}

/** Skipping leaves the task open for later; it only hides the form's prompt. */
export const skipHousing = (acc, nowMs) => (acc && offerState(acc, nowMs) === 'accepted' && acc.tasks.housing?.status === 'open'
  ? { ok: true, acceptance: { ...acc, housing: { ...acc.housing, skipped: true } } } : refuse('OFFER_RESPONSE_INVALID'))

/** Whole days left until a date, rounded up; negative once past. */
export const daysUntil = (iso8601, nowMs) => Math.ceil((Date.parse(iso8601) - nowMs) / DAY_MS)
