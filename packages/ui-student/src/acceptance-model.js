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
/** The demo's stand-in for a stored photo: a reference, never an image or a URL. */
export const SAMPLE_PHOTO_REF = 'photos/demo/sample-student.jpg'
const PHOTO_REF = /^[A-Za-z0-9][A-Za-z0-9:_./-]{2,199}$/
export const TASK_IDS = Object.freeze(['deposit', 'housing', 'student-id', 'meal-plan'])
/** The plans on offer; the same records the dining owner publishes. Prices are cents. */
export const PLAN_CATALOG = Object.freeze([
  { id: 'commuter-50', name: 'Commuter 50', swipes: 50, flexCents: 10000, priceCents: 60000 },
  { id: 'block-120', name: 'Block 120', swipes: 120, flexCents: 15000, priceCents: 240000 },
  { id: 'block-160', name: 'Block 160', swipes: 160, flexCents: 20000, priceCents: 300000 },
  { id: 'unlimited', name: 'Unlimited', swipes: 400, flexCents: 20000, priceCents: 330000 },
])
/** Residence names are records, not copy; the ids are what a request carries. */
export const RESIDENCES = Object.freeze([
  { id: 'oak-hall', name: 'Oak Hall' }, { id: 'elm-house', name: 'Elm House' },
  { id: 'river-court', name: 'River Court' }, { id: 'cedar-lodge', name: 'Cedar Lodge' },
])

const iso = (ms) => new Date(ms).toISOString()

/** The seeded demo offer, due `deadlineDays` after the clock the module was given. */
export const initialAcceptance = (nowIso) => {
  const deadline = iso(Date.parse(nowIso) + DEMO_OFFER.deadlineDays * DAY_MS)
  return { offerId: DEMO_OFFER.id, depositCents: DEMO_OFFER.depositCents, deadline, status: 'open', respondedAt: null, tasks: {}, sms: { active: false, number: null, history: [] }, housing: { skipped: false, request: null }, idCard: null, mealPlan: null }
}

/** An open offer past its deadline is expired; nothing else changes the stored status. */
export const offerState = (acc, nowMs) => {
  if (!acc) return 'none'
  return acc.status === 'open' && !(Date.parse(acc.deadline) > nowMs) ? 'expired' : acc.status
}

/** Each task as the student sees it: an unfinished task past its date is overdue. */
export const tasksView = (acc, nowMs) => {
  if (!acc || offerState(acc, nowMs) !== 'accepted') return []
  return TASK_IDS.filter((id) => acc.tasks[id]).map((id) => {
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
  let next = { ...acc, status: 'accepted', respondedAt: at, tasks: Object.fromEntries(TASK_IDS.map((id) => [id, { status: 'open', dueAt: acc.deadline }])) }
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

const completeTask = (acc, id, evidenceRef, at) => ({ ...acc.tasks, [id]: { ...acc.tasks[id], status: 'completed', evidenceRef, at } })

/** A first student ID request with a photo reference, once. The card starts at awaiting-photo; only the ID office moves it on. */
export const requestIdCard = (acc, { photoRef }, nowMs) => {
  if (!acc || offerState(acc, nowMs) !== 'accepted' || !acc.tasks['student-id']) return refuse('OFFER_RESPONSE_INVALID')
  if (acc.idCard) return refuse('FIRST_CARD_EXISTS')
  if (!PHOTO_REF.test(photoRef || '') || /:\/\/|^data:/i.test(photoRef)) return refuse('FIRST_CARD_INVALID', { photo: 'invalid' })
  const at = iso(nowMs)
  return { ok: true, acceptance: { ...acc, idCard: { stage: 'awaiting-photo', photoRef, requestedAt: at }, tasks: completeTask(acc, 'student-id', `student-id-request:${STUDENT.id}:${at}`, at) } }
}

/** One plan choice, replaced by choosing again until the offer deadline. A request, never a charge. */
export const choosePlan = (acc, { planId }, nowMs) => {
  if (!acc || offerState(acc, nowMs) !== 'accepted' || !acc.tasks['meal-plan'] || !(Date.parse(acc.deadline) > nowMs)) return refuse('OFFER_RESPONSE_INVALID')
  const plan = PLAN_CATALOG.find((item) => item.id === planId)
  if (!plan) return refuse('PLAN_NOT_OFFERED', { plan: 'invalid' })
  const at = iso(nowMs)
  const mealPlan = { planId: plan.id, priceCents: plan.priceCents, housingStatus: acc.housing.request ? 'housed' : 'unknown', chosenAt: at }
  return { ok: true, acceptance: { ...acc, mealPlan, tasks: completeTask(acc, 'meal-plan', `meal-plan-choice:${STUDENT.id}:${at}`, at) } }
}

/** A notice turns "due soon" this many days before the date; a constant here until setup can override it. */
export const DUE_SOON_DAYS = 7
const levelOf = (dueAt, nowMs) => (!(Date.parse(dueAt) > nowMs) ? 'overdue' : daysUntil(dueAt, nowMs) <= DUE_SOON_DAYS ? 'soon' : 'later')

/**
 * What is pending and when, for the Registration and important events widget, the Home notice and the assistant: the open
 * offer, then each unfinished task. Finished and declined items leave the list; an expired offer stays as one marked line.
 * `days` is whole days left (negative once past) and `level` is later, soon or overdue.
 */
export const dueNotices = (acc, nowMs) => {
  const status = offerState(acc, nowMs)
  if (status === 'none' || status === 'declined') return []
  if (status === 'expired') return [{ id: 'offer', level: 'expired', dueAt: acc.deadline, days: daysUntil(acc.deadline, nowMs) }]
  if (status === 'open') return [{ id: 'offer', level: levelOf(acc.deadline, nowMs), dueAt: acc.deadline, days: daysUntil(acc.deadline, nowMs) }]
  return tasksView(acc, nowMs).filter((task) => task.status !== 'completed' && task.status !== 'closed')
    .map((task) => ({ id: task.id, level: levelOf(task.dueAt, nowMs), dueAt: task.dueAt, days: daysUntil(task.dueAt, nowMs) }))
}
