/**
 * The Work Floor model: every role, every workspace and every registered unit of work, derived from the registry and the demo's
 * project tree, so a new unit appears on the floor with no code here. Pure data; the view is work-floor.js. Fixture only.
 */
import { GW_MCP_DOMAIN_MODULES, GW_MCP_WORK_UNIT_REGISTRY } from './contracts/gw-mcp-work-units.js'
import { getAgentForModule } from './contracts/agent.js'
import atlas from './contracts/module-atlas.generated.json' with { type: 'json' }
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
  mapLabel: 'Campus map',
  mapYou: 'You are here',
  directions: 'Directions',
  needs: 'needs',
  unlocks: 'unlocks',
  whereTitle: 'Where is it?',
  whereProposed: 'Proposed: the registry has no wayfinding unit yet, so this answer comes from demo fixtures. See the Proposed surface in Campus life.',
  whereHint: 'Try: Where is my next class? · Where is class BS101? · Where is Schenley Hall? · Which building is my friend Ava Chen right now?',
  whereClose: 'Clear this answer',
  familyCount: '{n} roles',
  exampleName: 'Example: {name}',
  serviceGrants: 'Demo service grants',
  noRulesBadge: 'No access rules yet',
  noRulesTitle: '{role} has no workspaces yet',
  noRulesBody: 'The Module Atlas records no workspace for this role so far. Show every workspace to look around, or pick another role.',
  viewOnly: 'View only',
  aboutTitle: 'About',
  aboutOpen: 'Open the About card for {name}',
  aboutUnit: 'Unit',
  aboutContact: 'Contact',
  aboutReports: 'Reports to',
  aboutTop: 'No one above this role in the fixture',
  aboutOpenItems: 'Open items',
  aboutStaffOnly: 'Who they report to and their open items are shown to staff badges only.',
  aboutHidden: 'This person is not shown to your badge.',
  aboutClose: 'Close the About card',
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

/** The role a visitor starts as. */
export const DEFAULT_ROLE = 'student'

const familyLabels = Object.fromEntries(atlas.roleFamilies.map((family) => [family.id, family.label]))
const accessOf = (roleId) => Object.fromEntries(atlas.cells.filter((cell) => cell.role === roleId && cell.access).map((cell) => [cell.module, cell.access]))

/**
 * The real roles, from the Module Atlas (never the demo's sign-in personas). A role reaches the workspaces the Atlas gives it, with
 * the access level it records: 'propose' (reads and changes) or 'read' (reads only). A role with none is marked noRules.
 */
const ROLES = Object.freeze(atlas.roles.map((role) => {
  const access = Object.freeze(accessOf(role.id))
  const districtIds = Object.freeze(GW_MCP_DOMAIN_MODULES.filter((module) => access[module.id]).map((module) => module.id))
  return Object.freeze({
    id: role.id, label: role.label, family: role.family, familyLabel: familyLabels[role.family] || role.family,
    person: role.person || null, access, districtIds, serviceGrants: role.serviceGrants || [], noRules: districtIds.length === 0,
  })
}))
export const roles = () => ROLES

/** The Atlas role families in display order, each with its roles. */
export const roleFamilies = () => atlas.roleFamilies.map((family) => Object.freeze({ id: family.id, label: family.label, roles: Object.freeze(ROLES.filter((role) => role.family === family.id)) }))

/** Staff roles see the internal fields of a person's About card: every role outside the learner family, and not the parent or guardian. */
export const isStaffRole = (roleId) => { const role = ROLES.find((item) => item.id === roleId); return Boolean(role) && role.family !== 'learners' && role.id !== 'proxy' }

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

/** Units a role may run: every unit in a workspace it can propose in, and the reads of a workspace it can only read. */
export const unitsForRole = (roleId) => {
  const role = ROLES.find((item) => item.id === roleId)
  return GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => { const level = role?.access[unit.moduleId]; return level === 'propose' || (level === 'read' && unit.effect === 'read') })
}

/** The units a workspace card list shows for a role; outside the role's own workspaces (Show every workspace) it shows them all. */
export const unitsInDistrict = (district, roleId) => {
  const role = ROLES.find((item) => item.id === roleId)
  return role?.access[district.id] ? unitsForRole(roleId).filter((unit) => unit.moduleId === district.id) : [...district.units]
}

/** Which stages a unit passes through. A read stops after policy; a change uses all six and ends sealed in the audit log. */
export const stagesFor = (unit) => STAGE_IDS.map((id) => ({ id, needed: unit.effect !== 'read' || ['ask', 'route', 'policy'].includes(id) }))

export const fillText = (template, values = {}) => String(template).replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''))

/** Progress for a badge or a workspace: how many of its units have been run, from the run record. */
export const coverage = (units, runs) => {
  const ran = units.filter((unit) => runs[unit.id]?.phase === 'done' || runs[unit.id]?.phase === 'declined').length
  return { ran, total: units.length, share: units.length ? ran / units.length : 0 }
}
