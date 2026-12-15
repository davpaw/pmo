import { defaultDataset } from '@highered/synthetic-data'
import { createRegistrationReadHandlers, createRegistrationService } from './service.js'
import { REGISTRATION_CALENDAR_ENV, parseRegistrationCalendar } from './registration-calendar.js'

/**
 * Published imports, read by the registration service.
 *
 * A service is built on a dataset's tables. The tables a customer has published (through any source with
 * `datasetRows(entity)`) replace the demonstration ones for the same entities. A table nothing was published
 * for stays as it was, so a pilot with no loaded data still shows the demonstration data.
 */

const DAY_NAMES = ['M', 'Tu', 'W', 'Th', 'F', 'Sa', 'Su']
const DAY_PATTERN = /thursday|thu|th|tuesday|tue|tu|monday|mon|wednesday|wed|friday|fri|saturday|sat|sa|sunday|sun|su|m|t|w|r|f/gi

/** "MWF", "Tu/Th", "Mon Wed" and "TR" all become the days the services use. */
export const parseMeetingDays = (value) => {
  const found = new Set()
  for (const token of String(value ?? '').match(DAY_PATTERN) || []) {
    const lower = token.toLowerCase()
    const day = lower === 'r' || lower.startsWith('th') ? 'Th'
      : lower === 't' || lower.startsWith('tu') ? 'Tu'
        : lower.startsWith('m') ? 'M'
          : lower.startsWith('w') ? 'W'
            : lower.startsWith('f') ? 'F'
              : lower.startsWith('sa') ? 'Sa'
                : 'Su'
    found.add(day)
  }
  return DAY_NAMES.filter((day) => found.has(day))
}

/** "9:30", "09:30", "1:15 pm" and "13:15" as minutes after midnight, or null. */
export const parseClock = (value) => {
  const match = /^\s*(\d{1,2}):(\d{2})\s*(am|pm)?\s*$/i.exec(String(value ?? ''))
  if (!match) return null
  let hours = Number(match[1])
  const minutes = Number(match[2])
  const meridiem = match[3]?.toLowerCase()
  if (minutes > 59 || hours > 23 || (meridiem && (hours < 1 || hours > 12))) return null
  if (meridiem === 'pm' && hours < 12) hours += 12
  if (meridiem === 'am' && hours === 12) hours = 0
  return hours * 60 + minutes
}

const textOf = (value) => { const text = String(value ?? '').trim(); return text ? text : null }
const isoDay = (value) => { const text = String(value ?? '').trim(); const day = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T00:00:00Z`) : null; return day && !Number.isNaN(day.getTime()) && day.toISOString().startsWith(text) ? text : null }
/** A final needs a real date and a start time; without both it is not published. */
const finalOf = (row) => {
  const date = isoDay(row.final_date), start = parseClock(row.final_start_time), end = parseClock(row.final_end_time)
  const clock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
  return date && start !== null ? { date, start: clock(start), end: end !== null && end > start ? clock(end) : null } : null
}

/** Section search matches on a code with letters and digits only, so the stored code is held that way. */
const courseKey = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')

const STATUS_ALIASES = { registered: 'enrolled', enrolled: 'enrolled', waitlist: 'waitlisted', waitlisted: 'waitlisted' }

/**
 * Holds from what a customer published. A released hold (a release date, or a status that says so) is left out. A hold
 * blocks registration unless the file says it does not: a hold that wrongly blocks is noticed at once, while one that
 * wrongly lets a student register is not.
 */
export const holdsFromPublished = (source) => source.datasetRows('holds')
  .filter((row) => String(row.status).toLowerCase() === 'active' && !row.released_date)
  .map((row) => ({
    id: `HOLD-${String(row.student_id)}-${String(row.hold_code)}`,
    studentId: String(row.student_id),
    type: String(row.hold_type).toLowerCase(),
    label: row.label ? String(row.label) : String(row.hold_type),
    owner: row.owner ? String(row.owner) : null,
    placedAt: row.placed_date ? `${row.placed_date}T00:00:00.000Z` : null,
    blocksRegistration: !['no', 'false'].includes(String(row.blocks_registration ?? '').toLowerCase()),
  }))

/** The registration tables from what a customer published; null where nothing was. */
export const registrationTablesFromPublished = (source) => {
  const sectionRows = source.datasetRows('sections')
  const enrollmentRows = source.datasetRows('enrollments')
  if (!sectionRows.length && !enrollmentRows.length) return null
  const credits = new Map(source.datasetRows('courses').map((course) => [courseKey(course.course_code), Number(course.credits) || 0]))

  const enrollments = enrollmentRows.map((row, index) => {
    const courseId = courseKey(row.course_code)
    return {
      id: `EN-${String(index + 1).padStart(6, '0')}`,
      studentId: String(row.student_id),
      sectionId: `${row.term_code}-${courseId}-${row.section_code}`,
      courseId,
      term: String(row.term_code),
      credits: credits.get(courseId) ?? 0,
      status: STATUS_ALIASES[String(row.status).toLowerCase()] || String(row.status).toLowerCase(),
    }
  })
  const count = (sectionId, status) => enrollments.filter((item) => item.sectionId === sectionId && item.status === status).length

  const sections = sectionRows.map((row) => {
    const courseId = courseKey(row.course_code)
    const id = `${row.term_code}-${courseId}-${row.section_code}`
    const capacity = Number(row.capacity)
    const known = Number.isFinite(capacity) && capacity > 0
    const enrolled = count(id, 'enrolled')
    const start = parseClock(row.start_time)
    const end = parseClock(row.end_time)
    return {
      id, term: String(row.term_code), courseId, number: String(row.section_code),
      capacity: known ? capacity : enrolled, enrolled, outsideSample: 0, waitlisted: count(id, 'waitlisted'),
      meeting: { days: parseMeetingDays(row.meeting_days), start: start ?? 0, end: end ?? 0 },
      roomId: null, instructorId: row.instructor_id || null,
      // What the college published about the instructor's name, the room and the final exam; each is null when the file has none.
      published: true, instructorName: textOf(row.instructor_name),
      room: textOf(row.room_building) || textOf(row.room_number) ? { building: textOf(row.room_building), number: textOf(row.room_number) } : null,
      final: finalOf(row),
      modality: row.delivery_mode || 'In person',
      // A section with no stated capacity is not reported as open or full.
      status: !known ? 'unknown' : enrolled >= capacity ? 'full' : 'open',
    }
  })
  // Seat requests in the demonstration data point at demonstration sections and students; holds are the college's own.
  return { sections, enrollments, seatRequests: [], holds: holdsFromPublished(source) }
}

export const REGISTRATION_PUBLISHED_ENTITIES = Object.freeze(['sections', 'enrollments', 'courses', 'holds'])

let baseDataset
const demonstrationDataset = () => (baseDataset ||= defaultDataset())

/** The college's course credits by course id, from what it published; unknown for a course it did not. */
const creditsFromPublished = (source) => {
  const credits = new Map((source?.datasetRows('courses') ?? []).map((course) => [courseKey(course.course_code), Number(course.credits)]))
  return (courseId) => (credits.has(courseKey(courseId)) && Number.isFinite(credits.get(courseKey(courseId))) ? credits.get(courseKey(courseId)) : null)
}

/**
 * Read handlers over what was published, or over the demonstration data when nothing was. The registration windows come from
 * the college's dated setting (`calendar`, default the REGISTRATION_CALENDAR_JSON environment setting); none is served when it
 * is unset or unusable.
 */
export const createRegistrationReadHandlersFromPublished = (source, { holdDecisions = null, env = process.env, calendar = parseRegistrationCalendar(env[REGISTRATION_CALENDAR_ENV]).windows, now } = {}) => {
  const base = demonstrationDataset()
  const tables = source ? registrationTablesFromPublished(source) : null
  if (tables && holdDecisions) tables.holds = holdDecisions()
  return createRegistrationReadHandlers(createRegistrationService(tables ? { ...base, tables: { ...base.tables, ...tables } } : base), { env, calendar, creditsOf: creditsFromPublished(source), ...(now ? { now } : {}) })
}
