import { routeLabel } from '@highered/ui-kernel'
import { acceptanceText } from './acceptance-copy.js'
import { MOBILE_MESSAGES } from './mobile-copy.js'
import { addDays, clockNow, clockText, formattersFor, itemsOn, plainDayText, todayKey } from './schedule-model.js'
import { moneyOf } from './money-model.js'
import { degreeOf } from './degree-model.js'
import { plainOf } from './schedule-copy.js'
import { offerState } from './acceptance-model.js'

/**
 * The student's mobile home (8.27.28): five condensed cards, each the summary of a screen the student already has, built from
 * the same models those screens use, so a card never shows a figure its screen does not. The assistant answers each card's
 * suggested question (logic.js CARD_KINDS); it explains and proposes, and any change still needs the student's confirmation (G-037).
 *
 * Access matches the screens: a card names the reads its screen is gated by, so a read the platform denied withholds the card.
 * The student module holds no capability grant for these screens, so no card declares `grant`.
 */
const say = (state, id, values) => acceptanceText(state, `mobile.${id}`, values)
const label = (id) => routeLabel(`mobile.${id}`, { 'en-US': MOBILE_MESSAGES['en-US'][`mobile.${id}`], 'es-US': MOBILE_MESSAGES['es-US'][`mobile.${id}`] })

const NEXT_DAYS = 7
/** The next class from now, today or within the next week, as one line in the student's language, time zone and clock. */
export const nextClassSummary = (state) => {
  const today = todayKey(state), now = clockNow(state), locale = formattersFor(state).locale
  for (let offset = 0; offset <= NEXT_DAYS; offset++) {
    const day = addDays(today, offset)
    const found = itemsOn(state, day).find((item) => item.kind === 'class' && (offset > 0 || item.start >= now))
    if (found) return offset === 0
      ? say(state, 'next-class.today', { title: found.title, time: clockText(found.start, locale) })
      : say(state, 'next-class.later', { title: found.title, day: plainDayText(state, day, { weekday: 'long', month: 'short', day: 'numeric' }), time: clockText(found.start, locale) })
  }
  return say(state, 'next-class.none')
}

export const balanceSummary = (state) => {
  const model = moneyOf(state)
  if (!model) return say(state, 'balance.unavailable')
  const amount = plainOf(formattersFor(state).currency(model.balanceCents / 100, 'USD'))
  if (model.balanceCents <= 0) return say(state, 'balance.zero')
  return model.dueOn ? say(state, 'balance.due', { amount, date: plainDayText(state, model.dueOn, { month: 'long', day: 'numeric' }) }) : say(state, 'balance.noDue', { amount })
}

/** The offer, from the same record as the offer on Registration and events: the answer date and deposit while it is open, otherwise where it stands. */
export const offerSummary = (state) => {
  const acc = state.acceptance, status = offerState(acc, Date.parse(state.scheduleNow ?? new Date().toISOString()))
  if (status !== 'open') return say(state, `offer.${['accepted', 'declined', 'expired'].includes(status) ? status : 'none'}`)
  const format = formattersFor(state)
  return say(state, 'offer.open', { deadline: plainOf(format.date(acc.deadline, { dateStyle: 'long' })), deposit: plainOf(format.currency(acc.depositCents / 100, 'USD')) })
}

export const decisionSummary = (state) => say(state, 'decision.count', { count: (state.proposals || []).filter((item) => item.subjectIsYou && item.status === 'pending').length })

export const degreeSummary = (state) => {
  const degree = degreeOf(state)
  return degree ? say(state, 'degree.left', { credits: degree.creditsLeft }) : say(state, 'degree.unavailable')
}

/** The module's `mobile` declaration. `reads` are the unit ids of the student's own screens (STUDENT_READS). */
export const studentMobile = (reads, scheduleRead) => Object.freeze({
  cards: Object.freeze([
    { id: 'next-class', route: 'schedule', title: label('next-class.title'), summary: nextClassSummary, questions: [label('next-class.question')], reads: [scheduleRead] },
    { id: 'balance', route: 'money', title: label('balance.title'), summary: balanceSummary, questions: [label('balance.question')], reads: [reads.balance] },
    { id: 'offer', route: 'registration', title: label('offer.title'), summary: offerSummary, questions: [label('offer.question')], reads: [reads.offer] },
    { id: 'decision', route: 'requests', title: label('decision.title'), summary: decisionSummary, questions: [label('decision.question')], reads: [reads.requests] },
    { id: 'degree', route: 'progress', title: label('degree.title'), summary: degreeSummary, questions: [label('degree.question')], reads: [reads.progress] },
  ]),
})
