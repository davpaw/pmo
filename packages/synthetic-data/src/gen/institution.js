import { FIRST_NAMES, HIGH_SCHOOLS, LAST_NAMES } from '../names.js'
import { PITT_CATALOG, planFor } from '../catalog.js'
import { pad } from '../prng.js'
import { CURRENT_TERM, iso, plusDays, plusMinutes } from '../time.js'

const TERRITORIES = [['Western PA', 38], ['Eastern PA', 16], ['New Jersey', 9], ['New York', 9], ['Ohio', 8], ['Maryland', 6], ['Virginia', 4], ['International', 10]]
const SOURCES = ['Search purchase', 'Campus visit', 'Virtual info session', 'Counselor referral', 'Common App', 'Website inquiry']
const DOCUMENTS = ['transcript', 'essay', 'recommendation']
const SAFETY_CATEGORIES = [['Slip and fall', 'low'], ['Lost property', 'low'], ['Suspicious activity', 'medium'], ['Alarm activation', 'medium'], ['Medical assist', 'high'], ['Facilities hazard', 'medium']]
const OBLIGATIONS = [
  ['FERPA training', 'FERPA', 'annual'], ['Accessibility attestation', 'Section 508', 'annual'], ['Records retention review', 'Records policy', 'annual'],
  ['Clery Act reporting', 'Clery Act', 'annual'], ['Title IX training', 'Title IX', 'annual'], ['Data access recertification', 'Access policy', 'quarterly'],
  ['Vendor privacy review', 'Procurement policy', 'annual'], ['Emergency contact audit', 'Safety policy', 'semester'],
]
const EVENTS = ['Welcome Week Cookout', 'Career Fair', 'Homecoming Parade', 'Study Abroad Info Night', 'Club Showcase', 'Fall Concert', 'Research Symposium',
  'Wellness Walk', 'Transfer Student Mixer', 'Volunteer Day', 'Film Night', 'Alumni Panel', 'Hackathon', 'Poetry Open Mic']

const makeName = (random) => ({ first: random.pick(FIRST_NAMES), last: random.pick(LAST_NAMES) })

export const generateAdmissions = (ctx) => {
  const { random, tables } = ctx
  const majors = PITT_CATALOG.majors.filter((major) => major.courseIds.length >= 8)
  const readers = tables.staff.filter((member) => member.role === 'admissions-reader')
  const prospects = []
  for (let i = 0; i < 520; i += 1) {
    const name = makeName(random)
    prospects.push({
      id: `P-${pad(i + 1, 4)}`, name, highSchool: random.pick(HIGH_SCHOOLS), territory: random.weighted(TERRITORIES), source: random.pick(SOURCES),
      intendedMajor: random.pick(majors).name, stage: i < 280 ? 'applied' : random.weighted([['inquiry', 60], ['engaged', 40]]),
      consent: { email: random.chance(0.8), sms: random.chance(0.35) }, duplicateOf: null, createdAt: iso(plusDays(ctx.asOf, -random.int(5, 240))),
    })
  }
  // A few repeat inquiries, so duplicate resolution has real cases.
  for (const prospect of random.sample(prospects.slice(280), 14)) {
    const original = prospects[random.int(0, 279)]
    prospect.name = { ...original.name }
    prospect.highSchool = original.highSchool
    prospect.duplicateOf = original.id
  }
  tables.prospects = prospects
  tables.campaigns = [
    { id: 'CMP-1', name: 'Engineering inquiry follow-up', filter: { majorContains: 'Engineering' }, channel: 'email', status: 'draft' },
    { id: 'CMP-2', name: 'Western PA campus visit invite', filter: { territory: 'Western PA' }, channel: 'email', status: 'scheduled' },
    { id: 'CMP-3', name: 'Virtual session reminder', filter: { source: 'Virtual info session' }, channel: 'sms', status: 'draft' },
    { id: 'CMP-4', name: 'Counselor referral thank-you', filter: { source: 'Counselor referral' }, channel: 'email', status: 'sent' },
  ]

  const applications = []
  const decisions = []
  const offers = []
  prospects.slice(0, 280).forEach((prospect, index) => {
    const missing = random.chance(0.12) ? [random.pick(DOCUMENTS)] : []
    const complete = missing.length === 0
    const stage = !complete ? 'missing-documents'
      : random.weighted([['in-review', 30], ['decision-ready', 24], ['admitted', 28], ['waitlisted', 5], ['denied', 13]])
    const reader = random.pick(readers)
    const application = {
      id: `APP-${2000 + index}`, prospectId: prospect.id, name: { ...prospect.name }, term: '2027-fall', intendedMajor: prospect.intendedMajor,
      gpa: Math.round(random.bell(2.9, 4) * 100) / 100, submittedAt: iso(plusDays(ctx.asOf, -random.int(1, 50))), stage,
      documents: Object.fromEntries(DOCUMENTS.map((doc) => [doc, !missing.includes(doc)])), missing, readerId: reader.id,
    }
    applications.push(application)
    if (['admitted', 'waitlisted', 'denied'].includes(stage)) {
      decisions.push({ applicationId: application.id, outcome: stage === 'admitted' ? 'admit' : stage === 'denied' ? 'deny' : 'waitlist', decidedBy: reader.id, decidedAt: iso(plusDays(ctx.asOf, -random.int(0, 12))), reason: 'Reviewed against the published admission criteria.' })
    }
    if (stage === 'admitted') {
      offers.push({
        applicationId: application.id, status: random.weighted([['open', 55], ['accepted', 33], ['declined', 12]]), depositCents: 50000,
        aidOfferCents: random.chance(0.7) ? random.int(3, 22) * 100000 : 0, deadline: '2027-05-01',
      })
    }
  })
  tables.applications = applications
  tables.decisions = decisions
  tables.offers = offers
}

export const generateInstitution = (ctx) => {
  const { random, tables } = ctx
  const majors = PITT_CATALOG.majors.filter((major) => major.courseIds.length >= 8)
  const staffOf = (role) => tables.staff.filter((member) => member.role === role)

  /* ---------- Curriculum and catalog ---------- */
  tables.curriculumRevisions = random.sample(majors, 6).map((major, index) => {
    const plan = planFor(major.name)
    const target = plan.electives[0] || plan.core[0]
    return {
      id: `CR-${100 + index}`, majorName: major.name, change: `Make ${target.code} ${target.title} a required class`,
      courseId: target.id, affectedRequirements: random.int(1, 3), status: random.weighted([['proposed', 40], ['in-review', 40], ['approved', 20]]),
    }
  })
  tables.catalogReleases = [
    { id: 'v2026.08.30', status: 'published', source: PITT_CATALOG.metadata.source, courseCount: PITT_CATALOG.courses.length, immutable: true },
    { id: 'v2026.10.18-draft', status: 'draft', source: PITT_CATALOG.metadata.source, courseCount: PITT_CATALOG.courses.length, immutable: false },
  ]
  tables.catalogConflicts = random.sample(PITT_CATALOG.courses.filter((course) => course.credits >= 3), 3).map((course, index) => ({
    id: `CONF-${index + 1}`, courseId: course.id, field: 'credits',
    values: [{ source: 'Registrar import', value: course.credits }, { source: 'Department submission', value: course.credits + 1 }], status: 'review-required',
  }))

  /* ---------- Records ---------- */
  tables.transcriptRequests = random.sample(tables.students, 40).map((student, index) => ({
    id: `TR-${pad(index + 1, 4)}`, studentId: student.id, recipient: random.weighted([['student', 40], ['another institution', 40], ['employer', 20]]),
    purpose: random.pick(['Transfer application', 'Graduate application', 'Employment verification', 'Personal records']),
    identityCheck: random.weighted([['confirmed', 70], ['pending', 30]]), status: random.weighted([['received', 50], ['processing', 30], ['sent', 20]]),
    requestedAt: iso(plusDays(ctx.asOf, -random.int(0, 14))),
  }))
  tables.releaseConsents = random.sample(tables.students, 30).map((student, index) => ({
    id: `RC-${pad(index + 1, 4)}`, studentId: student.id, recipient: random.pick(['Parent or guardian', 'Scholarship sponsor', 'Employer']),
    scope: random.pick(['Enrollment verification', 'Grades', 'Billing']), expiresAt: iso(plusDays(ctx.asOf, random.int(-20, 300))),
  }))

  /* ---------- Operations ---------- */
  const exceptions = []
  const owners = [...staffOf('facilities-operator'), ...staffOf('registrar')]
  for (const section of tables.sections.filter((item) => !item.roomId)) {
    exceptions.push({ id: `OPS-${pad(exceptions.length + 1, 4)}`, type: 'room-assignment', ref: section.id, workflow: 'class scheduling', ownerId: random.chance(0.4) ? random.pick(owners).id : null, dueAt: iso(plusDays(ctx.asOf, random.int(1, 7))), status: 'open' })
  }
  const adjuncts = new Set(tables.staff.filter((member) => member.adjunct).map((member) => member.id))
  for (const section of tables.sections.filter((item) => adjuncts.has(item.instructorId)).slice(0, 12)) {
    exceptions.push({ id: `OPS-${pad(exceptions.length + 1, 4)}`, type: 'teaching-assignment', ref: section.id, workflow: 'faculty staffing', ownerId: random.chance(0.5) ? random.pick(owners).id : null, dueAt: iso(plusDays(ctx.asOf, random.int(1, 10))), status: 'awaiting-confirmation' })
  }
  for (let i = 0; i < 6; i += 1) {
    exceptions.push({ id: `OPS-${pad(exceptions.length + 1, 4)}`, type: 'room-turnover', ref: random.pick(tables.rooms).id, workflow: 'facilities', ownerId: random.chance(0.7) ? random.pick(owners).id : null, dueAt: iso(plusDays(ctx.asOf, random.int(0, 4))), status: 'open' })
  }
  tables.operationalExceptions = exceptions

  /* ---------- Compliance ---------- */
  const officers = staffOf('compliance-officer')
  tables.obligations = OBLIGATIONS.map(([name, regulation, cadence], index) => ({
    id: `OB-${index + 1}`, name, regulation, cadence, ownerId: random.pick(officers).id,
    status: random.weighted([['current', 70], ['overdue', 15], ['pending', 15]]), dueAt: iso(plusDays(ctx.asOf, random.int(-15, 120))),
  }))
  tables.attestations = tables.staff.filter(() => random.chance(0.35)).map((member) => {
    const obligation = random.pick(tables.obligations)
    return { staffId: member.id, obligationId: obligation.id, status: random.weighted([['complete', 75], ['overdue', 15], ['pending', 10]]) }
  })

  /* ---------- Safety ---------- */
  const responders = staffOf('safety-responder')
  tables.incidents = Array.from({ length: 30 }, (_, index) => {
    const [category, severity] = random.pick(SAFETY_CATEGORIES)
    const status = random.weighted([['responder-assigned', 40], ['follow-up-due', 25], ['closed', 35]])
    const closed = status === 'closed'
    const reportedAt = closed ? plusDays(ctx.asOf, -random.int(1, 20)) : plusMinutes(ctx.asOf, -random.int(10, 48 * 60))
    const followUpDueAt = closed ? plusMinutes(reportedAt, random.int(60, 60 * 72)) : random.chance(0.15) ? plusMinutes(ctx.asOf, -random.int(5, 120)) : plusMinutes(ctx.asOf, random.int(10, 60 * 30))
    return {
      id: `SIM-${40 + index}`, category, severity, building: random.pick(tables.rooms).id.split('-')[0], reportedAt: iso(reportedAt),
      status, responderId: random.pick(responders).id, followUpDueAt: iso(followUpDueAt), disclosure: 'restricted',
    }
  })

  /* ---------- Campus life ---------- */
  tables.events = EVENTS.map((name, index) => ({
    id: `EV-${pad(index + 1, 3)}`, name, startsAt: iso(plusDays('2026-10-19T22:00:00Z', index * 2 - 1)), capacity: random.pick([40, 80, 150, 400]),
    status: index === 0 ? 'open' : random.weighted([['open', 70], ['full', 10], ['draft', 20]]),
  }))
  tables.eventRsvps = tables.events.flatMap((event) => random.sample(tables.students, random.int(5, 25)).map((student) => ({ eventId: event.id, studentId: student.id })))
  const moderators = staffOf('events-moderator')
  tables.campusMessages = Array.from({ length: 6 }, (_, index) => ({
    id: `MSG-${index + 1}`, author: 'Student organization', subject: random.pick(['Club meeting reminder', 'Volunteer call', 'Fundraiser announcement', 'Study group invite']),
    status: random.weighted([['pending-approval', 50], ['approved', 40], ['rejected', 10]]), moderatorId: random.pick(moderators).id,
  }))

  /* ---------- People and access ---------- */
  tables.roleAssignments = tables.staff.map((member, index) => ({
    id: `RA-${pad(index + 1, 5)}`, staffId: member.id, role: member.role, scope: member.school || member.homeSubject || 'campus', grantedAt: iso(plusDays(ctx.asOf, -random.int(30, 900))),
    expiresAt: null, status: random.chance(0.03) ? 'pending-approval' : 'active',
  }))
  const advisors = staffOf('advisor')
  tables.advisorRelationships = random.sample(tables.students, 12).map((student, index) => ({
    id: `AR-${index + 1}`, studentId: student.id, advisorId: random.pick(advisors).id, reason: 'Interim advising', expiresAt: '2026-12-20', status: 'active',
  }))

  /* ---------- Historical headcount ---------- */
  const headcount = tables.students.length
  tables.termSummaries = tables.terms.filter((term) => term.status === 'past').map((term, index, list) => ({
    term: term.id, headcount: Math.round(headcount * (0.8 + index * 0.025 + random.next() * 0.02)), basis: 'modeled history',
  })).concat([{ term: CURRENT_TERM, headcount: tables.enrollments.filter((row) => row.status === 'enrolled').reduce((set, row) => set.add(row.studentId), new Set()).size, basis: 'current enrollments' }])
}
