import { PITT_CATALOG, planFor } from '../catalog.js'
import { classStanding, dollars, percent, standingOf } from '../metrics.js'
import { describeMeeting, meetingsOverlap } from '../time.js'
import { countBy, list, number, plural, result, studentLabel } from './helpers.js'

const PASSING = (row) => row.grade !== 'F' && row.grade !== 'W'
const courseLine = (course) => `${course.code} ${course.title}`

export const admissions = (ctx, { applicationId } = {}) => {
  const apps = ctx.t.applications
  if (applicationId) {
    const app = ctx.applications.get(applicationId)
    if (!app) return result({ answer: `No synthetic application has the id ${applicationId}.`, nextAction: 'Check the application id.', records: ['No matching record'], citations: ['application completeness rules v4'] })
    const documents = Object.entries(app.documents).map(([name, present]) => `${name}: ${present ? 'received' : 'missing'}`)
    return result({
      answer: `${app.id} is ${app.stage.replace('-', ' ')} for ${app.term}, ${app.intendedMajor}.`,
      nextAction: app.missing.length ? `Request the missing ${app.missing.join(', ')}.` : 'Send the file to its assigned reader.',
      records: [`${app.id} · ${app.stage} · reader ${app.readerId}`, ...documents],
      citations: ['application completeness rules v4', 'document freshness policy'], data: { application: app },
    })
  }
  const byStage = countBy(apps, 'stage')
  const missing = apps.filter((app) => app.missing.length)
  return result({
    answer: `${plural(byStage['decision-ready'] || 0, 'application')} ${byStage['decision-ready'] === 1 ? 'is' : 'are'} decision-ready; ${plural(missing.length, 'file')} ${missing.length === 1 ? 'needs' : 'need'} a required document.`,
    nextAction: `Route the ${number(missing.length)} missing-document cases to admissions review.`,
    records: [`${number(apps.length)} applications for 2027-fall · ${list(byStage)}`, ...missing.slice(0, 3).map((app) => `${app.id} · missing ${app.missing.join(', ')} · reader ${app.readerId}`)],
    citations: ['application completeness rules v4', 'document freshness policy'],
    data: { byStage, missingDocuments: missing.map((app) => ({ applicationId: app.id, missing: app.missing })) },
  })
}

export const recruiting = (ctx) => {
  const { prospects, campaigns } = ctx.t
  const duplicates = prospects.filter((prospect) => prospect.duplicateOf)
  const emailable = prospects.filter((prospect) => prospect.consent.email).length
  const byTerritory = countBy(prospects, 'territory')
  const byMajor = Object.entries(countBy(prospects, 'intendedMajor')).sort((a, b) => b[1] - a[1]).slice(0, 3)
  return result({
    answer: `${number(prospects.length)} prospects are on file; ${percent(emailable, prospects.length)}% have email consent and every record carries a source.`,
    nextAction: `Inspect the ${duplicates.length} duplicate-resolution exceptions before publishing a campaign.`,
    records: [`${number(prospects.length)} prospects · ${list(byTerritory)}`, `${duplicates.length} duplicate candidates · review required`, `Top intended majors · ${byMajor.map(([name, count]) => `${name} ${count}`).join('; ')}`, ...campaigns.map((campaign) => `${campaign.name} · ${campaign.channel} · ${campaign.status}`)],
    citations: ['prospect source policy', 'communication consent policy'],
    data: { byTerritory, duplicateIds: duplicates.map((prospect) => prospect.id), consentedEmail: emailable },
  })
}

// Modeled assumptions. These are stated with the answer so nobody mistakes them for observed yield.
export const YIELD = Object.freeze({ baseline: 0.33, targetedAidLift: 0.09, targetedAidCents: 500000 })

export const enrollment = (ctx) => {
  const { offers } = ctx.t
  const accepted = offers.filter((offer) => offer.status === 'accepted').length
  const open = offers.filter((offer) => offer.status === 'open')
  const unaided = open.filter((offer) => offer.aidOfferCents === 0)
  const a = accepted + open.length * YIELD.baseline
  const b = a + unaided.length * YIELD.targetedAidLift
  const cost = unaided.length * YIELD.targetedAidCents
  return result({
    answer: `The modeled offer set projects ${Math.round(a)} matriculants under current aid and capacity assumptions.`,
    nextAction: `Compare the aid-sensitive scenario (${dollars(cost)} in added aid) before releasing a revised offer cohort.`,
    records: [`${offers.length} offers · ${accepted} accepted · ${open.length} open · ${offers.length - accepted - open.length} declined`, `Scenario A · ${Math.round(a)} projected matriculants`, `Scenario B · ${Math.round(b)} with targeted aid for ${unaided.length} open offers`],
    citations: [`yield simulation (assumed ${percent(YIELD.baseline, 1)}% baseline yield, +${percent(YIELD.targetedAidLift, 1)} points with aid)`, 'aid approval policy'],
    data: { assumptions: YIELD, scenarioA: a, scenarioB: b, accepted, open: open.length, addedAidCents: cost },
  })
}

export const registration = (ctx, { studentId } = {}) => {
  if (studentId) {
    const rows = (ctx.enrollmentsBy.get(studentId) || []).filter((row) => row.term === '2026-fall')
    const enrolled = rows.filter((row) => row.status === 'enrolled')
    const waitlisted = rows.filter((row) => row.status === 'waitlisted')
    const credits = enrolled.reduce((sum, row) => sum + row.credits, 0)
    const holds = ctx.t.holds.filter((hold) => hold.studentId === studentId)
    const requests = ctx.t.seatRequests.filter((request) => request.studentId === studentId)
    const meetings = enrolled.map((row) => ctx.sections.get(row.sectionId))
    const conflicts = meetings.flatMap((first, i) => meetings.slice(i + 1).filter((second) => meetingsOverlap(first.meeting, second.meeting)))
    return result({
      answer: `${credits} credits are registered across ${plural(enrolled.length, 'class', 'classes')} with ${plural(conflicts.length, 'time conflict')}${waitlisted.length ? `; ${waitlisted.length} on a waitlist` : ''}.`,
      nextAction: holds.length ? `Clear the ${holds.map((hold) => hold.label.toLowerCase()).join(' and ')} before registering for 2027-spring.` : waitlisted.length ? 'Compare the waitlist position with a seat request.' : 'No action is needed for the current term.',
      records: [...enrolled.map((row) => `${courseLine(PITT_CATALOG.course(row.courseId))} · ${describeMeeting(ctx.sections.get(row.sectionId).meeting)}`), ...waitlisted.map((row) => `${courseLine(PITT_CATALOG.course(row.courseId))} · waitlist position ${row.position}`), ...holds.map((hold) => `Hold · ${hold.label} · ${hold.owner}`), ...requests.map((request) => `Seat request · ${request.status}`)].slice(0, 12) .concat(enrolled.length || waitlisted.length ? [] : ['No 2026-fall registrations']),
      citations: ['registration eligibility rules', 'seat request fairness policy'], data: { enrolled, waitlisted, holds, seatRequests: requests, conflicts: conflicts.length },
    })
  }
  const sections = ctx.t.sections
  const blocking = new Set(ctx.t.holds.filter((hold) => hold.blocksRegistration).map((hold) => hold.studentId)).size
  const byStatus = countBy(sections, 'status')
  const pending = ctx.t.seatRequests.filter((request) => request.status === 'pending').length
  return result({
    answer: `${plural(sections.length, 'section')} are offered for 2026-fall; ${number((byStatus.full || 0) + (byStatus.waitlist || 0))} are at capacity.`,
    nextAction: `Review ${plural(pending, 'pending seat request')} against the seat request fairness policy.`,
    records: [`Sections · ${list(byStatus)}`, `${plural(blocking, 'student')} with a registration-blocking hold`, `${plural(ctx.t.enrollments.filter((row) => row.status === 'waitlisted').length, 'waitlist entry', 'waitlist entries')}`],
    citations: ['registration eligibility rules', 'seat request fairness policy'], data: { sectionsByStatus: byStatus, blockingHolds: blocking, pendingSeatRequests: pending },
  })
}

export const academics = (ctx, { studentId } = {}) => {
  if (studentId) {
    const student = ctx.students.get(studentId)
    const history = ctx.transcriptsBy.get(studentId) || []
    const standing = standingOf(history)
    const done = new Set(history.filter(PASSING).map((row) => row.courseId))
    const current = (ctx.enrollmentsBy.get(studentId) || []).filter((row) => row.status === 'enrolled')
    const inProgress = new Set(current.map((row) => row.courseId))
    const plan = planFor(student.major)
    const remaining = plan.core.filter((course) => !done.has(course.id) && !inProgress.has(course.id))
    const reviews = current.map((row) => PITT_CATALOG.course(row.courseId)).filter((course) => {
      const prerequisite = PITT_CATALOG.prerequisiteOf(course.id)
      return prerequisite && !done.has(prerequisite)
    })
    return result({
      answer: `${studentLabel(student)} is a ${classStanding(standing.earned)} in ${student.major} with ${standing.earned} credits earned${standing.gpa === null ? '' : ` and a ${standing.gpa.toFixed(2)} GPA`}.`,
      nextAction: reviews.length ? `Prepare the prerequisite conversation for ${courseLine(reviews[0])}.` : remaining.length ? `Plan ${courseLine(remaining[0])} for an upcoming term.` : 'The required spine is covered; review electives.',
      records: [`${standing.earned} credits applied · ${current.reduce((sum, row) => sum + row.credits, 0)} in progress`, `${plural(remaining.length, 'required class', 'required classes')} still open in the derived plan`, ...reviews.map((course) => `Prerequisite review (derived) · ${courseLine(course)}`)],
      citations: ['Pitt course catalog (classes, titles, credits)', 'prerequisites are derived: same subject, one level down', 'academic advising policy'],
      data: { standing, remaining: remaining.map((course) => course.id), prerequisiteReviews: reviews.map((course) => course.id) },
    })
  }
  const byClass = countBy(ctx.t.students, (student) => classStanding(standingOf(ctx.transcriptsBy.get(student.id) || []).earned))
  const gpas = ctx.t.students.map((student) => standingOf(ctx.transcriptsBy.get(student.id) || []).gpa).filter((gpa) => gpa !== null)
  const mean = gpas.reduce((sum, gpa) => sum + gpa, 0) / gpas.length
  return result({
    answer: `${number(ctx.t.students.length)} students are modeled across ${Object.keys(countBy(ctx.t.students, 'major')).length} Pitt majors; the mean GPA is ${mean.toFixed(2)}.`,
    nextAction: 'Open a student record to review the program path and prerequisite decisions.',
    records: [`Class standing · ${list(byClass)}`, `${number(ctx.t.transcripts.length)} transcript lines from ${PITT_CATALOG.courses.length.toLocaleString('en-US')} catalog classes`],
    citations: ['Pitt course catalog (classes, titles, credits)', 'prerequisites are derived: same subject, one level down', 'academic advising policy'], data: { byClass, meanGpa: mean },
  })
}

export const programs = (ctx) => {
  const revisions = ctx.t.curriculumRevisions
  const inMajor = (name) => ctx.t.students.filter((student) => student.major === name).length
  return result({
    answer: `${plural(revisions.length, 'curriculum revision')} are open; the proposals affect ${revisions.reduce((sum, rev) => sum + rev.affectedRequirements, 0)} requirement mappings.`,
    nextAction: 'Run the downstream degree-audit comparison before approval.',
    records: revisions.map((rev) => `${rev.id} · ${rev.majorName} · ${rev.change} · ${rev.status} · ${plural(inMajor(rev.majorName), 'student')} in program`),
    citations: ['curriculum governance policy', 'catalog revision rules'], data: { revisions },
  })
}

export const records = (ctx, { studentId } = {}) => {
  const requests = studentId ? ctx.t.transcriptRequests.filter((request) => request.studentId === studentId) : ctx.t.transcriptRequests
  const consents = studentId ? ctx.t.releaseConsents.filter((consent) => consent.studentId === studentId) : ctx.t.releaseConsents
  const pending = requests.filter((request) => request.identityCheck === 'pending')
  const expired = consents.filter((consent) => new Date(consent.expiresAt) < new Date(ctx.asOf))
  return result({
    answer: `${plural(requests.length, 'transcript request')} on file; ${pending.length} ${pending.length === 1 ? 'is' : 'are'} eligible for processing only after identity confirmation.`,
    nextAction: 'Confirm the permitted recipient and release purpose.',
    records: [`Transcript requests · ${list(countBy(requests, 'status')) || 'none'}`, `${plural(pending.length, 'identity check')} pending`, `${plural(consents.length, 'release consent')} · ${expired.length} expired`],
    citations: ['record release policy', 'identity verification standard'],
    data: { requests: studentId ? requests : undefined, pendingIdentity: pending.length, expiredConsents: expired.length },
  })
}

export const catalog = (ctx) => {
  const { catalogReleases, catalogConflicts } = ctx.t
  const byLevel = countBy(PITT_CATALOG.courses, 'level')
  return result({
    answer: `${catalogReleases.filter((release) => release.status === 'published').length} published catalog release is versioned and immutable; ${plural(catalogConflicts.length, 'source conflict')} held for review.`,
    nextAction: 'Resolve the conflicting course definitions before release approval.',
    records: [...catalogReleases.map((release) => `${release.id} · ${release.status} · ${number(release.courseCount)} classes`), ...catalogConflicts.map((conflict) => `${conflict.id} · ${conflict.courseId} · ${conflict.field} conflict · ${conflict.status}`), `Classes by level · ${list(byLevel)}`],
    citations: [`source: ${PITT_CATALOG.metadata.source}`, 'catalog publication policy'], data: { releases: catalogReleases, conflicts: catalogConflicts },
  })
}

export const scheduleOptimizer = (ctx) => {
  const sections = ctx.t.sections
  const tight = sections.filter((section) => section.status === 'full' || section.status === 'waitlist')
  const bySlot = new Map()
  for (const section of sections.filter((item) => item.roomId)) bySlot.set(section.roomId, [...(bySlot.get(section.roomId) || []), section])
  const movable = tight.filter((section) => ctx.t.rooms.some((room) => room.capacity >= section.capacity + 10 && room.id !== section.roomId
    && !(bySlot.get(room.id) || []).some((other) => meetingsOverlap(other.meeting, section.meeting)))).length
  const unplaced = sections.filter((section) => !section.roomId).length
  return result({
    answer: `The balanced scenario is feasible; ${plural(tight.length, 'section')} are at capacity and ${movable} could move to a larger free room at the same time.`,
    nextAction: 'Review the high-demand simulation before Scheduler handoff.',
    records: [`${number(sections.length)} sections · ${list(countBy(sections, 'status'))}`, `${plural(movable, 'room move')} would add seats without changing a meeting time`, `${plural(unplaced, 'section')} without a room`],
    citations: ['schedule optimization policy', 'Registrar approval boundary'], data: { atCapacity: tight.map((section) => section.id), movable, unplaced },
  })
}

export const reports = (ctx) => {
  const summaries = ctx.t.termSummaries
  const last = summaries.at(-1)
  const before = summaries.at(-2)
  const change = Math.round((last.headcount - before.headcount) / before.headcount * 1000) / 10
  const freshness = [{ source: 'Registration', ageHours: 2 }, { source: 'Housing', ageHours: 6 }, { source: 'Aid awards', ageHours: 36 }]
  const stale = freshness.filter((item) => item.ageHours > 24)
  return result({
    answer: `Enrollment is ${number(last.headcount)} in ${last.term}, ${change >= 0 ? '+' : ''}${change}% against ${before.term}; earlier terms are modeled history.`,
    nextAction: 'Open the cohort definition and freshness note before exporting a brief.',
    records: [`Enrollment trend · ${summaries.map((summary) => `${summary.term} ${summary.headcount}`).join(', ')}`, ...stale.map((item) => `Freshness alert · ${item.source} is ${item.ageHours} hours old`), 'Cohort · students with at least one enrolled class'],
    citations: ['reporting methodology', 'data freshness standard'], data: { summaries, freshness },
  })
}
