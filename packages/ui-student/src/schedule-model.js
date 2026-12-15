import { createFormatters } from '@highered/shared-ui'
import { readPreferences } from '@highered/shared-personalization'
import { CAMPUS_TIME_ZONE, DATED_EVENTS, ENROLLED_CLASSES, scheduleGroupFor } from './data.js'
import { plainOf, scheduleMessage } from './schedule-copy.js'
import { appointmentEvents } from './support-booking-model.js'
import { acceptanceText } from './acceptance-copy.js'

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

/** The student's clock time now (HH:MM) in the student's time zone. */
export const clockNow = (state) => localParts(state.scheduleNow ?? new Date().toISOString(), formattersFor(state).timeZone).time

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
    id: event.id, kind: event.kind, ...inStudentZone(state, addDays(today, event.offsetDays), event.start ?? '', event.end ?? ''),
    title: scheduleMessage(state, `event.${event.id}`), place: event.place ? scheduleMessage(state, `place.${event.place}`) : '',
  }))
  // The student's support appointments, from the platform (8.27.30): requested or confirmed, in the student's time zone.
  const booked = appointmentEvents(state, timeZone, localParts, sameZone(state), (item) => acceptanceText(state, 'sappt.schedule', { type: acceptanceText(state, `support.type.${item.type}`) }))
  return [...fixed, ...requestEvents(state, timeZone), ...booked].sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start))
}

/** What is on one day: all-day items first, then by start time. */
export const itemsOn = (state, key, events = eventsFor(state)) => {
  // A class meets on a campus day; in another time zone it can fall on the day before or after, so three campus days are tried.
  const classes = [addDays(key, -1), key, addDays(key, 1)].flatMap((campusDay) => ENROLLED_CLASSES.filter((item) => item.days.includes(DAY_TOKENS[weekdayOf(campusDay)]))
    .map((item) => ({ id: item.id, kind: 'class', ...inStudentZone(state, campusDay, item.start, item.end), title: `${item.code} · ${item.title}`, place: item.place }))).filter((item) => item.day === key)
  return [...classes, ...events.filter((event) => event.day === key)].sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title))
}

/** The registration window closes at the end of its last day; the choice is open until then. */
export const registrationOpen = (state) => {
  const closes = eventsFor(state).find((event) => event.id === 'registration-closes')
  return Boolean(closes) && todayKey(state) <= closes.day
}

export const hasOptions = (state) => scheduleGroupFor(state).options.length > 0

/** Clock text for a wall-clock time as written, in the student's locale. */
export const clockText = (value, locale, timeZone = 'UTC', zoneName = false) => (/^\d{2}:\d{2}$/.test(String(value))
  ? new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone, ...(zoneName ? { timeZoneName: 'short' } : {}) }).format(new Date(`2000-01-01T${value}:00Z`)) : '')

const offsetOf = (instant, zone) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(instant)).map((part) => [part.type, Number(part.value)]))
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(instant / 1000) * 1000
}
/** The instant a campus wall-clock time on a day is, so it can be shown in any time zone. */
export const campusInstant = (day, time, zone = CAMPUS_TIME_ZONE) => {
  const guess = Date.parse(`${day}T${time}:00Z`)
  return guess - offsetOf(guess - offsetOf(guess, zone), zone)
}
export const sameZone = (state, zone = CAMPUS_TIME_ZONE) => formattersFor(state).timeZone === zone
const zoneAbbreviation = (instant, locale, zone) => new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: 'short' }).formatToParts(new Date(instant)).find((part) => part.type === 'timeZoneName')?.value ?? zone

/**
 * A campus wall-clock time span on a campus day, as it falls in the student's time zone: the student's day, the two clocks
 * and the start instant (for naming the zone). In the campus zone it is the same day and clocks.
 */
export const inStudentZone = (state, campusDay, start, end = '', campusZone = CAMPUS_TIME_ZONE) => {
  if (!/^\d{2}:\d{2}$/.test(start ?? '')) return { day: campusDay, start: '', end: '', startAt: null }
  if (sameZone(state, campusZone)) return { day: campusDay, start, end, startAt: null }
  const zone = formattersFor(state).timeZone, from = localParts(campusInstant(campusDay, start, campusZone), zone)
  const to = /^\d{2}:\d{2}$/.test(end ?? '') ? localParts(campusInstant(campusDay, end, campusZone), zone) : null
  return { day: from.day, start: from.time, end: to ? to.time : '', startAt: campusInstant(campusDay, start, campusZone) }
}

/** The one-line time range of an item in the student's time zone, or the all-day label. The zone is named when it is not the campus's. */
export const timeRange = (state, item) => {
  if (!item.start) return scheduleMessage(state, 'schedule.allDay')
  const { locale, timeZone } = formattersFor(state)
  const range = item.end ? `${clockText(item.start, locale)}–${clockText(item.end, locale)}` : clockText(item.start, locale)
  return item.startAt ? `${range} ${zoneAbbreviation(item.startAt, locale, timeZone)}` : range
}

/** The term the shown day falls in, named from the calendar: January to May spring, June and July summer, August on fall. */
export const termOf = (day) => { const month = Number(day.slice(5, 7)); return { season: month <= 5 ? 'spring' : month <= 7 ? 'summer' : 'fall', year: day.slice(0, 4) } }
export const termLabel = (state, day) => { const { season, year } = termOf(day); return scheduleMessage(state, `schedule.term.${season}`, { year }) }

const minutes = (clock) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5))
/**
 * Overlaps and back-to-back items among a day's timed items, by item id. An item with no end time takes 30 minutes. Items in
 * the same place that touch are not flagged; items in different places with under 10 minutes between them are.
 */
export const flagsOf = (items) => {
  const timed = items.filter((item) => /^\d{2}:\d{2}$/.test(item.start ?? '')).map((item) => ({ item, from: minutes(item.start), to: /^\d{2}:\d{2}$/.test(item.end ?? '') && minutes(item.end) > minutes(item.start) ? minutes(item.end) : /^\d{2}:\d{2}$/.test(item.end ?? '') ? 24 * 60 : minutes(item.start) + 30 }))
  const flags = new Map(items.map((item) => [item.id, { overlaps: [], tight: [] }]))
  for (const a of timed) for (const b of timed) {
    if (a === b) continue
    if (a.from < b.to && b.from < a.to) flags.get(a.item.id).overlaps.push(b.item)
    else if (b.from >= a.to && b.from - a.to < 10 && a.item.place !== b.item.place) flags.get(b.item.id).tight.push(a.item)
  }
  return flags
}

/** Plain-text lines for a day, for the assistant: time and title, in the student's language. */
export const dayLines = (state, key) => itemsOn(state, key).map((item) => (item.start
  ? scheduleMessage(state, 'assistant.line', { time: clockText(item.start, formattersFor(state).locale), title: item.title })
  : scheduleMessage(state, 'assistant.lineAllDay', { title: item.title })))
