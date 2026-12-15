import { scheduleMessage } from './schedule-copy.js'
import { serverMessage } from './schedule-server-copy.js'
import { acceptanceText } from './acceptance-copy.js'
import { SCHEDULE_UNIT } from './registration-model.js'
import { campusZoneOf, finalOf, instructorOf, roomOf } from './schedule-server-detail.js'
import { todayKey } from './schedule-model.js'
import { upcomingOf } from './support-booking-model.js'
import { CLOCK, CRLF, TOKENS, WEEKDAY, compactDay, foldLine, icsEscape, lineFor, local, plusDays, termBounds, timezoneLines, utc, wallInstant, weekdayOf } from './calendar-ics.js'

/**
 * Add to my calendar on the connected Schedule (8.27.45): the file is built from the schedule read the screen already holds
 * (classes as weekly events, finals, instructors and rooms when published) and the student's support appointments. Nothing
 * here makes a request. Class and final times are the college's wall clock: with its recorded campus time zone they carry
 * that zone (DTSTART;TZID and a VTIMEZONE), so a calendar shows the same moment the Schedule shows; with none recorded they
 * are written as floating times, exactly as published, and nothing is converted. Appointments are exact instants (UTC).
 */
const TERM = /^(\d{4})-(spring|summer|fall)$/
const MIDDLE = { spring: '01-15', summer: '06-15', fall: '09-15' }

export const scheduleDataOf = (state) => {
  const held = state.resources?.[SCHEDULE_UNIT]
  if (!held || !['loaded', 'partial'].includes(held.status)) return null
  const body = held.data?.data ?? held.data
  return body && body.found !== false ? body : null
}

const termFor = (state, item) => { const match = TERM.exec(item?.term ?? ''); return termBounds(match ? `${match[1]}-${MIDDLE[match[2]]}` : todayKey(state)) }
const courseOf = (state, item) => (item.number ? serverMessage(state, 'scheduleServer.course', { course: item.courseId ?? '', number: item.number }) : String(item.courseId ?? ''))
const locationOf = (state, item) => {
  const room = roomOf(item)
  return room ? scheduleMessage(state, room.building && room.number ? 'calendarServer.location.both' : room.building ? 'calendarServer.location.building' : 'calendarServer.location.number', { building: room.building ?? '', number: room.number ?? '' }) : ''
}
const descriptionOf = (state, item) => { const name = instructorOf(item); return name ? serverMessage(state, 'scheduleServer.instructor', { name }) : '' }
const clockLine = (day, clock) => `${compactDay(day)}T${clock.replace(':', '')}00`

/** Build the file from the connected schedule read and appointments. Returns { content, filename, count, zone } or { count: 0 }. */
export const buildServerCalendar = (state, now = Date.now()) => {
  const data = scheduleDataOf(state), campus = data ? campusZoneOf(data) : null
  const zone = campus?.zone ?? null
  const meetings = (Array.isArray(data?.meetings) ? data.meetings : []).filter((item) => item && typeof item === 'object')
  const stamp = utc(Math.floor(now))
  const body = [], days = []
  const when = (name, day, clock) => (zone ? `${name};TZID=${zone}:${clockLine(day, clock)}` : `${name}:${clockLine(day, clock)}`)
  const extras = (item) => [...(locationOf(state, item) ? [lineFor('LOCATION', icsEscape(locationOf(state, item)))] : []), ...(descriptionOf(state, item) ? [lineFor('DESCRIPTION', icsEscape(descriptionOf(state, item)))] : [])]
  let firstTerm = null

  for (const item of meetings) {
    const tokens = (Array.isArray(item.days) ? item.days : []).filter((token) => WEEKDAY[token])
    if (tokens.length && CLOCK.test(item.start ?? '')) {
      const term = termFor(state, item)
      firstTerm ??= term
      let day = term.start
      while (!tokens.includes(TOKENS[weekdayOf(day)])) day = plusDays(day, 1)
      days.push(term.start, term.end)
      const until = zone ? utc(wallInstant(term.end, '23:59', zone)) : `${compactDay(term.end)}T235900`
      body.push('BEGIN:VEVENT', `UID:${icsEscape(item.id ?? item.enrollmentId ?? courseOf(state, item))}-${term.season}-${term.year}@student.highered`, `DTSTAMP:${stamp}`,
        when('DTSTART', day, item.start), ...(CLOCK.test(item.end ?? '') ? [when('DTEND', day, item.end)] : []),
        `RRULE:FREQ=WEEKLY;BYDAY=${tokens.map((token) => WEEKDAY[token]).join(',')};UNTIL=${until}`,
        lineFor('SUMMARY', icsEscape(courseOf(state, item))), ...extras(item), 'END:VEVENT')
    }
    const final = finalOf(item)
    if (final) {
      days.push(final.date)
      body.push('BEGIN:VEVENT', `UID:${icsEscape(item.id ?? item.enrollmentId ?? courseOf(state, item))}-final-${final.date}@student.highered`, `DTSTAMP:${stamp}`,
        when('DTSTART', final.date, final.start), ...(final.end ? [when('DTEND', final.date, final.end)] : []),
        lineFor('SUMMARY', icsEscape(scheduleMessage(state, 'calendarServer.final', { course: courseOf(state, item) }))), ...extras(item), 'END:VEVENT')
    }
  }
  for (const item of upcomingOf(state)) {
    const start = Date.parse(item.slot.startAt), end = Date.parse(item.slot.endAt)
    body.push('BEGIN:VEVENT', `UID:support-${icsEscape(item.id)}@student.highered`, `DTSTAMP:${stamp}`, `DTSTART:${utc(start)}`, ...(Number.isFinite(end) && end > start ? [`DTEND:${utc(end)}`] : []),
      `STATUS:${item.status === 'confirmed' ? 'CONFIRMED' : 'TENTATIVE'}`,
      lineFor('SUMMARY', icsEscape(acceptanceText(state, 'sappt.schedule', { type: acceptanceText(state, `support.type.${item.type}`) }))), 'END:VEVENT')
  }
  const count = body.filter((line) => line === 'BEGIN:VEVENT').length
  if (!count) return { count: 0 }
  const sorted = days.sort()
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HigherEd//Student schedule//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', lineFor('X-WR-CALNAME', icsEscape(scheduleMessage(state, 'calendar.name'))),
    ...(zone && sorted.length ? timezoneLines(zone, sorted[0], sorted[sorted.length - 1]) : []), ...body, 'END:VCALENDAR']
  const term = firstTerm ?? termBounds(todayKey(state))
  return { content: lines.map(foldLine).join(CRLF) + CRLF, filename: `schedule-${term.season}-${term.year}.ics`, count, zone }
}
