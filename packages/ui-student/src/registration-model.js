import { eventsFor, todayKey } from './schedule-model.js'

/**
 * What the Registration and events screen works out before it draws: dates split into past and coming up (each with the
 * next place to go), and the rules of all schedule options lined up so they can be compared on one table.
 */
export const CURRENT_CREDITS = 15
export const emptyRegistrationUi = () => ({ pending: null })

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
