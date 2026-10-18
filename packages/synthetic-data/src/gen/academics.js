import { PITT_CATALOG, planFor } from '../catalog.js'
import { pad } from '../prng.js'
import { CURRENT_TERM, MEETING_SLOTS, TERMS, iso, meetingsOverlap, plusDays } from '../time.js'

export const GRADE_POINTS = Object.freeze({ A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, D: 1, F: 0 })
const GRADES = Object.entries(GRADE_POINTS)
const GENED_SUBJECTS = new Set(['ENGCMP', 'MATH', 'PSY', 'SOC', 'HIST', 'ECON', 'PHIL', 'COMMRC', 'STAT', 'ENGLIT', 'BIOSC', 'CHEM', 'PHYS', 'ANTH', 'FILMST', 'MUSIC'])
const BUILDINGS = [
  ['Cathedral of Learning', 'CL'], ['Posvar Hall', 'POSVAR'], ['Sennott Square', 'SENSQ'], ['Benedum Hall', 'BENEDUM'],
  ['Chevron Science Center', 'CHEVRON'], ['Thackeray Hall', 'THACK'], ['Lawrence Hall', 'LAWRNC'], ['Clapp Hall', 'CLAPP'],
]
const ROOM_CAPACITIES = [20, 30, 40, 60, 90, 150, 250]
const HOLD_TYPES = [
  ['bursar', 'Unpaid balance', 'Student Accounts'],
  ['immunization', 'Immunization record incomplete', 'Student Health Services'],
  ['advising', 'Advising meeting required', 'Academic Advising'],
]
const SEAT_REASONS = ['Required for my major plan', 'Needed to graduate on time', 'Prerequisite for next term', 'Schedule conflict with another section']

const geneds = PITT_CATALOG.courses.filter((course) => GENED_SUBJECTS.has(course.subject) && course.credits >= 1 && course.credits <= 4)
const planCache = new Map()
const planOf = (major) => {
  if (!planCache.has(major)) planCache.set(major, planFor(major))
  return planCache.get(major)
}

const gradeFor = (random, ability) => {
  if (random.chance(0.025)) return 'W'
  const target = ability + (random.next() - 0.5) * 1.3
  return GRADES.reduce((best, grade) => (Math.abs(grade[1] - target) < Math.abs(best[1] - target) ? grade : best))[0]
}

/** Picks classes a student could take now: major spine first, then electives, then general education. */
const chooseCourses = (random, student, yearIndex, taken, targetCredits) => {
  const plan = planOf(student.major)
  const level = Math.min(3, yearIndex)
  const eligible = (course) => !taken.has(course.id) && course.credits >= 1 && course.levelIndex <= level
    && (!PITT_CATALOG.prerequisiteOf(course.id) || taken.has(PITT_CATALOG.prerequisiteOf(course.id)))
  const chosen = []
  let credits = 0
  const add = (course) => {
    if (!course || chosen.some((item) => item.id === course.id) || credits + course.credits > targetCredits + 1) return
    chosen.push(course)
    credits += course.credits
  }
  const spine = plan.core.filter(eligible)
  for (const course of spine.slice(0, random.int(2, 3))) add(course)
  for (const course of random.sample(plan.electives.filter(eligible), 2)) add(course)
  const pool = geneds.filter(eligible)
  for (let tries = 0; credits < targetCredits && tries < 40 && pool.length; tries += 1) add(random.pick(pool))
  return chosen
}

const termsBefore = (student) => TERMS.filter((term) => term.status === 'past' && Number.parseInt(term.id, 10) + (term.id.endsWith('fall') ? 0 : -1) >= student.cohortYear)

export const generateAcademics = (ctx) => {
  const { random, tables } = ctx
  tables.terms = TERMS.map((term) => ({ ...term }))
  tables.transcripts = []
  const takenBy = new Map()
  const yearOf = new Map()

  for (const student of tables.students) {
    const taken = new Set()
    const history = termsBefore(student)
    history.forEach((term, index) => {
      const yearIndex = Math.floor(index / 2)
      for (const course of chooseCourses(random, student, yearIndex, taken, random.int(13, 16))) {
        const grade = gradeFor(random, ctx.ability.get(student.id))
        tables.transcripts.push({
          studentId: student.id, term: term.id, courseId: course.id, credits: course.credits, grade,
          points: grade === 'W' ? null : GRADE_POINTS[grade],
        })
        if (grade !== 'W' && grade !== 'F') taken.add(course.id)
      }
    })
    takenBy.set(student.id, taken)
    yearOf.set(student.id, Math.floor(history.length / 2))
  }

  /* ---------- Demand for the current term ---------- */
  const demand = new Map()
  const wanted = new Map()
  for (const student of tables.students) {
    if (student.status !== 'active') continue
    const courses = chooseCourses(random, student, yearOf.get(student.id), takenBy.get(student.id), random.int(12, 17))
    wanted.set(student.id, courses)
    for (const course of courses) demand.set(course.id, (demand.get(course.id) || 0) + 1)
  }

  /* ---------- Rooms and sections ---------- */
  const rooms = []
  for (const [building, code] of BUILDINGS) {
    for (let i = 0; i < 14; i += 1) rooms.push({ id: `${code}-${100 + i * 7}`, building, number: String(100 + i * 7), capacity: random.pick(ROOM_CAPACITIES) })
  }
  tables.rooms = rooms
  const roomBusy = new Map(rooms.map((room) => [room.id, []]))
  const teacherBusy = new Map()
  const sections = []

  const instructorFor = (subject, meeting) => {
    const pool = tables.staff.filter((member) => member.role === 'instructor' && member.homeSubject === subject)
    const free = pool.find((member) => !(teacherBusy.get(member.id) || []).some((other) => meetingsOverlap(other, meeting)))
    const instructor = free || ctx.addInstructor(subject)
    teacherBusy.set(instructor.id, [...(teacherBusy.get(instructor.id) || []), meeting])
    return instructor.id
  }

  const placeSection = (course, capacity) => {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const meeting = random.pick(MEETING_SLOTS)
      const room = rooms.filter((item) => item.capacity >= capacity && !roomBusy.get(item.id).some((other) => meetingsOverlap(other, meeting)))
        .sort((a, b) => a.capacity - b.capacity)[0]
      if (room) {
        roomBusy.get(room.id).push(meeting)
        return { meeting, room: room.id }
      }
    }
    return { meeting: random.pick(MEETING_SLOTS), room: null }
  }

  // The dataset is a sample of the campus. Other students not in it already hold seats, and about one
  // class in eight is effectively full, so waitlists and seat requests come from real scarcity.
  const background = (capacity) => (random.chance(0.12) ? capacity - random.int(0, 1) : Math.min(capacity, Math.round(capacity * random.bell(0.25, 0.95))))
  const demanded = [...demand].sort(([a], [b]) => a.localeCompare(b))
  const extras = random.sample(PITT_CATALOG.courses.filter((course) => course.levelIndex <= 1 && course.credits >= 1 && !demand.has(course.id)), 140)
  for (const [courseId, count] of [...demanded, ...extras.map((course) => [course.id, 0])]) {
    const course = PITT_CATALOG.course(courseId)
    const capacity = course.levelIndex === 0 ? random.int(40, 120) : random.int(15, 45)
    const sectionCount = 1 + (count > capacity / 2 ? 1 : 0)
    for (let n = 1; n <= sectionCount; n += 1) {
      const { meeting, room } = placeSection(course, capacity)
      sections.push({
        id: `${CURRENT_TERM}-${courseId}-${pad(n, 2)}`, term: CURRENT_TERM, courseId, number: pad(n, 2),
        capacity, enrolled: background(capacity), outsideSample: 0, waitlisted: 0, meeting, roomId: room, instructorId: instructorFor(course.subject, meeting),
        modality: random.chance(0.06) ? 'Online' : 'In person', status: 'open',
      })
    }
  }
  tables.sections = sections
  const sectionsByCourse = new Map()
  for (const section of sections) sectionsByCourse.set(section.courseId, [...(sectionsByCourse.get(section.courseId) || []), section])

  /* ---------- Enrollments, waitlists, seat requests, holds ---------- */
  const enrollments = []
  const seatRequests = []
  for (const student of random.shuffle(tables.students)) {
    const meetings = []
    for (const course of wanted.get(student.id) || []) {
      const options = random.shuffle(sectionsByCourse.get(course.id) || []).filter((section) => !meetings.some((meeting) => meetingsOverlap(meeting, section.meeting)))
      const open = options.find((section) => section.enrolled < section.capacity)
      const status = open ? 'enrolled' : options.length && random.chance(0.8) ? 'waitlisted' : null
      const section = open || options[0]
      if (!status) continue
      if (status === 'enrolled') {
        section.enrolled += 1
        meetings.push(section.meeting)
      } else {
        section.waitlisted += 1
      }
      enrollments.push({
        id: `EN-${pad(enrollments.length + 1, 6)}`, studentId: student.id, sectionId: section.id, courseId: course.id,
        term: CURRENT_TERM, credits: course.credits, status, ...(status === 'waitlisted' ? { position: section.waitlisted } : {}),
        registeredAt: iso(plusDays(ctx.asOf, -random.int(40, 90))),
      })
      if (status === 'waitlisted' && random.chance(0.35)) {
        seatRequests.push({
          id: `SR-${pad(seatRequests.length + 1, 4)}`, studentId: student.id, sectionId: section.id, reason: random.pick(SEAT_REASONS),
          status: random.weighted([['pending', 60], ['approved', 15], ['denied', 15], ['withdrawn', 10]]), requestedAt: iso(plusDays(ctx.asOf, -random.int(1, 20))),
        })
      }
    }
  }
  for (const section of sections) section.outsideSample = section.enrolled - enrollments.filter((row) => row.sectionId === section.id && row.status === 'enrolled').length
  for (const section of sections) section.status = section.enrolled >= section.capacity ? (section.waitlisted ? 'waitlist' : 'full') : 'open'
  tables.enrollments = enrollments
  tables.seatRequests = seatRequests

  tables.holds = tables.students.filter(() => random.chance(0.1)).map((student, index) => {
    const [type, label, owner] = random.weighted([[HOLD_TYPES[0], 50], [HOLD_TYPES[1], 25], [HOLD_TYPES[2], 25]])
    return { id: `HOLD-${pad(index + 1, 4)}`, studentId: student.id, type, label, owner, placedAt: iso(plusDays(ctx.asOf, -random.int(3, 60))), blocksRegistration: true }
  })
}
