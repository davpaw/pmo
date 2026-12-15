import { CAMPUS_TIME_ZONE, ENROLLED_CLASSES } from './data.js'
import { scheduleMessage } from './schedule-copy.js'
import { eventsFor, formattersFor, shownDay, termOf } from './schedule-model.js'

/**
 * The student's schedule as an iCalendar file (RFC 5545), built in the browser from what the Schedule screen holds: the
 * term's weekly classes as recurring events and the dated events on the screen. Every timed event names the campus time
 * zone (DTSTART;TZID=...) and the file carries a VTIMEZONE for it, so any calendar converts the time correctly, daylight
 * saving included. Nothing here makes a request.
 */
export const CRLF = '\r\n'
export const MINUTE = 60000, DAY = 86400000
export const WEEKDAY = { Su: 'SU', M: 'MO', Tu: 'TU', W: 'WE', Th: 'TH', F: 'FR', Sa: 'SA' }
export const TOKENS = ['Su', 'M', 'Tu', 'W', 'Th', 'F', 'Sa']
const DEFAULT_MINUTES = 30

/** TEXT values per RFC 5545 section 3.3.11: backslash, semicolon, comma and line breaks are escaped; control characters are dropped. */
export const icsEscape = (value) => String(value ?? '')
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
  .replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n')

const bytes = (text) => new TextEncoder().encode(text).length
/** Fold a content line at 75 octets (RFC 5545 section 3.1), never inside a multi-byte character. Continuation lines start with one space. */
export const foldLine = (line) => {
  if (bytes(line) <= 75) return line
  const out = []
  let current = '', size = 0, limit = 75
  for (const char of line) {
    const width = bytes(char)
    if (size + width > limit) { out.push(current); current = ' '; size = 1; limit = 75 }
    current += char; size += width
  }
  out.push(current)
  return out.join(CRLF)
}

const pad = (n, width = 2) => String(n).padStart(width, '0')
const partsOf = (instant, zone) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(instant)).map((part) => [part.type, Number(part.value)]))
/** The zone's offset from UTC, in minutes, at an instant. */
const offsetMinutes = (instant, zone) => { const p = partsOf(instant, zone); return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(instant / 1000) * 1000) / MINUTE }
/** The instant a wall-clock time on a day is in a zone. */
export const wallInstant = (day, time, zone) => {
  const guess = Date.parse(`${day}T${time}:00Z`)
  return guess - offsetMinutes(guess - offsetMinutes(guess, zone) * MINUTE, zone) * MINUTE
}
export const local = (instant, zone) => { const p = partsOf(instant, zone); return `${pad(p.year, 4)}${pad(p.month)}${pad(p.day)}T${pad(p.hour)}${pad(p.minute)}${pad(p.second)}` }
export const utc = (instant) => `${new Date(instant).toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`
export const compactDay = (day) => day.replaceAll('-', '')
export const plusDays = (day, count) => new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY).toISOString().slice(0, 10)
export const weekdayOf = (day) => new Date(`${day}T00:00:00Z`).getUTCDay()
const offsetText = (minutes) => `${minutes < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(minutes) / 60))}${pad(Math.abs(minutes) % 60)}`
const zoneName = (instant, zone) => new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'short' }).formatToParts(new Date(instant)).find((part) => part.type === 'timeZoneName')?.value ?? zone

/** The term of a day as the Schedule screen names it (termOf): spring January to May, summer June and July, fall August to December. */
export const termBounds = (day) => {
  const { season, year } = termOf(day)
  const [from, to] = { spring: ['01-01', '05-31'], summer: ['06-01', '07-31'], fall: ['08-01', '12-31'] }[season]
  return { season, year, start: `${year}-${from}`, end: `${year}-${to}` }
}

/** A VTIMEZONE for a zone covering a span of days: its offset at the start and every change of offset inside the span. */
export const timezoneLines = (zone, firstDay, lastDay) => {
  const from = Date.parse(`${firstDay}T00:00:00Z`) - DAY, to = Date.parse(`${lastDay}T00:00:00Z`) + 2 * DAY
  const changes = []
  let before = offsetMinutes(from, zone)
  const first = before
  for (let at = from + DAY; at <= to; at += DAY) {
    const now = offsetMinutes(at, zone)
    if (now === before) continue
    let hour = at - DAY
    while (offsetMinutes(hour, zone) === before) hour += 3600000
    let minute = hour - 3600000
    while (offsetMinutes(minute, zone) === before) minute += MINUTE
    changes.push({ at: minute, from: before, to: now })
    before = now
  }
  const observance = (kind, start, offsetFrom, offsetTo, instant) => ['BEGIN:' + kind, `DTSTART:${start}`, `TZOFFSETFROM:${offsetText(offsetFrom)}`, `TZOFFSETTO:${offsetText(offsetTo)}`, `TZNAME:${icsEscape(zoneName(instant, zone))}`, 'END:' + kind]
  const firstKind = changes[0] && changes[0].to < changes[0].from ? 'DAYLIGHT' : 'STANDARD'
  return ['BEGIN:VTIMEZONE', `TZID:${zone}`,
    ...observance(firstKind, '19700101T000000', first, first, from),
    ...changes.flatMap((change) => observance(change.to > change.from ? 'DAYLIGHT' : 'STANDARD', local(change.at + change.from * MINUTE, 'UTC'), change.from, change.to, change.at)),
    'END:VTIMEZONE']
}

export const minutesOf = (clock) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5))
export const CLOCK = /^\d{2}:\d{2}$/
export const lineFor = (name, value, params = '') => `${name}${params}:${value}`

/**
 * The events for a state, each as the instant it starts and how long it lasts. Dated events come from the screen's own list,
 * where timed ones are already in the student's time zone: the instant is recovered from them (a decision deadline is
 * counted in the student's zone, the others from the campus wall clock), so the file shows the same moment the screen does.
 */
const datedOf = (state) => {
  const studentZone = formattersFor(state).timeZone
  return eventsFor(state).map((event) => {
    if (!CLOCK.test(event.start ?? '')) return { id: event.id, title: event.title, place: event.place, day: event.day, allDay: true }
    const startAt = event.kind === 'request' ? wallInstant(event.day, event.start, studentZone) : (event.startAt ?? wallInstant(event.day, event.start, CAMPUS_TIME_ZONE))
    const length = CLOCK.test(event.end ?? '') ? ((minutesOf(event.end) - minutesOf(event.start) + 1440) % 1440) || DEFAULT_MINUTES : DEFAULT_MINUTES
    return { id: event.id, title: event.title, place: event.place, day: event.day, startAt, endAt: startAt + length * MINUTE }
  })
}

/** Build the calendar for the schedule on screen. Returns the file text, its name and how many items it holds. */
export const buildScheduleCalendar = (state) => {
  const t = (id, values) => scheduleMessage(state, id, values)
  const term = termBounds(shownDay(state))
  const stamp = utc(Math.floor(Date.parse(state.scheduleNow ?? '') || Date.now()))
  const dated = datedOf(state)
  const body = []
  const days = [term.start, term.end, ...dated.map((event) => event.day)].sort()
  const until = utc(wallInstant(term.end, '23:59', CAMPUS_TIME_ZONE))

  for (const item of ENROLLED_CLASSES) {
    const tokens = item.days.filter((token) => WEEKDAY[token])
    if (!tokens.length || !CLOCK.test(item.start) || !CLOCK.test(item.end)) continue
    let day = term.start
    while (!tokens.includes(TOKENS[weekdayOf(day)])) day = plusDays(day, 1)
    body.push('BEGIN:VEVENT', `UID:${icsEscape(item.id)}-${term.season}-${term.year}@student.highered`, `DTSTAMP:${stamp}`,
      `DTSTART;TZID=${CAMPUS_TIME_ZONE}:${compactDay(day)}T${item.start.replace(':', '')}00`, `DTEND;TZID=${CAMPUS_TIME_ZONE}:${compactDay(day)}T${item.end.replace(':', '')}00`,
      `RRULE:FREQ=WEEKLY;BYDAY=${tokens.map((token) => WEEKDAY[token]).join(',')};UNTIL=${until}`,
      lineFor('SUMMARY', icsEscape(`${item.code} · ${item.title}`)), ...(item.place ? [lineFor('LOCATION', icsEscape(item.place))] : []), 'END:VEVENT')
  }
  for (const event of dated) {
    body.push('BEGIN:VEVENT', `UID:${icsEscape(event.id)}-${event.day}@student.highered`, `DTSTAMP:${stamp}`)
    if (event.allDay) body.push(`DTSTART;VALUE=DATE:${compactDay(event.day)}`, `DTEND;VALUE=DATE:${compactDay(plusDays(event.day, 1))}`)
    else body.push(`DTSTART;TZID=${CAMPUS_TIME_ZONE}:${local(event.startAt, CAMPUS_TIME_ZONE)}`, `DTEND;TZID=${CAMPUS_TIME_ZONE}:${local(event.endAt, CAMPUS_TIME_ZONE)}`)
    body.push(lineFor('SUMMARY', icsEscape(event.title)), ...(event.place ? [lineFor('LOCATION', icsEscape(event.place))] : []), 'END:VEVENT')
  }
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HigherEd//Student schedule//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', lineFor('X-WR-CALNAME', icsEscape(t('calendar.name'))),
    ...timezoneLines(CAMPUS_TIME_ZONE, days[0], days[days.length - 1]), ...body, 'END:VCALENDAR']
  const count = body.filter((line) => line === 'BEGIN:VEVENT').length
  return { content: lines.map(foldLine).join(CRLF) + CRLF, filename: `schedule-${term.season}-${term.year}.ics`, count }
}
