/**
 * The Work Floor model: every role, every workspace and every registered unit of work, derived from the registry and the demo's
 * project tree, so a new unit appears on the floor with no code here. Pure data; the view is work-floor.js. Fixture only.
 */
import { GW_MCP_DOMAIN_MODULES, GW_MCP_WORK_UNIT_REGISTRY } from './contracts/gw-mcp-work-units.js'
import { getAgentForModule } from './contracts/agent.js'
import { roleProfiles } from './portal-data-core.js'
import { projectTree } from './portal-data-platform.js'

/** Every word the page shows, in one table (G-036). The view passes nothing else to the screen. */
export const FLOOR_TEXT = Object.freeze({
  eyebrow: 'Fixture data · prototype',
  title: 'Work Floor',
  intro: 'Pick who you are, walk to a workspace, and run a real unit of work. Reads answer straight away. Changes go through policy, a person approves, and the audit log seals it.',
  askLabel: 'What would you like to get done?',
  askPlaceholder: 'Try: What is left to graduate?',
  askSubmit: 'Find the work',
  askMiss: 'Nothing matched that for this badge. Try one of the example asks on a card.',
  badges: 'Who are you today?',
  districts: 'Workspaces',
  showAll: 'Show every workspace',
  showMine: 'Show only this badge\'s workspaces',
  surprise: 'Surprise me',
  units: 'Units of work',
  run: 'Run it',
  runAgain: 'Run again',
  ask: 'Ask',
  exampleAsks: 'Example asks',
  read: 'Answer',
  propose: 'Change · needs approval',
  noteLabel: 'This should be different',
  notePlaceholder: 'What would you change about this unit or screen?',
  noteSave: 'Save note',
  notesTitle: 'Your review notes',
  notesEmpty: 'No notes yet. Add one on any card.',
  notesCopy: 'Copy notes as a list',
  notesCopied: 'Notes copied.',
  scoreTitle: 'Coverage',
  scoreRun: '{run} of {total} units run',
  scoreSealed: '{n} sealed in the audit log',
  apiMounted: 'API mounted',
  apiServed: 'API served',
  apiPlanned: 'API planned',
  stage: Object.freeze({ ask: 'Ask', route: 'Route', policy: 'Policy', approve: 'Approve', execute: 'Execute', audit: 'Audit' }),
  stageDone: 'done',
  stageSkipped: 'not needed',
  stageWaiting: 'waiting for you',
  stageStopped: 'stopped',
  approve: 'Approve',
  decline: 'Decline',
  reasonLabel: 'Reason (kept in the audit log)',
  reasonDefault: 'Reviewed in the demo.',
  routedTo: '{agent} agent, workspace {workspace}',
  autonomy: { read: 'Reads are answered automatically.', propose: 'Changes are prepared for a person to approve.' },
  policyAllowed: 'Policy allows this.',
  policyNeedsApproval: 'Policy requires a person to approve first.',
  policyDenied: 'Policy denies this.',
  executeStub: 'Demonstration only: no institutional record was changed.',
  declined: 'Declined. Nothing was changed.',
  sealed: 'Sealed',
  chain: 'Audit chain: {entries} entries, {state}',
  chainOk: 'intact',
  chainBad: 'broken',
  fixtureAnswer: 'Fixture answer',
  closeRun: 'Close',
  runTitle: 'Running: {label}',
  none: 'None',
})

/** Two sentences of fixture data per workspace, used to answer a read. Never a real record. */
export const FIXTURE_FACTS = Object.freeze({
  admissions: ['Application A-2041 for Biology B.S. is in review.', 'One document is missing: the official transcript.'],
  recruiting: ['The fall campaign reached 1,240 prospects; 212 replied.', 'Three duplicate profiles are waiting for a person to merge.'],
  enrollment: ['Your offer expires in 9 days and the deposit is not yet paid.', 'Matriculation readiness is 4 of 6 steps.'],
  registration: ['Registration opens Monday; your window is 9:00.', 'CS 1100 has 2 seats left in the section that fits your schedule.'],
  academics: ['You have 96 of 120 credits; 24 remain across 7 courses.', 'Your advisor has a slot Thursday at 2:00.'],
  people: ['The directory lists 1,812 staff; 14 role requests are open.', 'The quarterly access review is due in 6 days.'],
  programs: ['Biology B.S. needs a revised capstone rule before the next catalog.', 'Two program reviews are due this term.'],
  records: ['Your transcript is available; one grade change is pending.', 'Attendance this term: 94 percent.'],
  finances: ['Your balance is 1,240 dollars, due December 18.', 'A payment plan would split it into 4 payments.'],
  'student-aid': ['Your aid package totals 9,400 dollars; one document is still needed.', 'The next disbursement is December 18.'],
  'aid-eligibility': ['You meet renewal rules for next year.', 'One exception request is waiting for review.'],
  support: ['Your coach replied yesterday and suggested a Friday check-in.', 'One referral to tutoring is open.'],
  'student-health': ['Your next appointment is January 8 at 10:30.', 'Your immunization record is complete.'],
  dorms: ['You are assigned to Hawthorn Hall, room 214.', 'One maintenance request is scheduled for Tuesday.'],
  'food-plans': ['You have 38 meal swipes and 120 dining dollars left.', 'Three dining halls are open now.'],
  'student-id': ['Your card is active and opens 6 doors.', 'A replacement takes 2 business days.'],
  parking: ['Permit B is active; Lot C has 41 spaces free.', 'You have no unpaid citations.'],
  safety: ['No open incident is near you.', 'A campus escort can arrive in about 8 minutes.'],
  operations: ['Room 204 is free Thursday; 3 work orders are open.', 'The loading dock has a vendor request waiting.'],
  catalog: ['The catalog lists 1,386 courses this release.', 'MATH 2200 has a prerequisite of MATH 1200.'],
  'schedule-optimizer': ['The draft schedule places 98 percent of sections with no hard conflicts.', 'Two rooms are over capacity.'],
  'campus-life': ['14 events this week; the robotics club meets Wednesday.', 'Two announcements wait in moderation.'],
  compliance: ['3 policies are due for review.', 'No consent has expired this term.'],
  reports: ['Fall headcount is 24,310, up 1.2 percent.', 'The retention dashboard refreshed this morning.'],
  'review-workspace': ['6 cases await your score sheet.', 'The committee meets Friday at 1:00.'],
})

/** Workspaces the demo tree does not list ride along with the workspace whose roles use them. */
const RIDES_WITH = Object.freeze({
  'student-aid': 'finances', 'aid-eligibility': 'finances', catalog: 'registration',
  'schedule-optimizer': 'registration', 'campus-life': 'support', 'review-workspace': 'programs',
})

export const STAGE_IDS = Object.freeze(['ask', 'route', 'policy', 'approve', 'execute', 'audit'])

const sectionOf = (moduleId) => projectTree.find((section) => section.items.some((item) => item.id === moduleId))
const treeItem = (moduleId) => projectTree.flatMap((section) => section.items).find((item) => item.id === moduleId)
const humanize = (id) => id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())

export const districts = () => GW_MCP_DOMAIN_MODULES.map((module) => {
  const units = GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.moduleId === module.id)
  const status = (name) => units.filter((unit) => unit.api.status === name).length
  return Object.freeze({
    id: module.id, label: treeItem(module.id)?.label || humanize(module.id), section: sectionOf(module.id)?.label || 'Shared services',
    agent: getAgentForModule(module.id)?.label || '', units: Object.freeze(units),
    reads: units.filter((unit) => unit.effect === 'read').length, changes: units.filter((unit) => unit.effect !== 'read').length,
    api: Object.freeze({ mounted: status('mounted'), served: status('served'), planned: status('planned') }),
  })
})

const roleSees = (roleId, moduleId) => {
  const item = treeItem(RIDES_WITH[moduleId] || moduleId)
  return Boolean(item?.access?.includes(roleId))
}

export const roles = () => Object.entries(roleProfiles).map(([id, profile]) => Object.freeze({
  id, label: profile.label, districtIds: Object.freeze(GW_MCP_DOMAIN_MODULES.filter((module) => roleSees(id, module.id)).map((module) => module.id)),
}))

/** Words in an ask that can match a unit, longest first, ignoring filler. */
const FILLER = new Set(['the', 'and', 'for', 'with', 'this', 'that', 'what', 'show', 'need', 'can', 'you', 'please', 'did', 'does', 'how', 'when', 'where', 'who'])
const termsOf = (text) => [...new Set(String(text || '').toLowerCase().match(/[a-z0-9]{3,}/g) || [])].filter((term) => !FILLER.has(term))

/** The unit whose label or examples best match an ask, among the given units. Null when nothing matches. */
export const matchUnit = (utterance, units) => {
  const terms = termsOf(utterance)
  let best = null
  for (const unit of units) {
    const haystack = `${unit.label} ${unit.examples.join(' ')}`.toLowerCase()
    const score = terms.reduce((sum, term) => sum + (haystack.includes(term) ? 1 : 0), 0)
    if (score > 0 && (!best || score > best.score)) best = { unit, score }
  }
  return best?.unit || null
}

export const unitsForRole = (roleId) => {
  const role = roles().find((item) => item.id === roleId)
  const ids = new Set(role?.districtIds || [])
  return GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => ids.has(unit.moduleId))
}

/** Which stages a unit passes through. A read stops after policy; a change uses all six and ends sealed in the audit log. */
export const stagesFor = (unit) => STAGE_IDS.map((id) => ({ id, needed: unit.effect !== 'read' || ['ask', 'route', 'policy'].includes(id) }))

export const fixtureAnswer = (unit) => FIXTURE_FACTS[unit.moduleId] || []

export const fillText = (template, values = {}) => String(template).replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''))

/** Progress for a badge or a workspace: how many of its units have been run, from the run record. */
export const coverage = (units, runs) => {
  const ran = units.filter((unit) => runs[unit.id]?.phase === 'done' || runs[unit.id]?.phase === 'declined').length
  return { ran, total: units.length, share: units.length ? ran / units.length : 0 }
}
