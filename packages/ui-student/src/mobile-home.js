import { routeLabel } from '@highered/ui-kernel'
import { acceptanceText } from './acceptance-copy.js'
import { MOBILE_MESSAGES } from './mobile-copy.js'
import { requestResources } from '@highered/ui-requests'
import { addDays, clockNow, clockText, formattersFor, inStudentZone, itemsOn, plainDayText, todayKey, weekdayOf } from './schedule-model.js'
import { OFFER_UNIT, dataOf } from './connected-actions.js'
import { acceptanceFromRead } from './connected-offer.js'
import { campusZoneOf } from './schedule-server-detail.js'
import { moneyOf } from './money-model.js'
import { degreeOf } from './degree-model.js'
import { plainOf } from './schedule-copy.js'
import { offerState } from './acceptance-model.js'

/**
 * The student's mobile home (8.27.28): five condensed cards, each the summary of a screen the student already has, built from
 * the same models those screens use, so a card never shows a figure its screen does not. The assistant answers each card's
 * suggested question (logic.js CARD_KINDS); it explains and proposes, and any change still needs the student's confirmation (G-037).
 *
 * Connected (8.27.54): every card is drawn from the field the platform returned for the signed-in student (the schedule, account,
 * offer, proposals and degree audit reads the connected Home loads quietly), never from demonstration state. A read that is not
 * loaded, or the platform holds nothing for, gives an honest "not available" or "none" line, not a demonstration figure. Only a
 * demonstration host labels its figures as demonstration data.
 *
 * Access matches the screens: a card names the reads its screen is gated by, so a read the platform denied withholds the card.
 * The student module holds no capability grant for these screens, so no card declares `grant`.
 */
const say = (state, id, values) => acceptanceText(state, `mobile.${id}`, values)
const label = (id) => routeLabel(`mobile.${id}`, { 'en-US': MOBILE_MESSAGES['en-US'][`mobile.${id}`], 'es-US': MOBILE_MESSAGES['es-US'][`mobile.${id}`] })

const NEXT_DAYS = 7
export const SCHEDULE_UNIT = 'highered.registration.schedule'
const WEEKDAY_TOKENS = ['Su', 'M', 'Tu', 'W', 'Th', 'F', 'Sa']
const CLOCK = /^\d{2}:\d{2}$/

/** Connected when the host holds platform reads (the connected host always has `resources`); the demonstration host never does. */
const isConnected = (state) => Boolean(state.resources)
/** Only a demonstration host says its figures are demonstration; a connected card never carries the label. */
const finish = (state, summary) => (isConnected(state) ? summary : say(state, 'demonstration', { summary }))

const lineOf = (state, day, time, title) => {
  const today = todayKey(state), locale = formattersFor(state).locale
  return day === today
    ? say(state, 'next-class.today', { title, time: clockText(time, locale) })
    : say(state, 'next-class.later', { title, day: plainDayText(state, day, { weekday: 'long', month: 'short', day: 'numeric' }), time: clockText(time, locale) })
}

/** The demonstration's next class from now, today or within the next week. */
const demoNextClass = (state) => {
  const today = todayKey(state), now = clockNow(state)
  for (let offset = 0; offset <= NEXT_DAYS; offset++) {
    const day = addDays(today, offset)
    const found = itemsOn(state, day).find((item) => item.kind === 'class' && (offset > 0 || item.start >= now))
    if (found) return lineOf(state, day, found.start, found.title)
  }
  return say(state, 'next-class.none')
}

/**
 * The connected next class: the earliest meeting of the student's own schedule read (days, start, course) from now to a week on,
 * in the student's time zone when the college recorded its campus zone, otherwise at the college's clock as the read gives it.
 */
const serverNextClass = (state) => {
  const data = dataOf(state, SCHEDULE_UNIT)
  if (!data) return say(state, 'next-class.unavailable')
  if (data.found === false) return say(state, 'next-class.noSchedule')
  const today = todayKey(state), now = clockNow(state), last = addDays(today, NEXT_DAYS), campus = campusZoneOf(data)
  const meetings = (Array.isArray(data.meetings) ? data.meetings : []).filter((item) => item && CLOCK.test(item.start ?? '') && Array.isArray(item.days) && String(item.courseId ?? '').trim())
  const found = []
  for (let offset = -1; offset <= NEXT_DAYS + 1; offset++) {
    const campusDay = addDays(today, offset)
    for (const item of meetings) {
      if (!item.days.includes(WEEKDAY_TOKENS[weekdayOf(campusDay)])) continue
      const when = campus ? inStudentZone(state, campusDay, item.start, item.end, campus.zone) : { day: campusDay, start: item.start }
      if (when.day < today || when.day > last || (when.day === today && when.start < now)) continue
      found.push({ day: when.day, start: when.start, title: String(item.courseId).trim() })
    }
  }
  found.sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start))
  return found.length ? lineOf(state, found[0].day, found[0].start, found[0].title) : say(state, 'next-class.none')
}

/** The next class from now, today or within the next week, as one line in the student's language, time zone and clock. */
export const nextClassSummary = (state) => finish(state, isConnected(state) ? serverNextClass(state) : demoNextClass(state))

export const balanceSummary = (state) => {
  const model = moneyOf(state)
  if (!model) return finish(state, say(state, 'balance.unavailable'))
  const amount = plainOf(formattersFor(state).currency(model.balanceCents / 100, 'USD'))
  if (model.balanceCents <= 0) return finish(state, say(state, 'balance.zero'))
  return finish(state, model.dueOn ? say(state, 'balance.due', { amount, date: plainDayText(state, model.dueOn, { month: 'long', day: 'numeric' }) }) : say(state, 'balance.noDue', { amount }))
}

const offerLine = (state, acc, status) => {
  if (status !== 'open') return say(state, `offer.${['accepted', 'declined', 'expired'].includes(status) ? status : 'none'}`)
  const format = formattersFor(state)
  return say(state, 'offer.open', { deadline: plainOf(format.date(acc.deadline, { dateStyle: 'long' })), deposit: plainOf(format.currency(acc.depositCents / 100, 'USD')) })
}

/**
 * The offer, from the same record as the offer on Registration and events: the answer date and deposit while it is open, otherwise where it stands.
 * Connected, that record is the enrollment offer read; a server that says expired is expired even when this clock is a moment behind.
 */
export const offerSummary = (state) => {
  const now = Date.parse(state.scheduleNow ?? new Date().toISOString())
  if (!isConnected(state)) return finish(state, offerLine(state, state.acceptance, offerState(state.acceptance, now)))
  const data = dataOf(state, OFFER_UNIT)
  if (!data) return say(state, 'offer.unavailable')
  if (data.found === false) return say(state, 'offer.none')
  const acc = acceptanceFromRead(data)
  if (!acc) return say(state, 'offer.unavailable')
  return offerLine(state, acc, data.status === 'expired' ? 'expired' : offerState(acc, now))
}

/** Requests the platform holds for the student that are waiting for a person to decide them; the demonstration counts its own. */
export const decisionSummary = (state) => {
  if (!isConnected(state)) return finish(state, say(state, 'decision.count', { count: (state.proposals || []).filter((item) => item.subjectIsYou && item.status === 'pending').length }))
  const data = dataOf(state, requestResources.proposals.id)
  if (!data || !Array.isArray(data.proposals)) return say(state, 'decision.unavailable')
  return say(state, 'decision.count', { count: data.proposals.filter((item) => item?.status === 'awaiting_approval').length })
}

export const degreeSummary = (state) => {
  const degree = degreeOf(state)
  return finish(state, degree ? say(state, 'degree.left', { credits: degree.creditsLeft }) : say(state, 'degree.unavailable'))
}

/** The module's `mobile` declaration. `reads` are the unit ids of the student's own screens (STUDENT_READS). */
export const studentMobile = (reads, scheduleRead) => Object.freeze({
  cards: Object.freeze([
    { id: 'next-class', route: 'schedule', title: label('next-class.title'), summary: nextClassSummary, questions: [label('next-class.question')], reads: [scheduleRead] },
    { id: 'balance', route: 'money', title: label('balance.title'), summary: balanceSummary, questions: [label('balance.question')], reads: [reads.balance] },
    { id: 'offer', route: 'registration', title: label('offer.title'), summary: offerSummary, questions: [label('offer.question')], reads: [reads.offer] },
    { id: 'decision', route: 'requests', title: label('decision.title'), summary: decisionSummary, questions: [label('decision.question')], reads: [reads.requests, requestResources.proposals.id] },
    { id: 'degree', route: 'progress', title: label('degree.title'), summary: degreeSummary, questions: [label('degree.question')], reads: [reads.progress] },
  ]),
})
