import { GW_MCP_DOMAIN_MODULES, GW_MCP_WORK_UNIT_REGISTRY } from './gw-mcp-work-units.js'
import { getAgentForModule } from './agent.js'
import { ACADEMIC_POLICIES } from './academic-policies.js'
import { MONEY_POLICIES } from './money-policies.js'
import { SERVICES_POLICIES } from './services-policies.js'
import { CAMPUS_POLICIES } from './campus-policies.js'
import { FRONT_DOOR_POLICIES } from './front-door-policies.js'
import { REPORTS_POLICIES } from './reports-policies.js'

/** Every approval policy a design card may cite. */
export const DESIGN_POLICIES = Object.freeze([...FRONT_DOOR_POLICIES, ...ACADEMIC_POLICIES, ...MONEY_POLICIES, ...SERVICES_POLICIES, ...CAMPUS_POLICIES, ...REPORTS_POLICIES])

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

/**
 * What a gap is. Planned: it names the roadmap step that closes it (checked against plan.json by
 * scripts/validate-module-designs.mjs, which also fails once that step is complete). Out of scope: no step will close
 * it, and it says why and who owns that decision. A gap that is neither is refused.
 */
export const DEFAULT_GAP_OWNER = 'product owner'
/** The placeholder the first classification used; it is refused, because it says nothing was decided. */
export const REFUSED_REASONS = Object.freeze(['No roadmap step covers this yet.'])
const MIN_REASON = 12
const STEP_ID = /^\d+\.\d+\.\d+$/
const planned = (step, text) => Object.freeze({ text, step })
const outOfScope = (text, reason, owner = DEFAULT_GAP_OWNER) => Object.freeze({ text, outOfScope: Object.freeze({ reason, owner }) })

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
    planned('4.7.14', 'Canvas and credential-evaluation hand-offs are not designed.'),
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
    planned('4.7.6', 'The MarketCircle contract exists but audience approval is not connected to it.'),
    planned('4.7.14', 'Yield by territory needs applications joined to prospects; the funnel does not show it yet.'),
    planned('4.7.2', 'The platform policy still asks for approval on every campaign. The per-kind limit applies in the pilot and the agent, not yet in the platform policy engine.'),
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
    planned('4.7.14', 'Multi-term scenarios are not designed.'),
    planned('4.7.14', 'Scenario assumptions are estimates; observed yield by cohort is not yet fed back.'),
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
    planned('4.7.2', 'The dean’s escalation point is applied in the pilot and the agent; the platform policy engine always names the committee.'),
    planned('4.7.7', 'Impact ignores transfer credit, waivers and students who may change major.'),
    planned('4.7.7', 'Only requirement additions are modeled; dropped courses and re-credited requirements are not.'),
    planned('4.7.5', 'Program reviews are designed on the card but not yet in the pilot.'),
  ]),
})

const freezeDeep = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const item of Object.values(value)) freezeDeep(item)
  }
  return value
}

const registration = freezeDeep({
  moduleId: 'registration',
  family: 'academic',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'registrar', also: ['student', 'advisor'] },
  headline: 'Which sections can I take, and who is blocked from registering?',
  assets: { widget: 'registration', studios: ['registration-studio'], pilot: 'pilot-registrar' },
  asks: [
    { as: 'student', say: 'Show my schedule', workUnitId: A('registration', 'schedule') },
    { as: 'student', say: 'What classes fit my work hours?', workUnitId: A('registration', 'schedule') },
    { as: 'student', say: 'Find an open calculus class', workUnitId: A('registration', 'course-search') },
    { as: 'student', say: 'Which labs fit on Tuesday?', workUnitId: A('registration', 'course-search') },
    { as: 'student', say: 'Build schedule options A, B, and C', workUnitId: A('registration', 'schedule-plan') },
    { as: 'student', say: 'Avoid Friday classes', workUnitId: A('registration', 'schedule-plan') },
    { as: 'student', say: 'Add this section', workUnitId: A('registration', 'registration-change') },
    { as: 'student', say: 'Swap my chemistry lab', workUnitId: A('registration', 'registration-change') },
    { as: 'student', say: 'Join the waitlist', workUnitId: A('registration', 'waitlist') },
    { as: 'student', say: 'What is my waitlist status?', workUnitId: A('registration', 'waitlist') },
    { as: 'student', say: 'Request a prerequisite override', workUnitId: A('registration', 'override-request') },
    { as: 'advisor', say: 'Ask an advisor to review this conflict', workUnitId: A('registration', 'override-request') },
  ],
  inbox: [
    { id: 'registration.override-request', kind: 'decision', title: 'Override request to review', workUnitId: A('registration', 'override-request'), trigger: 'A student asked for a seat or prerequisite override and an advisor has not yet answered.', actsAs: ['advisor'], slaHours: 72 },
    { id: 'registration.schedule-plan', kind: 'decision', title: 'Schedule plan to review', workUnitId: A('registration', 'schedule-plan'), trigger: 'A student’s schedule options include a course that needs an advisor’s agreement.', actsAs: ['advisor'], slaHours: 120 },
    { id: 'registration.hold-blocks-registration', kind: 'exception', title: 'Hold blocking registration', workUnitId: A('registration', 'registration-change'), trigger: 'A student tried to add a section while a hold is on their account.', actsAs: ['registrar'], slaHours: 48 },
    { id: 'registration.section-full-waitlist-long', kind: 'exception', title: 'Waitlist longer than the section can absorb', workUnitId: A('registration', 'waitlist'), trigger: 'A section’s waitlist is longer than the seats that could still open.', actsAs: ['registrar'], slaHours: 96 },
  ],
  proposals: [
    {
      workUnitId: A('registration', 'schedule-plan'),
      plan: 'Offer up to three schedule options and say which one needs an advisor’s agreement.',
      evidence: [
        { kind: 'catalog', source: 'Sections offered this term, with days and times' },
        { kind: 'record', source: 'The courses the student has passed and holds on the account' },
        { kind: 'policy', source: 'Prerequisites and credit limits for the term' },
      ],
      policyIds: ['registration.schedule-plan-advisor'],
      simulation: { basis: 'modeled', measures: ['Credits in the plan', 'Time conflicts', 'Sections with no seat left', 'The assumptions behind the plan'] },
    },
    {
      workUnitId: A('registration', 'override-request'),
      plan: 'Ask for an exception to a prerequisite or a full section, with the reason the student gives.',
      evidence: [
        { kind: 'record', source: 'The student’s completed courses and the section’s seat count' },
        { kind: 'policy', source: 'The override rule for the course' },
      ],
      policyIds: ['registration.override-request-advisor'],
      simulation: null,
    },
    {
      workUnitId: A('registration', 'registration-change'),
      plan: 'Add, drop or swap one section in the student’s own schedule, when no hold blocks it.',
      evidence: [
        { kind: 'record', source: 'The student’s current schedule and holds' },
        { kind: 'catalog', source: 'The section and its seats' },
      ],
      policyIds: [],
      selfService: true,
      simulation: null,
    },
    {
      workUnitId: A('registration', 'waitlist'),
      plan: 'Join or leave a section’s waitlist on the student’s own behalf.',
      evidence: [{ kind: 'record', source: 'The section’s seat count and the student’s place in line' }],
      policyIds: [],
      selfService: true,
      simulation: null,
    },
  ],
  workspace: { views: ['My schedule', 'Find a section', 'Holds', 'Waitlist', 'Override requests'] },
  privacy: {
    tier: 'person-level',
    rules: [
      'A student sees only their own schedule, holds and waitlist place.',
      'Seat pressure across a term is counts only, with no names.',
      'The registrar reads another student’s registration only with a stated reason, and the read is recorded.',
      'An advisor sees an override request only for a student they advise.',
    ],
  },
  events: {
    emits: ['registration.section_added', 'registration.section_dropped', 'registration.waitlist_joined', 'registration.override_decided'],
    consumes: ['catalog.release_published', 'schedule_optimizer.scenario_handed_off', 'enrollment.matriculated'],
  },
  service: { packageName: '@highered/student-registration', methods: ['sections', 'schedule', 'holds', 'canRegister', 'waitlist', 'seatPressure', 'overrideQueue'] },
  agent: { id: 'registrar-agent', runtime: 'defined' },
  acceptance: [
    { persona: 'student', task: 'Ask for an open calculus class and see the sections that fit', via: 'intent' },
    { persona: 'student', task: 'Ask for a prerequisite override and see who will decide it', via: 'studio' },
    { persona: 'advisor', task: 'Approve or decline an override with the student’s record in front of them', via: 'inbox' },
    { persona: 'registrar', task: 'See which holds block registration and how long the waitlists are', via: 'studio' },
  ],
  gaps: [
    planned('4.4.7', 'The constraint solver is not wired to the schedule-optimizer contract.'),
    planned('4.7.7', 'Prerequisites are not modeled in the data, so an override is judged on the reason given.'),
    planned('4.2.3', 'Atomic seat hold and waitlist for continuing-ed offerings follow the continuing-ed plan and are not built.'),
    planned('4.7.3', 'Add, drop and waitlist are read-only handlers and self-service on the card; the platform has no handler that changes a schedule.'),
    planned('4.7.1', 'The agent has no new read tools for seat pressure or holds.'),
  ],
})

const academics = freezeDeep({
  moduleId: 'academics',
  family: 'academic',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'advisor', also: ['student'] },
  headline: 'What do I still need to graduate, and can I still graduate on time?',
  assets: { widget: 'academics', studios: [], pilot: 'pilot-advisor' },
  asks: [
    { as: 'student', say: 'What requirements do I have left?', workUnitId: A('academics', 'degree-progress') },
    { as: 'student', say: 'Can I graduate this year?', workUnitId: A('academics', 'degree-progress') },
    { as: 'student', say: 'Does this class count toward my major?', workUnitId: A('academics', 'course-fit') },
    { as: 'student', say: 'What prerequisite am I missing?', workUnitId: A('academics', 'course-fit') },
    { as: 'student', say: 'Plan my next two terms', workUnitId: A('academics', 'academic-plan') },
    { as: 'student', say: 'Add a minor to my plan', workUnitId: A('academics', 'academic-plan') },
    { as: 'student', say: 'Meet with my advisor', workUnitId: A('academics', 'advisor-appointment') },
    { as: 'student', say: 'Move my advising appointment', workUnitId: A('academics', 'advisor-appointment') },
    { as: 'student', say: 'Find tutoring for calculus', workUnitId: A('academics', 'learning-support') },
    { as: 'student', say: 'Request study support', workUnitId: A('academics', 'learning-support') },
  ],
  inbox: [
    { id: 'academics.academic-plan', kind: 'decision', title: 'Academic plan to review', workUnitId: A('academics', 'academic-plan'), trigger: 'A student sent a plan for the next terms, or a change of minor, for the advisor to agree.', actsAs: ['advisor'], slaHours: 120 },
    { id: 'academics.off-track', kind: 'exception', title: 'Student off track for graduation', workUnitId: A('academics', 'degree-progress'), trigger: 'A student’s projected credits no longer reach the degree by the planned term.', actsAs: ['advisor'], slaHours: 168 },
    { id: 'academics.appointment-unanswered', kind: 'exception', title: 'Advising appointment not confirmed', workUnitId: A('academics', 'advisor-appointment'), trigger: 'A student asked for an appointment and no time has been confirmed.', actsAs: ['advisor'], slaHours: 72 },
  ],
  proposals: [
    {
      workUnitId: A('academics', 'academic-plan'),
      plan: 'Lay out the next terms, or add a minor, and show what each change does to the graduation term.',
      evidence: [
        { kind: 'record', source: 'Credits earned and the program’s requirements' },
        { kind: 'catalog', source: 'The courses and the terms they are offered' },
        { kind: 'policy', source: 'The credit rules for a full-time load and for graduation' },
      ],
      policyIds: ['academics.academic-plan-advisor'],
      simulation: { basis: 'modeled', measures: ['Credits earned and still needed', 'The projected graduation term', 'Whether the plan stays on track', 'The assumptions behind the projection'] },
    },
    {
      workUnitId: A('academics', 'advisor-appointment'),
      plan: 'Ask for, move or cancel the student’s own advising appointment.',
      evidence: [{ kind: 'record', source: 'The advisor and the times they have open' }],
      policyIds: [],
      selfService: true,
      simulation: null,
    },
    {
      workUnitId: A('academics', 'learning-support'),
      plan: 'Ask for tutoring or study support for one course, on the student’s own behalf.',
      evidence: [{ kind: 'catalog', source: 'The support services and the courses they cover' }],
      policyIds: [],
      selfService: true,
      simulation: null,
    },
  ],
  workspace: { views: ['Degree progress', 'Does it count', 'Plan', 'Advising', 'Off-track students'] },
  privacy: {
    tier: 'person-level',
    rules: [
      'A student sees their own progress and plan.',
      'An advisor sees the progress of students assigned to them, and the read is recorded.',
      'The count of off-track students is a number, not a list, outside the advisor’s own caseload.',
      'Every projection is labelled modeled and names the rule it used.',
    ],
  },
  events: {
    emits: ['academics.plan_proposed', 'academics.plan_decided', 'academics.appointment_requested', 'academics.student_off_track'],
    consumes: ['registration.section_added', 'catalog.release_published', 'records.grade_posted'],
  },
  service: { packageName: '@highered/student-academics', methods: ['student', 'advisor', 'degreeProgress', 'courseFit', 'offTrackCount', 'transcriptLink'] },
  agent: { id: 'advising-agent', runtime: 'defined' },
  acceptance: [
    { persona: 'student', task: 'Ask what is left to graduate and see the credits and the projected term', via: 'intent' },
    { persona: 'student', task: 'Ask whether a class counts toward the major', via: 'intent' },
    { persona: 'advisor', task: 'Review a student’s plan with the projection in front of them and agree or decline', via: 'inbox' },
    { persona: 'advisor', task: 'See which students on the caseload are off track', via: 'studio' },
  ],
  gaps: [
    planned('4.7.7', 'Prerequisites are not modeled; a course-fit answer says so rather than guessing.'),
    planned('4.7.7', 'The projection uses one flat rule (120 credits, 15 a term); majors with different loads are not modeled.'),
    planned('4.7.7', 'Transfer credit, waivers and a change of major are not in the projection.'),
    planned('4.7.5', 'Appointments and learning support are self-service on the card and have no pilot screen.'),
    planned('4.7.1', 'The agent has no new read tools for degree progress.'),
  ],
})

const catalog = freezeDeep({
  moduleId: 'catalog',
  family: 'academic',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'catalog-manager', also: ['registrar'] },
  headline: 'Which catalog release is published, and which conflicts need review?',
  assets: { widget: 'catalog-browser', studios: [], pilot: 'pilot-catalog' },
  asks: [
    { as: 'student', say: 'Find calculus courses', workUnitId: A('catalog', 'course-search') },
    { as: 'student', say: 'Show courses for computer science', workUnitId: A('catalog', 'course-search') },
    { as: 'student', say: 'What does MATH 0220 cover?', workUnitId: A('catalog', 'course-detail') },
    { as: 'student', say: 'Which programs use this course?', workUnitId: A('catalog', 'course-detail') },
    { as: 'student', say: 'What courses count toward this major?', workUnitId: A('catalog', 'program-catalog') },
    { as: 'student', say: 'Compare these minors', workUnitId: A('catalog', 'program-catalog') },
    { as: 'catalog-manager', say: 'Review this catalog source', workUnitId: A('catalog', 'source-review') },
    { as: 'catalog-manager', say: 'Resolve a duplicate course definition', workUnitId: A('catalog', 'source-review') },
    { as: 'catalog-manager', say: 'Create a new catalog release', workUnitId: A('catalog', 'release-publication') },
    { as: 'catalog-manager', say: 'Publish the reviewed draft', workUnitId: A('catalog', 'release-publication') },
  ],
  inbox: [
    { id: 'catalog.release-publication', kind: 'decision', title: 'Catalog release to publish', workUnitId: A('catalog', 'release-publication'), trigger: 'A draft release passed the publication gate and the catalog manager asked for it to be published.', actsAs: ['registrar'], slaHours: 120 },
    { id: 'catalog.source-review', kind: 'decision', title: 'Catalog source to review', workUnitId: A('catalog', 'source-review'), trigger: 'Two sources define the same course differently and the catalog manager asked for a ruling.', actsAs: ['registrar'], slaHours: 168 },
    { id: 'catalog.gate-blocked', kind: 'exception', title: 'Draft blocked by the publication gate', workUnitId: A('catalog', 'release-publication'), trigger: 'A draft has more open conflicts, or drops more courses, than the registrar allows.', actsAs: ['catalog-manager'], slaHours: 120 },
  ],
  proposals: [
    {
      workUnitId: A('catalog', 'release-publication'),
      plan: 'Publish the reviewed draft as the catalog release students and advisors see.',
      evidence: [
        { kind: 'catalog', source: 'The draft release, its open conflicts and its course count' },
        { kind: 'policy', source: 'The registrar’s publication gate' },
      ],
      policyIds: ['catalog.release-publication-registrar'],
      simulation: null,
    },
    {
      workUnitId: A('catalog', 'source-review'),
      plan: 'Rule on a source conflict, such as a duplicate course or two credit values, and record why.',
      evidence: [
        { kind: 'catalog', source: 'Each source’s value for the course' },
        { kind: 'record', source: 'The course’s history in earlier releases' },
      ],
      policyIds: ['catalog.source-review-registrar'],
      simulation: null,
    },
  ],
  workspace: { views: ['Releases', 'Source conflicts', 'Publication gate', 'Course search', 'Programs'] },
  privacy: {
    tier: 'public',
    rules: [
      'Course and program descriptions are public and need no sign-in.',
      'Nothing about an individual student appears in the catalog.',
      'Only the registrar changes the publication gate, and each change is recorded.',
      'Which programs use a course is shown as a list of programs, never of students.',
    ],
  },
  events: {
    emits: ['catalog.release_proposed', 'catalog.release_published', 'catalog.conflict_resolved'],
    consumes: ['programs.revision_approved'],
  },
  service: { packageName: '@highered/catalog', methods: ['releases', 'release', 'conflicts', 'search', 'course', 'programs', 'program', 'publicationGate'] },
  agent: { id: 'scheduling-agent', runtime: 'defined' },
  acceptance: [
    { persona: 'student', task: 'Ask what a course covers and which programs use it', via: 'intent' },
    { persona: 'catalog-manager', task: 'See why a draft cannot go to the registrar and what to resolve', via: 'studio' },
    { persona: 'registrar', task: 'Loosen the number of open conflicts a release may carry, within the ceiling', via: 'studio' },
    { persona: 'registrar', task: 'Publish a release with its conflicts and the gate in front of them', via: 'inbox' },
  ],
  gaps: [
    planned('4.7.2', 'The publication gate is applied in the pilot; the platform policy engine names one approver and cannot express the thresholds.'),
    planned('4.7.5', 'Source review is on the card but not in the pilot.'),
    planned('4.7.7', 'The prerequisite explorer is missing.'),
    planned('4.2.3', 'Continuing-ed offerings and certificate definitions follow the continuing-ed plan.'),
    planned('4.7.1', 'The agent has no new read tools for the catalog.'),
  ],
})

const scheduleOptimizer = freezeDeep({
  moduleId: 'schedule-optimizer',
  family: 'academic',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'scheduler', also: ['registrar'] },
  headline: 'Which schedule scenario serves demand best without breaking a hard constraint?',
  assets: { widget: 'schedule', studios: ['class-schedule-studio'], pilot: 'pilot-scheduler' },
  asks: [
    { as: 'scheduler', say: 'Show the balanced schedule scenario', workUnitId: A('schedule-optimizer', 'scenario') },
    { as: 'scheduler', say: 'Which offerings could not be assigned?', workUnitId: A('schedule-optimizer', 'scenario') },
    { as: 'scheduler', say: 'Optimize the nursing major', workUnitId: A('schedule-optimizer', 'planning-input') },
    { as: 'registrar', say: 'Add room and instructor constraints', workUnitId: A('schedule-optimizer', 'planning-input') },
    { as: 'scheduler', say: 'What happens with high demand?', workUnitId: A('schedule-optimizer', 'simulation') },
    { as: 'scheduler', say: 'Simulate a room outage', workUnitId: A('schedule-optimizer', 'simulation') },
    { as: 'scheduler', say: 'Approve this schedule scenario', workUnitId: A('schedule-optimizer', 'scenario-approval') },
    { as: 'scheduler', say: 'Send it to Registrar review', workUnitId: A('schedule-optimizer', 'scenario-approval') },
    { as: 'registrar', say: 'Prepare the Scheduler handoff', workUnitId: A('schedule-optimizer', 'scheduler-handoff') },
    { as: 'scheduler', say: 'Why cannot this plan be published automatically?', workUnitId: A('schedule-optimizer', 'scheduler-handoff') },
  ],
  inbox: [
    { id: 'schedule-optimizer.scenario-approval', kind: 'decision', title: 'Schedule scenario to approve', workUnitId: A('schedule-optimizer', 'scenario-approval'), trigger: 'A scenario met the registrar’s gate and the scheduler asked for approval.', actsAs: ['registrar'], slaHours: 168 },
    { id: 'schedule-optimizer.planning-input', kind: 'decision', title: 'Planning input to approve', workUnitId: A('schedule-optimizer', 'planning-input'), trigger: 'New room, instructor or major constraints were proposed for the optimizer.', actsAs: ['registrar'], slaHours: 168 },
    { id: 'schedule-optimizer.scheduler-handoff', kind: 'decision', title: 'Handoff to take in for review', workUnitId: A('schedule-optimizer', 'scheduler-handoff'), trigger: 'The registrar approved a scenario and prepared the review-only handoff.', actsAs: ['scheduler'], slaHours: 168 },
    { id: 'schedule-optimizer.hard-violation', kind: 'exception', title: 'Scenario breaks a hard constraint', workUnitId: A('schedule-optimizer', 'scenario'), trigger: 'A scenario double-books a room or an instructor, or seats a section in a room that is too small.', actsAs: ['scheduler'], slaHours: 48 },
  ],
  proposals: [
    {
      workUnitId: A('schedule-optimizer', 'scenario-approval'),
      plan: 'Approve a scenario under stated assumptions so it can go to the scheduling office for review.',
      evidence: [
        { kind: 'twin', source: 'Sections, rooms and enrollments for the term' },
        { kind: 'policy', source: 'The registrar’s scenario gate' },
      ],
      policyIds: ['schedule-optimizer.scenario-approval-registrar'],
      simulation: { basis: 'modeled', measures: ['Sections unassigned', 'Hard violations', 'Seats short under the assumed demand', 'The assumptions behind the scenario'] },
    },
    {
      workUnitId: A('schedule-optimizer', 'planning-input'),
      plan: 'Add a room, instructor or major constraint to the optimizer’s inputs.',
      evidence: [
        { kind: 'twin', source: 'Rooms, capacities and instructor availability' },
        { kind: 'policy', source: 'The registrar’s rule for which constraints are hard' },
      ],
      policyIds: ['schedule-optimizer.planning-input-registrar'],
      simulation: null,
    },
    {
      workUnitId: A('schedule-optimizer', 'scheduler-handoff'),
      plan: 'Pass an approved scenario to the scheduling office as a review-only handoff.',
      evidence: [
        { kind: 'record', source: 'The approved scenario and who approved it' },
        { kind: 'policy', source: 'The rule that nothing is published, reserved or enrolled by this module' },
      ],
      policyIds: ['schedule-optimizer.scheduler-handoff-scheduler'],
      simulation: null,
    },
  ],
  workspace: { views: ['Scenario', 'What-if', 'Unassigned sections', 'Scenario gate', 'Handoff'] },
  privacy: {
    tier: 'aggregate',
    rules: [
      'Scenarios show counts and section ids, never students.',
      'A what-if result is labelled modeled and names its assumptions.',
      'Only the registrar moves the scenario gate, so the scheduler cannot loosen the check on their own scenario.',
      'A handoff never publishes a section, reserves a room or enrolls a student.',
    ],
  },
  events: {
    emits: ['schedule_optimizer.scenario_proposed', 'schedule_optimizer.scenario_approved', 'schedule_optimizer.scenario_handed_off'],
    consumes: ['catalog.release_published', 'registration.waitlist_joined'],
  },
  service: { packageName: '@highered/schedule-optimizer', methods: ['terms', 'scenario', 'simulate', 'rooms', 'approvalGate', 'handoff'] },
  agent: { id: 'scheduling-agent', runtime: 'defined' },
  acceptance: [
    { persona: 'scheduler', task: 'Simulate a room outage and see which sections lose their room', via: 'studio' },
    { persona: 'scheduler', task: 'See why a scenario cannot go to the registrar yet', via: 'studio' },
    { persona: 'registrar', task: 'Set how many sections a scenario may leave unassigned, and approve one', via: 'inbox' },
    { persona: 'scheduler', task: 'Take in the handoff and see that nothing is published by it', via: 'inbox' },
  ],
  gaps: [
    planned('4.4.7', 'The constraint solver is not wired to the schedule-optimizer contract; the scenario is the existing assignment, not a fresh optimization.'),
    planned('4.7.18', 'Hard violations are room and instructor double-booking and over-capacity only.'),
    planned('4.7.2', 'The gate and the handoff approver are applied in the pilot; the platform policy engine names one approver and cannot express the thresholds.'),
    planned('4.4.7', 'Engine phases one to four (global optimizer, demand forecast, scenario evaluation, shadow mode) have not started.'),
    planned('4.7.1', 'The agent has no new read tools for scenarios.'),
  ],
})

const records = freezeDeep({
  moduleId: 'records',
  family: 'academic',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'registrar', also: ['student'] },
  headline: 'Who may see my record, and what has been released?',
  assets: { widget: 'records', studios: [], pilot: 'pilot-registrar' },
  asks: [
    { as: 'student', say: 'Show my unofficial transcript', workUnitId: A('records', 'transcript') },
    { as: 'student', say: 'What grades are on my record?', workUnitId: A('records', 'transcript') },
    { as: 'student', say: 'Show my attendance in biology', workUnitId: A('records', 'attendance') },
    { as: 'student', say: 'Was I marked absent yesterday?', workUnitId: A('records', 'attendance') },
    { as: 'student', say: 'Send my transcript to this school', workUnitId: A('records', 'record-request') },
    { as: 'student', say: 'Request enrollment verification', workUnitId: A('records', 'record-request') },
    { as: 'student', say: 'Report an incorrect grade', workUnitId: A('records', 'record-correction') },
    { as: 'student', say: 'Correct my legal name', workUnitId: A('records', 'record-correction') },
    { as: 'student', say: 'Authorize my parent to view this record', workUnitId: A('records', 'disclosure') },
    { as: 'student', say: 'Revoke a records release', workUnitId: A('records', 'disclosure') },
  ],
  inbox: [
    { id: 'records.record-correction', kind: 'decision', title: 'Record correction to decide', workUnitId: A('records', 'record-correction'), trigger: 'A student reported a wrong grade or name and the registrar has not yet ruled.', actsAs: ['registrar'], slaHours: 120 },
    { id: 'records.request-stale', kind: 'exception', title: 'Transcript request waiting too long', workUnitId: A('records', 'record-request'), trigger: 'A transcript or verification request has not been sent within five days.', actsAs: ['registrar'], slaHours: 48 },
    { id: 'records.release-expiring', kind: 'exception', title: 'Record release about to expire', workUnitId: A('records', 'disclosure'), trigger: 'A release to a parent or another school expires within thirty days.', actsAs: ['registrar'], slaHours: 168 },
  ],
  proposals: [
    {
      workUnitId: A('records', 'record-correction'),
      plan: 'Change a grade or a legal name on the record, with the evidence the student gives and the instructor’s statement.',
      evidence: [
        { kind: 'record', source: 'The entry as it stands and its history' },
        { kind: 'policy', source: 'The rule for who may change a grade or a name' },
      ],
      policyIds: ['records.record-correction-registrar'],
      simulation: null,
    },
    {
      workUnitId: A('records', 'certificate-conferral'),
      plan: 'Confer a certificate the degree audit found eligible, post its transcript entry, or revoke one that was issued in error.',
      evidence: [
        { kind: 'record', source: 'The completion candidate and the program version it was judged against' },
        { kind: 'policy', source: 'The rule that only the registrar confers or revokes a credential' },
      ],
      policyIds: ['records.certificate-conferral-registrar'],
      simulation: null,
    },
    {
      workUnitId: A('records', 'record-request'),
      plan: 'Send the student’s transcript or an enrollment verification to the recipient the student names.',
      evidence: [{ kind: 'record', source: 'The transcript and the recipient the student chose' }],
      policyIds: [],
      selfService: true,
      simulation: null,
    },
    {
      workUnitId: A('records', 'disclosure'),
      plan: 'Let the student authorize, or revoke, a release of their record to a named person for a set time.',
      evidence: [{ kind: 'record', source: 'The student’s current releases and their expiry' }],
      policyIds: [],
      selfService: true,
      simulation: null,
    },
  ],
  workspace: { views: ['Transcript', 'Requests', 'Releases', 'Corrections'] },
  privacy: {
    tier: 'person-level',
    rules: [
      'A student sees their own record and decides who else may.',
      'A release names the recipient, what is released and when it ends; revoking it takes effect at once.',
      'The registrar reads another student’s record only with a stated reason, and the read is recorded.',
      'Backlog and release summaries are counts, never names.',
      'An official transcript is exported only from a student’s own request with a confirmed identity check, is signed by a key the platform holds, and leaves an audit record that names the recipient and purpose but carries no grades.',
      'Verifying an exported document answers valid or not with reasons and never returns the transcript.',
    ],
  },
  events: {
    emits: ['records.correction_proposed', 'records.correction_decided', 'records.transcript_sent', 'records.release_changed'],
    consumes: ['registration.section_dropped', 'academics.plan_decided'],
  },
  service: { packageName: '@highered/student-records', methods: ['transcript', 'requestsFor', 'releasesFor', 'requestBacklog', 'releaseSummary', 'requestRecord'] },
  agent: { id: 'registrar-agent', runtime: 'defined' },
  acceptance: [
    { persona: 'student', task: 'Ask for the unofficial transcript and see the grades on it', via: 'intent' },
    { persona: 'student', task: 'Authorize a parent for a set time, then revoke it', via: 'studio' },
    { persona: 'registrar', task: 'Decide a record correction with the entry and its history in front of them', via: 'inbox' },
    { persona: 'registrar', task: 'See how many requests are stale and how many releases are active, without names', via: 'studio' },
  ],
  gaps: [
    outOfScope('Attendance has no data, so the attendance unit answers that nothing is recorded.', 'Step 7.2.1 explicitly excludes attendance from the beta import entities; records answers not loaded until a later scope decision.', 'Registrar'),
    planned('4.7.3', 'Record requests and disclosures are self-service on the card, and the signed transcript export and its verification check are built, but the platform has no handler that records requests, holds the signing key or mounts the verification check.'),
    planned('4.7.5', 'Record correction is on the card but not in a pilot.'),
    planned('4.7.9', 'Certificate records are not on the proposal state machine.'),
    planned('4.7.1', 'The agent has no new read tools for records.'),
  ],
})

const finances = freezeDeep({
  moduleId: 'finances',
  family: 'money',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'student-accounts', also: ['student'] },
  headline: 'What do I owe, and what happens to it if my plan changes?',
  assets: { widget: 'finances', studios: ['finance-studio'], pilot: 'pilot-money' },
  asks: [
    { as: 'student', say: 'What do I owe?', workUnitId: A('finances', 'account-balance') },
    { as: 'student', say: 'Explain this charge', workUnitId: A('finances', 'account-balance') },
    { as: 'student', say: 'Pay my balance', workUnitId: A('finances', 'payment') },
    { as: 'student', say: 'Use a different payment method', workUnitId: A('finances', 'payment') },
    { as: 'student', say: 'Set up monthly payments', workUnitId: A('finances', 'payment-plan') },
    { as: 'student', say: 'Change my payment plan', workUnitId: A('finances', 'payment-plan') },
    { as: 'student', say: 'When will my refund arrive?', workUnitId: A('finances', 'refund') },
    { as: 'student', say: 'Where will my refund be sent?', workUnitId: A('finances', 'refund') },
    { as: 'student', say: 'Get my 1098-T', workUnitId: A('finances', 'tax-document') },
    { as: 'student', say: 'Why is my tax form unavailable?', workUnitId: A('finances', 'tax-document') },
  ],
  inbox: [
    { id: 'finances.payment-plan', kind: 'decision', title: 'Payment plan to decide', workUnitId: A('finances', 'payment-plan'), trigger: 'A student asked for a plan, or to change one, and student accounts has not yet ruled.', actsAs: ['student-accounts'], slaHours: 72 },
    { id: 'finances.past-due', kind: 'exception', title: 'Balance past due with no plan', workUnitId: A('finances', 'account-balance'), trigger: 'An account is past its due date, has no payment plan and no open aid verification.', actsAs: ['student-accounts'], slaHours: 72 },
  ],
  proposals: [
    {
      workUnitId: A('finances', 'payment-plan'),
      plan: 'Split a balance into equal installments within the terms student accounts has set, or change the plan already in place.',
      evidence: [
        { kind: 'record', source: 'The balance, its due date and any plan already in place' },
        { kind: 'policy', source: 'The plan terms student accounts sets: the most installments and the smallest balance offered a plan' },
      ],
      policyIds: ['finances.payment-plan-accounts'],
      simulation: { basis: 'modeled', measures: ['The amount of each installment', 'The date of each installment', 'How many accounts qualify under the terms'] },
    },
    {
      workUnitId: A('finances', 'payment'),
      plan: 'Pay all or part of the balance with a payment method the student chooses.',
      evidence: [{ kind: 'record', source: 'The balance and the payment method the student chose' }],
      policyIds: [],
      selfService: true,
      simulation: null,
    },
  ],
  workspace: { views: ['Account', 'Charges and credits', 'Payment plan', 'Plan terms', 'Receivables'] },
  privacy: {
    tier: 'person-level',
    rules: [
      'A student sees their own account and nobody else’s.',
      'Student accounts reads another student’s account only with a stated reason, and the read is recorded.',
      'Receivables are counts and totals, never names.',
      'Only student accounts moves the plan terms, within fixed limits, and each change is recorded.',
    ],
  },
  events: {
    emits: ['finances.payment_posted', 'finances.payment_plan_proposed', 'finances.payment_plan_decided', 'finances.plan_terms_changed'],
    consumes: ['registration.section_dropped', 'student_aid.aid_disbursed', 'enrollment.deposit_paid'],
  },
  service: { packageName: '@highered/finance-operations', methods: ['balanceCents', 'account', 'explainCharge', 'offerFor', 'receivables', 'termsImpact'] },
  agent: { id: 'student-accounts-agent', runtime: 'defined' },
  acceptance: [
    { persona: 'student', task: 'Ask what they owe and see each charge and credit behind the number', via: 'intent' },
    { persona: 'student', task: 'Ask for a payment plan and see the installments before sending it', via: 'intent' },
    { persona: 'student-accounts', task: 'Decide a plan request with the balance and the terms in front of them', via: 'inbox' },
    { persona: 'student-accounts', task: 'Change how many installments a plan may have and see how many accounts it opens to', via: 'studio' },
  ],
  gaps: [
    outOfScope('The 1098-T has no data, so the tax-document unit answers that nothing is recorded.', 'Step 7.2.1 explicitly excludes tax documents from the beta import entities. Refunds were loaded by step 7.2.2 and are no longer part of this gap.', 'Student accounts'),
    planned('4.7.3', 'Payments are self-service on the card; the platform has no handler that moves money or records a payment.'),
    planned('4.7.2', 'The plan terms are applied in the pilot; the platform policy engine names one approver and cannot express them.'),
    planned('4.7.15', 'Plans requested by students are decided through the platform; the pilot holds the terms, not the decision.'),
    planned('4.7.15', 'No reconciliation view.'),
    planned('4.7.15', 'The finance projection for the twin is open.'),
    planned('4.7.1', 'The agent has no new read tools for the account.'),
  ],
})

const studentAid = freezeDeep({
  moduleId: 'student-aid',
  family: 'money',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'financial_aid_reviewer', also: ['student', 'student-accounts'] },
  headline: 'What aid do I have, and what is still pending?',
  assets: { widget: null, studios: [], pilot: 'pilot-aid' },
  asks: [
    { as: 'student', say: 'What aid did I receive?', workUnitId: A('student-aid', 'aid-summary') },
    { as: 'student', say: 'What is still pending?', workUnitId: A('student-aid', 'aid-summary') },
    { as: 'student', say: 'Upload verification documents', workUnitId: A('student-aid', 'aid-document') },
    { as: 'student', say: 'Replace my aid form', workUnitId: A('student-aid', 'aid-document') },
    { as: 'student', say: 'Accept my loan', workUnitId: A('student-aid', 'loan-decision') },
    { as: 'student', say: 'Reduce this loan amount', workUnitId: A('student-aid', 'loan-decision') },
    { as: 'student', say: 'Appeal my financial-aid award', workUnitId: A('student-aid', 'aid-appeal') },
    { as: 'student', say: 'Report a change in circumstances', workUnitId: A('student-aid', 'aid-appeal') },
    { as: 'student', say: 'When will my aid disburse?', workUnitId: A('student-aid', 'disbursement') },
    { as: 'student', say: 'Why was my aid delayed?', workUnitId: A('student-aid', 'disbursement') },
  ],
  inbox: [
    { id: 'student-aid.aid-appeal', kind: 'decision', title: 'Aid appeal to decide', workUnitId: A('student-aid', 'aid-appeal'), trigger: 'A student appealed an award or reported a change in circumstances.', actsAs: ['financial_aid_reviewer'], slaHours: 240 },
    { id: 'student-aid.verification-stale', kind: 'exception', title: 'Verification open too long', workUnitId: A('student-aid', 'aid-summary'), trigger: 'An aid verification has waited more than fourteen days for documents.', actsAs: ['financial_aid_reviewer'], slaHours: 72 },
  ],
  proposals: [
    {
      workUnitId: A('student-aid', 'aid-appeal'),
      plan: 'Review an award against the circumstances the student reports, and change it or leave it as it is.',
      evidence: [
        { kind: 'record', source: 'The award, the student’s aid history and the circumstances they reported' },
        { kind: 'policy', source: 'The institution’s aid-appeal rules' },
      ],
      policyIds: ['student-aid.aid-appeal-reviewer'],
      simulation: null,
    },
    {
      workUnitId: A('student-aid', 'aid-document'),
      plan: 'Add or replace a document the aid verification asked for.',
      evidence: [{ kind: 'record', source: 'The verification and the documents it lists' }],
      policyIds: [],
      selfService: true,
      simulation: null,
    },
    {
      workUnitId: A('student-aid', 'loan-decision'),
      plan: 'Accept, decline or reduce a loan the student was offered.',
      evidence: [{ kind: 'record', source: 'The loan offer and what the student already accepted' }],
      policyIds: [],
      selfService: true,
      simulation: null,
    },
  ],
  workspace: { views: ['Aid summary', 'Awards', 'Verification', 'Disbursement', 'Appeals'] },
  privacy: {
    tier: 'person-level',
    rules: [
      'A student sees their own awards and verification and nobody else’s.',
      'A reviewer reads another student’s aid only with a stated reason, and the read is recorded.',
      'The backlog is counts and the age of the oldest verification, never names or amounts.',
      'Amounts reach the student only in their account, never by email or text.',
    ],
  },
  events: {
    emits: ['student_aid.award_accepted', 'student_aid.loan_reduced', 'student_aid.appeal_proposed', 'student_aid.appeal_decided', 'student_aid.aid_disbursed'],
    consumes: ['enrollment.offer_accepted', 'registration.schedule_changed', 'aid_eligibility.review_decided'],
  },
  service: { packageName: '@highered/student-aid', methods: ['awardsFor', 'verificationsFor', 'summary', 'disbursement', 'awardOf', 'backlog'] },
  agent: { id: 'financial-aid-agent', runtime: 'defined' },
  acceptance: [
    { persona: 'student', task: 'Ask what aid they received and what is still pending', via: 'intent' },
    { persona: 'student', task: 'Ask why an award has not disbursed and be told what is open', via: 'intent' },
    { persona: 'financial_aid_reviewer', task: 'Decide an appeal with the award and the reported circumstances in front of them', via: 'inbox' },
    { persona: 'financial_aid_reviewer', task: 'See how many verifications are open and how long the oldest has waited', via: 'studio' },
  ],
  gaps: [
    planned('4.7.15', 'Disbursement dates are not in the data; the answer says whether an award is paid, ready, delayed or waiting, not when.'),
    planned('4.7.3', 'Document upload and loan decisions are self-service on the card; the platform has no handler that records them.'),
    planned('4.7.5', 'Aid appeals are on the card but not in a pilot; pilot-aid is the applicant-stage package.'),
    planned('4.7.15', 'Multi-year planning is not designed.'),
    planned('4.7.1', 'The agent has no new read tools for aid.'),
  ],
})

const aidEligibility = freezeDeep({
  moduleId: 'aid-eligibility',
  family: 'money',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'financial_aid_reviewer', also: ['aid-director', 'student'] },
  headline: 'Why am I eligible, and what would change that?',
  assets: { widget: null, studios: [], pilot: 'pilot-money' },
  asks: [
    { as: 'student', say: 'Why am I eligible for this grant?', workUnitId: A('aid-eligibility', 'eligibility') },
    { as: 'student', say: 'What would make me ineligible?', workUnitId: A('aid-eligibility', 'eligibility') },
    { as: 'student', say: 'What do I need to renew this scholarship?', workUnitId: A('aid-eligibility', 'renewal') },
    { as: 'student', say: 'Am I meeting SAP?', workUnitId: A('aid-eligibility', 'renewal') },
    { as: 'student', say: 'Request a SAP appeal', workUnitId: A('aid-eligibility', 'exception-review') },
    { as: 'student', say: 'Ask for an eligibility review', workUnitId: A('aid-eligibility', 'exception-review') },
    { as: 'financial_aid_reviewer', say: 'Test this new scholarship rule', workUnitId: A('aid-eligibility', 'rule-simulation') },
    { as: 'financial_aid_reviewer', say: 'What happens if the GPA threshold changes?', workUnitId: A('aid-eligibility', 'rule-simulation') },
  ],
  inbox: [
    { id: 'aid-eligibility.exception-review', kind: 'decision', title: 'Eligibility exception to decide', workUnitId: A('aid-eligibility', 'exception-review'), trigger: 'A student asked for a SAP appeal or an eligibility review.', actsAs: ['financial_aid_reviewer'], slaHours: 240 },
    { id: 'aid-eligibility.rule-simulation', kind: 'decision', title: 'Threshold change to decide', workUnitId: A('aid-eligibility', 'rule-simulation'), trigger: 'A reviewer proposed new thresholds that are within the director’s impact gate.', actsAs: ['aid-director'], slaHours: 168 },
    { id: 'aid-eligibility.sap-review-open', kind: 'exception', title: 'SAP review waiting', workUnitId: A('aid-eligibility', 'eligibility'), trigger: 'A student is on warning or suspension and no appeal or plan is on file.', actsAs: ['financial_aid_reviewer'], slaHours: 72 },
  ],
  proposals: [
    {
      workUnitId: A('aid-eligibility', 'exception-review'),
      plan: 'Review one student’s eligibility against the evidence they give, and grant or decline an exception.',
      evidence: [
        { kind: 'twin', source: 'Cumulative GPA and pace of completion by term' },
        { kind: 'policy', source: 'The eligibility thresholds in force' },
      ],
      policyIds: ['aid-eligibility.exception-review-reviewer'],
      simulation: null,
    },
    {
      workUnitId: A('aid-eligibility', 'rule-simulation'),
      plan: 'Change the GPA or pace threshold, after seeing how many students it newly puts at risk.',
      evidence: [
        { kind: 'twin', source: 'Current academic standing of every student with coursework' },
        { kind: 'policy', source: 'The director’s limit on how many students a change may newly put at risk' },
      ],
      policyIds: ['aid-eligibility.rule-simulation-director'],
      simulation: { basis: 'modeled', measures: ['Students at risk now', 'Students at risk under the change', 'Students newly at risk', 'Students newly clear'] },
    },
  ],
  workspace: { views: ['Eligibility', 'Renewal', 'SAP reviews', 'Threshold proposal', 'Impact gate'] },
  privacy: {
    tier: 'person-level',
    rules: [
      'A student sees their own standing and the measures behind it.',
      'A reviewer reads another student’s standing only with a stated reason, and the read is recorded.',
      'A rule simulation reports counts, and any count under five is shown as a floor.',
      'A result is never an award decision: at risk means a person reviews it.',
      'Only the aid director moves the impact gate, so a reviewer cannot loosen the check on their own proposal.',
    ],
  },
  events: {
    emits: ['aid_eligibility.review_proposed', 'aid_eligibility.review_decided', 'aid_eligibility.rule_proposed', 'aid_eligibility.rule_decided', 'aid_eligibility.impact_gate_changed'],
    consumes: ['academics.term_graded', 'records.correction_decided', 'student_aid.appeal_decided'],
  },
  service: { packageName: '@highered/aid-eligibility', methods: ['evaluate', 'eligibilityFor', 'renewalFor', 'reviewSummary', 'simulate'] },
  agent: { id: 'financial-aid-agent', runtime: 'defined' },
  acceptance: [
    { persona: 'student', task: 'Ask why they are eligible and see GPA and pace against the thresholds', via: 'intent' },
    { persona: 'student', task: 'Ask what they need to renew a scholarship and see the margin on each measure', via: 'intent' },
    { persona: 'financial_aid_reviewer', task: 'Preview a new GPA threshold and send it within the director’s limit', via: 'studio' },
    { persona: 'aid-director', task: 'Set how many students a change may newly put at risk, and decide a proposal', via: 'inbox' },
  ],
  gaps: [
    planned('4.7.15', 'The service evaluates GPA and pace from transcripts; the maximum timeframe and degree-audit counters are in the SAP engine but not wired to it.'),
    planned('4.7.15', 'Renewal uses the same thresholds for every award; scholarship-specific renewal terms are not modeled.'),
    planned('4.7.2', 'The impact gate is applied in the pilot; the platform policy engine names one approver and cannot express it.'),
    planned('4.7.4', 'The pilot role aid-reviewer stands for the platform role financial_aid_reviewer; exception review is on the card but not in the pilot.'),
    planned('4.7.1', 'The agent has no new read tools for eligibility.'),
  ],
})

const support = freezeDeep({
  moduleId: 'support',
  family: 'student-services',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'support-coach', also: ['student'] },
  headline: 'Who owns my request, and what happens next?',
  assets: { widget: 'support', studios: [], pilot: 'pilot-services' },
  asks: [
    { as: 'student', say: 'What is happening with my case?', workUnitId: A('support', 'case-status') },
    { as: 'student', say: 'Who owns my request?', workUnitId: A('support', 'case-status') },
    { as: 'student', say: 'Open a service request', workUnitId: A('support', 'service-request') },
    { as: 'student', say: 'Meet with student support', workUnitId: A('support', 'appointment') },
    { as: 'student', say: 'Message my case manager', workUnitId: A('support', 'case-message') },
    { as: 'student', say: 'Refer me to counseling', workUnitId: A('support', 'referral') },
    { as: 'student', say: 'Connect me with accessibility services', workUnitId: A('support', 'referral') },
  ],
  inbox: [
    { id: 'support.referral', kind: 'decision', title: 'Referral to decide', workUnitId: A('support', 'referral'), trigger: 'A student asked to be referred to another office and consented to share the case.', actsAs: ['support-coach'], slaHours: 72 },
    { id: 'support.case-stale', kind: 'exception', title: 'Case waiting too long', workUnitId: A('support', 'case-status'), trigger: 'An open case has had no activity for longer than the wait rule allows.', actsAs: ['support-coach'], slaHours: 48 },
    { id: 'support.consent-needed', kind: 'exception', title: 'Referral waiting for consent', workUnitId: A('support', 'referral'), trigger: 'A referral cannot go on until the student agrees to share the case.', actsAs: ['support-coach'], slaHours: 120 },
  ],
  proposals: [
    {
      workUnitId: A('support', 'referral'),
      plan: 'Hand one student’s case to another office, once the student has agreed to share it.',
      evidence: [
        { kind: 'record', source: 'The open case, its category and its history' },
        { kind: 'policy', source: 'The student’s consent to share the case' },
      ],
      policyIds: ['support.referral-coach'],
      simulation: null,
    },
    { workUnitId: A('support', 'service-request'), plan: 'Open a request for help; the owning office picks it up.', evidence: [{ kind: 'record', source: 'The student’s own open requests' }], policyIds: [], selfService: true, simulation: null },
    { workUnitId: A('support', 'appointment'), plan: 'Book or move a meeting in an open slot.', evidence: [{ kind: 'record', source: 'Open slots for the student’s coach' }], policyIds: [], selfService: true, simulation: null },
    { workUnitId: A('support', 'case-message'), plan: 'Add a message or document to the student’s own case.', evidence: [{ kind: 'record', source: 'The student’s own case' }], policyIds: [], selfService: true, simulation: null },
  ],
  workspace: { views: ['Caseload', 'Wait rule', 'Case status', 'Referral', 'Consent'] },
  privacy: {
    tier: 'person-level',
    rules: [
      'A student sees their own cases, their owner and what happens next.',
      'Staff read a student’s case only with a stated reason, and the read is recorded.',
      'The caseload is counts only, and any count under five is shown as a floor.',
      'A referral moves a case to another office, so it waits for the student’s consent.',
      'A case holds what a student told one office; it is shared by referral, not by lookup.',
    ],
  },
  events: {
    emits: ['support.case_opened', 'support.referral_proposed', 'support.referral_decided', 'support.wait_rule_changed'],
    consumes: ['student_health.accommodation_decided', 'identity.access_fix_decided', 'registration.request_decided'],
  },
  service: { packageName: '@highered/student-support', methods: ['casesFor', 'sharing', 'openSlots', 'nextSlot', 'caseload', 'staleCount'] },
  agent: { id: 'student-success-agent', runtime: 'defined' },
  acceptance: [
    { persona: 'student', task: 'Ask what is happening with a case and who owns it', via: 'intent' },
    { persona: 'student', task: 'Ask to be referred to counseling and agree to share the case', via: 'intent' },
    { persona: 'support-coach', task: 'See how many cases are waiting too long, with no names', via: 'studio' },
    { persona: 'support-coach', task: 'Set how many days a case may wait, and decide a referral', via: 'inbox' },
  ],
  gaps: [
    planned('4.7.16', 'Routing a request to the module that owns it is not designed; the service lists cases but does not hand them on.'),
    planned('4.7.16', 'The platform holds a support-referral consent scope but no per-case consent record; the caseload counts cases that need a consent check.'),
    planned('4.7.2', 'The wait rule is applied in the pilot and the service; the platform policy engine names one approver and cannot express a threshold.'),
    planned('4.7.4', 'The pilot role support-coach stands for the platform role of the same name; referral decisions are in the platform API, not in the pilot inbox.'),
    planned('4.7.3', 'Service requests, appointments and case messages are self-service with no handler that records them.'),
    planned('4.7.1', 'The agent has no new read tools for cases.'),
  ],
})

const studentHealth = freezeDeep({
  moduleId: 'student-health',
  family: 'student-services',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'health-staff', also: ['student'] },
  headline: 'When is my appointment, and am I cleared?',
  assets: { widget: 'student-health', studios: [], pilot: null },
  asks: [
    { as: 'student', say: 'When is my health appointment?', workUnitId: A('student-health', 'appointment') },
    { as: 'student', say: 'Am I cleared for immunizations?', workUnitId: A('student-health', 'immunization') },
    { as: 'student', say: 'What record is missing?', workUnitId: A('student-health', 'immunization') },
    { as: 'student', say: 'Schedule a clinic visit', workUnitId: A('student-health', 'appointment-request') },
    { as: 'student', say: 'Message my nurse', workUnitId: A('student-health', 'secure-message') },
    { as: 'student', say: 'Request an absence note', workUnitId: A('student-health', 'accommodation-note') },
    { as: 'student', say: 'Ask for a health accommodation', workUnitId: A('student-health', 'accommodation-note') },
  ],
  inbox: [
    { id: 'student-health.accommodation-note', kind: 'decision', title: 'Absence note or accommodation to decide', workUnitId: A('student-health', 'accommodation-note'), trigger: 'A student asked for an absence note or a health accommodation.', actsAs: ['health-staff'], slaHours: 72 },
    { id: 'student-health.immunization-overdue', kind: 'exception', title: 'Immunization overdue', workUnitId: A('student-health', 'immunization'), trigger: 'A required immunization is past its due date.', actsAs: ['health-staff'], slaHours: 168 },
  ],
  proposals: [
    {
      workUnitId: A('student-health', 'accommodation-note'),
      plan: 'Issue an absence note or record a health accommodation, on health staff’s own reading of the record.',
      evidence: [
        { kind: 'record', source: 'The student’s immunization and visit status' },
        { kind: 'policy', source: 'The accommodation standard health staff apply' },
      ],
      policyIds: ['student-health.accommodation-note-health-staff'],
      simulation: null,
    },
    { workUnitId: A('student-health', 'appointment-request'), plan: 'Book, move or cancel a clinic visit.', evidence: [{ kind: 'record', source: 'The student’s own appointments' }], policyIds: [], selfService: true, simulation: null },
    { workUnitId: A('student-health', 'secure-message'), plan: 'Send a message to the student’s own nurse.', evidence: [{ kind: 'record', source: 'The student’s own thread' }], policyIds: [], selfService: true, simulation: null },
  ],
  workspace: { views: ['Immunization status', 'Appointments', 'Accommodation requests', 'Overdue records'] },
  privacy: {
    tier: 'status-only',
    rules: [
      'The portal shows status only: complete, pending or overdue. Never a diagnosis, a note or a reason for a visit.',
      'Only health staff read another student’s status, with a stated reason, and the read is recorded.',
      'Administrators and other offices cannot read health data.',
      'An absence note says that a student was seen, not why.',
      'Counts under five are shown as a floor.',
    ],
  },
  events: {
    emits: ['student_health.accommodation_proposed', 'student_health.accommodation_decided', 'student_health.immunization_cleared'],
    consumes: ['registration.hold_placed', 'housing.arrival_scheduled'],
  },
  service: { packageName: '@highered/student-health', methods: ['status', 'summary', 'overdue'] },
  agent: { id: 'student-health-agent', runtime: 'declared' },
  acceptance: [
    { persona: 'student', task: 'Ask whether they are cleared and see which record is missing, with no clinical detail', via: 'intent' },
    { persona: 'student', task: 'Ask for an absence note', via: 'intent' },
    { persona: 'health-staff', task: 'Decide an accommodation request with a reason', via: 'inbox' },
  ],
  gaps: [
    planned('4.6.1', 'There is no pilot: health data is restricted to health staff, so no role surface is built for it.'),
    planned('4.6.1', 'Appointments have no data, so highered.student-health.appointment answers that nothing is recorded.'),
    planned('4.7.3', 'Appointment requests and secure messages are self-service with no handler that records them.'),
    planned('4.6.1', 'Accommodation decisions are in the platform API only.'),
    outOfScope('Only immunization status is shown; no clinical record is, by design.', 'By design: a clinical record is never held or shown here, and no step will add one.'),
    planned('4.7.1', 'The agent has no new read tools for health.'),
  ],
})

const studentId = freezeDeep({
  moduleId: 'student-id',
  family: 'student-services',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'id-office', also: ['student'] },
  headline: 'Is my ID active, and what does it open?',
  assets: { widget: 'student-id', studios: [], pilot: 'pilot-services' },
  asks: [
    { as: 'student', say: 'Is my student ID active?', workUnitId: A('student-id', 'credential-status') },
    { as: 'student', say: 'What access does my ID have?', workUnitId: A('student-id', 'credential-status') },
    { as: 'student', say: 'Replace my student ID', workUnitId: A('student-id', 'replacement') },
    { as: 'student', say: 'My ID card is damaged', workUnitId: A('student-id', 'replacement') },
    { as: 'student', say: 'My ID is lost', workUnitId: A('student-id', 'lost-card') },
    { as: 'student', say: 'Suspend my card', workUnitId: A('student-id', 'lost-card') },
    { as: 'student', say: 'My ID will not open the dorm', workUnitId: A('student-id', 'access-issue') },
  ],
  inbox: [
    { id: 'student-id.replacement', kind: 'decision', title: 'Replacement card to decide', workUnitId: A('student-id', 'replacement'), trigger: 'A student asked for a new card after damage or a failed photo.', actsAs: ['id-office'], slaHours: 72 },
    { id: 'student-id.access-issue', kind: 'decision', title: 'Access fix to decide', workUnitId: A('student-id', 'access-issue'), trigger: 'A student’s card does not open a door or a dining reader.', actsAs: ['id-office'], slaHours: 48 },
    { id: 'student-id.sync-exception', kind: 'exception', title: 'Access sync failed', workUnitId: A('student-id', 'credential-status'), trigger: 'A credential did not sync to housing, dining, library or recreation.', actsAs: ['id-office'], slaHours: 24 },
    { id: 'student-id.photo-rejected', kind: 'exception', title: 'Photo rejected', workUnitId: A('student-id', 'credential-status'), trigger: 'A submitted photo was rejected and no card can be made.', actsAs: ['id-office'], slaHours: 72 },
  ],
  proposals: [
    {
      workUnitId: A('student-id', 'replacement'),
      plan: 'Issue a new card to one student, after the office confirms who they are.',
      evidence: [{ kind: 'record', source: 'The credential, its photo status and its access syncs' }],
      policyIds: ['student-id.replacement-id-office'],
      simulation: null,
    },
    {
      workUnitId: A('student-id', 'access-issue'),
      plan: 'Fix what one student’s card opens, and re-sync the system that failed.',
      evidence: [
        { kind: 'record', source: 'The credential’s access syncs by system' },
        { kind: 'policy', source: 'The systems that must be in sync before a card is issued' },
      ],
      policyIds: ['student-id.replacement-id-office'],
      simulation: null,
    },
    { workUnitId: A('student-id', 'lost-card'), plan: 'Suspend the card at once; the student does not wait for an approver.', evidence: [{ kind: 'record', source: 'The student’s own credential' }], policyIds: [], selfService: true, simulation: null },
  ],
  workspace: { views: ['Credentials', 'Issue rule', 'Photo queue', 'Sync exceptions'] },
  privacy: {
    tier: 'person-level',
    rules: [
      'A student sees their own card status and the systems it opens.',
      'Staff read a student’s credential only with a stated reason, and the read is recorded.',
      'A credential shows its last four digits, never the whole number.',
      'The readiness view is counts only, and any count under five is shown as a floor.',
      'A lost card is suspended by the student at once; nobody has to approve a safety step.',
    ],
  },
  events: {
    emits: ['identity.replacement_proposed', 'identity.replacement_decided', 'identity.access_fix_decided', 'identity.card_suspended', 'identity.issue_rule_changed'],
    consumes: ['housing.assignment_changed', 'dining.plan_changed'],
  },
  service: { packageName: '@highered/student-id', methods: ['credential', 'photoQueue', 'syncExceptions'] },
  agent: { id: 'campus-services-agent', runtime: 'declared' },
  acceptance: [
    { persona: 'student', task: 'Ask whether the ID is active and what it opens', via: 'intent' },
    { persona: 'student', task: 'Report a lost card and see it suspended', via: 'intent' },
    { persona: 'id-office', task: 'See how many cards are ready, held by a sync, or waiting on a photo', via: 'studio' },
    { persona: 'id-office', task: 'Choose which systems must be in sync before issue, and decide a replacement', via: 'inbox' },
  ],
  gaps: [
    planned('4.7.16', 'Card production (printing, pickup, activation) is not designed.'),
    planned('4.7.16', 'Credentials carry no timestamps, so photo and sync wait times cannot be measured.'),
    planned('4.7.2', 'The issue rule is applied in the pilot and the service; the platform policy engine names one approver and cannot express it.'),
    planned('4.7.4', 'The pilot role id-office stands for the platform role of the same name; replacement and access-fix decisions are in the platform API, not in the pilot inbox.'),
    planned('4.7.3', 'Lost-card suspension is self-service with no handler that records it.'),
    planned('4.7.1', 'The agent has no new read tools for credentials.'),
  ],
})

const people = freezeDeep({
  moduleId: 'people',
  family: 'student-services',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'department-admin', also: ['institution-admin'] },
  headline: 'Who holds which role, and which access needs review?',
  assets: { widget: null, studios: [], pilot: 'pilot-services' },
  asks: [
    { as: 'employee', say: 'Who is the dean of students?', workUnitId: A('people', 'directory') },
    { as: 'employee', say: 'Find the registrar’s office', workUnitId: A('people', 'directory') },
    { as: 'employee', say: 'Show my employee profile', workUnitId: A('people', 'profile') },
    { as: 'department-admin', say: 'Request advisor access', workUnitId: A('people', 'role-request') },
    { as: 'department-admin', say: 'Remove an old employee role', workUnitId: A('people', 'role-request') },
    { as: 'department-admin', say: 'Review access for this department', workUnitId: A('people', 'access-review') },
    { as: 'department-admin', say: 'Certify these role assignments', workUnitId: A('people', 'access-review') },
  ],
  inbox: [
    { id: 'people.role-request', kind: 'decision', title: 'Role change to decide', workUnitId: A('people', 'role-request'), trigger: 'A department asked for a role to be granted or removed and the separation check passed.', actsAs: ['institution-admin'], slaHours: 120 },
    { id: 'people.access-review', kind: 'decision', title: 'Access to certify', workUnitId: A('people', 'access-review'), trigger: 'The institution administrator opened a review of the department’s role assignments.', actsAs: ['department-admin'], slaHours: 336 },
    { id: 'people.separation-conflict', kind: 'exception', title: 'Roles that should be apart', workUnitId: A('people', 'role-request'), trigger: 'A staff member holds two roles the separation rules keep apart.', actsAs: ['institution-admin'], slaHours: 72 },
  ],
  proposals: [
    {
      workUnitId: A('people', 'role-request'),
      plan: 'Grant or remove one role for one staff member, after checking it against the separation rules.',
      evidence: [
        { kind: 'record', source: 'The staff member’s current role assignments' },
        { kind: 'policy', source: 'The separation-of-duties rules in force' },
      ],
      policyIds: ['people.role-request-institution-admin'],
      simulation: null,
    },
    {
      workUnitId: A('people', 'access-review'),
      plan: 'Certify that the active role assignments in one department are still needed.',
      evidence: [
        { kind: 'record', source: 'The active role assignments in the department' },
        { kind: 'policy', source: 'The access review standard' },
      ],
      policyIds: ['people.access-review-department-admin'],
      simulation: null,
    },
  ],
  workspace: { views: ['Role assignments', 'Role request', 'Access review', 'Separation of duties'] },
  privacy: {
    tier: 'person-level',
    rules: [
      'The directory shows name, role and department, and is for staff only.',
      'Reviews and requests name a role and a staff id; the overview is counts only.',
      'The department that asks for a role cannot approve it, and the administrator who opens a review cannot certify it.',
      'The protected separation rules cannot be removed; others change only by the access administrator, and each change is recorded.',
    ],
  },
  events: {
    emits: ['people.role_requested', 'people.role_request_decided', 'people.access_review_opened', 'people.access_review_certified', 'people.separation_rules_changed'],
    consumes: ['registration.advisor_assigned', 'identity.card_suspended'],
  },
  service: { packageName: '@highered/people', methods: ['assignments', 'pendingApprovals', 'expiringAdvisorRelationships', 'separationConflicts'] },
  agent: { id: 'operations-agent', runtime: 'declared' },
  acceptance: [
    { persona: 'employee', task: 'Find who holds a role, from the staff directory', via: 'intent' },
    { persona: 'department-admin', task: 'Ask for a role and be stopped when it would pair two separated roles', via: 'studio' },
    { persona: 'institution-admin', task: 'Decide a role request, and keep the separation rules', via: 'inbox' },
    { persona: 'department-admin', task: 'Certify the access a review asks about', via: 'inbox' },
  ],
  gaps: [
    planned('4.7.13', 'The staff directory is not reachable by students, because workspace scopes grant read and propose together.'),
    planned('4.7.4', 'The pilot role access-admin stands for the platform role institution-admin; the pilot role admin is already claimed by operations.'),
    planned('4.7.16', 'Role grants and access reviews are decided in the pilot inbox, but the pilot does not write them back to the platform’s role tables.'),
    planned('4.7.16', 'Reviews are opened by hand; no schedule or expiry is modeled.'),
    planned('4.7.1', 'The agent has no new read tools for people.'),
  ],
})

const dorms = freezeDeep({
  moduleId: 'dorms',
  family: 'campus',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'housing-staff', also: ['student'] },
  headline: 'Where do I live, and what is happening in my building?',
  assets: { widget: 'dorms', studios: ['housing-match-studio', 'housing-arrival-studio'], pilot: 'pilot-campus' },
  asks: [
    { as: 'student', say: 'Where am I assigned?', workUnitId: A('dorms', 'assignment') },
    { as: 'student', say: 'Who is my roommate?', workUnitId: A('dorms', 'assignment') },
    { as: 'student', say: 'How many rooms are available?', workUnitId: A('dorms', 'available-rooms') },
    { as: 'student', say: 'Who is my RA?', workUnitId: A('dorms', 'resident-assistant') },
    { as: 'student', say: 'Create a service request', workUnitId: A('dorms', 'maintenance-request') },
    { as: 'student', say: 'Register a visitor', workUnitId: A('dorms', 'visitor-registration') },
    { as: 'student', say: 'Reserve a washer', workUnitId: A('dorms', 'laundry-reservation') },
  ],
  inbox: [
    { id: 'dorms.maintenance-request', kind: 'decision', title: 'Service request to decide', workUnitId: A('dorms', 'maintenance-request'), trigger: 'A resident asked for a repair or reported a room issue.', actsAs: ['housing-coordinator'], slaHours: 48 },
    { id: 'dorms.visitor-registration', kind: 'decision', title: 'Visitor to approve', workUnitId: A('dorms', 'visitor-registration'), trigger: 'A resident registered an overnight or long-stay visitor.', actsAs: ['housing-coordinator'], slaHours: 24 },
    { id: 'dorms.accessible-reserve-short', kind: 'exception', title: 'Accessible beds are short', workUnitId: A('dorms', 'available-rooms'), trigger: 'Students who need an accessible room outnumber the open accessible beds.', actsAs: ['housing-coordinator'], slaHours: 72 },
  ],
  proposals: [
    {
      workUnitId: A('dorms', 'maintenance-request'),
      plan: 'Accept one resident’s repair request and send it to the right crew.',
      evidence: [
        { kind: 'record', source: 'The resident’s room and open requests' },
        { kind: 'twin', source: 'The housing twin’s building and room records' },
      ],
      policyIds: ['housing.requests-housing-coordinator'],
      simulation: null,
    },
    {
      workUnitId: A('dorms', 'visitor-registration'),
      plan: 'Approve or decline a registered visitor for one resident and one stay.',
      evidence: [
        { kind: 'record', source: 'The resident’s assignment and current visitors' },
        { kind: 'policy', source: 'The visitor rules the building follows' },
      ],
      policyIds: ['housing.requests-housing-coordinator'],
      simulation: null,
    },
    { workUnitId: A('dorms', 'ra-message'), plan: 'Send a message to the resident’s own RA.', evidence: [{ kind: 'record', source: 'The resident’s own RA and thread' }], policyIds: [], selfService: true, simulation: null },
    { workUnitId: A('dorms', 'laundry-reservation'), plan: 'Reserve or release a machine for the resident.', evidence: [{ kind: 'record', source: 'The building’s laundry slots' }], policyIds: [], selfService: true, simulation: null },
  ],
  workspace: { views: ['Assignments', 'Available beds', 'Arrivals', 'Accessible reserve', 'Service requests'] },
  privacy: {
    tier: 'person-level',
    rules: [
      'A student sees their own room, roommate and RA, and nobody else’s assignment.',
      'Available rooms are counts by building and type; no name is shown with them.',
      'The accessible reserve says how many beds are held, never who needs one.',
      'Housing staff read an assignment with a stated reason, and the read is recorded.',
      'Counts under five are shown as a floor.',
    ],
  },
  events: {
    emits: ['housing.reserve_changed', 'housing.assignment_changed', 'housing.maintenance_proposed', 'housing.maintenance_decided', 'housing.visitor_decided'],
    consumes: ['enrollment.deposit_received', 'student_health.accommodation_decided'],
  },
  service: { packageName: '@highered/dorms', methods: ['assignmentFor', 'availability', 'arrivals'] },
  agent: { id: 'campus-services-agent', runtime: 'declared' },
  acceptance: [
    { persona: 'student', task: 'Ask where they are assigned and who the roommate is, and see nobody else’s room', via: 'intent' },
    { persona: 'housing-staff', task: 'See open beds, arrivals and how many accessible beds are held back', via: 'studio' },
    { persona: 'housing-staff', task: 'Choose how many beds stay reserved for accessible rooms, with a reason', via: 'studio' },
    { persona: 'housing-staff', task: 'Decide a service request or a visitor with a reason', via: 'inbox' },
  ],
  gaps: [
    planned('4.7.17', 'Roommate matching is not designed; the match studio shows what exists, not a rule.'),
    planned('4.7.2', 'The accessible reserve is applied in the pilot and the service; the platform policy engine names one approver and cannot express a number.'),
    planned('4.7.4', 'The pilot role housing-coordinator stands for the platform role of the same name; service and visitor decisions are in the platform API, not in the pilot inbox.'),
    planned('4.7.17', 'Maintenance has no crew, no schedule and no status after the decision.'),
    planned('4.7.3', 'The RA message and the laundry reservation are self-service with no handler that records them.'),
    outOfScope('Package status has no data, so highered.housing.package-status answers that nothing is recorded.', 'Campus services are frozen until after the GA beta.'),
    planned('4.7.1', 'The agent has no new read tools for housing.'),
  ],
})

const foodPlans = freezeDeep({
  moduleId: 'food-plans',
  family: 'campus',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'dining-staff', also: ['student'] },
  headline: 'What is my balance, and am I on pace?',
  assets: { widget: 'food-plans', studios: ['dining-plan-studio', 'dining-operations-studio'], pilot: 'pilot-campus' },
  asks: [
    { as: 'student', say: 'What is my dining balance?', workUnitId: A('food-plans', 'meal-plan-balance') },
    { as: 'student', say: 'How many meal swipes remain?', workUnitId: A('food-plans', 'meal-plan-balance') },
    { as: 'student', say: 'What is open now?', workUnitId: A('food-plans', 'menu') },
    { as: 'student', say: 'Report a food allergy', workUnitId: A('food-plans', 'dietary-accommodation') },
    { as: 'student', say: 'Upgrade my meal plan', workUnitId: A('food-plans', 'plan-change') },
    { as: 'student', say: 'Cancel my dining plan', workUnitId: A('food-plans', 'plan-change') },
    { as: 'student', say: 'Report a dining issue', workUnitId: A('food-plans', 'dining-feedback') },
  ],
  inbox: [
    { id: 'food-plans.plan-change', kind: 'decision', title: 'Plan change to decide', workUnitId: A('food-plans', 'plan-change'), trigger: 'A student asked to move up, move down or cancel a meal plan.', actsAs: ['dining-manager'], slaHours: 72 },
    { id: 'food-plans.dietary-accommodation', kind: 'decision', title: 'Dietary accommodation to decide', workUnitId: A('food-plans', 'dietary-accommodation'), trigger: 'A student reported an allergy or asked for a dining accommodation.', actsAs: ['dining-manager'], slaHours: 48 },
    { id: 'food-plans.running-low', kind: 'exception', title: 'Balances running low', workUnitId: A('food-plans', 'meal-plan-balance'), trigger: 'Students are spending faster than the pace the term allows.', actsAs: ['dining-manager'], slaHours: 168 },
  ],
  proposals: [
    {
      workUnitId: A('food-plans', 'plan-change'),
      plan: 'Move one student to another plan or cancel it, from the next period.',
      evidence: [
        { kind: 'record', source: 'The student’s plan, balance and swipes used' },
        { kind: 'policy', source: 'The plan change window and terms' },
      ],
      policyIds: ['dining.plan-dining-manager'],
      simulation: null,
    },
    {
      workUnitId: A('food-plans', 'dietary-accommodation'),
      plan: 'Record a dietary accommodation and tell the dining hall that serves the student.',
      evidence: [{ kind: 'record', source: 'The student’s own report and plan' }],
      policyIds: ['dining.plan-dining-manager'],
      simulation: null,
    },
    { workUnitId: A('food-plans', 'dining-feedback'), plan: 'Send an issue or a comment about a meal to dining staff.', evidence: [{ kind: 'record', source: 'The student’s own feedback' }], policyIds: [], selfService: true, simulation: null },
  ],
  workspace: { views: ['Balances', 'Pace', 'Menus', 'Plan changes', 'Accommodations'] },
  privacy: {
    tier: 'person-level',
    rules: [
      'A student sees their own balance and swipes, and nobody else’s.',
      'The staff view is counts and percentages: plans, how many run low, and the pace.',
      'A dietary accommodation reaches dining staff as a need, not as a diagnosis.',
      'Staff read a student’s balance with a stated reason, and the read is recorded.',
      'Counts under five are shown as a floor.',
    ],
  },
  events: {
    emits: ['dining.pace_changed', 'dining.plan_changed', 'dining.plan_change_proposed', 'dining.accommodation_decided'],
    consumes: ['housing.assignment_changed', 'student_health.accommodation_decided'],
  },
  service: { packageName: '@highered/food-plans', methods: ['balanceFor', 'pace', 'runningLowCount'] },
  agent: { id: 'campus-services-agent', runtime: 'declared' },
  acceptance: [
    { persona: 'student', task: 'Ask for the dining balance and the swipes left', via: 'intent' },
    { persona: 'dining-staff', task: 'See how many plans run low against the pace', via: 'studio' },
    { persona: 'dining-staff', task: 'Choose how far a plan may drift from the pace, with a reason', via: 'studio' },
    { persona: 'dining-staff', task: 'Decide a plan change or an accommodation with a reason', via: 'inbox' },
  ],
  gaps: [
    planned('4.7.5', 'Dietary accommodation review is a proposal with no studio view.'),
    planned('4.7.2', 'The pace tolerance is applied in the pilot and the service; the platform policy engine names one approver and cannot express a number.'),
    planned('4.7.4', 'The pilot role dining-manager stands for the platform role of the same name; plan decisions are in the platform API, not in the pilot inbox.'),
    planned('4.7.6', 'Balances are modeled; no card-reader or point-of-sale feed is connected.'),
    planned('4.7.17', 'Menus carry no allergen data, so the menu cannot be filtered by an accommodation.'),
    planned('4.7.3', 'The feedback unit is self-service with no handler that records it.'),
    planned('4.7.1', 'The agent has no new read tools for dining.'),
  ],
})

const parking = freezeDeep({
  moduleId: 'parking',
  family: 'campus',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'parking-office', also: ['student'] },
  headline: 'Where can I park now?',
  assets: { widget: 'parking', studios: [], pilot: 'pilot-campus' },
  asks: [
    { as: 'student', say: 'Where can I park now?', workUnitId: A('parking', 'availability') },
    { as: 'student', say: 'Is the garage full?', workUnitId: A('parking', 'availability') },
    { as: 'student', say: 'Is my permit active?', workUnitId: A('parking', 'permit') },
    { as: 'student', say: 'Where may I park?', workUnitId: A('parking', 'permit') },
    { as: 'student', say: 'Apply for a parking permit', workUnitId: A('parking', 'permit-request') },
    { as: 'student', say: 'Register visitor parking', workUnitId: A('parking', 'visitor-parking') },
    { as: 'student', say: 'Appeal my citation', workUnitId: A('parking', 'citation') },
  ],
  inbox: [
    { id: 'parking.permit-request', kind: 'decision', title: 'Permit to decide', workUnitId: A('parking', 'permit-request'), trigger: 'A student applied for a permit or changed a vehicle.', actsAs: ['parking-manager'], slaHours: 72 },
    { id: 'parking.visitor-parking', kind: 'decision', title: 'Visitor pass to decide', workUnitId: A('parking', 'visitor-parking'), trigger: 'A student registered or paid for visitor parking.', actsAs: ['parking-manager'], slaHours: 24 },
    { id: 'parking.citation', kind: 'decision', title: 'Citation appeal to decide', workUnitId: A('parking', 'citation'), trigger: 'A student appealed a parking citation.', actsAs: ['student-affairs'], slaHours: 240 },
    { id: 'parking.lot-crowded', kind: 'exception', title: 'Lot crowded', workUnitId: A('parking', 'availability'), trigger: 'A lot is above the crowded threshold.', actsAs: ['parking-manager'], slaHours: 4 },
  ],
  proposals: [
    {
      workUnitId: A('parking', 'permit-request'),
      plan: 'Issue or change one permit for one vehicle.',
      evidence: [
        { kind: 'record', source: 'The student’s permit and vehicle' },
        { kind: 'policy', source: 'The permit types and eligibility' },
      ],
      policyIds: ['parking.permit-parking-manager'],
      simulation: null,
    },
    {
      workUnitId: A('parking', 'visitor-parking'),
      plan: 'Approve a visitor pass for one lot and one day.',
      evidence: [{ kind: 'record', source: 'The lot’s free spaces and the pass' }],
      policyIds: ['parking.permit-parking-manager'],
      simulation: null,
    },
    {
      workUnitId: A('parking', 'citation'),
      plan: 'Decide whether to uphold or waive one citation.',
      evidence: [
        { kind: 'record', source: 'The citation and the student’s permit on that day' },
        { kind: 'policy', source: 'The appeal standard student affairs apply' },
      ],
      policyIds: ['parking.citation-appeal-student-affairs'],
      simulation: null,
    },
  ],
  workspace: { views: ['Lot availability', 'Permits', 'Visitor passes', 'Citations'] },
  privacy: {
    tier: 'person-level',
    rules: [
      'A student sees their own permit, vehicle and citations.',
      'Availability is counts by lot, with no vehicle or plate.',
      'A plate is shown by its last three characters outside the parking office.',
      'The office reads a person’s permit with a stated reason, and the read is recorded.',
      'A citation is decided by student affairs, not by the office that issued it.',
    ],
  },
  events: {
    emits: ['parking.crowded_changed', 'parking.permit_proposed', 'parking.permit_decided', 'parking.citation_decided'],
    consumes: ['housing.assignment_changed', 'enrollment.deposit_received'],
  },
  service: { packageName: '@highered/parking', methods: ['lots', 'crowdedLots', 'permits'] },
  agent: { id: 'campus-services-agent', runtime: 'declared' },
  acceptance: [
    { persona: 'student', task: 'Ask where to park now and whether the permit is active', via: 'intent' },
    { persona: 'parking-office', task: 'See which lots are crowded', via: 'studio' },
    { persona: 'parking-office', task: 'Choose when a lot counts as crowded, with a reason', via: 'studio' },
    { persona: 'student-affairs', task: 'Decide a citation appeal with a reason', via: 'inbox' },
  ],
  gaps: [
    planned('4.7.17', 'Permit validation at the gate is not designed.'),
    planned('4.7.2', 'The crowded threshold is applied in the pilot and the service; the platform policy engine names one approver and cannot express a number.'),
    planned('4.7.4', 'The pilot role parking-manager stands for the platform role of the same name; permit and citation decisions are in the platform API, not in the pilot inbox.'),
    planned('4.7.6', 'Lot counts are modeled; no sensor or gate feed is connected.'),
    planned('4.7.17', 'Fines and payment are not designed; the citation proposal decides a waiver only.'),
    planned('4.7.1', 'The agent has no new read tools for parking.'),
  ],
})

const safety = freezeDeep({
  moduleId: 'safety',
  family: 'campus',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'safety-officer', also: ['student'] },
  headline: 'Which incidents are open, and which follow-ups are overdue?',
  assets: { widget: null, studios: [], pilot: 'pilot-campus' },
  asks: [
    { as: 'student', say: 'What should I do in an emergency?', workUnitId: A('safety', 'emergency-guidance') },
    { as: 'student', say: 'Where is the nearest safe location?', workUnitId: A('safety', 'emergency-guidance') },
    { as: 'student', say: 'Is there a campus alert?', workUnitId: A('safety', 'incident-status') },
    { as: 'student', say: 'Report an incident', workUnitId: A('safety', 'incident-report') },
    { as: 'student', say: 'Report suspicious activity', workUnitId: A('safety', 'incident-report') },
    { as: 'student', say: 'Request a safety escort', workUnitId: A('safety', 'escort-request') },
    { as: 'student', say: 'Report lost property', workUnitId: A('safety', 'lost-property') },
  ],
  inbox: [
    { id: 'safety.incident-report', kind: 'decision', title: 'Incident report to triage', workUnitId: A('safety', 'incident-report'), trigger: 'A student or staff member reported an incident.', actsAs: ['safety-responder'], slaHours: 4 },
    { id: 'safety.escort-request', kind: 'decision', title: 'Escort to assign', workUnitId: A('safety', 'escort-request'), trigger: 'A student asked for a safety escort or a ride.', actsAs: ['safety-responder'], slaHours: 1 },
    { id: 'safety.lost-property', kind: 'decision', title: 'Lost or found item to log', workUnitId: A('safety', 'lost-property'), trigger: 'A student reported lost property or a found item.', actsAs: ['safety-responder'], slaHours: 72 },
    { id: 'safety.follow-up-overdue', kind: 'exception', title: 'Follow-up overdue', workUnitId: A('safety', 'incident-status'), trigger: 'An open incident has gone past the escalation window with no follow-up.', actsAs: ['safety-responder'], slaHours: 24 },
  ],
  proposals: [
    {
      workUnitId: A('safety', 'incident-report'),
      plan: 'Triage one report: assign a responder and a follow-up date.',
      evidence: [
        { kind: 'record', source: 'The report and any earlier reports at the same place' },
        { kind: 'policy', source: 'The escalation window responders work to' },
      ],
      policyIds: ['safety.requests-safety-responder'],
      simulation: null,
    },
    {
      workUnitId: A('safety', 'escort-request'),
      plan: 'Assign an escort or a ride to one student for one trip.',
      evidence: [{ kind: 'record', source: 'The request and the responders on shift' }],
      policyIds: ['safety.requests-safety-responder'],
      simulation: null,
    },
    {
      workUnitId: A('safety', 'lost-property'),
      plan: 'Log a lost or found item and match it where it can be.',
      evidence: [{ kind: 'record', source: 'The lost and found log' }],
      policyIds: ['safety.requests-safety-responder'],
      simulation: null,
    },
  ],
  workspace: { views: ['Open incidents', 'Overdue follow-ups', 'Responder load', 'Escalated', 'Escorts'] },
  privacy: {
    tier: 'restricted',
    rules: [
      'Incident detail is read by responders only, with a stated reason, and every read is recorded.',
      'A report is not linked to the person who filed it in anything a student can read back.',
      'Emergency guidance and campus alerts are public; they carry no names.',
      'Disclosure beyond the responder needs a named approver and is not built.',
      'Counts under five are shown as a floor, and no count is shown by person.',
    ],
  },
  events: {
    emits: ['safety.escalation_changed', 'safety.incident_triaged', 'safety.escort_assigned', 'safety.follow_up_overdue'],
    consumes: ['housing.assignment_changed', 'campus_life.announcement_approved'],
  },
  service: { packageName: '@highered/safety', methods: ['openIncidents', 'overdueFollowUps', 'responderLoad'] },
  agent: { id: 'campus-services-agent', runtime: 'declared' },
  acceptance: [
    { persona: 'student', task: 'Ask what to do in an emergency and where the nearest safe place is', via: 'intent' },
    { persona: 'student', task: 'Report an incident without seeing anyone else’s report', via: 'intent' },
    { persona: 'safety-officer', task: 'See open incidents, overdue follow-ups and responder load', via: 'studio' },
    { persona: 'safety-officer', task: 'Choose how long an incident waits before it escalates, with a reason', via: 'studio' },
    { persona: 'safety-officer', task: 'Triage a report or assign an escort with a reason', via: 'inbox' },
  ],
  gaps: [
    planned('4.7.17', 'Disclosure beyond the responder needs a named approver and is not designed.'),
    planned('4.7.2', 'The escalation window is applied in the pilot and the service; the platform policy engine names one approver and cannot express a number.'),
    planned('4.7.4', 'The pilot role safety-responder stands for the platform role of the same name; triage decisions are in the platform API, not in the pilot inbox.'),
    planned('4.7.17', 'Reports are not linked to the reporter, so incident-status cannot tell a student what became of their own report.'),
    outOfScope('This card is not a dispatch or emergency system: it never replaces calling campus safety or emergency services.', 'By design: this is not a dispatch or emergency system and will not become one.'),
    planned('4.7.17', 'Emergency guidance is fixed text, not tied to a building or a campus alert feed.'),
    planned('4.7.1', 'The agent has no new read tools for safety.'),
  ],
})

const campusLife = freezeDeep({
  moduleId: 'campus-life',
  family: 'campus',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'student-affairs', also: ['student'] },
  headline: 'What is happening, and what needs a moderator?',
  assets: { widget: 'messages', studios: [], pilot: 'pilot-campus' },
  asks: [
    { as: 'student', say: 'What is happening tonight?', workUnitId: A('campus-life', 'event-search') },
    { as: 'student', say: 'Find events for new students', workUnitId: A('campus-life', 'event-search') },
    { as: 'student', say: 'RSVP to this event', workUnitId: A('campus-life', 'event-rsvp') },
    { as: 'student', say: 'What organizations can I join?', workUnitId: A('campus-life', 'club-directory') },
    { as: 'student', say: 'Join this club', workUnitId: A('campus-life', 'club-membership') },
    { as: 'student-affairs', say: 'Post a campus announcement', workUnitId: A('campus-life', 'campus-message') },
    { as: 'student', say: 'Report this message', workUnitId: A('campus-life', 'campus-message') },
  ],
  inbox: [
    { id: 'campus-life.campus-message', kind: 'decision', title: 'Announcement to approve', workUnitId: A('campus-life', 'campus-message'), trigger: 'A moderator drafted an announcement or a student reported a message.', actsAs: ['student-affairs'], slaHours: 24 },
    { id: 'campus-life.club-membership', kind: 'decision', title: 'Club join to decide', workUnitId: A('campus-life', 'club-membership'), trigger: 'A student asked to join a club that screens its members.', actsAs: ['events-moderator'], slaHours: 72 },
    { id: 'campus-life.event-full', kind: 'exception', title: 'Event full with a waitlist', workUnitId: A('campus-life', 'event-search'), trigger: 'An event is full and students are still asking to attend.', actsAs: ['events-moderator'], slaHours: 48 },
  ],
  proposals: [
    {
      workUnitId: A('campus-life', 'campus-message'),
      plan: 'Publish one announcement to one audience after screening and a second person’s approval.',
      evidence: [
        { kind: 'record', source: 'The draft, its audience and how many people it reaches' },
        { kind: 'policy', source: 'The screening terms announcements are checked against' },
      ],
      policyIds: ['campus-life.campus-message-student-affairs'],
      simulation: { basis: 'modeled', measures: ['people reached', 'review terms hit'] },
    },
    {
      workUnitId: A('campus-life', 'club-membership'),
      plan: 'Admit or decline one student for one club.',
      evidence: [{ kind: 'record', source: 'The club’s membership rules and the request' }],
      policyIds: ['campus-life.club-membership-events-moderator'],
      simulation: null,
    },
    { workUnitId: A('campus-life', 'event-rsvp'), plan: 'Hold or release a place at an event for the student.', evidence: [{ kind: 'record', source: 'The event’s open places' }], policyIds: [], selfService: true, simulation: null },
  ],
  workspace: { views: ['Events', 'Announcements', 'Clubs', 'Moderation queue'] },
  privacy: {
    tier: 'public',
    rules: [
      'Events and clubs are public; the list carries no attendee name.',
      'An RSVP is the student’s own; organizers see a count, not a roster.',
      'Announcements reach counts of people by audience, never a list of names.',
      'A report on a message names the message, not the reporter, to the author.',
      'An announcement cannot be approved by the person who drafted it.',
    ],
  },
  events: {
    emits: ['campus_life.announcement_proposed', 'campus_life.announcement_approved', 'campus_life.rsvp_changed', 'campus_life.membership_decided'],
    consumes: ['housing.assignment_changed', 'safety.incident_triaged'],
  },
  service: { packageName: '@highered/campus-life', methods: ['publicEvents', 'eventSummary', 'reach'] },
  agent: { id: 'student-success-agent', runtime: 'defined' },
  acceptance: [
    { persona: 'student', task: 'Ask what is happening tonight and which clubs to join', via: 'intent' },
    { persona: 'events-moderator', task: 'Draft an announcement and see how many people it reaches and what screening found', via: 'studio' },
    { persona: 'student-affairs', task: 'Approve or reject an announcement someone else drafted, with a reason', via: 'inbox' },
  ],
  gaps: [
    planned('4.7.17', 'Moderation is in the inbox only for announcements; reported messages and events have no review path.'),
    planned('4.7.4', 'The pilot roles events-moderator and student-affairs stand for the platform roles of the same names; club and message decisions are in the platform API, not in the pilot inbox.'),
    planned('4.7.6', 'Approval records the decision; nothing is actually sent to a channel, because outbound delivery goes through the GW MCP and no channel is connected.'),
    planned('4.7.6', 'Events and clubs are modeled; no calendar or student-organization system is connected.'),
    planned('4.7.3', 'RSVPs are self-service with no handler that records them.'),
    planned('4.7.1', 'The agent has no new read tools for campus life.'),
  ],
})

const reports = freezeDeep({
  moduleId: 'reports',
  family: 'institution',
  depth: 'designed',
  wave: 2,
  persona: { primary: 'institutional-research', also: ['executive', 'data-steward'] },
  headline: 'What changed since last week, and can I trust the number?',
  assets: { widget: null, studios: [], pilot: 'pilot-reports' },
  asks: [
    { as: 'executive', say: 'How many students are registered?', workUnitId: A('reports', 'metric') },
    { as: 'executive', say: 'What is fall yield by campus?', workUnitId: A('reports', 'metric') },
    { as: 'executive', say: 'Show enrollment dashboard', workUnitId: A('reports', 'dashboard') },
    { as: 'executive', say: 'Show housing occupancy dashboard', workUnitId: A('reports', 'dashboard') },
    { as: 'institutional-research', say: 'Create a retention report', workUnitId: A('reports', 'report-build') },
    { as: 'institutional-research', say: 'Add this field to my report', workUnitId: A('reports', 'report-build') },
    { as: 'institutional-research', say: 'Export this report', workUnitId: A('reports', 'report-export') },
    { as: 'institutional-research', say: 'Send this report to my team', workUnitId: A('reports', 'report-export') },
    { as: 'executive', say: 'Email me this report weekly', workUnitId: A('reports', 'report-subscription') },
    { as: 'executive', say: 'Alert me when occupancy changes', workUnitId: A('reports', 'report-subscription') },
  ],
  inbox: [
    { id: 'reports.report-build', kind: 'decision', title: 'Report to publish', workUnitId: A('reports', 'report-build'), trigger: 'An analyst saved a report definition and asked for it to be published for agents to run.', actsAs: ['data-steward'], slaHours: 48 },
    { id: 'reports.report-export', kind: 'decision', title: 'Export to approve', workUnitId: A('reports', 'report-export'), trigger: 'An analyst asked to send a published report to a team or a new audience.', actsAs: ['data-steward'], slaHours: 48 },
    { id: 'reports.data-stale', kind: 'exception', title: 'A report’s data is too old to send', workUnitId: A('reports', 'metric'), trigger: 'An agent held back a scheduled report because the data was older than the report allows.', actsAs: ['institutional-research'], slaHours: 24 },
  ],
  proposals: [
    {
      workUnitId: A('reports', 'report-build'),
      plan: 'Publish one saved report definition at one version, so agents may re-run it on its schedule or when its condition is met.',
      evidence: [
        { kind: 'catalog', source: 'The governed metric list the designer drew from' },
        { kind: 'record', source: 'The saved definition, its version and its fingerprint' },
        { kind: 'policy', source: 'The rule that counts under five are hidden and no person is listed' },
      ],
      policyIds: ['reports.publish-data-steward'],
      simulation: null,
    },
    {
      workUnitId: A('reports', 'report-export'),
      plan: 'Allow one published report to be queued to a named audience through the integration gateway.',
      evidence: [
        { kind: 'record', source: 'The published version and who already receives it' },
        { kind: 'policy', source: 'The rule that only counts and rates leave the platform' },
      ],
      policyIds: ['reports.publish-data-steward'],
      simulation: null,
    },
    { workUnitId: A('reports', 'report-subscription'), plan: 'Add or remove the requester as a recipient of one published report.', evidence: [{ kind: 'record', source: 'The published report and its current recipients' }], policyIds: [], selfService: true, simulation: null },
  ],
  workspace: { views: ['Design', 'Reports', 'Decision inbox', 'Agent runs'] },
  privacy: {
    tier: 'aggregate',
    rules: [
      'A report shows counts and rates only. A request to list or describe a person is refused with the reason.',
      'The designer sees the metric list and nothing else: no records, no names, no numbers from the data.',
      'A group under five is hidden, and an alert condition never sees a hidden value.',
      'Every figure says whether it is observed, modeled or mixed.',
      'An agent holds back a report whose data is older than the report allows, and says so.',
    ],
  },
  events: {
    emits: ['report.designed', 'report.sent_for_approval', 'report.subscribed', 'report.agents_ran'],
    consumes: [],
  },
  service: { packageName: '@highered/reports', methods: ['catalog', 'design', 'run', 'runner', 'dashboard', 'enrollmentTrend', 'headcountChange', 'freshness', 'answer'] },
  agent: { id: 'operations-agent', runtime: 'declared' },
  acceptance: [
    { persona: 'institutional-research', task: 'Describe a report in a sentence, see the draft with today’s numbers, and send it for publication', via: 'studio' },
    { persona: 'institutional-research', task: 'Ask for a list of students and be told why a report cannot do that', via: 'studio' },
    { persona: 'data-steward', task: 'Publish or decline a report someone else saved, with a reason', via: 'inbox' },
    { persona: 'executive', task: 'Ask how many students are registered and get a number marked observed or modeled', via: 'intent' },
    { persona: 'institutional-research', task: 'Run the agents and see which published reports were due, held back for old data, or queued for delivery', via: 'studio' },
  ],
  gaps: [
    planned('4.7.11', 'The AI designer is not connected yet: the model gateway can send a report question to a keyed model, but no route does that, so the pilot still drafts from a rules reader; the model hint (fast, balanced or careful) only reaches AIRouter, and a direct connection ignores it.'),
    planned('4.7.11', 'The saved library is a snapshot held by the pilot and the service; the platform does not store it, so definitions do not survive a restart of the server.'),
    planned('4.7.12', 'The fingerprint of a definition is a fast hash for spotting change, not a cryptographic seal.'),
    planned('4.7.6', 'Delivery is a queued intent; nothing is sent, because outbound delivery goes through the GW MCP and it is not connected.'),
    planned('4.7.11', 'There is no scheduler host: the pilot advances a simulated clock and the runner is called by hand, so nothing wakes on its own.'),
    planned('4.7.1', 'The operations-agent is declared; it has not run a report, and no agent has a read tool for the library yet.'),
    planned('4.7.12', 'The metric list is fixed in code; a new metric needs a governed entry, and there is no screen to propose one.'),
    planned('4.7.12', 'A change condition compares with the last run only, not with a named baseline or a season.'),
    planned('4.7.12', 'Small-group hiding covers each cell alone; hiding a second cell so a total cannot be subtracted is not done.'),
    planned('4.7.2', 'The platform policy engine names one approver, so author-cannot-approve is enforced in the library and the pilot, not in the platform.'),
    planned('4.7.5', 'Executives can subscribe in the platform and by intent, but the pilot has no executive screen for it.'),
    planned('4.7.13', 'Workspace scopes grant read and propose together; there is no scope that lets someone view a report without being able to propose one.'),
    planned('4.7.11', 'Schedules run in the stated time zone with basic daylight-saving handling; a skipped or repeated hour is not tested against a calendar.'),
  ],
})

const OUTLINES = [
  outline('operations', { persona: 'operations-manager', headline: 'What is broken or at risk across campus operations?', pilot: 'pilot-operations', tier: 'aggregate', gaps: [planned('4.7.19', 'No KPI and exception dashboard.')] }),
  outline('compliance', { persona: 'compliance-officer', headline: 'Which obligations are due, and who has not completed them?', tier: 'aggregate', wave: 2, gaps: [planned('4.7.19', 'No role shell.'), planned('4.7.9', 'FERPA and HIPAA rules are not yet policy data.')] }),
]

/** `gaps` stays the list of sentences the panel shows; `gapRecords` keeps what each one is. */
const withGapRecords = (card) => Object.freeze({ ...card, gapRecords: card.gaps, gaps: Object.freeze(card.gaps.map((gap) => gap.text)) })

export const MODULE_DESIGNS = Object.freeze([admissions, recruiting, enrollment, programs, registration, academics, catalog, scheduleOptimizer, records, finances, studentAid, aidEligibility, support, studentHealth, studentId, people, dorms, foodPlans, parking, safety, campusLife, reports, ...OUTLINES].map(withGapRecords))

export const getModuleDesign = (moduleId = '') => MODULE_DESIGNS.find((card) => card.moduleId === String(moduleId)) || null

/** Why a card's gap records are not acceptable: each is planned (a step id) or out of scope (a reason and an owner), never both or neither. */
export const gapRecordErrors = (card) => {
  const errors = []
  const label = card.moduleId
  const records = card.gapRecords
  if (!Array.isArray(records) || records.length !== card.gaps?.length) return [`${label}: every gap needs a record`]
  records.forEach((gap, index) => {
    const where = `${label}: gap ${index + 1}`
    const hasStep = gap?.step !== undefined
    const hasOut = gap?.outOfScope !== undefined
    if (!String(gap?.text || '').trim()) errors.push(`${where} has no text`)
    else if (card.gaps[index] !== gap.text) errors.push(`${where}: gaps and gapRecords disagree`)
    if (hasStep === hasOut) errors.push(`${where} must name a roadmap step or be out of scope, not both or neither`)
    if (hasStep && !STEP_ID.test(String(gap.step))) errors.push(`${where}: "${gap.step}" is not a step id`)
    if (hasOut && (!String(gap.outOfScope?.reason || '').trim() || !String(gap.outOfScope?.owner || '').trim())) errors.push(`${where}: out of scope needs a reason and an owner`)
    else if (hasOut && (String(gap.outOfScope.reason).trim().length < MIN_REASON || REFUSED_REASONS.includes(String(gap.outOfScope.reason).trim()))) errors.push(`${where}: out of scope needs a real reason, a decision that no step will do this`)
  })
  return errors
}

/**
 * Why a planned gap points at the wrong place. `steps` maps each plan step id to its status; a step that is missing
 * or complete cannot be what keeps a gap open, so the gap is stale or its step is wrong.
 */
export const gapPlanErrors = ({ designs = MODULE_DESIGNS, steps } = {}) => designs.flatMap((card) => (card.gapRecords || [])
  .filter((gap) => gap.step !== undefined)
  .flatMap((gap) => {
    const status = steps.get(gap.step)
    if (status === undefined) return [`${card.moduleId}: gap "${gap.text.slice(0, 50)}" names step ${gap.step}, which is not in the plan`]
    if (status === 'complete') return [`${card.moduleId}: gap "${gap.text.slice(0, 50)}" names step ${gap.step}, which is complete; remove the gap or point it at open work`]
    return []
  }))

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
    errors.push(...gapRecordErrors(card))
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
