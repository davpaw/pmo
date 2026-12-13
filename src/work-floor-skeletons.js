/**
 * Proposed-surface skeletons on the Work Floor (step 8.78.6). A skeleton shows a screen that does not exist yet the way the
 * demo shows work: the workflow it needs, which capabilities the registry already serves, a walk through it with fixture data,
 * and what it still needs. Coverage is computed from the registry, never typed in. Fixture data only.
 */
import { html } from '@highered/shared-ui'
import { GW_MCP_WORK_UNIT_REGISTRY } from './contracts/gw-mcp-work-units.js'

export const SKELETON_TEXT = Object.freeze({
  badge: 'Proposed, not built',
  sectionTitle: 'Proposed surfaces',
  sectionIntro: 'These screens do not exist yet. Open one to see the workflow it needs and how much of it the platform already covers.',
  open: 'Open skeleton',
  close: 'Close skeleton',
  host: 'Would live in',
  workflow: 'Workflow needed',
  coverage: 'Coverage',
  coverageSummary: '{registered} of {total} capabilities registered, {partial} partial, {missing} missing',
  capability: 'Capability',
  unit: 'Work unit',
  status: 'Status',
  registered: 'Registered',
  partial: 'Partial',
  missing: 'Missing',
  noUnit: 'No unit yet',
  walk: 'Walk the workflow',
  tryStep: 'Try this step',
  fixtureResult: 'Fixture result',
  needsNext: 'What it needs next',
  actors: Object.freeze({ student: 'Student', ai: 'AI assistant', staff: 'Staff', system: 'System' }),
  proposedCount: '{n} proposed',
})

/**
 * A capability is Registered when its unit is in the registry, Partial when the unit exists but the skeleton says it covers only
 * part of the need, and Missing when no unit serves it. `unitId: null` always means Missing.
 */
const unitIndex = () => new Map(GW_MCP_WORK_UNIT_REGISTRY.map((unit) => [unit.id, unit]))

export const SKELETONS = Object.freeze([
  Object.freeze({
    id: 'course-search', district: 'registration', title: 'Find the right class',
    host: 'Student, Registration',
    summary: 'Ask for a class in your own words; see open sections that fit your major and your week, then save one to a plan.',
    workflow: [
      { actor: 'student', text: 'Asks: “Find an open calculus class that fits my Tuesday.”', unitId: 'highered.registration.course-search', ask: 'Find an open calculus class',
        result: ['MATH 0220 Calculus 1, MWF 9:00, 4 seats left', 'MATH 0220 Calculus 1, TTh 1:00, 11 seats left', 'MATH 0230 Calculus 2, MWF 11:00, full (waitlist open)'] },
      { actor: 'ai', text: 'Looks the courses up in the catalog and keeps only sections that fit the schedule.', unitId: 'highered.catalog.course-search', ask: 'Find calculus courses',
        result: ['Catalog lists 3 calculus courses this term', 'Section TTh 1:00 has no conflict with your lab'] },
      { actor: 'ai', text: 'Explains whether each class counts toward the degree.', unitId: 'highered.academics.course-fit', ask: 'Does this class count toward my major?',
        result: ['MATH 0220 counts toward the Biology B.S. quantitative requirement'] },
      { actor: 'student', text: 'Compares two sections and saves one to a schedule plan.', unitId: 'highered.registration.schedule-plan', ask: 'Build schedule options A, B, and C',
        result: ['Plan A: TTh 1:00 section; Plan B: MWF 9:00 section'] },
    ],
    needs: [
      { capability: 'Search open class sections', unitId: 'highered.registration.course-search' },
      { capability: 'Browse and inspect catalog courses', unitId: 'highered.catalog.course-search' },
      { capability: 'Say whether a course counts toward the degree', unitId: 'highered.academics.course-fit' },
      { capability: 'Save sections to a schedule plan', unitId: 'highered.registration.schedule-plan' },
      { capability: 'Filter sections by time conflict and seats left', unitId: null, note: 'No read returns conflict-free sections; the search returns every match.' },
    ],
    next: ['A read that filters sections by the student schedule and seats left', 'A results list with compare and save, led by the ask box', 'Student Registration route to host it (8.77.3 audit)'],
  }),
  Object.freeze({
    id: 'seat-requests', district: 'registration', title: 'Ask for a seat in a full class',
    host: 'Student, Requests',
    summary: 'When a section is full or a prerequisite is missing, ask for a review; a person decides and the student sees the answer.',
    workflow: [
      { actor: 'student', text: 'Tries to add a full section and is told why.', unitId: 'highered.registration.registration-change', ask: 'Add this section',
        result: ['MATH 0230 is full. You can join the waitlist or request a review.'] },
      { actor: 'student', text: 'Requests a prerequisite override with a reason.', unitId: 'highered.registration.override-request', ask: 'Request a prerequisite override',
        result: ['Request prepared for registrar review with your transcript attached'] },
      { actor: 'staff', text: 'The registrar approves or declines with a reason; the decision is audited.', unitId: null,
        result: ['Approved: seat held for 48 hours'] },
      { actor: 'system', text: 'Clears any hold that blocks the add.', unitId: 'highered.registration.hold-clearance', ask: 'Clear this registration hold',
        result: ['Advising hold cleared after the advisor confirmed your plan'] },
    ],
    needs: [
      { capability: 'Add, drop or swap a class', unitId: 'highered.registration.registration-change' },
      { capability: 'Request a prerequisite or seat override', unitId: 'highered.registration.override-request' },
      { capability: 'Clear a registration hold', unitId: 'highered.registration.hold-clearance' },
      { capability: 'Seat-specific reason codes and a seat hold window', unitId: 'highered.registration.override-request', partial: true, note: 'The override request exists; seat reasons and a timed hold are not defined.' },
      { capability: 'Read the status of my request', unitId: null, note: 'Students see proposals in Requests, but there is no registration-specific status read.' },
    ],
    next: ['Seat reason codes and a hold window in the override request contract', 'A request status read for the student', 'Student Requests route section for registration requests'],
  }),
  Object.freeze({
    id: 'waitlist', district: 'registration', title: 'Join a waitlist and be enrolled when a seat opens',
    host: 'Student, Registration',
    summary: 'Join a waitlist for a full section, see your position, and let the system propose enrollment when a seat opens.',
    workflow: [
      { actor: 'student', text: 'Joins the waitlist for a full section.', unitId: 'highered.registration.waitlist', ask: 'Join the waitlist',
        result: ['You are on the waitlist for MATH 0230 (section 2)'] },
      { actor: 'ai', text: 'Shows your position and the chance a seat opens before the term starts.', unitId: null,
        result: ['Position 3 of 12; about 2 seats usually open'] },
      { actor: 'system', text: 'A seat opens and enrollment is proposed to the student for approval.', unitId: 'highered.registration.registration-change', ask: 'Add this section',
        result: ['A seat opened in MATH 0230. Approve to enroll within 24 hours.'] },
      { actor: 'student', text: 'Leaves the waitlist when no longer needed.', unitId: 'highered.registration.waitlist', ask: 'Leave the waitlist',
        result: ['You left the waitlist; your place goes to the next student'] },
    ],
    needs: [
      { capability: 'Join or leave a waitlist', unitId: 'highered.registration.waitlist' },
      { capability: 'Enroll from the waitlist when a seat opens', unitId: 'highered.registration.registration-change' },
      { capability: 'Waitlist position and likelihood', unitId: null, note: 'No read returns position or history.' },
      { capability: 'Tell the student a seat opened', unitId: null, note: 'No notification unit for registration events; the channel contract exists.' },
    ],
    next: ['A waitlist position read', 'A seat-opened event and notification', 'Student Registration route section for waitlists'],
  }),

  Object.freeze({
    id: 'scholarship-intake', district: 'admissions', title: 'Apply for scholarships without filling in the same form twice',
    host: 'Applicant, Journey',
    summary: 'One intake that finds the scholarships a person may qualify for, collects the evidence once, and tracks each decision.',
    workflow: [
      { actor: 'student', text: 'Asks: “What scholarships could I get?”', unitId: 'highered.aid-eligibility.eligibility', ask: 'Why am I eligible for this grant?',
        result: ['3 scholarships match your program and residency', 'The Biology Merit award needs one essay'] },
      { actor: 'ai', text: 'Fills the shared intake from what the application already holds and asks only for what is missing.', unitId: 'highered.admissions.requirements', ask: 'What are the requirements for this program?',
        result: ['Reused: transcript, residency, program choice', 'Still needed: one 500-word essay'] },
      { actor: 'student', text: 'Uploads the evidence once; it is attached to every scholarship that needs it.', unitId: 'highered.student-aid.aid-document', ask: 'Upload verification documents',
        result: ['Essay attached to 1 scholarship; transcript attached to 3'] },
      { actor: 'staff', text: 'A reviewer scores each scholarship and the decision is audited.', unitId: null,
        result: ['Biology Merit: awarded, 2,000 dollars; two others: waitlisted'] },
    ],
    needs: [
      { capability: 'Explain which awards a person is eligible for', unitId: 'highered.aid-eligibility.eligibility' },
      { capability: 'Explain what an application still needs', unitId: 'highered.admissions.requirements' },
      { capability: 'Submit evidence for aid', unitId: 'highered.student-aid.aid-document' },
      { capability: 'A scholarship application with its own deadline and essay', unitId: 'highered.student-aid.aid-document', partial: true, note: 'Documents can be submitted; there is no scholarship application or scoring record.' },
      { capability: 'Reviewer scoring and an award decision', unitId: null, note: 'No unit records a scholarship score or award decision.' },
    ],
    next: ['A scholarship application and award decision unit', 'One intake that reuses application data', 'Applicant Journey section to host it'],
  }),
  Object.freeze({
    id: 'deposit-intent', district: 'enrollment', title: 'Say yes, pay the deposit, and see what is left before day one',
    host: 'Applicant, Journey',
    summary: 'Accept the offer, state intent, pay the deposit, and watch readiness reach done.',
    workflow: [
      { actor: 'student', text: 'Reviews the offer and its deadline.', unitId: 'highered.enrollment.offer', ask: 'Show my offer details',
        result: ['Offer: Biology B.S., 9,400 dollars aid, reply by January 15'] },
      { actor: 'student', text: 'Accepts and states intent to enroll.', unitId: 'highered.enrollment.acceptance', ask: 'Accept my offer',
        result: ['Acceptance prepared; confirm to send'] },
      { actor: 'student', text: 'Pays the enrollment deposit.', unitId: 'highered.enrollment.deposit', ask: 'Pay my enrollment deposit',
        result: ['Deposit of 300 dollars prepared; nothing is charged until you approve'] },
      { actor: 'system', text: 'Shows matriculation readiness and the next task.', unitId: 'highered.enrollment.matriculation', ask: 'What do I need before I can enroll?',
        result: ['4 of 6 steps done; next: immunization record'] },
    ],
    needs: [
      { capability: 'Review an offer', unitId: 'highered.enrollment.offer' },
      { capability: 'Accept or decline an offer', unitId: 'highered.enrollment.acceptance' },
      { capability: 'Prepare an enrollment deposit', unitId: 'highered.enrollment.deposit' },
      { capability: 'Matriculation readiness and tasks', unitId: 'highered.enrollment.matriculation' },
      { capability: 'Payment confirmation and receipt', unitId: null, note: 'The deposit is prepared as a proposal; there is no receipt read.' },
    ],
    next: ['Check whether the student module already hosts acceptance (ui-student has an acceptance view)', 'A deposit receipt read', 'Applicant Journey section for deposit and readiness'],
  }),
  Object.freeze({
    id: 'attendance-records', district: 'records', title: 'See attendance, and ask about a gap',
    host: 'Student, Progress',
    summary: 'Show attendance by class, explain what counts, and send a correction request when a record looks wrong.',
    workflow: [
      { actor: 'student', text: 'Asks: “Show my attendance in biology.”', unitId: 'highered.records.attendance', ask: 'Show my attendance in biology',
        result: ['BIOL 0100: 94 percent, 2 absences (Sept 12, Oct 3)', 'CHEM 0110: 100 percent'] },
      { actor: 'ai', text: 'Explains the policy and what an excused absence needs.', unitId: null,
        result: ['Excused absences need a note within 5 days'] },
      { actor: 'student', text: 'Reports a wrong entry.', unitId: 'highered.records.record-correction', ask: 'Report an incorrect grade',
        result: ['Correction request prepared for the instructor and registrar'] },
    ],
    needs: [
      { capability: 'View attendance history', unitId: 'highered.records.attendance' },
      { capability: 'Request a correction to a record', unitId: 'highered.records.record-correction' },
      { capability: 'Explain the attendance policy', unitId: null, note: 'The compliance policy read exists but no attendance policy is registered.' },
      { capability: 'Instructor excuse and attendance entry', unitId: null, note: 'Instructors have no unit to record or excuse attendance.' },
    ],
    next: ['An attendance policy in the policy library', 'An instructor attendance entry unit', 'Student Progress section for attendance'],
  }),
  Object.freeze({
    id: 'work-study', district: 'finances', title: 'Work-study hours and compliance',
    host: 'Student, Money',
    summary: 'Track hours against the award, flag the limit before it is passed, and show the supervisor the sign-off.',
    workflow: [
      { actor: 'student', text: 'Asks: “How many work-study hours can I still work?”', unitId: 'highered.student-aid.aid-summary', ask: 'What aid did I receive?',
        result: ['Award: 2,800 dollars; used 1,950; about 120 hours left at 7.25 an hour'] },
      { actor: 'staff', text: 'The supervisor approves the timesheet.', unitId: null,
        result: ['Week of Nov 3 approved: 12 hours'] },
      { actor: 'system', text: 'Warns before the award limit and before any weekly cap.', unitId: null,
        result: ['You will reach 90 percent of your award in about 2 weeks'] },
      { actor: 'student', text: 'Asks for more award hours.', unitId: 'highered.aid-eligibility.exception-review', ask: 'Request a SAP appeal',
        result: ['Exception request prepared for aid review'] },
    ],
    needs: [
      { capability: 'See the work-study award', unitId: 'highered.student-aid.aid-summary', partial: true, note: 'The aid summary lists awards; it does not break out work-study hours.' },
      { capability: 'Ask for an exception or more hours', unitId: 'highered.aid-eligibility.exception-review' },
      { capability: 'Record and approve hours', unitId: null, note: 'No timesheet or supervisor approval unit.' },
      { capability: 'Warn before the award or weekly cap', unitId: null, note: 'No hours read to base a warning on.' },
      { capability: 'Compliance check against federal rules', unitId: null, note: 'No work-study compliance unit.' },
    ],
    next: ['Timesheet, supervisor approval and hours-remaining units', 'A work-study compliance rule set', 'Student Money section for work-study'],
  }),

  Object.freeze({
    id: 'campus-wayfinding', district: 'campus-life', title: 'Find places and people on campus',
    host: 'Student, Home',
    summary: 'Ask where your next class, a class by code, a building or an office is, and see it on the map with directions. A friend appears only when they chose to share.',
    workflow: [
      { actor: 'student', text: 'Asks: “Where is my next class?”', unitId: 'highered.registration.schedule', ask: 'Show my schedule',
        result: ['BIO-220 Human Physiology Lab, today 1:00 PM, Langley Lab room 110', 'About 4 minutes north-east of the Cathedral of Learning'] },
      { actor: 'student', text: 'Asks: “Where is class BS101?” or “Where is Schenley Hall?”', unitId: 'highered.catalog.course-detail', ask: 'What does MATH 0220 cover?',
        result: ['BS101 Biological Systems I: Langley Lab 105, Mon, Wed, Fri 9:00 AM', 'Schenley Hall: 4100 Forbes Avenue, open until 8:00 PM'] },
      { actor: 'ai', text: 'Draws the building on the campus map and gives step-by-step directions.', unitId: null,
        result: ['Head south-west; walk about 3 minutes to Schenley Hall', 'Map marker and a text route for screen readers'] },
      { actor: 'student', text: 'Asks: “Which building is my friend Ava Chen in right now?”', unitId: 'highered.compliance.consent', ask: 'Authorize my parent to view this record',
        result: ['Ava shared her class schedule with you (SMS confirmed); her schedule puts her in Langley Lab at 1:00 PM', 'Marcus has not confirmed, so nothing is shown'] },
    ],
    needs: [
      { capability: 'Find my next class and its room', unitId: 'highered.registration.schedule', partial: true, note: 'The schedule read has times; the room and building are not part of its result.' },
      { capability: 'Find a class by its code', unitId: 'highered.catalog.course-detail', partial: true, note: 'Course detail has no meeting place.' },
      { capability: 'Find a building or office', unitId: 'highered.operations.facility-status', partial: true, note: 'Facility status says whether a building is open, not where it is.' },
      { capability: 'Show a campus map and directions', unitId: null, note: 'No unit returns a place or a route.' },
      { capability: 'Show a friend’s building, only with their consent', unitId: 'highered.compliance.consent', partial: true, note: 'Consent can be recorded; no unit returns a consented friend schedule or location.' },
    ],
    next: ['A place read: building, room, hours, coordinates and directions', 'A consented friend schedule read that follows the demo’s sharing rules (opt-in, one-to-one, one-time SMS code, revocable)', 'A map component in shared-ui and a Home entry led by the ask box'],
  }),
])

export const skeletonsFor = (districtId) => SKELETONS.filter((skeleton) => skeleton.district === districtId)

/** Each capability with its status from the registry. */
export const coverageOf = (skeleton) => {
  const units = unitIndex()
  const rows = skeleton.needs.map((need) => {
    const unit = need.unitId ? units.get(need.unitId) : null
    const status = !unit ? 'missing' : need.partial ? 'partial' : 'registered'
    return { ...need, unit, status }
  })
  const count = (status) => rows.filter((row) => row.status === status).length
  return { rows, registered: count('registered'), partial: count('partial'), missing: count('missing'), total: rows.length }
}

const fill = (template, values) => String(template).replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''))
export const summaryLine = (coverage) => fill(SKELETON_TEXT.coverageSummary, coverage)

/** The skeleton card in a workspace's list. */
export const renderSkeletonCard = (skeleton, open) => html`<li class="floor-unit floor-unit--proposed">
  <div class="floor-unit-top"><span class="floor-effect">${SKELETON_TEXT.badge}</span></div>
  <h4>${skeleton.title}</h4><p class="muted">${skeleton.summary}</p>
  <p class="floor-examples-label">${SKELETON_TEXT.host}: ${skeleton.host}</p>
  <div class="floor-unit-actions"><button type="button" class="secondary-button" data-floor-action="${open ? 'skeleton-close' : 'skeleton-open'}" data-skeleton="${skeleton.id}">${open ? SKELETON_TEXT.close : SKELETON_TEXT.open}</button></div>
</li>`

/** The open skeleton: workflow walk, coverage table, what it needs. `renderRunFor(unitId)` draws a live run under a step. */
export const renderSkeleton = (skeleton, { renderRunFor = () => '', stepOpen = {} } = {}) => {
  const coverage = coverageOf(skeleton)
  return html`<section class="floor-skeleton" aria-labelledby="skel-${skeleton.id}">
    <p class="floor-eyebrow">${SKELETON_TEXT.badge}</p>
    <h3 id="skel-${skeleton.id}" tabindex="-1">${skeleton.title}</h3>
    <p>${skeleton.summary}</p>
    <h4>${SKELETON_TEXT.workflow}</h4>
    <ol class="floor-flow">${skeleton.workflow.map((step, index) => html`<li class="floor-flow-step floor-flow-step--${step.actor}">
      <span class="floor-actor">${SKELETON_TEXT.actors[step.actor]}</span>
      <p>${step.text}</p>
      <div class="floor-unit-actions">
        ${step.unitId ? html`<button type="button" class="secondary-button" data-floor-action="skeleton-step" data-skeleton="${skeleton.id}" data-step="${index}" data-unit="${step.unitId}" data-ask="${step.ask || ''}">${SKELETON_TEXT.tryStep}</button>` : ''}
        <button type="button" class="secondary-button" data-floor-action="skeleton-peek" data-skeleton="${skeleton.id}" data-step="${index}" aria-expanded="${stepOpen[index] ? 'true' : 'false'}">${SKELETON_TEXT.fixtureResult}</button>
      </div>
      ${stepOpen[index] ? html`<ul class="floor-fixture">${step.result.map((line) => html`<li>${line}</li>`)}</ul>` : ''}
      ${step.unitId ? renderRunFor(step.unitId, index) : ''}
    </li>`)}</ol>
    <h4>${SKELETON_TEXT.coverage}</h4>
    <p class="floor-coverage-summary" role="status">${summaryLine(coverage)}</p>
    <table class="floor-coverage"><thead><tr><th scope="col">${SKELETON_TEXT.capability}</th><th scope="col">${SKELETON_TEXT.unit}</th><th scope="col">${SKELETON_TEXT.status}</th></tr></thead>
      <tbody>${coverage.rows.map((row) => html`<tr class="is-${row.status}"><th scope="row">${row.capability}${row.note ? html`<small>${row.note}</small>` : ''}</th>
        <td>${row.unit ? row.unit.label : SKELETON_TEXT.noUnit}</td><td><span class="floor-status floor-status--${row.status}">${SKELETON_TEXT[row.status]}</span></td></tr>`)}</tbody></table>
    <h4>${SKELETON_TEXT.needsNext}</h4>
    <ul>${skeleton.next.map((line) => html`<li>${line}</li>`)}</ul>
  </section>`
}
