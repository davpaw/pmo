import { clockText, eventsFor, formattersFor, todayKey } from './schedule-model.js'
import { scheduleMessage } from './schedule-copy.js'

/**
 * What the Registration and events screen works out before it draws: dates split into past and coming up (each with the
 * next place to go), and the rules of all schedule options lined up so they can be compared on one table.
 */
export const CURRENT_CREDITS = 15
export const emptyRegistrationUi = () => ({ pending: null, sent: null, notice: null, compare: false, dates: false })

/** The registration schedule read the connected screen draws; its `registration` field is the college's dated window and options. */
export const SCHEDULE_UNIT = 'highered.registration.schedule'

/** Where each kind of date leads. A date with no place to go (registration itself) is on this screen already. */
export const NEXT_ROUTE = Object.freeze({ 'advising-check-in': 'academic-support', 'payment-due': 'money' })
export const nextRoute = (event) => (event.kind === 'request' ? 'requests' : NEXT_ROUTE[event.id] ?? null)

const DAY_MS = 86400000
const dayNumber = (key) => Math.round(new Date(`${key}T00:00:00Z`).getTime() / DAY_MS)

/** Dates in date order, split at today: what is past is kept apart, and each coming date says how many days are left. */
export const datesOf = (state) => {
  const today = todayKey(state), events = eventsFor(state)
  return {
    upcoming: events.filter((event) => event.day >= today).map((event) => ({ ...event, days: dayNumber(event.day) - dayNumber(today), route: nextRoute(event) })),
    past: events.filter((event) => event.day < today).reverse(),
  }
}

/** The day registration closes, or null when the college has not dated it. */
export const closesOn = (state) => eventsFor(state).find((event) => event.id === 'registration-closes')?.day ?? null

/** Rule ids in first-seen order for one level, so the rows of the table follow the order the options list them. */
export const ruleIds = (options, level) => {
  const seen = []
  for (const option of options) for (const rule of option.rules) if (rule.level === level && !seen.includes(rule.id)) seen.push(rule.id)
  return seen
}
export const ruleOf = (option, id) => option.rules.find((rule) => rule.id === id) ?? null

/**
 * The connected screen's dates and options, drawn only from the `registration` field of the schedule read (the college's own
 * dated setting). Null when the college provided none: the screen then says so and shows nothing in its place.
 */
const WEEKDAYS = { Su: 0, M: 1, Tu: 2, W: 3, Th: 4, F: 5, Sa: 6 }
const dayShort = (token, locale) => new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 7 + WEEKDAYS[token])))
export const registrationOf = (state) => {
  const held = state.resources?.[SCHEDULE_UNIT]
  const data = held?.status === 'loaded' || held?.data ? (held.data?.data ?? held.data) : null
  const registration = data?.registration
  return registration && Array.isArray(registration.dates) && registration.dates.length ? registration : null
}
const collegeToday = (state, zone) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(state.scheduleNow ?? Date.now()))

/** The college's dates in date order, split at the college's today: what is past is kept apart and each coming date has its next place. */
export const serverDatesOf = (state, registration) => {
  const today = collegeToday(state, registration.timeZone)
  const events = registration.dates.map((date) => ({
    id: date.id, kind: date.kind, day: date.day, start: date.time ?? '', end: '', startAt: null, place: '', title: scheduleMessage(state, `event.${date.id}`),
  })).sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start))
  return {
    upcoming: events.filter((event) => event.day >= today).map((event) => ({ ...event, days: dayNumber(event.day) - dayNumber(today), route: nextRoute(event) })),
    past: events.filter((event) => event.day < today).reverse(),
    closes: events.find((event) => event.id === 'registration-closes')?.day ?? null,
    open: !events.some((event) => event.id === 'registration-closes' && event.day < today),
  }
}

/** The college's options in the shape the comparison table draws; names and rule words are the college's, shown as written. */
export const serverOptionsOf = (state, registration) => {
  const { locale } = formattersFor(state)
  return (registration?.options ?? []).map((option) => ({
    id: option.id, name: option.name, held: true, credits: Number.isFinite(option.credits) ? option.credits : null, sections: option.courses.map((course) => course.sectionId),
    courses: option.courses.map((course) => {
      const days = (course.days ?? []).filter((token) => token in WEEKDAYS).map((token) => dayShort(token, locale)).join(' ')
      return { code: course.courseId, time: days && course.start ? `${days} ${clockText(course.start, locale)}${course.end ? `–${clockText(course.end, locale)}` : ''}` : scheduleMessage(state, 'registration.server.noTime') }
    }),
    rules: option.rules, trace: [],
  }))
}
