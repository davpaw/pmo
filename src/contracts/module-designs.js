import { GW_MCP_DOMAIN_MODULES, GW_MCP_WORK_UNIT_REGISTRY } from './gw-mcp-work-units.js'
import { getAgentForModule } from './agent.js'
import { ACADEMIC_POLICIES } from './academic-policies.js'
import { FRONT_DOOR_POLICIES } from './front-door-policies.js'

/** Every approval policy a design card may cite. */
export const DESIGN_POLICIES = Object.freeze([...FRONT_DOOR_POLICIES, ...ACADEMIC_POLICIES])

/**
 * Module design cards: one per GW MCP module.
 *
 * A card records the design decisions that are shared by every module (see
 * MODULE_DESIGN_PRINCIPLES) as they apply to one module: who it is for, the
 * question it answers, the proposals it prepares and who approves them, the
 * evidence and simulation behind each proposal, how it is shown, what it may
 * reveal, and what is still missing. The validator keeps each card consistent
 * with the work-unit registry, the policies, the agent registry and the service
 * package, so a design cannot drift from what is built.
 *
 * depth `designed`: the whole card, with policies and read handlers built.
 * depth `outlined`: persona, headline, assets, privacy tier and gaps only; the
 * rest follows in a later wave.
 */
export const MODULE_DESIGN_VERSION = '2026-10-18.module-designs.v1'

export const MODULE_DESIGN_PRINCIPLES = Object.freeze([
  { id: 'intent-first', rule: 'People start from a question or the Needs-your-decision inbox, not a menu.' },
  { id: 'proposal-only', rule: 'Every consequential action is a proposal with a plan, the evidence behind it, the policy that applies and its simulated impact.' },
  { id: 'policy-as-data', rule: 'Who approves is policy data, versioned and effective-dated; the owner of the work never approves their own request.' },
  { id: 'simulate-first', rule: 'Impact is shown before commitment, with assumptions stated and modeled values labelled apart from observed ones.' },
  { id: 'own-your-data', rule: 'A module writes only its own records and hands work to other modules through events and registered hand-offs.' },
  { id: 'least-privilege', rule: 'Aggregates carry no names or ids; person-level data needs a person, a role and a stated reason; restricted data has named readers.' },
  { id: 'token-ui', rule: 'Surfaces use design tokens only, escape every value, and meet the contrast and tap-target floors.' },
])

export const DESIGN_FAMILIES = Object.freeze([
  { id: 'front-door', label: 'Front door', modules: ['recruiting', 'admissions', 'enrollment'] },
  { id: 'academic', label: 'Academic', modules: ['registration', 'academics', 'programs', 'catalog', 'schedule-optimizer', 'records'] },
  { id: 'money', label: 'Money', modules: ['finances', 'student-aid', 'aid-eligibility'] },
  { id: 'student-services', label: 'Student services', modules: ['support', 'student-health', 'student-id', 'people'] },
  { id: 'campus', label: 'Campus', modules: ['dorms', 'food-plans', 'parking', 'safety', 'campus-life'] },
  { id: 'institution', label: 'Institution', modules: ['operations', 'compliance', 'reports'] },
])

export const PRIVACY_TIERS = Object.freeze(['public', 'aggregate', 'person-level', 'status-only', 'restricted'])
export const EVIDENCE_KINDS = Object.freeze(['twin', 'catalog', 'record', 'policy'])
export const DESIGN_DEPTHS = Object.freeze(['designed', 'outlined'])

const familyOf = (moduleId) => DESIGN_FAMILIES.find((family) => family.modules.includes(moduleId))?.id || null
const unitId = (moduleId, key) => {
  const module = GW_MCP_DOMAIN_MODULES.find((item) => item.id === moduleId)
  return `highered.${module.apiNamespace}.${key}`
}

/** A card that records only the facts known today; wave says when its full design is due. */
const outline = (moduleId, { persona, also = [], headline, widget = null, studios = [], pilot = null, tier, gaps, wave = 3 }) => Object.freeze({
  moduleId,
  family: familyOf(moduleId),
  depth: 'outlined',
  wave,
  persona: Object.freeze({ primary: persona, also: Object.freeze(also) }),
  headline,
  assets: Object.freeze({ widget, studios: Object.freeze(studios), pilot }),
  privacy: Object.freeze({ tier, rules: Object.freeze([]) }),
  gaps: Object.freeze(gaps),
})

const A = (moduleId, key) => unitId(moduleId, key)

const admissions = Object.freeze({
  moduleId: 'admissions',
  family: 'front-door',
  depth: 'designed',
  wave: 1,
  persona: Object.freeze({ primary: 'admissions-reader', also: Object.freeze(['applicant', 'admissions-director']) }),
  headline: 'Which files are ready for a decision, and what is blocking the rest?',
  assets: Object.freeze({ widget: 'admissions', studios: Object.freeze([]), pilot: 'pilot-admissions' }),
  asks: Object.freeze([
    { as: 'applicant', say: 'What document is still missing?', workUnitId: A('admissions', 'application-status') },
    { as: 'applicant', say: 'Do I meet the minimum GPA?', workUnitId: A('admissions', 'requirements') },
    { as: 'applicant', say: 'Can I appeal this decision?', workUnitId: A('admissions', 'decision-appeal') },
    { as: 'admissions-reader', say: 'Which files are ready for a decision?', workUnitId: A('admissions', 'queue') },
  ]),
  inbox: Object.freeze([
    { id: 'admissions.decision-ready', kind: 'decision', title: 'Decision recommendation to confirm', workUnitId: A('admissions', 'decision'), trigger: 'A reader has recommended admit, waitlist or deny on a complete file.', actsAs: Object.freeze(['admissions-director']), slaHours: 72 },
    { id: 'admissions.appeal', kind: 'decision', title: 'Decision review request', workUnitId: A('admissions', 'decision-appeal'), trigger: 'An applicant has asked for a review of a recorded decision.', actsAs: Object.freeze(['admissions-director']), slaHours: 120 },
    { id: 'admissions.stalled-file', kind: 'exception', title: 'File stalled on a missing document', workUnitId: A('admissions', 'document-submission'), trigger: 'A required document has been missing for seven days.', actsAs: Object.freeze(['admissions-reader']), slaHours: 48 },
  ]),
  proposals: Object.freeze([
    {
      workUnitId: A('admissions', 'decision'),
      plan: 'Recommend admit, waitlist or deny for one complete file, with the criteria it was measured against.',
      evidence: Object.freeze([
        { kind: 'record', source: 'Application file: GPA, documents and reader notes' },
        { kind: 'policy', source: 'Published admission criteria for the term' },
        { kind: 'twin', source: 'Seats remaining in the intended program' },
      ]),
      policyIds: Object.freeze(['front-door.admissions-decision-confirm']),
      simulation: Object.freeze({ basis: 'modeled', measures: Object.freeze(['Admits against program capacity', 'Yield effect at the stated assumption']) }),
    },
    {
      workUnitId: A('admissions', 'decision-appeal'),
      plan: 'Ask a director to review a recorded decision on stated grounds.',
      evidence: Object.freeze([
        { kind: 'record', source: 'The original file and decision' },
        { kind: 'policy', source: 'Appeal criteria' },
      ]),
      policyIds: Object.freeze(['front-door.admissions-appeal-review']),
      simulation: null,
    },
    {
      workUnitId: A('admissions', 'document-submission'),
      plan: 'Attach a replacement or missing document to the applicant’s own file.',
      evidence: Object.freeze([{ kind: 'record', source: 'Document checklist for the application' }]),
      policyIds: Object.freeze([]),
      selfService: true,
      simulation: null,
    },
  ]),
  workspace: Object.freeze({ views: Object.freeze(['Decision queue', 'File review', 'Missing documents', 'Reader load']) }),
  privacy: Object.freeze({
    tier: 'person-level',
    rules: Object.freeze([
      'Queue rows carry no applicant name; a reader opens one file at a time.',
      'An applicant sees only their own file.',
      'Staff reading another person’s file give a reason, and the access is logged for that person.',
    ]),
  }),
  events: Object.freeze({
    emits: Object.freeze(['application.document_received', 'application.decision_recommended', 'application.decision_confirmed', 'application.appeal_requested']),
    consumes: Object.freeze(['prospect.applied', 'program.capacity_changed']),
  }),
  service: Object.freeze({ packageName: '@highered/admissions', methods: Object.freeze(['queue', 'application', 'missingDocuments', 'readerLoad']) }),
  agent: Object.freeze({ id: 'admissions-agent', runtime: 'defined' }),
  acceptance: Object.freeze([
    { persona: 'applicant', task: 'Find out what is missing and upload it', via: 'intent', narrative: 'B' },
    { persona: 'admissions-reader', task: 'See which files are ready and recommend a decision', via: 'inbox', narrative: 'B' },
    { persona: 'admissions-director', task: 'Confirm or send back a recommendation with a reason', via: 'inbox', narrative: 'B' },
  ]),
  gaps: Object.freeze([
    'Decision criteria (the minimum GPA) live in pilot code, not in policy data.',
    'Canvas and credential-evaluation hand-offs are not designed.',
  ]),
})

const recruiting = Object.freeze({
  moduleId: 'recruiting',
  family: 'front-door',
  depth: 'designed',
  wave: 1,
  persona: Object.freeze({ primary: 'recruiter', also: Object.freeze(['enrollment-manager', 'talent-lead']) }),
  headline: 'Which territories and cohorts are under-yielding, and who may we contact?',
  assets: Object.freeze({ widget: null, studios: Object.freeze(['recruitment-geo-studio']), pilot: 'pilot-recruiting' }),
  asks: Object.freeze([
    { as: 'recruiter', say: 'How many prospects are in this campaign?', workUnitId: A('recruiting', 'cohort') },
    { as: 'recruiter', say: 'Show high-fit prospects in Ohio', workUnitId: A('recruiting', 'cohort') },
    { as: 'recruiter', say: 'Show the pipeline for faculty candidates', workUnitId: A('recruiting', 'cohort') },
    { as: 'recruiter', say: 'How many international prospects can we contact?', workUnitId: A('recruiting', 'cohort') },
    { as: 'recruiter', say: 'Show this prospect’s interests', workUnitId: A('recruiting', 'prospect-profile') },
    { as: 'recruiter', say: 'Show prospects flagged as duplicates', workUnitId: A('recruiting', 'duplicate-resolution') },
    { as: 'recruiter', say: 'Create a spring nursing campaign', workUnitId: A('recruiting', 'campaign') },
  ]),
  inbox: Object.freeze([
    { id: 'recruiting.campaign-ready', kind: 'decision', title: 'Campaign audience ready to send', workUnitId: A('recruiting', 'campaign'), trigger: 'A recruiter has built an audience and drafted a campaign.', actsAs: Object.freeze(['enrollment-manager']), slaHours: 24 },
    { id: 'recruiting.outreach-ready', kind: 'decision', title: 'Outreach message to approve', workUnitId: A('recruiting', 'outreach'), trigger: 'A message is drafted for an approved audience.', actsAs: Object.freeze(['enrollment-manager']), slaHours: 24 },
    { id: 'recruiting.duplicates', kind: 'decision', title: 'Duplicate prospects to merge', workUnitId: A('recruiting', 'duplicate-resolution'), trigger: 'Two prospect records share a name and school.', actsAs: Object.freeze(['recruiter']), slaHours: 120 },
    { id: 'recruiting.consent-gap', kind: 'exception', title: 'Audience loses reach to missing consent', workUnitId: A('recruiting', 'cohort'), trigger: 'More than a quarter of a matched audience is excluded because they have not agreed to the channel.', actsAs: Object.freeze(['recruiter']), slaHours: 48 },
  ]),
  proposals: Object.freeze([
    {
      workUnitId: A('recruiting', 'campaign'),
      plan: 'Define an audience from a filter, then show who is excluded and why before anything is sent.',
      evidence: Object.freeze([
        { kind: 'record', source: 'Prospect table: territory, source, intended major, stage' },
        { kind: 'record', source: 'Channel consent held for each prospect' },
        { kind: 'policy', source: 'Campaign approval' },
      ]),
      policyIds: Object.freeze(['front-door.recruiting-campaign-approval']),
      simulation: Object.freeze({ basis: 'observed', measures: Object.freeze(['Matched, excluded as duplicate, excluded for no consent, final audience size']) }),
    },
    {
      workUnitId: A('recruiting', 'outreach'),
      plan: 'Draft one message for an approved audience on one channel.',
      evidence: Object.freeze([
        { kind: 'record', source: 'The approved audience and its channel' },
        { kind: 'policy', source: 'Campaign approval' },
      ]),
      policyIds: Object.freeze(['front-door.recruiting-campaign-approval']),
      simulation: Object.freeze({ basis: 'modeled', measures: Object.freeze(['Expected inquiries at the stated response rate']) }),
    },
    {
      workUnitId: A('recruiting', 'duplicate-resolution'),
      plan: 'Merge a duplicate prospect into the original and keep the earlier history.',
      evidence: Object.freeze([{ kind: 'record', source: 'Both prospect records and the fields that match' }]),
      policyIds: Object.freeze(['front-door.recruiting-duplicate-merge']),
      simulation: null,
    },
  ]),
  workspace: Object.freeze({ views: Object.freeze(['Territory map', 'Cohort builder', 'Campaign', 'Duplicates']) }),
  privacy: Object.freeze({
    tier: 'aggregate',
    rules: Object.freeze([
      'Cohorts return counts, not names; prospect rows omit name and school.',
      'A prospect is contacted on a channel only if they agreed to that channel.',
      'Duplicates are excluded from an audience before it is counted.',
      'Target kinds (student, international, medical, staff, professor and custom ones) can change filters, channels and the approval limit, but not consent, the workforce approval floor, or the no-promises content rules.',
      'Medical outreach is chosen by field of study only. Staff and professor outreach never uses age, sex, race, disability, national origin or health, which are not stored.',
    ]),
  }),
  events: Object.freeze({
    emits: Object.freeze(['campaign.audience_built', 'campaign.sent', 'prospect.duplicate_flagged', 'prospect.duplicate_merged']),
    consumes: Object.freeze(['application.submitted']),
  }),
  service: Object.freeze({ packageName: '@highered/recruiting', methods: Object.freeze(['prospects', 'duplicates', 'campaigns', 'audience', 'targetKinds', 'audienceForKind', 'pipelineForKind']) }),
  agent: Object.freeze({ id: 'recruiting-agent', runtime: 'defined' }),
  acceptance: Object.freeze([
    { persona: 'recruiter', task: 'Build the Western PA visit audience and see who is excluded and why', via: 'studio', narrative: 'B' },
    { persona: 'enrollment-manager', task: 'Approve or send back a campaign with a reason', via: 'inbox', narrative: 'B' },
  ]),
  gaps: Object.freeze([
    'The MarketCircle contract exists but audience approval is not connected to it.',
    'Yield by territory needs applications joined to prospects; the funnel does not show it yet.',
    'The platform policy still asks for approval on every campaign. The per-kind limit applies in the pilot and the agent, not yet in the platform policy engine.',
  ]),
})

const enrollment = Object.freeze({
  moduleId: 'enrollment',
  family: 'front-door',
  depth: 'designed',
  wave: 1,
  persona: Object.freeze({ primary: 'enrollment-manager', also: Object.freeze(['admitted-student', 'financial_aid_reviewer']) }),
  headline: 'How many admitted students will enroll, and what would move that number?',
  assets: Object.freeze({ widget: 'enrollment', studios: Object.freeze(['enrollment-acceptance-studio']), pilot: 'pilot-admissions' }),
  asks: Object.freeze([
    { as: 'admitted-student', say: 'When does my offer expire?', workUnitId: A('enrollment', 'offer') },
    { as: 'admitted-student', say: 'Accept my offer', workUnitId: A('enrollment', 'acceptance') },
    { as: 'admitted-student', say: 'Is my onboarding complete?', workUnitId: A('enrollment', 'matriculation') },
    { as: 'enrollment-manager', say: 'What happens to yield if we add aid?', workUnitId: A('enrollment', 'yield-scenario') },
    { as: 'enrollment-manager', say: 'Add aid for admitted students without a deposit', workUnitId: A('enrollment', 'offer-strategy') },
  ]),
  inbox: Object.freeze([
    { id: 'enrollment.offer-strategy', kind: 'decision', title: 'Offer or aid-lift strategy to approve', workUnitId: A('enrollment', 'offer-strategy'), trigger: 'A scenario has been prepared that changes offers, deadlines or aid.', actsAs: Object.freeze(['enrollment-manager', 'financial_aid_reviewer']), slaHours: 48 },
    { id: 'enrollment.offer-expiring', kind: 'exception', title: 'Offer close to its deadline with no deposit', workUnitId: A('enrollment', 'acceptance'), trigger: 'An open offer is within fourteen days of its deadline.', actsAs: Object.freeze(['enrollment-manager']), slaHours: 72 },
    { id: 'enrollment.onboarding-blocked', kind: 'exception', title: 'Matriculation blocked by an open task', workUnitId: A('enrollment', 'onboarding-task'), trigger: 'An accepted student has an unfinished onboarding task a week before term.', actsAs: Object.freeze(['enrollment-manager']), slaHours: 72 },
  ]),
  proposals: Object.freeze([
    {
      workUnitId: A('enrollment', 'offer-strategy'),
      plan: 'Change who is offered aid, how much, or the offer deadline for a named group of admitted students.',
      evidence: Object.freeze([
        { kind: 'record', source: 'Offers, deposits and aid offered' },
        { kind: 'twin', source: 'Program capacity and seats still open' },
        { kind: 'policy', source: 'Aid budget and offer policy' },
      ]),
      policyIds: Object.freeze(['front-door.enrollment-offer-strategy-manager', 'front-door.enrollment-offer-strategy-aid']),
      simulation: Object.freeze({ basis: 'modeled', measures: Object.freeze(['Accepted offers and seats open under scenario A versus B', 'Added aid spend', 'The assumptions behind the lift']) }),
    },
    {
      workUnitId: A('enrollment', 'acceptance'),
      plan: 'Record the student’s own acceptance and prepare their deposit.',
      evidence: Object.freeze([{ kind: 'record', source: 'The student’s offer and its deadline' }]),
      policyIds: Object.freeze([]),
      selfService: true,
      simulation: null,
    },
    {
      workUnitId: A('enrollment', 'onboarding-task'),
      plan: 'Complete one onboarding task on the student’s own record.',
      evidence: Object.freeze([{ kind: 'record', source: 'The student’s onboarding checklist' }]),
      policyIds: Object.freeze([]),
      selfService: true,
      simulation: null,
    },
  ]),
  workspace: Object.freeze({ views: Object.freeze(['Funnel', 'Offers and deadlines', 'Yield scenarios', 'Matriculation']) }),
  privacy: Object.freeze({
    tier: 'aggregate',
    rules: Object.freeze([
      'The funnel and scenarios are aggregates with no names.',
      'A student sees only their own offer.',
      'Scenario assumptions are always shown, and a scenario is labelled modeled.',
    ]),
  }),
  events: Object.freeze({
    emits: Object.freeze(['offer.accepted', 'offer.declined', 'offer.deadline_changed', 'student.matriculated']),
    consumes: Object.freeze(['application.decision_confirmed', 'aid.package_released']),
  }),
  service: Object.freeze({ packageName: '@highered/enrollment', methods: Object.freeze(['offers', 'funnel', 'scenarios']) }),
  agent: Object.freeze({ id: 'enrollment-agent', runtime: 'defined' }),
  acceptance: Object.freeze([
    { persona: 'admitted-student', task: 'Accept an offer and see what is left before the first day', via: 'intent', narrative: 'B' },
    { persona: 'enrollment-manager', task: 'Compare two yield scenarios and send one for approval', via: 'inbox', narrative: 'B' },
    { persona: 'financial_aid_reviewer', task: 'Approve the aid part of a strategy', via: 'inbox', narrative: 'B' },
  ]),
  gaps: Object.freeze([
    'Multi-term scenarios are not designed.',
    'Scenario assumptions are estimates; observed yield by cohort is not yet fed back.',
  ]),
})

const programs = Object.freeze({
  moduleId: 'programs',
  family: 'academic',
  depth: 'designed',
  wave: 2,
  persona: Object.freeze({ primary: 'curriculum-lead', also: Object.freeze(['curriculum-committee', 'dean', 'registrar', 'student']) }),
  headline: 'What does this curriculum change affect before the committee votes?',
  assets: Object.freeze({ widget: null, studios: Object.freeze([]), pilot: 'pilot-programs' }),
  asks: Object.freeze([
    { as: 'student', say: 'What does the data science major require?', workUnitId: A('programs', 'program-details') },
    { as: 'student', say: 'What is the recommended course sequence?', workUnitId: A('programs', 'curriculum-map') },
    { as: 'curriculum-lead', say: 'Which course is the capstone?', workUnitId: A('programs', 'curriculum-map') },
    { as: 'curriculum-lead', say: 'Add a required lab', workUnitId: A('programs', 'requirement-change') },
    { as: 'dean', say: 'Start accreditation review', workUnitId: A('programs', 'program-review') },
    { as: 'curriculum-lead', say: 'Request curriculum committee review', workUnitId: A('programs', 'program-review') },
  ]),
  inbox: Object.freeze([
    { id: 'programs.requirement-change', kind: 'decision', title: 'Requirement change to approve', workUnitId: A('programs', 'requirement-change'), trigger: 'A change would newly require a course for fewer students than the dean’s escalation point.', actsAs: Object.freeze(['curriculum-committee']), slaHours: 168 },
    { id: 'programs.program-review', kind: 'decision', title: 'Program review to open', workUnitId: A('programs', 'program-review'), trigger: 'A curriculum lead has asked for an accreditation or committee review of a program.', actsAs: Object.freeze(['dean']), slaHours: 336 },
    { id: 'programs.large-change', kind: 'exception', title: 'Change large enough for the dean', workUnitId: A('programs', 'requirement-change'), trigger: 'A change would newly require a course for at least the dean’s escalation point of students.', actsAs: Object.freeze(['dean']), slaHours: 168 },
    { id: 'programs.revision-stale', kind: 'exception', title: 'Revision waiting too long in review', workUnitId: A('programs', 'requirement-change'), trigger: 'A revision has been in review for more than thirty days.', actsAs: Object.freeze(['curriculum-lead']), slaHours: 168 },
  ]),
  proposals: Object.freeze([
    {
      workUnitId: A('programs', 'requirement-change'),
      plan: 'Add, drop or re-credit one requirement in a program, with the students it would affect.',
      evidence: Object.freeze([
        { kind: 'record', source: 'The program’s current requirements' },
        { kind: 'twin', source: 'Students in the program and the courses they have passed' },
        { kind: 'policy', source: 'The published catalog release the change is measured against' },
      ]),
      policyIds: Object.freeze(['programs.requirement-change-committee']),
      simulation: Object.freeze({ basis: 'modeled', measures: Object.freeze(['Students in the program', 'Students who already passed the course', 'Students who would newly need it', 'The assumptions behind the count']) }),
    },
    {
      workUnitId: A('programs', 'program-review'),
      plan: 'Open an accreditation or committee review of a program and name who takes part.',
      evidence: Object.freeze([
        { kind: 'record', source: 'The program’s revisions and their status' },
        { kind: 'policy', source: 'The review schedule and accreditation requirements' },
      ]),
      policyIds: Object.freeze(['programs.program-review-dean']),
      simulation: null,
    },
  ]),
  workspace: Object.freeze({ views: Object.freeze(['Revisions', 'Impact', 'Review rules', 'Reviews']) }),
  privacy: Object.freeze({
    tier: 'aggregate',
    rules: Object.freeze([
      'Impact is a count of students, never a list of them.',
      'A count under five is shown as “fewer than five”, so a few people cannot be picked out.',
      'Every impact figure names the catalog release it was measured against and is labelled modeled.',
      'A student sees their own degree progress through academics, not another program’s impact.',
    ]),
  }),
  events: Object.freeze({
    emits: Object.freeze(['revision.proposed', 'revision.approved', 'revision.rejected', 'program_review.opened']),
    consumes: Object.freeze(['catalog.release_published', 'enrollment.cohort_changed']),
  }),
  service: Object.freeze({ packageName: '@highered/programs', methods: Object.freeze(['revisions', 'revision', 'plan', 'impact', 'impactReport', 'reviewQueue']) }),
  agent: Object.freeze({ id: 'advising-agent', runtime: 'defined' }),
  acceptance: Object.freeze([
    { persona: 'curriculum-lead', task: 'Open a revision, see how many students it newly affects, and send it for review', via: 'studio' },
    { persona: 'curriculum-committee', task: 'Approve a small change with its impact and release in front of them', via: 'inbox' },
    { persona: 'dean', task: 'Set the point above which a change comes to the dean, and decide a larger one', via: 'inbox' },
    { persona: 'student', task: 'Ask what a major requires and in what order', via: 'intent' },
  ]),
  gaps: Object.freeze([
    'The dean’s escalation point is applied in the pilot and the agent; the platform policy engine always names the committee.',
    'Impact ignores transfer credit, waivers and students who may change major.',
    'Only requirement additions are modeled; dropped courses and re-credited requirements are not.',
    'Program reviews are designed on the card but not yet in the pilot.',
  ]),
})

const OUTLINES = [
  outline('registration', { persona: 'registrar', also: ['student', 'advisor'], headline: 'Which sections can I take, and who is blocked from registering?', widget: 'registration', studios: ['registration-studio'], pilot: 'pilot-registrar', tier: 'person-level', gaps: ['The constraint solver is not wired to the schedule-optimizer contract.', 'Atomic seat hold and waitlist for continuing-ed offerings follow the continuing-ed plan and are not built.'] }),
  outline('academics', { persona: 'advisor', also: ['student'], headline: 'What do I still need to graduate, and can I still graduate on time?', widget: 'academics', pilot: 'pilot-student', tier: 'person-level', gaps: ['The degree-progress projection for the simulation is open.', 'Transcript export is not designed.'] }),
  outline('catalog', { persona: 'catalog-manager', also: ['registrar'], headline: 'Which catalog release is published, and which conflicts need review?', widget: 'catalog-browser', pilot: 'pilot-student', tier: 'public', gaps: ['The prerequisite explorer is missing.', 'Continuing-ed offerings and certificate definitions follow the continuing-ed plan.'] }),
  outline('schedule-optimizer', { persona: 'scheduler', also: ['registrar'], headline: 'Which schedule scenario serves demand best without breaking a hard constraint?', widget: 'schedule', studios: ['class-schedule-studio'], tier: 'aggregate', gaps: ['No role shell for the Scheduler.', 'Engine phases one to four (global optimizer, demand forecast, scenario evaluation, shadow mode) have not started.'] }),
  outline('records', { persona: 'registrar', also: ['student'], headline: 'Who may see my record, and what has been released?', widget: 'records', pilot: 'pilot-registrar', tier: 'person-level', gaps: ['Certificate records are not on the proposal state machine.', 'The verification API is not designed.'] }),
  outline('finances', { persona: 'student-accounts', also: ['student'], headline: 'What do I owe, and what happens to it if my plan changes?', widget: 'finances', studios: ['finance-studio'], tier: 'person-level', gaps: ['No reconciliation view.', 'The finance projection for the twin is open.'] }),
  outline('student-aid', { persona: 'financial_aid_reviewer', also: ['student'], headline: 'What aid do I have, and what is still pending?', pilot: 'pilot-aid', tier: 'person-level', gaps: ['Multi-year planning is not designed.'] }),
  outline('aid-eligibility', { persona: 'financial_aid_reviewer', headline: 'Why am I eligible, and what would change that?', pilot: 'pilot-aid', tier: 'person-level', gaps: ['The SAP policy has not moved to the shared policy schema.', 'No surface for rule simulation.'] }),
  outline('support', { persona: 'support-staff', also: ['student'], headline: 'Who owns my request, and what happens next?', widget: 'support', tier: 'person-level', gaps: ['Ticket routing across owning modules is not designed.', 'Consent to share a case is not modeled.'] }),
  outline('student-health', { persona: 'health-staff', also: ['student'], headline: 'When is my appointment, and am I cleared?', widget: 'student-health', tier: 'status-only', gaps: ['Appointment booking is not designed.', 'Proposals stay visible only to the person and health staff.'] }),
  outline('student-id', { persona: 'id-office', also: ['student'], headline: 'Is my ID active, and what does it open?', widget: 'student-id', tier: 'person-level', gaps: ['Card production is not designed.', 'The credential sync exception queue has no surface.'] }),
  outline('people', { persona: 'department-admin', also: ['institution-admin'], headline: 'Who holds which role, and which access needs review?', tier: 'person-level', wave: 2, gaps: ['Separation-of-duties rules are prose in portal data, not policy data.', 'No access-review surface.'] }),
  outline('dorms', { persona: 'housing-staff', also: ['student'], headline: 'Where do I live, and what is happening in my building?', widget: 'dorms', studios: ['housing-match-studio', 'housing-arrival-studio'], tier: 'person-level', gaps: ['Roommate matching is not designed.'] }),
  outline('food-plans', { persona: 'dining-staff', also: ['student'], headline: 'What is my balance, and am I on pace?', widget: 'food-plans', studios: ['dining-plan-studio', 'dining-operations-studio'], tier: 'person-level', gaps: ['Dietary accommodation review is a proposal path with no studio view.'] }),
  outline('parking', { persona: 'parking-office', also: ['student'], headline: 'Where can I park now?', widget: 'parking', tier: 'person-level', gaps: ['Permit validation is not designed.'] }),
  outline('safety', { persona: 'safety-officer', headline: 'Which incidents are open, and which follow-ups are overdue?', tier: 'restricted', wave: 2, gaps: ['No role shell.', 'Disclosure beyond the responder needs a named approver.'] }),
  outline('campus-life', { persona: 'student-affairs', also: ['student'], headline: 'What is happening, and what needs a moderator?', widget: 'messages', tier: 'public', gaps: ['The console is read-only; moderation is not in the inbox.'] }),
  outline('operations', { persona: 'operations-manager', headline: 'What is broken or at risk across campus operations?', pilot: 'pilot-operations', tier: 'aggregate', gaps: ['No KPI and exception dashboard.'] }),
  outline('compliance', { persona: 'compliance-officer', headline: 'Which obligations are due, and who has not completed them?', tier: 'aggregate', wave: 2, gaps: ['No role shell.', 'FERPA and HIPAA rules are not yet policy data.'] }),
  outline('reports', { persona: 'institutional-research', also: ['executive'], headline: 'What changed since last week, and is the data fresh?', pilot: 'pilot-executive', tier: 'aggregate', wave: 2, gaps: ['No interactive report builder.', 'Metrics do not yet carry a modeled-versus-observed label.'] }),
]

export const MODULE_DESIGNS = Object.freeze([admissions, recruiting, enrollment, programs, ...OUTLINES])

export const getModuleDesign = (moduleId = '') => MODULE_DESIGNS.find((card) => card.moduleId === String(moduleId)) || null

const unique = (items) => [...new Set(items)]
const unitById = new Map(GW_MCP_WORK_UNIT_REGISTRY.map((unit) => [unit.id, unit]))
const eventName = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/
const RESERVED_EVENT_PREFIXES = ['proposal.', 'policy.', 'consent.', 'access.', 'platform.']

/** The roles whose approval policy requires for a work unit. */
export const approverRolesFor = (workUnitId, policies = DESIGN_POLICIES) => unique(policies
  .filter((item) => item.effect === 'require_approval' && item.appliesTo?.workUnitIds?.includes(workUnitId))
  .map((item) => item.approverRole))

/**
 * Keep every card consistent with the registries it points at. Existence checks
 * on files and widgets are passed in by the caller so this module stays pure.
 */
export const validateModuleDesigns = ({
  designs = MODULE_DESIGNS,
  modules = GW_MCP_DOMAIN_MODULES,
  policies = DESIGN_POLICIES,
  knownWidgets = null,
  knownStudios = null,
  knownPilots = null,
} = {}) => {
  const errors = []
  const policyIds = new Set(policies.map((item) => item.id))
  const seen = new Set()
  for (const module of modules) if (!designs.some((card) => card.moduleId === module.id)) errors.push(`module ${module.id} has no design card`)
  for (const family of DESIGN_FAMILIES) for (const id of family.modules) if (!modules.some((module) => module.id === id)) errors.push(`family ${family.id} lists unknown module ${id}`)

  for (const card of designs) {
    const label = card.moduleId
    const module = modules.find((item) => item.id === card.moduleId)
    if (!module) { errors.push(`${label}: unknown module`); continue }
    if (seen.has(label)) errors.push(`${label}: duplicate card`)
    seen.add(label)
    if (!DESIGN_DEPTHS.includes(card.depth)) errors.push(`${label}: depth is invalid`)
    if (card.family !== familyOf(card.moduleId)) errors.push(`${label}: family does not match the family list`)
    if (!card.persona?.primary) errors.push(`${label}: needs a primary persona`)
    if (!/\?$/.test(String(card.headline || ''))) errors.push(`${label}: headline must be the question the module answers`)
    if (!PRIVACY_TIERS.includes(card.privacy?.tier)) errors.push(`${label}: privacy tier is invalid`)
    if (!card.gaps?.length) errors.push(`${label}: record what is still missing`)
    if (card.assets?.widget && knownWidgets && !knownWidgets.includes(card.assets.widget)) errors.push(`${label}: unknown widget ${card.assets.widget}`)
    for (const studio of card.assets?.studios || []) if (knownStudios && !knownStudios.includes(studio)) errors.push(`${label}: unknown studio ${studio}`)
    if (card.assets?.pilot && knownPilots && !knownPilots.includes(card.assets.pilot)) errors.push(`${label}: unknown pilot package ${card.assets.pilot}`)
    if (card.depth !== 'designed') continue

    if (card.service?.packageName !== module.packageName) errors.push(`${label}: service package must be ${module.packageName}`)
    const agent = getAgentForModule(card.moduleId)
    if (!agent || agent.id !== card.agent?.id) errors.push(`${label}: agent must be ${agent?.id}`)
    if (!['declared', 'defined'].includes(card.agent?.runtime)) errors.push(`${label}: agent runtime status is invalid`)
    if (!card.workspace?.views?.length) errors.push(`${label}: needs workspace views`)
    if (!card.privacy.rules?.length) errors.push(`${label}: needs privacy rules`)
    if (!card.acceptance?.length) errors.push(`${label}: needs acceptance tasks`)
    if (!card.service?.methods?.length) errors.push(`${label}: needs service methods`)

    for (const ask of card.asks || []) {
      const unit = unitById.get(ask.workUnitId)
      if (!unit || unit.moduleId !== card.moduleId) errors.push(`${label}: ask routes to ${ask.workUnitId}, which this module does not own`)
      else if (!unit.examples.includes(ask.say)) errors.push(`${label}: "${ask.say}" is not an example of ${unit.id}`)
    }
    if (!card.asks?.length) errors.push(`${label}: needs asks`)

    const proposalUnits = new Set()
    for (const proposal of card.proposals || []) {
      const unit = unitById.get(proposal.workUnitId)
      if (!unit || unit.moduleId !== card.moduleId || unit.effect !== 'propose') errors.push(`${label}: proposal ${proposal.workUnitId} is not a propose unit of this module`)
      proposalUnits.add(proposal.workUnitId)
      if (!proposal.plan) errors.push(`${label}: ${proposal.workUnitId} needs a plan`)
      if (!proposal.evidence?.length || proposal.evidence.some((item) => !EVIDENCE_KINDS.includes(item.kind) || !item.source)) errors.push(`${label}: ${proposal.workUnitId} needs evidence of a known kind`)
      for (const id of proposal.policyIds || []) if (!policyIds.has(id)) errors.push(`${label}: ${proposal.workUnitId} cites unknown policy ${id}`)
      const approvers = approverRolesFor(proposal.workUnitId, policies)
      if (!proposal.selfService && !approvers.length) errors.push(`${label}: ${proposal.workUnitId} has no approver and is not self-service`)
      if (proposal.selfService && approvers.length) errors.push(`${label}: ${proposal.workUnitId} is marked self-service but policy requires approval`)
      const cited = unique((proposal.policyIds || []).flatMap((id) => policies.filter((item) => item.id === id).map((item) => item.approverRole)))
      if (approvers.join() !== cited.join() && !proposal.selfService) errors.push(`${label}: ${proposal.workUnitId} cites policies that do not match the approvers policy requires`)
      if (proposal.simulation && (!['modeled', 'observed'].includes(proposal.simulation.basis) || !proposal.simulation.measures?.length)) errors.push(`${label}: ${proposal.workUnitId} simulation needs a basis and measures`)
    }
    for (const item of card.inbox || []) {
      const unit = unitById.get(item.workUnitId)
      if (!unit || unit.moduleId !== card.moduleId) errors.push(`${label}: inbox ${item.id} points at ${item.workUnitId}, which this module does not own`)
      if (!['decision', 'exception'].includes(item.kind)) errors.push(`${label}: inbox ${item.id} kind is invalid`)
      if (!item.actsAs?.length || !item.trigger || !(item.slaHours > 0)) errors.push(`${label}: inbox ${item.id} needs a role, a trigger and an SLA`)
      if (item.kind === 'decision') {
        const approvers = approverRolesFor(item.workUnitId, policies)
        if (!proposalUnits.has(item.workUnitId)) errors.push(`${label}: inbox ${item.id} has no matching proposal`)
        if (approvers.slice().sort().join() !== [...item.actsAs].sort().join()) errors.push(`${label}: inbox ${item.id} is shown to ${item.actsAs.join(', ')} but policy needs ${approvers.join(', ') || 'no one'}`)
      }
    }
    if (!card.inbox?.length) errors.push(`${label}: needs inbox items`)
    for (const type of [...(card.events?.emits || []), ...(card.events?.consumes || [])]) {
      if (!eventName.test(type)) errors.push(`${label}: event ${type} must be dotted lower_snake`)
      if (RESERVED_EVENT_PREFIXES.some((prefix) => type.startsWith(prefix))) errors.push(`${label}: event ${type} uses a prefix the platform owns`)
    }
    if (!card.events?.emits?.length) errors.push(`${label}: needs emitted events`)
  }
  return errors
}
