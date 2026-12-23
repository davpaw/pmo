/**
 * Repeatable inventory of user and operator work that GW MCP may map to a
 * governed HigherEd API. A work unit is not an authorization grant or an
 * implemented API; it is the contract backlog that names the owning module,
 * user language, intended effect, and future API boundary.
 */

const text = (value) => String(value ?? '').trim()
const unique = (items = []) => [...new Set(items)]
const MODULE = (id, workspaceId, apiNamespace, packageName = null) => ({ id, workspaceId, apiNamespace, packageName })

export const GW_MCP_DOMAIN_MODULES = Object.freeze([
  MODULE('admissions', 'admissions', 'admissions', '@highered/admissions'),
  MODULE('recruiting', 'recruiting', 'recruiting', '@highered/recruiting'),
  MODULE('enrollment', 'enrollment', 'enrollment', '@highered/enrollment'),
  MODULE('registration', 'registration', 'registration', '@highered/student-registration'),
  MODULE('academics', 'academics', 'academics', '@highered/student-academics'),
  MODULE('people', 'people', 'people', '@highered/people'),
  MODULE('programs', 'programs', 'programs', '@highered/programs'),
  MODULE('records', 'records', 'records', '@highered/student-records'),
  MODULE('finances', 'finances', 'finances', '@highered/finance-operations'),
  MODULE('student-aid', 'student-aid', 'student-aid', '@highered/student-aid'),
  MODULE('aid-eligibility', 'aid-eligibility', 'aid-eligibility', '@highered/aid-eligibility'),
  MODULE('support', 'support', 'support', '@highered/student-support'),
  MODULE('student-health', 'student-health', 'student-health', '@highered/student-health'),
  MODULE('dorms', 'dorms', 'housing', '@highered/dorms'),
  MODULE('food-plans', 'food-plans', 'dining', '@highered/food-plans'),
  MODULE('student-id', 'student-id', 'identity', '@highered/student-id'),
  MODULE('parking', 'parking', 'parking', '@highered/parking'),
  MODULE('safety', 'safety', 'safety', '@highered/safety'),
  MODULE('operations', 'operations', 'operations', '@highered/business-operations'),
  MODULE('catalog', 'catalog', 'catalog', '@highered/catalog'),
  MODULE('schedule-optimizer', 'schedule-optimizer', 'schedule-optimizer', '@highered/schedule-optimizer'),
  MODULE('campus-life', 'campus-life', 'campus-life', '@highered/campus-life'),
  MODULE('compliance', 'compliance', 'compliance', '@highered/compliance'),
  MODULE('reports', 'reports', 'reports', '@highered/reports'),
  MODULE('review-workspace', 'review-workspace', 'review', '@highered/review-workspace'),
])

/** Every workspace package must be classified as domain, composition, or utility. */
export const GW_MCP_EXCLUDED_PACKAGES = Object.freeze([
  { packageName: '@highered/demo-state', classification: 'utility', reason: 'Cross-surface demo state storage; it owns no institutional work.' },
  { packageName: '@highered/file-ingestion-manager', classification: 'utility', reason: 'Shared intake mechanism; source modules own the business work.' },
  { packageName: '@highered/setup-orchestrator', classification: 'utility', reason: 'Installation and configuration mechanism.' },
  { packageName: '@highered/policy-engine', classification: 'utility', reason: 'Shared policy decision point; domain modules own the policies and the work.' },
  { packageName: '@highered/proposals', classification: 'utility', reason: 'Shared proposal lifecycle, approval queue, and execution gate; domain modules own the work being proposed.' },
  { packageName: '@highered/institution-twin', classification: 'utility', reason: 'Shared read model of the institution folded from events; domain modules own the facts they emit.' },
  { packageName: '@highered/agent-runtime', classification: 'utility', reason: 'Shared agent runtime and hand-off mechanism; the owning modules define the work agents prepare.' },
  { packageName: '@highered/intent-experience', classification: 'utility', reason: 'Front-door experience (intent bar, approver inbox, SMS/voice step-up); it routes to work units and owns none.' },
  { packageName: '@highered/model-gateway', classification: 'utility', reason: 'Reaches the configured AI models for speech and text, with a keyed primary, a keyed backup and AIRouter as an option; it chooses a service from a list and owns no work unit.' },
  { packageName: '@highered/customer-onboarding', classification: 'utility', reason: 'Plans and converts a new customer\'s setup; the AI proposes and people approve; it owns no work unit.' },
  { packageName: '@highered/platform-server', classification: 'utility', reason: 'Hosts the registry-mounted work-unit routes, durable stores, consent, and policy authoring; it owns no work unit itself.' },
  { packageName: '@highered/simulation', classification: 'utility', reason: 'Shared forecast and simulation engine; domain modules own the facts it reads.' },
  { packageName: '@highered/shared-personalization', classification: 'utility', reason: 'Shared visual preference and branding tokens.' },
  { packageName: '@highered/shared-ui', classification: 'utility', reason: 'Shared rendering and UI primitives.' },
  { packageName: '@highered/student-shell', classification: 'composition', reason: 'Navigation shell; child modules own actions.' },
  { packageName: '@highered/student-portal', classification: 'composition', reason: 'Student composition layer; child modules own actions.' },
  { packageName: '@highered/suite-showcase', classification: 'composition', reason: 'Demonstration surface; it owns no source-of-truth work.' },
  { packageName: '@highered/flow-designer', classification: 'utility', reason: 'Reusable visual workflow contract; domain modules own the workflows.' },
  { packageName: '@highered/map-views', classification: 'utility', reason: 'Provider-neutral map layers and selections; domain modules own the facts shown.' },
  { packageName: '@highered/synthetic-data', classification: 'utility', reason: 'Synthetic dataset and the read-only service facade the domain packages build on; it owns no institutional work.' },
  { packageName: '@highered/ui-kernel', classification: 'utility', reason: 'Pilot shell, store composition, audit ledger and degraded mode shared by every pilot role module.' },
  { packageName: '@highered/ui-prototype', classification: 'utility', reason: 'Shared pilot rendering components.' },
  { packageName: '@highered/ui-lifecycle', classification: 'utility', reason: 'Shared lifecycle state model; domain modules own the transitions.' },
  { packageName: '@highered/ui-review', classification: 'utility', reason: 'Shared review workspace screens (docket list, case view, score sheet, discussion, decision form); the review-workspace domain owns the rules and the work units.' },
  { packageName: '@highered/ui-requests', classification: 'utility', reason: 'Shared request model; domain modules own the work being requested.' },
  { packageName: '@highered/ui-policy', classification: 'utility', reason: 'Shared pilot policy rules; domain modules own the policies and the work.' },
  { packageName: '@highered/ui-governance', classification: 'utility', reason: 'Shared pilot governance mechanism; domain modules own the work.' },
  { packageName: '@highered/ui-workflow', classification: 'utility', reason: 'Governed workflow authoring surface; domain modules retain ownership of executable work units.' },
  { packageName: '@highered/module-atlas', classification: 'utility', reason: 'Read-only role and module map, also embedded in the suite; describes access and navigation and owns no institutional work unit.' },
  { packageName: '@highered/module-launcher', classification: 'utility', reason: 'Local developer launcher; starts module surfaces and owns no institutional work unit.' },
  { packageName: '@highered/pmo', classification: 'utility', reason: 'Program management: the plan, module catalog, guardrails and agent briefing; it describes the work and owns none.' },
  { packageName: '@highered/feedback', classification: 'utility', reason: 'Screen feedback capture and the Jira gateway; approved changes return to the PMO as plan input, and it owns no institutional work unit.' },
  { packageName: '@highered/ui-suite', classification: 'composition', reason: 'Pilot composition of the role modules; child modules own actions.' },
  { packageName: '@highered/ui-admissions', classification: 'composition', reason: 'Admissions role surface; the admissions module owns actions.' },
  { packageName: '@highered/ui-advisor', classification: 'composition', reason: 'Advisor role surface; child modules own actions.' },
  { packageName: '@highered/ui-catalog-browse', classification: 'composition', reason: 'Read-only course discovery surface for students and advisors over the published catalog browse contract; the catalog domain owns the data and the registrar owns publication, and the surface has no write action.' },
  { packageName: '@highered/ui-educator', classification: 'composition', reason: 'Educator role surface: classes, rosters and class setup from the registrar fixture; the registrar owns the records and grade decisions.' },
  { packageName: '@highered/ui-aid', classification: 'composition', reason: 'Aid role surface; aid modules own actions.' },
  { packageName: '@highered/ui-programs', classification: 'composition', reason: 'Curriculum lead, committee and dean role surfaces for requirement changes; the programs domain owns the review rules and impact.' },
  { packageName: '@highered/ui-catalog', classification: 'composition', reason: 'Catalog manager role surface for releases and the registrar publication gate; the catalog domain owns the conflicts and the gate rules.' },
  { packageName: '@highered/ui-scheduler', classification: 'composition', reason: 'Scheduler role surface for schedule scenarios, what-if assumptions and the registrar scenario gate; the schedule-optimizer domain owns the checks.' },
  { packageName: '@highered/ui-money', classification: 'composition', reason: 'Aid reviewer, aid director and student accounts role surfaces for eligibility thresholds, the director impact gate and payment-plan terms; the aid-eligibility and finance-operations domains own the rules.' },
  { packageName: '@highered/ui-campus', classification: 'composition', reason: 'Housing coordinator, dining manager, parking manager, safety responder, events moderator and student affairs role surfaces for the accessible reserve, pace tolerance, crowded threshold, escalation window and announcement approval; the dorms, food-plans, parking, safety and campus-life domains own the rules.' },
  { packageName: '@highered/ui-reports', classification: 'composition', reason: 'Institutional research and data steward surfaces for designing a report from a sentence, publishing it, and running it by agents; the reports domain owns the catalog, definitions and runner.' },
  { packageName: '@highered/ui-services', classification: 'composition', reason: 'Support coach, ID office, department administrator and access administrator role surfaces for the case-wait rule, the card issue rule, role requests with a separation check, and access reviews; the student-support, student-id and people domains own the rules.' },
  { packageName: '@highered/ui-recruiting', classification: 'composition', reason: 'Recruiter and approver role surfaces for configurable target kinds; the recruiting domain owns the actions.' },
  { packageName: '@highered/ui-applicant', classification: 'composition', reason: 'Applicant role surface; child modules own actions.' },
  { packageName: '@highered/ui-health', classification: 'composition', reason: 'Synthetic health role pilot; student-health owns the status and request boundaries.' },
  { packageName: '@highered/ui-auditor', classification: 'composition', reason: 'Auditor role surface; it reads and owns no source-of-truth work.' },
  { packageName: '@highered/ui-executive', classification: 'composition', reason: 'Executive role surface; it reads and owns no source-of-truth work.' },
  { packageName: '@highered/ui-operations', classification: 'composition', reason: 'Operations role surface; the operations module owns actions.' },
  { packageName: '@highered/ui-registrar', classification: 'composition', reason: 'Registrar role surface; records and registration modules own actions.' },
  { packageName: '@highered/ui-student', classification: 'composition', reason: 'Student role surface; child modules own actions.' },
])

/**
 * What the platform does with a unit's API path. The registry records only what is true of every unit (the server
 * mounts the path); whether a handler answers it is known to the running server, which reports `served` through
 * GET /v1/platform/work-units and the work-unit coverage report.
 *   planned  the path is a contract only; no route is mounted
 *   mounted  the route is mounted; a read with no handler answers 501, a proposal with no owning agent answers 500
 *   served   a read handler, or the proposal gate with an owning agent, answers the route
 */
export const GW_MCP_API_STATUSES = Object.freeze(['planned', 'mounted', 'served'])

const byModuleId = new Map(GW_MCP_DOMAIN_MODULES.map((item) => [item.id, item]))
const work = (moduleId, key, effect, label, examples) => {
  const module = byModuleId.get(moduleId)
  if (!module) throw new Error(`Unknown GW MCP module: ${moduleId}`)
  const resourcePath = `/v1/${module.apiNamespace}/${key}`
  return Object.freeze({
    id: `highered.${module.apiNamespace}.${key}`,
    moduleId,
    workspaceId: module.workspaceId,
    label,
    effect,
    examples: Object.freeze(examples),
    api: Object.freeze({
      status: 'mounted',
      method: effect === 'read' ? 'GET' : 'POST',
      path: resourcePath,
      proposalPath: effect === 'read' ? null : `${resourcePath}/proposals`,
      executePath: effect === 'read' ? null : `${resourcePath}/execute`,
    }),
  })
}

const units = [
  work('admissions', 'application-submit', 'propose', 'Submit an initial application', ['Submit my application']),
  work('admissions', 'application-status', 'read', 'Check application status', ['What is the status of my application?', 'What document is still missing?']),
  work('admissions', 'requirements', 'read', 'Explain admission requirements', ['What are the requirements for this program?', 'Do I meet the minimum GPA?']),
  work('admissions', 'document-submission', 'propose', 'Submit or replace application evidence', ['Upload my transcript', 'Replace my recommendation letter']),
  work('admissions', 'interview', 'propose', 'Schedule an admissions interview', ['Schedule my interview', 'Move my admissions appointment']),
  work('admissions', 'decision-appeal', 'propose', 'Request decision review', ['Can I appeal this decision?', 'Ask for a review of my application']),
  work('admissions', 'queue', 'read', 'Review the admissions decision queue', ['Which files are ready for a decision?', 'Which applications are missing documents?']),
  work('admissions', 'decision', 'propose', 'Recommend an admissions decision', ['Recommend admit for this file', 'Recommend the waitlist for this applicant']),

  work('recruiting', 'prospect-profile', 'read', 'Review a prospect profile', ['Show this prospect’s interests', 'What interactions has this recruit had?']),
  work('recruiting', 'cohort', 'read', 'Build or inspect a recruiting cohort', ['How many prospects are in this campaign?', 'Show high-fit prospects in Ohio', 'Show the pipeline for faculty candidates', 'How many international prospects can we contact?']),
  work('recruiting', 'campaign', 'propose', 'Create or revise a recruiting campaign', ['Create a spring nursing campaign', 'Change the campaign audience']),
  work('recruiting', 'outreach', 'propose', 'Draft governed prospect outreach', ['Send a campus-tour invitation', 'Draft a follow-up message']),
  work('recruiting', 'event-registration', 'propose', 'Register or cancel a recruiting event', ['Register me for the open house', 'Cancel my campus visit']),
  work('recruiting', 'duplicate-resolution', 'propose', 'Resolve duplicate prospect records', ['Merge these two prospect records', 'Show prospects flagged as duplicates']),

  work('enrollment', 'offer', 'read', 'Review an enrollment offer', ['Show my offer details', 'When does my offer expire?']),
  work('enrollment', 'acceptance', 'propose', 'Accept or decline an offer', ['Accept my offer', 'Decline admission']),
  work('enrollment', 'deposit', 'propose', 'Prepare an enrollment deposit', ['Pay my enrollment deposit', 'Check whether my deposit was received']),
  work('enrollment', 'matriculation', 'read', 'Check matriculation readiness', ['What do I need before I can enroll?', 'Is my onboarding complete?']),
  work('enrollment', 'onboarding-task', 'propose', 'Complete an onboarding task', ['Confirm my contact information', 'Request help with orientation']),
  work('enrollment', 'yield-scenario', 'read', 'Compare enrollment yield scenarios', ['What happens to yield if we add aid?', 'How many seats are still open?']),
  work('enrollment', 'offer-strategy', 'propose', 'Propose an offer or aid-lift strategy', ['Add aid for admitted students without a deposit', 'Extend the offer deadline']),
  work('enrollment', 'forecast', 'read', 'Run the enrollment forecast for a scenario', ['What if the aid discount is 35%?', 'How full would the seats be with one more section?']),
  work('enrollment', 'forecast-sentence', 'read', 'Read a scenario sentence as forecast settings for me to confirm', ['What if the aid discount is 35% and we open one more section?']),
  work('enrollment', 'saved-scenarios', 'read', 'List my saved forecast scenarios', ['Show my saved scenarios', 'Compare my two saved scenarios']),
  work('enrollment', 'forecast-scenario', 'propose', 'Save or remove one of my forecast scenarios', ['Save this scenario', 'Remove my saved scenario']),

  work('registration', 'schedule', 'read', 'View an eligible schedule', ['Show my schedule', 'What classes fit my work hours?']),
  work('registration', 'course-search', 'read', 'Find eligible class sections', ['Find an open calculus class', 'Which labs fit on Tuesday?']),
  work('registration', 'schedule-plan', 'propose', 'Build or revise a schedule plan', ['Build schedule options A, B, and C', 'Avoid Friday classes']),
  work('registration', 'registration-change', 'propose', 'Add, drop, or swap a class', ['Add this section', 'Swap my chemistry lab']),
  work('registration', 'waitlist', 'propose', 'Join or manage a waitlist', ['Join the waitlist', 'What is my waitlist status?']),
  work('registration', 'hold-clearance', 'propose', 'Clear a registration hold', ['Clear this registration hold']),
  work('registration', 'override-request', 'propose', 'Request registration review or override', ['Request a prerequisite override', 'Ask an advisor to review this conflict']),

  work('academics', 'degree-progress', 'read', 'Review degree progress', ['What requirements do I have left?', 'Can I graduate this year?']),
  work('academics', 'course-fit', 'read', 'Explain course fit', ['Does this class count toward my major?', 'What prerequisite am I missing?']),
  work('academics', 'academic-plan', 'propose', 'Create or revise an academic plan', ['Plan my next two terms', 'Add a minor to my plan']),
  work('academics', 'advisor-appointment', 'propose', 'Schedule advising', ['Meet with my advisor', 'Move my advising appointment']),
  work('academics', 'learning-support', 'propose', 'Request academic support', ['Find tutoring for calculus', 'Request study support']),
  work('academics', 'policy-change', 'propose', 'Ask the registrar to implement an academic policy change', ['Send this prerequisite change to the registrar', 'Hand the approved rule to the registrar']),

  work('people', 'directory', 'read', 'Find an authorized person or office', ['Who is the dean of students?', 'Find the registrar’s office']),
  work('people', 'profile', 'read', 'Review an authorized profile', ['Show my employee profile', 'Who is assigned to this case?']),
  work('people', 'review-schedule', 'read', 'See when access reviews are due', ['When is the next access review due?', 'Which departments are overdue for review?']),
  work('people', 'access-report', 'read', 'Read the access reports students filed about entries in their own access log', ['Show the access reports waiting for a decision', 'Which students reported an access to their record?']),
  work('people', 'role-request', 'propose', 'Request a role or access change', ['Request advisor access', 'Remove an old employee role']),
  work('people', 'access-review', 'propose', 'Conduct an access review', ['Review access for this department', 'Certify these role assignments']),

  work('programs', 'program-details', 'read', 'Inspect a program definition', ['What does the data science major require?', 'Compare these two minors']),
  work('programs', 'curriculum-map', 'read', 'View curriculum sequencing', ['What is the recommended course sequence?', 'Which course is the capstone?']),
  work('programs', 'requirement-change', 'propose', 'Propose a program requirement change', ['Add a required lab', 'Change this credit threshold']),
  work('programs', 'program-review', 'propose', 'Open a program review', ['Start accreditation review', 'Request curriculum committee review']),

  work('records', 'transcript', 'read', 'View an authorized transcript', ['Show my unofficial transcript', 'What grades are on my record?']),
  work('records', 'attendance', 'read', 'View authorized attendance history', ['Show my attendance in biology', 'Was I marked absent yesterday?']),
  work('records', 'directory', 'read', 'Find students who have not opted out of directory information', ['Find a student by name', 'Show the public student directory']),
  work('records', 'record-request', 'propose', 'Request an official record', ['Send my transcript to this school', 'Request enrollment verification']),
  work('records', 'record-correction', 'propose', 'Request a records correction', ['Report an incorrect grade', 'Correct my legal name']),
  work('records', 'disclosure', 'propose', 'Manage FERPA disclosure consent', ['Authorize my parent to view this record', 'Revoke a records release']),
  work('records', 'class-grades', 'read', 'Read the grades recorded for a class you teach', ['Show the grades entered for my biology class', 'Which students in my section still have no grade?']),
  work('records', 'class-roster', 'read', 'Read the roster of a class you teach', ['Show the roster for my biology class', 'Who is enrolled in my section?']),
  work('records', 'grade-finalization', 'propose', 'Ask the registrar to finalize a class\'s grades', ['Finalize grades for my biology class', 'Send my final grades to the registrar']),
  work('records', 'grade-unlock', 'propose', 'Ask the registrar to unlock final grades', ['Unlock grades for my class so I can fix one', 'Reopen a finalized gradebook']),
  work('records', 'certificate-conferral', 'propose', 'Confer or revoke a legal certificate', ['Confer this completed certificate', 'Revoke a certificate issued in error']),

  work('finances', 'account-balance', 'read', 'Review account balance and charges', ['What do I owe?', 'Explain this charge']),
  work('finances', 'payment', 'propose', 'Make a payment', ['Pay my balance', 'Use a different payment method']),
  work('finances', 'payment-plan', 'propose', 'Create or change a payment plan', ['Set up monthly payments', 'Change my payment plan']),
  work('finances', 'plan-request-check', 'read', 'Check a payment plan request', ['Could I pay this over four months?', 'What would my installments be?']),
  work('finances', 'reconciliation', 'read', 'Review where the ledger and aid records disagree', ['Where do the ledger and aid disagree?', 'How many accounts have exceptions?']),
  work('finances', 'refund', 'read', 'Check refund status', ['When will my refund arrive?', 'Where will my refund be sent?']),
  work('finances', 'tax-document', 'read', 'Retrieve a tax document', ['Get my 1098-T', 'Why is my tax form unavailable?']),

  work('student-aid', 'aid-summary', 'read', 'Review financial-aid summary', ['What aid did I receive?', 'What is still pending?']),
  work('student-aid', 'aid-document', 'propose', 'Submit aid documentation', ['Upload verification documents', 'Replace my aid form']),
  work('student-aid', 'package-release', 'propose', 'Release or hold an aid package', ['Release this aid package']),
  work('student-aid', 'package-response', 'propose', 'Accept or decline an aid package', ['Accept my aid package']),
  work('student-aid', 'loan-decision', 'propose', 'Accept, reduce, or decline a loan', ['Accept my loan', 'Reduce this loan amount']),
  work('student-aid', 'aid-appeal', 'propose', 'Request aid reconsideration', ['Appeal my financial-aid award', 'Report a change in circumstances']),
  work('student-aid', 'disbursement-dates', 'read', 'See when aid is expected', ['When is my aid expected?', 'Is my aid late?']),
  work('student-aid', 'multi-year-plan', 'read', 'Plan aid across years', ['What aid might I have next year?', 'How much have I borrowed so far?']),
  work('student-aid', 'disbursement', 'read', 'Check aid disbursement', ['When will my aid disburse?', 'Why was my aid delayed?']),

  work('aid-eligibility', 'eligibility', 'read', 'Explain aid eligibility', ['Why am I eligible for this grant?', 'What would make me ineligible?']),
  work('aid-eligibility', 'renewal', 'read', 'Check renewal requirements', ['What do I need to renew this scholarship?', 'Am I meeting SAP?']),
  work('aid-eligibility', 'exception-review', 'propose', 'Request eligibility exception review', ['Request a SAP appeal', 'Ask for an eligibility review']),
  work('aid-eligibility', 'rule-simulation', 'propose', 'Simulate an eligibility rule change', ['Test this new scholarship rule', 'What happens if the GPA threshold changes?']),

  work('support', 'case-status', 'read', 'Review support case status', ['What is happening with my case?', 'Who owns my request?']),
  work('support', 'case-routing', 'read', 'See where open cases go and what holds them', ['How many cases are waiting for consent?', 'Where are open cases routed?']),
  work('support', 'service-request', 'propose', 'Create a support request', ['I need help with registration', 'Open a service request']),
  work('support', 'appointment', 'propose', 'Schedule a support appointment', ['Meet with student support', 'Reschedule my appointment']),
  work('support', 'case-message', 'propose', 'Send a message on a support case', ['Message my case manager', 'Add this information to my case']),
  work('support', 'referral', 'propose', 'Request a support referral', ['Refer me to counseling', 'Connect me with accessibility services']),
  work('support', 'appointment-slots', 'read', 'See open support appointment times', ['When can I see an advisor?', 'Show open tutoring times']),
  work('support', 'appointment-booking', 'propose', 'Request a support appointment at an open time', ['Book an advising time', 'Request a tutoring session']),
  work('support', 'appointment-reschedule', 'propose', 'Ask to move a confirmed support appointment', ['Move my advising appointment', 'Change my tutoring time']),
  work('support', 'appointment-cancel', 'propose', 'Ask to cancel a confirmed support appointment', ['Cancel my advising appointment', 'I cannot make my tutoring time']),

  work('student-health', 'appointment', 'read', 'Review health appointments', ['When is my health appointment?', 'Where is student health?']),
  work('student-health', 'immunization', 'read', 'Check immunization compliance', ['Am I cleared for immunizations?', 'What record is missing?']),
  work('student-health', 'appointment-request', 'propose', 'Request or change a health appointment', ['Schedule a clinic visit', 'Cancel my health appointment']),
  work('student-health', 'secure-message', 'propose', 'Send a protected message to health staff', ['Message my nurse', 'Ask about my medication refill']),
  work('student-health', 'accommodation-note', 'propose', 'Request a health-related accommodation review', ['Request an absence note', 'Ask for a health accommodation']),

  work('dorms', 'available-rooms', 'read', 'Find available housing rooms', ['How many rooms are available?', 'Show available single rooms']),
  work('dorms', 'assignment', 'read', 'Review housing assignment', ['Where am I assigned?', 'Who is my roommate?']),
  work('dorms', 'resident-assistant', 'read', 'Find a resident assistant', ['Who is my RA?', 'How do I contact my RA?']),
  work('dorms', 'roommate-matches', 'read', 'See proposed roommate pairs for the housing office', ['Which students could be paired as roommates?', 'How many students have no match yet?']),
  work('dorms', 'maintenance-status', 'read', 'Check the status of a decided repair request', ['When is my repair scheduled?', 'Is the plumbing crew full on Tuesday?']),
  work('dorms', 'ra-message', 'propose', 'Send a resident-assistant message', ['Send my RA a message', 'Ask my RA about quiet hours']),
  work('dorms', 'laundry-reservation', 'propose', 'Reserve laundry equipment', ['Reserve a washer', 'Reserve a dryer']),
  work('dorms', 'visitor-registration', 'propose', 'Register a housing visitor', ['Register a visitor', 'Cancel my visitor registration']),
  work('dorms', 'maintenance-request', 'propose', 'Create a housing service request', ['Create a service request', 'Report a bathroom issue']),
  work('dorms', 'housing-request', 'read', 'See my saved housing request', ['Show my housing request', 'What housing preferences did I save?']),
  work('dorms', 'housing-preference', 'propose', 'Give my ranked housing preferences as a request', ['Set my dorm preferences', 'I want to request an early-sleeper roommate']),
  work('dorms', 'package-status', 'read', 'Check package storage', ['Check package storage', 'Has my package arrived?']),

  work('food-plans', 'meal-plan-balance', 'read', 'Review meal-plan balance', ['What is my dining balance?', 'How many meal swipes remain?']),
  work('food-plans', 'menu', 'read', 'Find dining menu and service', ['What is open now?', 'Show vegan options nearby']),
  work('food-plans', 'dietary-accommodation', 'propose', 'Request dining accommodation review', ['Report a food allergy', 'Request a dining accommodation']),
  work('food-plans', 'plan-catalog', 'read', 'Compare the meal plans on offer', ['What meal plans are there?', 'How much is the unlimited plan?']),
  work('food-plans', 'plan-choice', 'propose', 'Choose my meal plan', ['Choose a meal plan', 'I want the 160 block plan']),
  work('food-plans', 'plan-change', 'propose', 'Change a meal plan', ['Upgrade my meal plan', 'Cancel my dining plan']),
  work('food-plans', 'dining-feedback', 'propose', 'Send dining feedback', ['Report a dining issue', 'Give feedback on this meal']),

  work('student-id', 'credential-status', 'read', 'Check student credential status', ['Is my student ID active?', 'What access does my ID have?']),
  work('student-id', 'first-card', 'propose', 'Request my first student ID', ['Get my student ID', 'I need my first ID card']),
  work('student-id', 'card-production', 'read', 'See the card production queue and wait times', ['How many cards are printing?', 'How long do cards wait for pickup?']),
  work('student-id', 'replacement', 'propose', 'Request ID replacement', ['Replace my student ID', 'My ID card is damaged']),
  work('student-id', 'lost-card', 'propose', 'Report a lost ID', ['My ID is lost', 'Suspend my card']),
  work('student-id', 'access-issue', 'propose', 'Report credential access issue', ['My ID will not open the dorm', 'My dining access failed']),

  work('parking', 'permit', 'read', 'Review parking permit', ['Is my permit active?', 'Where may I park?']),
  work('parking', 'availability', 'read', 'Find parking availability', ['Where can I park now?', 'Is the garage full?']),
  work('parking', 'gate-check', 'read', 'Check whether a permit opens a lot gate', ['Will my permit open the commuter lot?', 'Why was I refused at the gate?']),
  work('parking', 'fine-balance', 'read', 'See the balance on a parking citation', ['How much do I owe on my citation?', 'Is there a late fee on my ticket?']),
  work('parking', 'permit-request', 'propose', 'Request or change a permit', ['Apply for a parking permit', 'Change my vehicle']),
  work('parking', 'visitor-parking', 'propose', 'Register visitor parking', ['Register visitor parking', 'Buy a visitor pass']),
  work('parking', 'citation', 'propose', 'Pay or appeal a citation', ['Pay this parking ticket', 'Appeal my citation']),

  work('safety', 'emergency-guidance', 'read', 'Retrieve safety guidance', ['What should I do in an emergency?', 'Where is the nearest safe location?']),
  work('safety', 'incident-status', 'read', 'Review authorized incident status', ['What is the status of my report?', 'Is there a campus alert?']),
  work('safety', 'disclosure-requests', 'read', 'See which incident fields are shared and until when', ['Which disclosure requests are waiting?', 'Is the counseling disclosure still active?']),
  work('safety', 'incident-report', 'propose', 'Report a safety incident', ['Report an incident', 'Report suspicious activity']),
  work('safety', 'escort-request', 'propose', 'Request a safety escort', ['Request a safety escort', 'I need a ride to my dorm']),
  work('safety', 'lost-property', 'propose', 'Report or claim lost property', ['Report lost property', 'I found an item']),

  work('operations', 'space-availability', 'read', 'Find operational space availability', ['Is this classroom available?', 'Which rooms can host this event?']),
  work('operations', 'facility-status', 'read', 'Review facility status', ['Is this building open?', 'What maintenance is active?']),
  work('operations', 'work-order', 'propose', 'Create or update a work order', ['Report a broken projector', 'Check my maintenance request']),
  work('operations', 'event-service', 'propose', 'Request operational event services', ['Request room setup', 'Order event support']),
  work('operations', 'vendor-request', 'propose', 'Request vendor or procurement review', ['Request a vendor', 'Start a purchase request']),

  work('catalog', 'course-search', 'read', 'Browse catalog courses', ['Find calculus courses', 'Show courses for computer science']),
  work('catalog', 'course-detail', 'read', 'Inspect a catalog course', ['What does MATH 0220 cover?', 'Which programs use this course?']),
  work('catalog', 'program-catalog', 'read', 'Explore catalog program fit', ['What courses count toward this major?', 'Compare these minors']),
  work('catalog', 'source-review', 'propose', 'Review catalog source import', ['Review this catalog source', 'Resolve a duplicate course definition']),
  work('catalog', 'release-publication', 'propose', 'Create a catalog-release proposal', ['Create a new catalog release', 'Publish the reviewed draft']),

  work('schedule-optimizer', 'scenario', 'read', 'Inspect schedule scenarios', ['Show the balanced schedule scenario', 'Which offerings could not be assigned?']),
  work('schedule-optimizer', 'planning-input', 'propose', 'Prepare optimization inputs', ['Optimize the nursing major', 'Add room and instructor constraints']),
  work('schedule-optimizer', 'simulation', 'read', 'Simulate schedule demand or disruption', ['What happens with high demand?', 'Simulate a room outage']),
  work('schedule-optimizer', 'scenario-approval', 'propose', 'Request schedule scenario approval', ['Approve this schedule scenario', 'Send it to Registrar review']),
  work('schedule-optimizer', 'scheduler-handoff', 'propose', 'Create a Scheduler review handoff', ['Prepare the Scheduler handoff', 'Why cannot this plan be published automatically?']),

  work('campus-life', 'event-search', 'read', 'Find campus-life events', ['What is happening tonight?', 'Find events for new students']),
  work('campus-life', 'event-rsvp', 'propose', 'RSVP or cancel an event response', ['RSVP to this event', 'Cancel my RSVP']),
  work('campus-life', 'club-directory', 'read', 'Find clubs and organizations', ['Find a robotics club', 'What organizations can I join?']),
  work('campus-life', 'club-membership', 'propose', 'Request organization membership', ['Join this club', 'Contact this organization']),
  work('campus-life', 'campus-message', 'propose', 'Publish or report a campus message', ['Post a campus announcement', 'Report this message']),
  work('campus-life', 'moderation-queue', 'read', 'See reported messages and events waiting for review', ['What reports are waiting for review?', 'Is anything urgent in the moderation queue?']),

  work('compliance', 'policy', 'read', 'Explain an institutional policy', ['What is the attendance policy?', 'Which policy applies to this situation?']),
  work('compliance', 'obligation', 'read', 'Review compliance obligation', ['What compliance tasks are due?', 'Who must complete this training?']),
  work('compliance', 'consent', 'propose', 'Manage consent or disclosure', ['Grant consent for this use', 'Withdraw my consent']),
  work('compliance', 'incident', 'propose', 'Report a compliance concern', ['Report a compliance issue', 'Open a privacy concern']),
  work('compliance', 'evidence-export', 'propose', 'Request audit evidence export', ['Export audit evidence', 'Prepare an accreditation packet']),

  work('reports', 'metric', 'read', 'Answer a governed metric question', ['How many students are registered?', 'What is fall yield by campus?']),
  work('reports', 'dashboard', 'read', 'View an authorized dashboard', ['Show enrollment dashboard', 'Show housing occupancy dashboard']),
  work('reports', 'report-build', 'propose', 'Build a report request', ['Create a retention report', 'Add this field to my report']),
  work('reports', 'report-export', 'propose', 'Request a report export', ['Export this report', 'Send this report to my team']),
  work('reports', 'report-subscription', 'propose', 'Subscribe to a report change', ['Email me this report weekly', 'Alert me when occupancy changes']),

  work('review-workspace', 'case', 'read', 'Read a review case as my panel role allows', ['Show this review case', 'What stage is this case in?']),
  work('review-workspace', 'artifact', 'read', 'Open one document of a review case my role may read', ['Open this document', 'Show the essay for this case']),
  work('review-workspace', 'dockets', 'read', 'List the review dockets I sit on, with case counts by stage', ['Which review dockets am I on?', 'Show my committee dockets']),
  work('review-workspace', 'rollup', 'read', 'Roll my review dockets up by term, school, campus and major', ['Show the review roll-up', 'How many cases are in each stage by school?']),
  work('review-workspace', 'case-summary', 'read', 'Summarize a review case from the documents my role may open', ['Summarize this review case', 'What do the documents in this case say?']),
  work('review-workspace', 'score-sheet', 'propose', 'Submit my score sheet for a review case', ['Submit my scores for this case', 'Replace my score sheet']),
  work('review-workspace', 'discussion-post', 'propose', 'Post a message in a review discussion', ['Add a note to this discussion', 'Reply to the panel']),
  work('review-workspace', 'vote', 'propose', 'Cast my vote on a review case', ['Vote to approve this case', 'Change my vote']),
  work('review-workspace', 'advance', 'propose', 'Move a review case to its next stage as the chair', ['Open the discussion for this case', 'Advance this case to the reveal']),
  work('review-workspace', 'decision', 'propose', 'Propose the decision on a review case', ['Record the committee decision', 'Decide this case with a reason']),
]

/** These lifecycle operations are applied by their owning services after independent approval. */
export const LIFECYCLE_DECISION_UNITS = Object.freeze([
  ['admissions', 'application-submit', 'admissions-director'],
  ['admissions', 'document-submission', 'student', true],
  ['admissions', 'interview', 'admissions-director'],
  ['admissions', 'decision-appeal', 'admissions-director'],
  ['admissions', 'decision', 'admissions-director'],
  ['enrollment', 'acceptance', 'student', true],
  ['enrollment', 'deposit', 'enrollment-manager'],
  ['enrollment', 'onboarding-task', 'student', true],
  ['enrollment', 'offer-strategy', 'enrollment-manager'],
  ['enrollment', 'forecast-scenario', 'executive', true],
  ['dorms', 'housing-preference', 'student', true],
  ['student-id', 'first-card', 'student', true],
  ['food-plans', 'plan-choice', 'student', true],
  ['student-aid', 'package-release', 'aid-director'],
  ['student-aid', 'package-response', 'financial_aid_reviewer'],
  ['student-aid', 'loan-decision', 'student', true],
  ['registration', 'hold-clearance', 'registrar'],
  ['support', 'appointment-booking', 'student', true],
  ['support', 'appointment-reschedule', 'student', true],
  ['support', 'appointment-cancel', 'student', true],
].map(([moduleId, key, role, selfService = false]) => Object.freeze({ ...units.find(unit => unit.moduleId === moduleId && unit.id.endsWith(`.${key}`)), role, selfService })))

/** Owner decisions are distinct from requests, read answers and delivery acknowledgements. */
export const OWNER_DECISION_UNITS = Object.freeze([
  ['support', 'case-consent', 'student', 'Record consent on my own case'],
  ['support', 'case-route', 'support-coach', 'Accept a consented case handoff'],
  ['student-id', 'card-advance', 'id-office', 'Record the next actual card production stage'],
  ['people', 'role-decision', 'institution-admin', 'Decide a published pending role assignment'],
  ['people', 'access-certification', 'department-admin', 'Certify every active role in my department'],
  ['dorms', 'roommate-decision', 'housing-coordinator', 'Accept a compatible roommate pair'],
  ['dorms', 'maintenance-schedule', 'housing-coordinator', 'Assign an approved repair to a crew and day'],
  ['parking', 'fine-payment', 'parking-manager', 'Record a payment actually taken by the parking office'],
  ['safety', 'disclosure-decision', 'safety-lead', 'Decide a specific disclosure request'],
  ['campus-life', 'content-decision', 'events-moderator', 'Decide a reported published target'],
].map(([moduleId, key, role, label]) => Object.freeze({ ...work(moduleId, key, 'propose', label, [label]), role })))

// Intake records evidence in the owning service; it cannot supply a succeeded decision or a physical outcome.
export const OWNER_INTAKE_UNITS = Object.freeze([
  ['support', 'support-coach'], ['student-id', 'id-office'], ['dorms', 'housing-coordinator'], ['parking', 'parking-manager'],
  ['safety', 'safety-responder'], ['campus-life', 'events-moderator'],
].map(([moduleId, role]) => Object.freeze({ ...work(moduleId, 'record-intake', 'propose', 'Record evidenced service intake', ['Record evidenced service intake']), role })))

export const GW_MCP_WORK_UNIT_REGISTRY = Object.freeze([...units, ...OWNER_DECISION_UNITS, ...OWNER_INTAKE_UNITS])
export const GW_MCP_DOMAIN_PACKAGE_NAMES = Object.freeze(GW_MCP_DOMAIN_MODULES.map((module) => module.packageName).filter(Boolean))
export const GW_MCP_WORK_UNIT_REGISTRY_VERSION = '2026-10-21.work-units.v2'

/** Verify completeness whenever modules/workspaces or packages are added. */
export const validateGatewayMcpWorkUnits = ({ modules = GW_MCP_DOMAIN_MODULES, workUnits = GW_MCP_WORK_UNIT_REGISTRY, packageNames = [] } = {}) => {
  const errors = []
  const moduleIds = new Set(modules.map((module) => module.id))
  const classifiedPackages = new Set([...modules.map((module) => module.packageName), ...GW_MCP_EXCLUDED_PACKAGES.map((entry) => entry.packageName)].filter(Boolean))
  const ids = new Set()
  const paths = new Set()
  for (const module of modules) if (!workUnits.some((unit) => unit.moduleId === module.id)) errors.push(`module ${module.id} has no registered work units`)
  for (const unit of workUnits) {
    if (!moduleIds.has(unit.moduleId)) errors.push(`work unit ${unit.id} has an unknown module`)
    if (ids.has(unit.id)) errors.push(`duplicate work unit id: ${unit.id}`)
    if (paths.has(unit.api?.path)) errors.push(`duplicate work unit API path: ${unit.api?.path}`)
    if (!['read', 'propose', 'write'].includes(unit.effect)) errors.push(`work unit ${unit.id} has an invalid effect`)
    if (!Array.isArray(unit.examples) || !unit.examples.length) errors.push(`work unit ${unit.id} needs at least one user example`)
    if (!text(unit.api?.path).startsWith('/v1/') || !text(unit.api?.method)) errors.push(`work unit ${unit.id} needs an API mapping`)
    if (!GW_MCP_API_STATUSES.includes(unit.api?.status)) errors.push(`work unit ${unit.id} has an invalid api.status: ${unit.api?.status}`)
    ids.add(unit.id); paths.add(unit.api?.path)
  }
  for (const packageName of unique(packageNames)) if (!classifiedPackages.has(packageName)) errors.push(`workspace package ${packageName} is not classified as a domain, composition, or utility package`)
  return errors
}
