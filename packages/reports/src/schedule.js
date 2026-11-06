/**
 * Schedules for saved reports. A schedule is data: a cadence, a local time and
 * a time zone. These helpers answer two questions an agent needs, "what is the
 * next occurrence after this moment" and "what is the latest occurrence at or
 * before it", without a clock of their own, so a runner can be tested and an
 * outage can be caught up by running once for the latest missed occurrence.
 */
export const CADENCES = Object.freeze(['hourly', 'daily', 'weekly', 'monthly'])
export const DEFAULT_TIMEZONE = 'America/New_York'

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/

const validZone = (zone) => {
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return true } catch { return false }
}

export const validateSchedule = (schedule) => {
  if (schedule === null || schedule === undefined) return []
  const errors = []
  if (!CADENCES.includes(schedule.cadence)) errors.push(`schedule cadence must be one of ${CADENCES.join(', ')}`)
  if (!TIME.test(String(schedule.at ?? ''))) errors.push('schedule time must look like 08:00')
  if (schedule.cadence === 'weekly' && !(Number.isInteger(schedule.weekday) && schedule.weekday >= 0 && schedule.weekday <= 6)) errors.push('weekly schedule needs a weekday from 0 (Sunday) to 6')
  if (schedule.cadence === 'monthly' && !(Number.isInteger(schedule.dayOfMonth) && schedule.dayOfMonth >= 1 && schedule.dayOfMonth <= 28)) errors.push('monthly schedule needs a day of the month from 1 to 28')
  if (!validZone(schedule.timezone)) errors.push('schedule needs a valid time zone')
  return errors
}

const localParts = (date, timeZone) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
  }).formatToParts(date).filter((part) => part.type !== 'literal').map((part) => [part.type, Number(part.value)]))
  return { y: parts.year, m: parts.month, d: parts.day, hh: parts.hour, mm: parts.minute }
}

const MINUTE_MS = 60000
const HOUR_MS = 3600000

/** A zone's offset from UTC at an instant, in milliseconds. */
const offsetAt = (instant, timeZone) => {
  const seen = localParts(instant, timeZone)
  return Date.UTC(seen.y, seen.m - 1, seen.d, seen.hh, seen.mm) - Math.floor(instant.getTime() / MINUTE_MS) * MINUTE_MS
}

/**
 * The instant at which a wall-clock time occurs in a zone. When clocks go back the time occurs twice and the first
 * occurrence is used, so a schedule runs once. When clocks go forward the time does not exist and the run happens
 * at the same moment as the first real wall-clock time after the gap, so a 02:30 report still runs that day.
 */
const zonedToUtc = ({ y, m, d, hh, mm }, timeZone) => {
  const wanted = Date.UTC(y, m - 1, d, hh, mm)
  const offsets = new Set([offsetAt(new Date(wanted - 24 * HOUR_MS), timeZone), offsetAt(new Date(wanted + 24 * HOUR_MS), timeZone)])
  const candidates = [...offsets].map((offset) => ({ offset, at: wanted - offset }))
  const real = candidates.filter((item) => offsetAt(new Date(item.at), timeZone) === item.offset).map((item) => item.at)
  return new Date(real.length ? Math.min(...real) : Math.max(...candidates.map((item) => item.at)))
}

const calendarDay = (y, m, d, offsetDays) => {
  const moved = new Date(Date.UTC(y, m - 1, d + offsetDays))
  return { y: moved.getUTCFullYear(), m: moved.getUTCMonth() + 1, d: moved.getUTCDate(), weekday: moved.getUTCDay() }
}

/** Occurrences on one local calendar day, in order. */
const occurrencesOn = (schedule, day) => {
  const [hh, mm] = schedule.at.split(':').map(Number)
  if (schedule.cadence === 'weekly' && day.weekday !== schedule.weekday) return []
  if (schedule.cadence === 'monthly' && day.d !== schedule.dayOfMonth) return []
  if (schedule.cadence === 'hourly') {
    // Real hours from the day's first minute-mark to the next local midnight: 23 on the day clocks go forward, 25 when they go back.
    const next = calendarDay(day.y, day.m, day.d, 1)
    const start = zonedToUtc({ y: day.y, m: day.m, d: day.d, hh: 0, mm }, schedule.timezone).getTime()
    const end = zonedToUtc({ y: next.y, m: next.m, d: next.d, hh: 0, mm }, schedule.timezone).getTime()
    const moments = []
    for (let at = start; at < end; at += HOUR_MS) moments.push(new Date(at))
    return moments
  }
  return [zonedToUtc({ y: day.y, m: day.m, d: day.d, hh, mm }, schedule.timezone)]
}

/** The first occurrence strictly after a moment, or null for no schedule. */
export const nextOccurrence = (schedule, after) => {
  if (!schedule || validateSchedule(schedule).length) return null
  const from = new Date(after)
  const today = localParts(from, schedule.timezone)
  for (let offset = -1; offset <= 62; offset += 1) {
    const found = occurrencesOn(schedule, calendarDay(today.y, today.m, today.d, offset)).find((moment) => moment.getTime() > from.getTime())
    if (found) return found
  }
  return null
}

/** The latest occurrence at or before a moment, or null. */
export const latestOccurrence = (schedule, at) => {
  if (!schedule || validateSchedule(schedule).length) return null
  const to = new Date(at)
  const today = localParts(to, schedule.timezone)
  for (let offset = 1; offset >= -62; offset -= 1) {
    const found = occurrencesOn(schedule, calendarDay(today.y, today.m, today.d, offset)).filter((moment) => moment.getTime() <= to.getTime()).pop()
    if (found) return found
  }
  return null
}

/**
 * A schedule is due when its latest occurrence is newer than the last time it
 * ran (or than the moment it was published, if it has not run). It returns that
 * occurrence, so a runner that was offline runs once, not once per miss.
 */
export const dueOccurrence = (schedule, { lastRanFor = null, publishedAt = null, now }) => {
  const latest = latestOccurrence(schedule, now)
  if (!latest) return null
  const floor = lastRanFor || publishedAt
  if (floor && latest.getTime() <= new Date(floor).getTime()) return null
  return latest
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const weekdayName = (weekday) => WEEKDAYS[weekday] || ''

export const describeSchedule = (schedule) => {
  if (!schedule) return 'Runs only when asked'
  const time = `${schedule.at} ${schedule.timezone}`
  if (schedule.cadence === 'hourly') return `Every hour at ${schedule.at.slice(3)} past, ${schedule.timezone}`
  if (schedule.cadence === 'daily') return `Every day at ${time}`
  if (schedule.cadence === 'weekly') return `Every ${weekdayName(schedule.weekday)} at ${time}`
  return `On day ${schedule.dayOfMonth} of every month at ${time}`
}
