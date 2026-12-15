import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'
import { evaluatePrerequisites } from '@highered/catalog'
import { campusTimeZoneFromEnvironment } from './campus-time-zone.js'
import { registrationFor } from './registration-calendar.js'

export const WORKSPACE_ID = 'registration'

const ENROLLED = 'enrolled'
const WAITLISTED = 'waitlisted'
const DAY_ORDER = ['M', 'Tu', 'W', 'Th', 'F', 'Sa', 'Su']

const clock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** A section as a student sees it: when it meets and how many seats are left. No instructor identifiers. */
const publicSection = (section) => ({
  id: section.id,
  courseId: section.courseId,
  number: section.number,
  term: section.term,
  days: [...section.meeting.days],
  start: clock(section.meeting.start),
  end: clock(section.meeting.end),
  modality: section.modality,
  status: section.status,
  seatsOpen: Math.max(0, section.capacity - section.enrolled),
  waitlisted: section.waitlisted,
})

const DATE = /^\d{4}-\d{2}-\d{2}$/
const CLOCK = /^\d{2}:\d{2}$/

/**
 * What the college published about who teaches a section, where it meets and when its final is. A field the college did not
 * publish is null, never filled in. A section from the demonstration data names its instructor and room from the demonstration
 * staff and room tables; a published section carries them on its own row, so an instructor id is never looked up in tables that
 * belong to another source. Only the instructor's display name is returned, not their identifier.
 */
export const sectionDetail = (section, { staff = [], rooms = [] } = {}) => {
  const name = section.published ? section.instructorName
    : staff.find((member) => member.id === section.instructorId && member.role === 'instructor')?.name?.displayName
  const place = section.published ? section.room : (() => { const room = rooms.find((item) => item.id === section.roomId); return room ? { building: room.building, number: room.number } : null })()
  const final = section.final && DATE.test(section.final.date ?? '') && CLOCK.test(section.final.start ?? '')
    ? { date: section.final.date, start: section.final.start, end: CLOCK.test(section.final.end ?? '') ? section.final.end : null } : null
  return {
    instructor: typeof name === 'string' && name.trim() ? { name: name.trim() } : null,
    room: place && (place.building || place.number) ? { building: place.building || null, number: place.number || null } : null,
    final,
  }
}

const overlaps = (a, b) => a.meeting.days.some((day) => b.meeting.days.includes(day))
  && a.meeting.start < b.meeting.end && b.meeting.start < a.meeting.end

export const createRegistrationService = (dataset = defaultDataset(), { transferCredits = [], waivers = [] } = {}) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { sections, enrollments, seatRequests, holds, transcripts = [], staff = [], rooms = [] } = base.tables
  const section = (id) => sections.find((item) => item.id === id) || null

  const holdsFor = (studentId) => holds.filter((item) => item.studentId === studentId)
    .map((item) => ({ id: item.id, type: item.type, label: item.label, owner: item.owner, blocksRegistration: item.blocksRegistration }))

  const scheduleFor = (studentId) => enrollments
    .filter((item) => item.studentId === studentId && item.status === ENROLLED)
    .map((item) => ({ enrollmentId: item.id, credits: item.credits, ...(section(item.sectionId) ? { ...publicSection(section(item.sectionId)), ...sectionDetail(section(item.sectionId), { staff, rooms }) } : { id: item.sectionId, courseId: item.courseId }) }))

  return Object.freeze({
    ...base,
    sections: ({ courseId, term, status, day } = {}) => sections
      .filter((item) => (!courseId || item.courseId === courseId) && (!term || item.term === term)
        && (!status || item.status === status) && (!day || item.meeting.days.includes(day)))
      .map(publicSection),
    schedule: (studentId) => {
      const meetings = scheduleFor(studentId)
      return { studentId, credits: meetings.reduce((total, item) => total + (item.credits || 0), 0), meetings }
    },
    holds: holdsFor,
    /** Whether a student may add a section now, and the first reason they may not. */
    canRegister: (studentId, sectionId) => {
      const target = section(sectionId)
      if (!target) return { allowed: false, reason: 'unknown-section' }
      const blocking = holdsFor(studentId).filter((item) => item.blocksRegistration)
      if (blocking.length) return { allowed: false, reason: 'hold', holds: blocking.map((item) => item.type) }
      const prerequisite = evaluatePrerequisites(target.courseId, {
        attempts: transcripts.filter((row) => row.studentId === studentId),
        transferCredits: transferCredits.filter((row) => row.studentId === studentId),
        waivers: waivers.filter((row) => row.studentId === studentId),
      })
      if (prerequisite.known && !prerequisite.eligible) return {
        allowed: false,
        reason: 'prerequisite',
        missing: prerequisite.missing.map((item) => item.id),
        evidence: prerequisite.evidence,
        override: { decisionOwner: 'advisor', requiresRecordedEvidence: true },
      }
      const mine = enrollments.filter((item) => item.studentId === studentId && item.status === ENROLLED).map((item) => section(item.sectionId)).filter(Boolean)
      const clash = mine.find((item) => item.term === target.term && overlaps(item, target))
      if (clash) return { allowed: false, reason: 'time-conflict', conflictsWith: clash.id }
      if (mine.some((item) => item.courseId === target.courseId)) return { allowed: false, reason: 'already-registered' }
      if (target.enrolled >= target.capacity) return { allowed: false, reason: 'full', canJoinWaitlist: true }
      return { allowed: true, reason: null }
    },
    waitlist: (studentId) => enrollments
      .filter((item) => item.studentId === studentId && item.status === WAITLISTED)
      .map((item) => ({ enrollmentId: item.id, sectionId: item.sectionId, courseId: item.courseId, term: item.term })),
    /** Seats across the term: counts only. */
    seatPressure: (term) => {
      const inTerm = sections.filter((item) => !term || item.term === term)
      const by = { open: 0, full: 0, waitlist: 0 }
      for (const item of inTerm) by[item.status] = (by[item.status] || 0) + 1
      return { term: term || null, sections: inTerm.length, ...by, seatsOpen: inTerm.reduce((total, item) => total + Math.max(0, item.capacity - item.enrolled), 0), waitlisted: inTerm.reduce((total, item) => total + item.waitlisted, 0) }
    },
    /** Seat override requests by status, without who asked. */
    overrideSummary: () => {
      const byStatus = {}
      for (const item of seatRequests) byStatus[item.status] = (byStatus[item.status] || 0) + 1
      return byStatus
    },
    overrideQueue: () => seatRequests.filter((item) => item.status === 'pending')
      .map((item) => {
        const target = section(item.sectionId)
        const prerequisite = target ? evaluatePrerequisites(target.courseId, {
          attempts: transcripts.filter((row) => row.studentId === item.studentId),
          transferCredits: transferCredits.filter((row) => row.studentId === item.studentId),
          waivers: waivers.filter((row) => row.studentId === item.studentId),
        }) : null
        return {
          id: item.id, sectionId: item.sectionId, reason: item.reason, requestedAt: item.requestedAt,
          prerequisite: prerequisite?.known ? { eligible: prerequisite.eligible, missing: prerequisite.missing.map((required) => required.id), evidence: prerequisite.evidence } : null,
          decisionOwner: 'advisor',
        }
      }),
  })
}

const QUEUE_LIMIT = 50
const DAYS = new Set(DAY_ORDER)

/**
 * Read handlers for the platform API. A student reaches only their own
 * schedule; section search is open to anyone with the workspace.
 */
export const createRegistrationReadHandlers = (service = createRegistrationService(), { env = process.env, calendar = null, creditsOf = () => null, now = () => new Date() } = {}) => Object.freeze({
  'highered.registration.schedule': ({ subject }) => {
    const mine = service.schedule(subject)
    const waitlist = service.waitlist(subject)
    // The college's dated registration window and schedule options (registration-calendar.js); null when it has recorded none.
    const sectionOf = (id) => service.sections().find((item) => item.id === id) ?? null
    const registration = calendar?.length ? registrationFor(calendar, { now: now(), sectionOf, creditsOf }) : null
    if (!mine.meetings.length && !waitlist.length) return { found: false, message: 'No registered classes are on file for this person.', registration }
    const holds = service.holds(subject)
    // campusTimeZone is the recorded setting ({ zone, source }) or null: the platform never assumes a zone.
    return { found: true, ...mine, waitlist, holds, canRegister: !holds.some((item) => item.blocksRegistration), campusTimeZone: campusTimeZoneFromEnvironment(env), registration }
  },
  'highered.registration.course-search': ({ query = {} }) => {
    const courseId = typeof query.courseId === 'string' ? query.courseId.toUpperCase().replace(/[^A-Z0-9]/g, '') : undefined
    const day = DAYS.has(query.day) ? query.day : undefined
    const rows = service.sections({ courseId, day, status: query.status === 'open' ? 'open' : undefined, term: typeof query.term === 'string' ? query.term : undefined })
    return { total: rows.length, rows: rows.slice(0, QUEUE_LIMIT) }
  },
})
