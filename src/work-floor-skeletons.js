/**
 * Proposed-surface skeletons on the Work Floor (step 8.78.6). A skeleton shows a screen that does not exist yet the way the
 * demo shows work: the workflow it needs, which capabilities the registry already serves, a walk through it with fixture data,
 * and what it still needs. Coverage is computed from the registry, never typed in. Fixture data only.
 */
import { html } from '@highered/shared-ui'
import { districts, roles } from './work-floor-model.js'
import { peopleText } from './work-floor-people.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from './contracts/gw-mcp-work-units.js'

export const SKELETON_TEXT = Object.freeze({
  badge: 'Proposed, not built',
  sectionTitle: 'Proposed surfaces',
  sectionIntro: 'These screens do not exist yet. Open one to see the workflow it needs and how much of it the platform already covers.',
  open: 'Open skeleton',
  close: 'Close skeleton',
  host: 'Would live in',
  serves: 'Roles served',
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
  chooseService: 'Choose a fixture service',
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
    roleIds: ['student'],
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
    roleIds: ['student'],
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
    roleIds: ['student'],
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
    roleIds: ['applicant', 'aid'],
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
    roleIds: ['applicant'],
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
    roleIds: ['student'],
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
    roleIds: ['student', 'student-accounts'],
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
    roleIds: ['student'],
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

  Object.freeze({
    id: 'resident-support', district: 'dorms', title: 'Get help in your residence hall, and see where the request stands',
    roleIds: ['student'],
    summary: 'Tell your resident assistant or the housing office what is wrong in your own words, and see who has it, what happens next and when it is fixed.',
    workflow: [
      { actor: 'student', text: 'Asks: “The heater in my room is not working. Who do I tell?”', unitId: 'highered.housing.resident-assistant', ask: 'Who is my resident assistant?',
        result: ['Your resident assistant is Tomas Rivera, Residence Hall floor 2', 'Office hours Monday and Thursday, 7 to 9 PM'] },
      { actor: 'ai', text: 'Writes the repair request from the description and asks only what is missing.', unitId: 'highered.housing.maintenance-request', ask: 'Report a broken heater in my room',
        result: ['Request drafted: no heat, room 214, safe to stay', 'Waits for your approval before it is filed'] },
      { actor: 'staff', text: 'Housing reviews the request and assigns a crew and a day.', unitId: 'highered.housing.maintenance-schedule', ask: 'Schedule the repair',
        result: ['Facilities crew B, Thursday between 9:00 AM and 12:00 PM'] },
      { actor: 'student', text: 'Checks the status, or sends the resident assistant a message.', unitId: 'highered.housing.maintenance-status', ask: 'Where is my repair request?',
        result: ['Request decided and scheduled; the crew will knock before entering', 'Message to Tomas Rivera is waiting for your approval'] },
    ],
    needs: [
      { capability: 'Find my resident assistant', unitId: 'highered.housing.resident-assistant' },
      { capability: 'File a repair request', unitId: 'highered.housing.maintenance-request' },
      { capability: 'Check repair status', unitId: 'highered.housing.maintenance-status' },
      { capability: 'Message the resident assistant', unitId: 'highered.housing.ra-message' },
      { capability: 'See one case with its owner, history and next step', unitId: 'highered.housing.maintenance-status', partial: true, note: 'Status is a single line per repair; there is no case view joining messages, repairs and visitors.' },
      { capability: 'Report an urgent problem and reach someone now', unitId: null, note: 'No unit routes an urgent after-hours request.' },
    ],
    next: ['A case read joining repairs, messages and the resident assistant for one resident', 'An urgent route that follows the housing escalation policy', 'A Housing section in Home led by the ask box'],
  }),

  Object.freeze({
    id: 'student-dining', district: 'food-plans', title: 'Know your meal plan, see the menu, and change the plan',
    roleIds: ['student'],
    summary: 'See what is left on the plan, what is served now with dietary needs in mind, and what a different plan would cost.',
    workflow: [
      { actor: 'student', text: 'Asks: “How many swipes do I have left, and what is for lunch?”', unitId: 'highered.dining.meal-plan-balance', ask: 'What meal plan do I have?',
        result: ['Plan: 14 meals a week plus 150 dining dollars', 'This week: 9 swipes left; dining dollars left: $86.40'] },
      { actor: 'ai', text: 'Reads today’s menu and keeps only dishes that fit the dietary needs on file.', unitId: 'highered.dining.menu', ask: 'What is on the menu today?',
        result: ['Student Union lunch: lentil soup, grilled vegetable wrap, rice bowl', 'Marked vegetarian and nut-free where the kitchen has confirmed it'] },
      { actor: 'student', text: 'Compares plans and asks what a change would do to the bill.', unitId: 'highered.dining.plan-catalog', ask: 'Compare the meal plans',
        result: ['10 meals a week: lower cost; 14 meals a week: current plan; unlimited: higher cost'] },
      { actor: 'student', text: 'Asks to change plan; a person at Dining approves it.', unitId: 'highered.dining.plan-change', ask: 'Change my meal plan',
        result: ['Change proposed from 14 to 10 meals a week, starts next Monday', 'Waits for approval before the bill changes'] },
    ],
    needs: [
      { capability: 'See my plan and balance', unitId: 'highered.dining.meal-plan-balance' },
      { capability: 'Find the menu and service hours', unitId: 'highered.dining.menu' },
      { capability: 'Compare plans', unitId: 'highered.dining.plan-catalog' },
      { capability: 'Change my plan', unitId: 'highered.dining.plan-change' },
      { capability: 'Ask for a dietary accommodation', unitId: 'highered.dining.dietary-accommodation' },
      { capability: 'Filter the menu by my dietary needs', unitId: 'highered.dining.menu', partial: true, note: 'The menu read does not take dietary needs, so the filtering is not yet done by the platform.' },
      { capability: 'Show what a plan change does to the bill', unitId: null, note: 'No unit prices a plan change against the account.' },
    ],
    next: ['A menu read that takes dietary needs and allergens', 'A plan-change price preview tied to the account balance', 'A Dining section in Housing led by the ask box'],
  }),

  Object.freeze({
    id: 'student-id', district: 'student-id', title: 'Get an ID card, and fix it when it does not work',
    roleIds: ['student'],
    summary: 'See whether your card works, report it lost in one step, and follow the replacement from request to pickup.',
    workflow: [
      { actor: 'student', text: 'Asks: “Does my ID work at the library?”', unitId: 'highered.identity.credential-status', ask: 'Does my ID work?',
        result: ['Card active; library door access granted; dining and printing active', 'Residence Hall door access starts on move-in day'] },
      { actor: 'student', text: 'Says: “I lost my ID.” The AI turns the card off first, then asks about a replacement.', unitId: 'highered.identity.lost-card', ask: 'Report a lost ID',
        result: ['Card suspended so nobody else can use it', 'Replacement fee waived for the first card'] },
      { actor: 'student', text: 'Asks for the replacement and sees the production queue.', unitId: 'highered.identity.replacement', ask: 'Request a replacement ID',
        result: ['Replacement requested; ready in 2 business days at the Student Union card office'] },
      { actor: 'staff', text: 'The card office moves the card forward and records the pickup.', unitId: 'highered.identity.card-advance', ask: 'Advance the card',
        result: ['Printed, then ready for pickup; you are notified'] },
    ],
    needs: [
      { capability: 'See card status and what it opens', unitId: 'highered.identity.credential-status' },
      { capability: 'Report a lost card', unitId: 'highered.identity.lost-card' },
      { capability: 'Request a replacement', unitId: 'highered.identity.replacement' },
      { capability: 'See the production queue and wait', unitId: 'highered.identity.card-production' },
      { capability: 'Report a door or reader that does not accept the card', unitId: 'highered.identity.access-issue' },
      { capability: 'Show the card as a digital wallet pass', unitId: null, note: 'No unit issues a mobile credential.' },
      { capability: 'Suspend the card immediately, before anything is approved', unitId: 'highered.identity.lost-card', partial: true, note: 'Reporting is a proposal that waits for approval; a lost card needs an immediate protective action under a separate policy.' },
    ],
    next: ['A policy that lets a lost-card report suspend the card at once and still be audited', 'A mobile credential unit and its provider setup', 'An ID section in Profile led by the ask box'],
  }),

  Object.freeze({
    id: 'student-parking', district: 'parking', title: 'Park without a ticket, and deal with one if you get it',
    roleIds: ['student'],
    summary: 'See whether your permit opens a lot, which lots have room now, and what to do about a citation.',
    workflow: [
      { actor: 'student', text: 'Asks: “Can I park in the Forbes lot today, and is there room?”', unitId: 'highered.parking.availability', ask: 'Find parking availability',
        result: ['Forbes lot: 38 of 210 spaces open', 'Stadium lot: 120 of 400 spaces open'] },
      { actor: 'ai', text: 'Checks that the permit opens the lot gate.', unitId: 'highered.parking.gate-check', ask: 'Does my permit open the Forbes gate?',
        result: ['Commuter permit C-4418 opens the Forbes gate on weekdays until 7:00 PM'] },
      { actor: 'student', text: 'Sees a citation and asks to appeal it with the reason in their own words.', unitId: 'highered.parking.citation', ask: 'Appeal a parking citation',
        result: ['Appeal drafted for citation PK-2041: permit was displayed but the tag was face down', 'Waits for your approval before it is filed'] },
      { actor: 'staff', text: 'The parking office records the decision and any payment actually taken.', unitId: 'highered.parking.fine-payment', ask: 'Record the payment',
        result: ['Decision recorded in the audit log; the balance updates only when a payment is recorded'] },
    ],
    needs: [
      { capability: 'See my permit', unitId: 'highered.parking.permit' },
      { capability: 'Find lots with room', unitId: 'highered.parking.availability' },
      { capability: 'Check whether a permit opens a gate', unitId: 'highered.parking.gate-check' },
      { capability: 'See a citation balance', unitId: 'highered.parking.fine-balance' },
      { capability: 'Pay or appeal a citation', unitId: 'highered.parking.citation' },
      { capability: 'Request or change a permit', unitId: 'highered.parking.permit-request' },
      { capability: 'Register a visitor', unitId: 'highered.parking.visitor-parking' },
      { capability: 'Guide me to the open lot on the campus map', unitId: null, note: 'Needs the place and route read that Find places and people on campus also needs.' },
    ],
    next: ['Share the place and route read with Find places and people on campus', 'A Parking section in Home led by the ask box', 'A citation read that lists each citation, not only the balance'],
  }),

  Object.freeze({
    id: 'student-health', district: 'student-health', title: 'See health appointments and follow-ups, with privacy decided first',
    roleIds: ['student'],
    summary: 'See what is booked and what is due, and ask for an appointment. Nothing here is built until the owner decides how health information is classified and who may see it.',
    workflow: [
      { actor: 'student', text: 'Asks: “Do I have a health follow-up?”', unitId: 'highered.student-health.appointment', ask: 'Review health appointments',
        result: ['Fixture only: a follow-up is due next week', 'Only the student sees appointment details; staff see that one exists'] },
      { actor: 'student', text: 'Asks: “Can I make an appointment?”', unitId: 'highered.student-health.appointment-request', ask: 'Request a health appointment',
        result: ['Fixture appointment request drafted for Thursday morning', 'Waits for your approval before it reaches Student Health'] },
      { actor: 'ai', text: 'Checks immunization compliance and says only what is missing, never why.', unitId: 'highered.student-health.immunization', ask: 'Check immunization compliance',
        result: ['One requirement is still open; upload or book to close it'] },
      { actor: 'student', text: 'Sends a protected message to health staff. The AI never reads the reply aloud or stores it in chat.', unitId: 'highered.student-health.secure-message', ask: 'Send a protected message',
        result: ['Message drafted for the secure inbox; the assistant does not keep its content'] },
    ],
    needs: [
      { capability: 'See appointments and follow-ups', unitId: 'highered.student-health.appointment' },
      { capability: 'Request or change an appointment', unitId: 'highered.student-health.appointment-request' },
      { capability: 'Check immunization compliance', unitId: 'highered.student-health.immunization' },
      { capability: 'Message health staff in a protected channel', unitId: 'highered.student-health.secure-message' },
      { capability: 'Ask for a health-related accommodation review', unitId: 'highered.student-health.accommodation-note' },
      { capability: 'Say how health information is classified, who may see it and how long it is kept', unitId: null, note: 'The privacy decision (8.77.12): classification, owner and retention are not decided, so no real screen is built.' },
    ],
    next: ['The owner’s privacy classification and retention decision (8.77.12)', 'A rule that keeps health content out of the AI conversation history', 'A Health section in Home led by the ask box, only after that decision'],
  }),


  Object.freeze({
    id: 'add-drop', district: 'registration', title: 'Add or drop a class, and see what it does to your record and your aid first',
    roleIds: ['student', 'advisor'],
    summary: 'A drop is not just a class request: it can cross a deadline, move you toward a W, lower your credits and change your aid and bill. See all of that together before you approve one change.',
    workflow: [
      { actor: 'student', text: 'Asks: “Can I drop BIO-220?” in their own words.', unitId: 'highered.registration.registration-change', ask: 'Drop BIO-220',
        result: ['Drop request understood: BIO-220 Human Physiology Lab, 3 credits', 'Nothing changes until the impacts below are shown and you approve'] },
      { actor: 'ai', text: 'Finds the add/drop window that applies and whether this is a drop or a withdrawal with a W.', unitId: null,
        result: ['Fixture: the add/drop window closed last Friday, so this is a withdrawal and the transcript would show W', 'A person in the registrar’s office confirms the window; the platform has no calendar read yet'] },
      { actor: 'ai', text: 'Reads the effect on academic progress: degree requirements, later prerequisites and the credit load.', unitId: 'highered.academics.degree-progress', ask: 'What do I still need to finish?',
        result: ['BIO-220 is a prerequisite for BIOL 3100 next spring', 'Credits this term would fall from 15 to 12, still full time'] },
      { actor: 'ai', text: 'Reads the effect on financial aid and the bill.', unitId: 'highered.aid-eligibility.eligibility', ask: 'Explain aid eligibility',
        result: ['Fixture: aid stays at full-time rates at 12 credits; satisfactory academic progress is at risk because a W counts as attempted', 'Refund of $0 after the deadline; the charge stays on the account'] },
      { actor: 'student', text: 'Sees the policy, progress and aid impacts together, then approves one change. An advisor or aid officer is asked first where policy says so.', unitId: 'highered.registration.registration-change', ask: 'Drop BIO-220',
        result: ['One proposal lists the W, the prerequisite effect, the credit load, the aid effect and the charge', 'Advisor review required; the audit entry records the impacts you were shown'] },
    ],
    needs: [
      { capability: 'Submit an add, drop or swap as a proposal', unitId: 'highered.registration.registration-change' },
      { capability: 'See the effect on degree progress and prerequisites', unitId: 'highered.academics.degree-progress' },
      { capability: 'Explain the effect on aid eligibility', unitId: 'highered.aid-eligibility.eligibility' },
      { capability: 'Check aid renewal and academic-progress requirements', unitId: 'highered.aid-eligibility.renewal' },
      { capability: 'See the charge and any refund the change would cause', unitId: 'highered.finances.account-balance', partial: true, note: 'The balance read shows what is owed now, not what it would be after the change.' },
      { capability: 'Check refund status', unitId: 'highered.finances.refund' },
      { capability: 'Find the add/drop deadline that applies to this class', unitId: null, note: 'No academic calendar or deadline read; “When is add/drop?” has no answer from the platform.' },
      { capability: 'Say whether a change is a drop or a withdrawal with a W', unitId: null, note: 'No unit holds the drop-versus-withdrawal rule.' },
      { capability: 'Show the policy, progress and aid impact together before approval', unitId: null, note: 'Each impact is a separate read; no unit combines them into one preview for the approval.' },
    ],
    next: ['An academic calendar read with the add/drop and withdrawal deadlines by class', 'A drop-versus-withdrawal rule the policy engine can evaluate', 'A combined impact preview that the approval and the audit entry both record', 'Advisor and aid-officer routing for changes the policy marks as needing review'],
  }),


  Object.freeze({
    id: 'org-chart', district: 'people', title: 'See who reports to whom, and who owns what',
    roleIds: ['access-admin', 'department-admin'],
    summary: 'Ask who someone reports to, who runs a unit, or who can approve a change, and see the reporting line as a chart. Only people the viewer is authorised to see appear.',
    workflow: [
      { actor: 'staff', text: 'Asks: “Who does the Biology department chair report to?”', unitId: 'highered.people.directory', ask: 'Find an authorized person or office',
        result: ['Dr. Samuel Whitfield, Chair of Biology, reports to Dr. Henry Alvarez, Dean of Arts and Sciences', 'Shown because you are a department administrator'] },
      { actor: 'ai', text: 'Reads the person’s profile for role, scope and open items.', unitId: 'highered.people.profile', ask: 'Review an authorized profile',
        result: ['Dr. Samuel Whitfield: department chair; scope: Biology; 2 pending role requests'] },
      { actor: 'ai', text: 'Draws the reporting line and the people below it, one level at a time.', unitId: null,
        result: ['Dr. Naomi Patel (Provost), Dr. Henry Alvarez (Dean of Arts and Sciences), Dr. Samuel Whitfield (Chair of Biology), 14 faculty and 3 staff', 'The chart has a text outline for screen readers'] },
      { actor: 'staff', text: 'Proposes a change of reporting line; the owner of the unit approves it.', unitId: 'highered.people.role-request', ask: 'Request a role or access change',
        result: ['Change proposed: assistant director now reports to the Dean', 'Waits for approval and for the access review it triggers'] },
    ],
    needs: [
      { capability: 'Find a person or office', unitId: 'highered.people.directory' },
      { capability: 'See a person’s role and scope', unitId: 'highered.people.profile' },
      { capability: 'Propose a change of role or access', unitId: 'highered.people.role-request' },
      { capability: 'See when access reviews are due', unitId: 'highered.people.review-schedule' },
      { capability: 'Return who reports to whom, as a hierarchy', unitId: 'highered.people.directory', partial: true, note: 'The directory returns people and offices one at a time; it has no manager or direct-report field.' },
      { capability: 'Change the reporting line itself', unitId: null, note: 'Role requests change access, not the organisation chart.' },
      { capability: 'Show the chart for only the people the viewer may see', unitId: null, note: 'No unit trims a hierarchy to the viewer’s authorisation.' },
    ],
    next: ['A hierarchy read: manager, direct reports and unit, trimmed to what the viewer may see', 'An organisation-change proposal that triggers an access review', 'An org chart view in the people workspace led by the ask box, with a text outline'],
  }),

  Object.freeze({
    id: 'accreditation', district: 'programs', title: 'Prepare accreditation evidence for a program',
    roleIds: ['curriculum-lead', 'provost'],
    summary: 'Pick an accreditation standard and see which evidence each program already has, what is missing and who owns it, then assemble an evidence package for review.',
    workflow: [
      { actor: 'staff', text: 'Asks: “What evidence do we need for the Biology B.S. review?”', unitId: 'highered.programs.program-details', ask: 'Inspect a program definition',
        result: ['Biology B.S., 120 credits, 9 learning outcomes, review cycle ends next June'] },
      { actor: 'ai', text: 'Lists the standards that apply and the evidence each asks for.', unitId: null,
        result: ['Standard 3 Curriculum: sequence map, course outcomes; Standard 5 Faculty: qualifications', 'Fixture standards; the real standard text is not in the platform'] },
      { actor: 'ai', text: 'Checks the curriculum sequence and compliance obligations against each standard.', unitId: 'highered.programs.curriculum-map', ask: 'View curriculum sequencing',
        result: ['Curriculum sequence found for Standard 3; outcomes map to 8 of 9 courses', 'One outcome has no assessed course'] },
      { actor: 'staff', text: 'Opens the program review; the AI assembles the evidence and flags the gap, a person signs off.', unitId: 'highered.programs.program-review', ask: 'Open a program review',
        result: ['Program review opened with 7 of 8 evidence items attached', 'Waits for approval; the audit entry lists each item and its source'] },
    ],
    needs: [
      { capability: 'Inspect a program’s definition', unitId: 'highered.programs.program-details' },
      { capability: 'See the curriculum sequence', unitId: 'highered.programs.curriculum-map' },
      { capability: 'Open a program review', unitId: 'highered.programs.program-review' },
      { capability: 'Review compliance obligations', unitId: 'highered.compliance.obligation' },
      { capability: 'Export audit evidence', unitId: 'highered.compliance.evidence-export' },
      { capability: 'Hold the accreditation standards and what evidence each needs', unitId: null, note: 'No unit stores a standard, its criteria or its evidence list.' },
      { capability: 'Link each piece of evidence to a standard and an owner', unitId: null, note: 'Evidence exports are by record, not by standard.' },
      { capability: 'Track the review cycle and its due dates', unitId: 'highered.compliance.obligation', partial: true, note: 'Obligations carry due dates but not an accreditation cycle.' },
    ],
    next: ['An accreditation standard and evidence unit set', 'An evidence-to-standard link with an owner and a due date', 'An evidence package export that the program review can attach'],
  }),

  Object.freeze({
    id: 'faculty-workload', district: 'reports', title: 'See faculty workload by unit, and what the number means',
    roleIds: ['institutional-research', 'provost'],
    summary: 'Ask how heavy teaching, advising and service loads are across a department, and see the metric, how it is counted and which cases look unusual.',
    workflow: [
      { actor: 'staff', text: 'Asks: “Which departments are carrying the heaviest teaching load this term?”', unitId: 'highered.reports.metric', ask: 'Answer a governed metric question',
        result: ['Fixture: Biology 7.5 section-equivalents per faculty member; Chemistry 6.1; History 5.4', 'The definition used is shown next to each number'] },
      { actor: 'ai', text: 'Says which metric definition it used and what it counts, never inventing a workload formula.', unitId: null,
        result: ['Teaching load counts sections taught, weighted by credits and enrollment', 'Advising and service are not yet in the definition'] },
      { actor: 'staff', text: 'Opens an authorised dashboard to compare units across terms.', unitId: 'highered.reports.dashboard', ask: 'View an authorized dashboard',
        result: ['Three-term trend by department with the same definition across terms'] },
      { actor: 'staff', text: 'Asks for a report of the unusual cases; the export is approved before it leaves.', unitId: 'highered.reports.report-export', ask: 'Request a report export',
        result: ['Export of departments over the threshold requested, names removed', 'Waits for approval; the audit entry records the definition used'] },
    ],
    needs: [
      { capability: 'Answer a governed metric question', unitId: 'highered.reports.metric' },
      { capability: 'Show an authorised dashboard', unitId: 'highered.reports.dashboard' },
      { capability: 'Build and export a report', unitId: 'highered.reports.report-build' },
      { capability: 'Subscribe to a change in a figure', unitId: 'highered.reports.report-subscription' },
      { capability: 'Count teaching sections per faculty member', unitId: 'highered.reports.metric', partial: true, note: 'Metrics exist; a workload metric is not defined, so the answer is a fixture.' },
      { capability: 'Define the workload metric: teaching, advising and service, with weights', unitId: null, note: 'The definition is a policy decision for the institution; no unit holds it.' },
      { capability: 'Flag unusual loads without naming individuals', unitId: null, note: 'No unit applies a threshold and a de-identification rule together.' },
    ],
    next: ['A workload metric definition with its weights, approved by the provost', 'A de-identified unusual-load read', 'A workload dashboard for institutional research, led by the ask box'],
  }),

  Object.freeze({
    id: 'service-callers', district: 'operations', title: 'Who can call this service?',
    roleIds: ['admin', 'student'],
    summary: 'Choose a service to see who can call it, which grant allows the call and which fields come back.',
    service: {
      unitId: 'highered.operations.space-availability',
      callers: [
        { role: 'admin', access: 'Own workspace', fields: 'Room, building, open hours and maintenance notes.' },
        { role: 'student', access: 'Policy grant for this service', fields: 'Room, building and open hours.' },
        { role: 'applicant', access: 'No matching grant', fields: 'No fields returned.' },
      ],
    },
    workflow: [
      { actor: 'staff', text: 'Run the room lookup from the Operations workspace.', unitId: 'highered.operations.space-availability',
        runRoles: ['admin'], ask: 'Find operational space availability', result: ['Fixture room 101, Hill Hall, 9 am–5 pm. Operations can also read maintenance notes.'] },
      { actor: 'student', text: 'Ask “Why can a student call this?”', unitId: 'highered.compliance.policy',
        runRoles: ['student', 'admin'], ask: 'Explain an institutional policy', result: ['The fixture policy grants Student the room-availability service. It grants no other Operations service.'] },
      { actor: 'student', text: 'Run the same lookup through the named grant.', unitId: 'highered.operations.space-availability',
        runRoles: ['student', 'admin'], ask: 'Find operational space availability', result: ['Room 101, Hill Hall, 9 am–5 pm. The dictionary withholds maintenance notes.'] },
      { actor: 'staff', text: 'Prepare an access review for a proposed change.', unitId: 'highered.people.access-review',
        runRoles: ['admin', 'access-admin'], ask: 'Conduct an access review', result: ['The demo checks policy and prepares a proposal. An independent reviewer decides. The audit records the decision.'] },
    ],
    needs: [
      { capability: 'Look up a room', unitId: 'highered.operations.space-availability' },
      { capability: 'Check facility status within Operations', unitId: 'highered.operations.facility-status' },
      { capability: 'Look up a housing assignment in its own workspace', unitId: 'highered.housing.assignment' },
      { capability: 'Prepare a governed access review', unitId: 'highered.people.access-review' },
      { capability: 'Explain institutional policy', unitId: 'highered.compliance.policy' },
      { capability: 'Grant a single service across workspaces', unitId: null },
      { capability: 'List who can call a service and why', unitId: null },
      { capability: 'Return dictionary-approved fields by role', unitId: null },
    ],
    next: ['Verify the named service grant and field masks from 8.79.5 against a published institution policy.',
      'Connect a read that lists callers and the grant behind each decision.'],
  }),
])

/** The question a step shows: the quoted ask when it has one, else its text. */
export const stepAsk = (step) => /“([^”]+)”/.exec(step.text)?.[1] || step.text

/** What running a read step answers: the step's own fixture result under the question it shows (never another unit's answer). */
export const stepAnswer = (step) => ({ kind: 'lines', title: stepAsk(step), lines: step.result })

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

const workspaceLabels = new Map(districts().map(({ id, label }) => [id, label]))
const roleLabels = new Map(roles().map(({ id, label }) => [id, label]))

/** The skeleton card in a workspace's list. */
export const renderSkeletonCard = (skeleton, open) => html`<li class="floor-unit floor-unit--proposed">
  <div class="floor-unit-top"><span class="floor-effect">${SKELETON_TEXT.badge}</span></div>
  <h4>${skeleton.title}</h4><p class="muted">${skeleton.summary}</p>
  <p class="floor-examples-label">${SKELETON_TEXT.host}: ${workspaceLabels.get(skeleton.district)}</p>
  <p class="floor-examples-label">${SKELETON_TEXT.serves}: ${skeleton.roleIds.map(id => roleLabels.get(id)).join(', ')}</p>
  <div class="floor-unit-actions"><button type="button" class="secondary-button" data-floor-action="${open ? 'skeleton-close' : 'skeleton-open'}" data-skeleton="${skeleton.id}">${open ? SKELETON_TEXT.close : SKELETON_TEXT.open}</button></div>
</li>`

export const canRunSkeletonStep = (step, roleId) => Boolean(step?.unitId && (!step.runRoles || step.runRoles.includes(roleId)))

/** The open skeleton: workflow walk, coverage table, what it needs. `renderRunFor(unitId)` draws a live run under a step. */
export const renderSkeleton = (skeleton, { renderRunFor = () => '', stepOpen = {}, roleId = null } = {}) => {
  const coverage = coverageOf(skeleton)
  return html`<section class="floor-skeleton" aria-labelledby="skel-${skeleton.id}">
    <p class="floor-eyebrow">${SKELETON_TEXT.badge}</p>
    <h3 id="skel-${skeleton.id}" tabindex="-1">${skeleton.title}</h3>
    <p>${skeleton.summary}</p>
    ${skeleton.service ? html`<h4>${SKELETON_TEXT.chooseService}</h4>
      <details class="floor-service"><summary>${unitIndex().get(skeleton.service.unitId).label}</summary>
        <dl>${skeleton.service.callers.map(caller => html`<dt>${roleLabels.get(caller.role)}</dt><dd>${caller.access} · ${caller.fields}</dd>`)}</dl>
      </details>` : ''}
    <h4>${SKELETON_TEXT.workflow}</h4>
    <ol class="floor-flow">${skeleton.workflow.map((step, index) => html`<li class="floor-flow-step floor-flow-step--${step.actor}">
      <span class="floor-actor">${SKELETON_TEXT.actors[step.actor]}</span>
      <p>${step.text}</p>
      <div class="floor-unit-actions">
        ${canRunSkeletonStep(step, roleId) ? html`<button type="button" class="secondary-button" data-floor-action="skeleton-step" data-skeleton="${skeleton.id}" data-step="${index}" data-unit="${step.unitId}" data-ask="${step.ask || ''}">${SKELETON_TEXT.tryStep}</button>` : ''}
        <button type="button" class="secondary-button" data-floor-action="skeleton-peek" data-skeleton="${skeleton.id}" data-step="${index}" aria-expanded="${stepOpen[index] ? 'true' : 'false'}">${SKELETON_TEXT.fixtureResult}</button>
      </div>
      ${stepOpen[index] ? html`<ul class="floor-fixture">${step.result.map((line) => html`<li>${peopleText(line, roleId)}</li>`)}</ul>` : ''}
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
