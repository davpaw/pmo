import { createFormatters } from '@highered/shared-ui'
import { readPreferences } from '@highered/shared-personalization'
import { DATED_EVENTS, ENROLLED_CLASSES, scheduleGroupFor } from './data.js'
import { plainOf, scheduleMessage } from './schedule-copy.js'

/**
 * The student's day and week, built from what the module already holds: the enrolled classes, the registration dates,
 * the appointments and the decision deadlines of the student's open requests. Dates are ISO day keys (YYYY-MM-DD) in the
 * student's time zone; class and appointment times are the campus wall clock (HH:MM).
 */
const DAY_TOKENS = ['Su', 'M', 'Tu', 'W', 'Th', 'F', 'Sa']
const DAY_MS = 86400000
const parseDay = (key) => new Date(`${key}T00:00:00Z`)

export const addDays = (key, count) => new Date(parseDay(key).getTime() + count * DAY_MS).toISOString().slice(0, 10)
export const weekdayOf = (key) => parseDay(key).getUTCDay()

const preferencesOf = (state) => state.preferences ?? readPreferences()
export const formattersFor = (state) => createFormatters(preferencesOf(state))

/** The day and the HH:MM clock of an instant in the student's time zone. */
const localParts = (instant, timeZone) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(instant)).map((part) => [part.type, part.value]))
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` }
}

/** A day key as plain text in the student's locale (for messages and assistant answers, which escape once themselves). */
export const plainDayText = (state, key, options = { weekday: 'long', month: 'short', day: 'numeric' }) => plainOf(formattersFor(state).date(key, options))

/** The student's today, from the clock the host last gave the module and the student's time zone. */
export const todayKey = (state) => localParts(state.scheduleNow ?? new Date().toISOString(), formattersFor(state).timeZone).day

/** The day on screen: the one the student moved to, else today. */
export const shownDay = (state) => state.scheduleDate ?? todayKey(state)

/**
 * The first day of the week for the student's locale (Intl week data from shared-personalization's locale), Monday
 * when the locale gives none.
 */
export const firstWeekday = (locale) => {
  try {
    const intl = new Intl.Locale(locale)
    const first = (intl.getWeekInfo?.() ?? intl.weekInfo)?.firstDay
    return Number.isInteger(first) && first >= 1 && first <= 7 ? first % 7 : 1
  } catch { return 1 }
}
export const weekDays = (key, locale) => {
  const start = addDays(key, -((weekdayOf(key) - firstWeekday(locale) + 7) % 7))
  return Array.from({ length: 7 }, (_, index) => addDays(start, index))
}

const DUE = /^(\d+)([hd])$/
/** Decision deadlines of the student's own pending requests: when they were asked plus the due time. */
const requestEvents = (state, timeZone) => (state.proposals || []).flatMap((proposal) => {
  const due = DUE.exec(String(proposal.due ?? ''))
  if (!proposal.subjectIsYou || proposal.status !== 'pending' || !due || !proposal.requestedAt) return []
  const at = new Date(new Date(proposal.requestedAt).getTime() + Number(due[1]) * (due[2] === 'h' ? 3600000 : DAY_MS))
  if (!Number.isFinite(at.getTime())) return []
  const { day, time } = localParts(at, timeZone)
  return [{ id: `request-${proposal.id}`, kind: 'request', day, start: time, title: scheduleMessage(state, 'event.request', { title: proposal.title }), place: '' }]
})

/** Every dated event the student can see, in date order. Class meetings are not events: they repeat weekly. */
export const eventsFor = (state) => {
  const today = todayKey(state), timeZone = formattersFor(state).timeZone
  const fixed = DATED_EVENTS.map((event) => ({
    id: event.id, kind: event.kind, day: addDays(today, event.offsetDays), start: event.start ?? '', end: event.end ?? '',
    title: scheduleMessage(state, `event.${event.id}`), place: event.place ? scheduleMessage(state, `place.${event.place}`) : '',
  }))
  return [...fixed, ...requestEvents(state, timeZone)].sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start))
}

/** What is on one day: all-day items first, then by start time. */
export const itemsOn = (state, key, events = eventsFor(state)) => {
  const token = DAY_TOKENS[weekdayOf(key)]
  const classes = ENROLLED_CLASSES.filter((item) => item.days.includes(token)).map((item) => ({ id: item.id, kind: 'class', day: key, start: item.start, end: item.end, title: `${item.code} · ${item.title}`, place: item.place }))
  return [...classes, ...events.filter((event) => event.day === key)].sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title))
}

/** The registration window closes at the end of its last day; the choice is open until then. */
export const registrationOpen = (state) => {
  const closes = eventsFor(state).find((event) => event.id === 'registration-closes')
  return Boolean(closes) && todayKey(state) <= closes.day
}

export const hasOptions = (state) => scheduleGroupFor(state).options.length > 0

/** Clock text for a campus wall-clock time in the student's locale. */
export const clockText = (value, locale) => (/^\d{2}:\d{2}$/.test(String(value)) ? new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: 'UTC' }).format(new Date(`2000-01-01T${value}:00Z`)) : '')

/** The one-line time range of an item, or the all-day label. */
export const timeRange = (state, item) => {
  const { locale } = formattersFor(state)
  if (!item.start) return scheduleMessage(state, 'schedule.allDay')
  return item.end ? `${clockText(item.start, locale)}–${clockText(item.end, locale)}` : clockText(item.start, locale)
}

/** Plain-text lines for a day, for the assistant: time and title, in the student's language. */
export const dayLines = (state, key) => itemsOn(state, key).map((item) => (item.start
  ? scheduleMessage(state, 'assistant.line', { time: clockText(item.start, formattersFor(state).locale), title: item.title })
  : scheduleMessage(state, 'assistant.lineAllDay', { title: item.title })))
