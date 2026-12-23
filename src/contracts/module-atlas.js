/**
 * Module atlas: the hand-kept half of the module-by-role matrix (docs/plans/MODULE-ATLAS-DESIGN.md).
 *
 * scripts/build-module-atlas.mjs joins these tables with the registries that already exist (module designs, the suite's
 * role modules, the platform's workspace scopes, the demo's persona visibility) and with a snapshot of plan.json, and
 * writes src/contracts/module-atlas.generated.json. Product code reads only that generated file.
 *
 * Canonical atlas roles are the pilot role ids (ROLE_DIRECTORY), plus the few roles that exist in a design, on the
 * platform or in the demo but have no pilot role yet (EXTRA_ATLAS_ROLES). Every other role name resolves to them through
 * the display projections below. Decision 5.2.28 records source-qualified canonical permission/job identities in
 * pilot-roles.js. Atlas columns are UI experiences, not permission equivalences: admissions-reader/director,
 * safety-responder/lead and registrar/policy-reviewer must stay distinct for authorization.
 */

/** A route that serves more than one module (a home page, the policy studio, a student's own requests or privacy). */
export const CROSS_MODULE = 'cross-module'

/** The seven cell states, best first. A cell with a contextual journey or a deliberate exclusion has no screen, and says so. */
export const ATLAS_CELL_STATES = Object.freeze([
  Object.freeze({ id: 'live-api', glyph: '●', label: 'Live on platform API' }),
  Object.freeze({ id: 'pilot-fixture', glyph: '◐', label: 'Pilot screen, fixture data' }),
  Object.freeze({ id: 'demo-only', glyph: '◇', label: 'Demo only' }),
  Object.freeze({ id: 'contextual-journey', glyph: '◈', label: 'No screen · answered in the shared Ask' }),
  Object.freeze({ id: 'excluded', glyph: '⊘', label: 'No screen · deliberately excluded' }),
  Object.freeze({ id: 'no-screen-open-work', glyph: '○', label: 'Access, no screen · open steps' }),
  Object.freeze({ id: 'gap', glyph: '!', label: 'Gap · no step covers it' }),
])

/** Roles with no pilot role yet. Each is named by a design, a platform role or a demo persona. */
export const EXTRA_ATLAS_ROLES = Object.freeze({
  prospect: 'Prospect (guest)',
  'health-staff': 'Health staff',
  'compliance-officer': 'Compliance officer',
  proxy: 'Parent or guardian (proxy)',
  provost: 'Provost',
  cfo: 'CFO',
  staff: 'Staff (general)',
})

/** Column groups, in display order. Every canonical role appears exactly once. */
export const ATLAS_ROLE_FAMILIES = Object.freeze([
  Object.freeze({ id: 'learners', label: 'Learners', roles: Object.freeze(['student', 'applicant', 'prospect']) }),
  Object.freeze({ id: 'academic', label: 'Academic', roles: Object.freeze(['advisor', 'educator', 'registrar', 'curriculum-lead', 'curriculum-committee', 'dean', 'catalog-manager', 'scheduler']) }),
  Object.freeze({ id: 'front-door', label: 'Front door', roles: Object.freeze(['admissions', 'recruiter', 'enrollment-manager', 'talent-lead']) }),
  Object.freeze({ id: 'money', label: 'Money', roles: Object.freeze(['aid', 'aid-reviewer', 'aid-director', 'student-accounts']) }),
  Object.freeze({ id: 'services-campus', label: 'Services and campus', roles: Object.freeze(['support-coach', 'id-office', 'health-staff', 'housing-coordinator', 'dining-manager', 'parking-manager', 'safety-responder', 'events-moderator', 'student-affairs']) }),
  Object.freeze({ id: 'institution', label: 'Institution and governance', roles: Object.freeze(['staff', 'admin', 'department-admin', 'access-admin', 'policy', 'auditor', 'compliance-officer', 'executive', 'provost', 'cfo', 'institutional-research', 'data-steward', 'proxy']) }),
])

/** Labels for designed modules that the demo does not show as a top-level module. */
export const ATLAS_MODULE_LABELS = Object.freeze({
  catalog: 'Course catalog',
  'schedule-optimizer': 'Schedule optimizer',
  'student-aid': 'Student aid',
  'aid-eligibility': 'Aid eligibility',
  'campus-life': 'Campus life',
  'review-workspace': 'Review workspace',
})

/** Which module each pilot route serves, for every route of every role in suiteModules. */
export const ROUTE_MODULES = Object.freeze({
  student: Object.freeze({ home: CROSS_MODULE, housing: 'dorms', schedule: 'registration', registration: 'registration', requests: CROSS_MODULE, progress: 'academics', money: 'finances', 'academic-support': 'support', trust: CROSS_MODULE, profile: 'people', map: 'campus-life', browse: 'catalog', compare: 'catalog' }),
  advisor: Object.freeze({ inbox: 'academics', browse: 'catalog', compare: 'catalog' }),
  policy: Object.freeze({ 'policy-home': CROSS_MODULE, studio: CROSS_MODULE, 'policy-library': CROSS_MODULE, 'policy-drafts': CROSS_MODULE, 'policy-simulation': CROSS_MODULE, 'policy-findings': CROSS_MODULE, 'policy-review': CROSS_MODULE, 'policy-history': CROSS_MODULE }),
  registrar: Object.freeze({ inbox: 'registration', studio: CROSS_MODULE, enrollment: 'enrollment', questions: CROSS_MODULE, 'record-corrections': 'records', 'publication-gate': 'catalog', 'scenario-gate': 'schedule-optimizer' }),
  auditor: Object.freeze({ audit: 'compliance' }),
  admin: Object.freeze({ ops: 'operations', studio: CROSS_MODULE }),
  executive: Object.freeze({ forecast: 'reports', 'report-subscriptions': 'reports' }),
  applicant: Object.freeze({ journey: 'admissions', notices: 'admissions' }),
  admissions: Object.freeze({ applications: 'admissions' }),
  aid: Object.freeze({ aid: 'student-aid', 'aid-appeals': 'student-aid' }),
  recruiter: Object.freeze({ pipeline: 'recruiting', campaigns: 'recruiting', targets: 'recruiting', cohorts: 'recruiting' }),
  'enrollment-manager': Object.freeze({ inbox: 'enrollment', targets: 'recruiting' }),
  'talent-lead': Object.freeze({ inbox: 'recruiting', targets: 'recruiting' }),
  'curriculum-lead': Object.freeze({ revisions: 'programs', impact: 'programs', 'program-reviews': 'programs', rules: 'programs' }),
  'curriculum-committee': Object.freeze({ inbox: 'programs', rules: 'programs' }),
  dean: Object.freeze({ inbox: 'programs', rules: 'programs' }),
  'catalog-manager': Object.freeze({ releases: 'catalog', 'source-review': 'catalog', 'publication-gate': 'catalog' }),
  scheduler: Object.freeze({ 'scheduler-home': 'schedule-optimizer', scenario: 'schedule-optimizer', inbox: 'schedule-optimizer', 'scenario-gate': 'schedule-optimizer' }),
  educator: Object.freeze({ classes: 'records', gradebook: 'records', 'grade-intake': 'records', 'grade-history': 'records', 'class-setup': 'records' }),
  'aid-reviewer': Object.freeze({ eligibility: 'aid-eligibility', 'aid-exceptions': 'student-aid', 'aid-disbursement': 'student-aid', 'aid-multi-year': 'student-aid', 'aid-terms': 'student-aid', 'impact-gate': 'aid-eligibility' }),
  'aid-director': Object.freeze({ inbox: 'student-aid', 'impact-gate': 'aid-eligibility', eligibility: 'aid-eligibility', 'aid-terms': 'student-aid' }),
  'student-accounts': Object.freeze({ accounts: 'finances', reconciliation: 'finances', 'plan-check': 'finances', 'plan-terms': 'finances' }),
  'support-coach': Object.freeze({ caseload: 'support', routing: 'support' }),
  'id-office': Object.freeze({ credentials: 'student-id', production: 'student-id' }),
  'department-admin': Object.freeze({ access: 'people', inbox: 'people', separation: 'people', reviews: 'people' }),
  'access-admin': Object.freeze({ inbox: 'people', access: 'people', separation: 'people', reviews: 'people' }),
  'housing-coordinator': Object.freeze({ 'housing-home': 'dorms', housing: 'dorms' }),
  'dining-manager': Object.freeze({ dining: 'food-plans' }),
  'parking-manager': Object.freeze({ parking: 'parking' }),
  'safety-responder': Object.freeze({ safety: 'safety' }),
  'events-moderator': Object.freeze({ announcements: 'campus-life', events: 'campus-life', moderation: 'campus-life' }),
  'student-affairs': Object.freeze({ inbox: 'campus-life', announcements: 'campus-life', moderation: 'campus-life' }),
  'institutional-research': Object.freeze({ designer: 'reports', library: 'reports', metrics: 'reports' }),
  'data-steward': Object.freeze({ inbox: 'reports', library: 'reports', metrics: 'reports' }),
})

/**
 * Platform role -> atlas roles, in addition to PILOT_PLATFORM_ROLES (src/contracts/pilot-roles.js), which the builder
 * reads first. An entry here never repeats a pair that map already gives. A canonical role's platform scope is the
 * union of the workspaces of every platform role that resolves to it.
 */
export const ATLAS_PLATFORM_ROLE_ALIASES = Object.freeze({
  student: Object.freeze(['student']),
  proxy: Object.freeze(['proxy']),
  advisor: Object.freeze(['advisor']),
  registrar: Object.freeze(['registrar']),
  'policy-reviewer': Object.freeze(['registrar']),
  'policy-author': Object.freeze(['policy']),
  auditor: Object.freeze(['auditor']),
  'institution-admin': Object.freeze(['admin']),
  executive: Object.freeze(['executive']),
  provost: Object.freeze(['provost']),
  cfo: Object.freeze(['cfo']),
  financial_aid_reviewer: Object.freeze(['aid']),
  'aid-director': Object.freeze(['aid-director']),
  'student-accounts': Object.freeze(['student-accounts']),
  'department-admin': Object.freeze(['department-admin']),
  'safety-lead': Object.freeze(['safety-responder']),
  staff: Object.freeze(['staff']),
  'admissions-reader': Object.freeze(['admissions']),
  'admissions-director': Object.freeze(['admissions']),
  recruiter: Object.freeze(['recruiter']),
  'talent-lead': Object.freeze(['talent-lead']),
  'enrollment-manager': Object.freeze(['enrollment-manager']),
  'curriculum-lead': Object.freeze(['curriculum-lead']),
  'curriculum-committee': Object.freeze(['curriculum-committee']),
  dean: Object.freeze(['dean']),
  'catalog-manager': Object.freeze(['catalog-manager']),
  scheduler: Object.freeze(['scheduler']),
  'health-staff': Object.freeze(['health-staff']),
  'institutional-research': Object.freeze(['institutional-research']),
  'data-steward': Object.freeze(['data-steward']),
})

/** Platform roles that are not people, so they have no atlas column. */
export const NON_PERSON_PLATFORM_ROLES = Object.freeze({
  service: 'A domain service reporting events, not a person.',
})

/** Display projections and legacy source-name compatibility; these never assign runtime permissions. */
export const DESIGN_PERSONA_ALIASES = Object.freeze({
  'admissions-reader': Object.freeze(['admissions']),
  'admissions-director': Object.freeze(['admissions']),
  'admitted-student': Object.freeze(['applicant']),
  financial_aid_reviewer: Object.freeze(['aid', 'aid-reviewer']),
  'housing-staff': Object.freeze(['housing-coordinator']),
  'dining-staff': Object.freeze(['dining-manager']),
  'parking-office': Object.freeze(['parking-manager']),
  'safety-officer': Object.freeze(['safety-responder']),
  'operations-manager': Object.freeze(['admin']),
  'institution-admin': Object.freeze(['admin']),
})

/** The demo's roles (policy-engine ROLE_PROFILES) -> atlas roles. A demo module is credited to the role that grants it. */
export const DEMO_ROLE_ALIASES = Object.freeze({
  guest: Object.freeze(['prospect']),
  recruit: Object.freeze(['applicant']),
  enrollee: Object.freeze(['applicant']),
  'student-full': Object.freeze(['student']),
  'student-part': Object.freeze(['student']),
  staff: Object.freeze(['staff']),
  educator: Object.freeze(['educator']),
  'institution-admin': Object.freeze(['admin']),
})

const journey = (unit, steps, build, evidence) => Object.freeze({ kind: 'journey', unit, steps: Object.freeze(steps), build, evidence: Object.freeze(evidence) })
const exclusion = (kind, steps, reason) => Object.freeze({ kind, steps: Object.freeze(steps), reason })
const STATUS_EVIDENCE = ['packages/ui-kernel/src/read-presenters.js', 'packages/ui-kernel/src/contextual-read-host.test.js', 'packages/platform-server/src/serve-wiring.test.js', 'packages/platform-server/src/journey-access-matrix.test.js']
const OFFER_EVIDENCE = ['packages/ui-kernel/src/read-presenters.js', 'packages/platform-server/src/enrollment-offer-reads.test.js', 'packages/platform-server/src/serve-wiring.test.js', 'packages/platform-server/src/journey-access-matrix.test.js']
const PROGRAM_EVIDENCE = ['packages/ui-kernel/src/read-presenters.js', 'packages/platform-server/src/serve-wiring.test.js', 'packages/platform-server/src/journey-access-matrix.test.js']

/**
 * The delivery or exclusion recorded for each cell that has no screen and was decided in steps 8.9.2-8.9.13 and 8.21.3-8.21.8.
 * A journey is a read in the shared Ask and result area (ui-kernel read presenters) that a real role can complete; an exclusion or a
 * handoff is a decision not to give the role a screen or an entitlement. Neither is a screen: the state a cell shows is still derived
 * from the registered served routes first (see `atlasCellState`), so a cell that has a screen or a demo keeps that state.
 * `build` is the step that delivered the journey; `evidence` lists files that exist and are checked by the atlas test.
 */
export const ATLAS_COVERAGE = Object.freeze({
  'admissions|student': journey('highered.admissions.application-status', ['8.9.2'], '8.9.14', [...STATUS_EVIDENCE, 'packages/ui-student/src/status-browser.test.js']),
  'admissions|registrar': journey('highered.admissions.application-status', ['8.9.3'], '8.9.14', [...STATUS_EVIDENCE, 'packages/ui-registrar/src/status-browser.test.js']),
  'enrollment|advisor': journey('highered.enrollment.offer', ['8.9.7'], '8.9.15', [...OFFER_EVIDENCE, 'packages/ui-advisor/src/offer-browser.test.js']),
  'enrollment|admissions': journey('highered.enrollment.offer', ['8.9.8'], '8.9.15', [...OFFER_EVIDENCE, 'packages/ui-admissions/src/offer-browser.test.js']),
  'programs|student': journey('highered.programs.program-details', ['8.21.3'], '8.21.9', [...PROGRAM_EVIDENCE, 'packages/ui-student/src/program-browser.test.js']),
  'programs|advisor': journey('highered.programs.program-details', ['8.21.4'], '8.21.9', [...PROGRAM_EVIDENCE, 'packages/ui-advisor/src/program-browser.test.js']),
  'programs|registrar': journey('highered.programs.program-details', ['8.21.5'], '8.21.9', [...PROGRAM_EVIDENCE, 'packages/ui-registrar/src/program-browser.test.js']),
  'programs|catalog-manager': journey('highered.programs.program-details', ['8.21.6'], '8.21.9', [...PROGRAM_EVIDENCE, 'packages/ui-catalog/src/program-browser.test.js']),
  'admissions|admin': exclusion('handoff', ['8.9.4', '8.9.5'], 'No admissions screen or entitlement for the operations or access job; the Operations and People context stays, and access is whatever published policy grants.'),
  'admissions|proxy': exclusion('exclusion', ['8.9.6'], 'Beta proxy suite-UI exclusion (8.1.8); the consent-bound read API remains, with no student alias, proposal or shell.'),
  'enrollment|aid': exclusion('exclusion', ['8.9.9'], 'Enrollment records and a screen are excluded for aid; authorized aid summary and eligibility context remain.'),
  'enrollment|aid-reviewer': exclusion('exclusion', ['8.9.10'], 'Same canonical financial_aid_reviewer boundary as aid; no enrollment offer facts or decision control.'),
  'enrollment|admin': exclusion('handoff', ['8.9.11', '8.9.12'], 'No enrollment screen or entitlement for the operations or access job; the existing Operations and People context stays.'),
  'enrollment|proxy': exclusion('exclusion', ['8.9.13'], 'Beta proxy suite-UI exclusion (8.1.8); the consent-bound delegated read API remains, with no shell.'),
  'programs|admin': exclusion('handoff', ['8.21.7'], 'No programs screen, private AI context or curriculum entitlement for the People or access job; a demo screen, if any, keeps its own state.'),
  'programs|proxy': exclusion('exclusion', ['8.21.8'], 'Beta proxy suite-UI exclusion; the relationship and consent-bound read-only API remains.'),
})

/** The step that moves each pilot package onto the platform API. */
export const PILOT_API_STEPS = Object.freeze({
  'ui-student': '5.2.1',
  'ui-advisor': '5.2.1',
  'ui-registrar': '7.6.1',
  'ui-policy': '5.2.8',
  'ui-auditor': '5.2.9',
  'ui-operations': '5.2.10',
  'ui-executive': '5.2.11',
  'ui-applicant': '5.2.12',
  'ui-admissions': '5.2.13',
  'ui-aid': '5.2.14',
  'ui-services': '5.2.15',
  'ui-campus': '5.2.16',
  'ui-recruiting': '5.2.17',
  'ui-programs': '5.2.18',
  'ui-catalog': '5.2.19',
  'ui-scheduler': '5.2.20',
  'ui-educator': '8.81.7',
  'ui-money': '5.2.21',
  'ui-reports': '5.2.22',
})

/** Every canonical atlas role id, in column order. */
export const atlasRoleIds = () => ATLAS_ROLE_FAMILIES.flatMap((family) => family.roles)

/**
 * One cell's state, best first. `hasScreen` and `demo` come from the registries; `apiComplete` and `openSteps` from the
 * plan snapshot. Returns null for a cell no source puts the role in.
 */
export const atlasCellState = ({ hasScreen, apiComplete, demo, access, designed, openSteps, coverage }) => {
  if (hasScreen) return apiComplete ? 'live-api' : 'pilot-fixture'
  if (demo) return 'demo-only'
  // A recorded journey or exclusion is evidence, not a screen: it never outranks a real screen or a demo, and it is shown as its own state.
  if (coverage === 'journey') return 'contextual-journey'
  if (coverage === 'exclusion' || coverage === 'handoff') return 'excluded'
  if (access || designed) return openSteps > 0 ? 'no-screen-open-work' : 'gap'
  return null
}

const resolveWith = (table, canonical) => (name) => {
  if (canonical.has(name)) return [name]
  return [...(table[name] || [])]
}

/**
 * Problems with the tables, given the names the registries really use. Empty when every route is classified to a
 * designed module or CROSS_MODULE, and every role name in every source resolves to a canonical atlas role.
 */
export const atlasCoverageErrors = ({ cellKeys, states, planSteps, fileExists }) => {
  const errors = []
  const status = new Map(planSteps.map((step) => [step.id, step.status]))
  for (const [key, entry] of Object.entries(ATLAS_COVERAGE)) {
    if (!cellKeys.includes(key)) errors.push(`coverage names ${key}, which is not an atlas cell`)
    for (const id of entry.steps) if (status.get(id) !== 'complete') errors.push(`coverage for ${key} relies on step ${id}, which is ${status.get(id) ?? 'not in the plan'}, not complete`)
    if (entry.kind === 'journey') {
      if (!entry.unit || !entry.build || status.get(entry.build) !== 'complete') errors.push(`journey ${key} names no complete build step`)
      if (!entry.evidence.length) errors.push(`journey ${key} lists no evidence`)
      for (const file of entry.evidence) if (!fileExists(file)) errors.push(`journey ${key} evidence ${file} does not exist`)
    } else if (!entry.reason || entry.reason.length < 20) errors.push(`${entry.kind} ${key} gives no reason`)
    // Evidence is never a promotion: a cell with a screen or a demo keeps that state.
    const state = states[key]
    if (state && !['contextual-journey', 'excluded', 'demo-only', 'live-api', 'pilot-fixture'].includes(state)) errors.push(`covered cell ${key} shows state ${state}`)
  }
  return errors
}

export const atlasMappingErrors = ({ moduleIds, suiteRoutes, directoryRoles, designPersonas, platformRoles, pilotPlatformRoles, demoRoles, demoModuleIds, suitePackages = {}, planStepIds }) => {
  const errors = []
  const canonical = new Set(atlasRoleIds())
  const modules = new Set(moduleIds)

  const seen = new Set()
  for (const family of ATLAS_ROLE_FAMILIES) for (const role of family.roles) {
    if (seen.has(role)) errors.push(`role ${role} appears in more than one family`)
    seen.add(role)
    if (!directoryRoles.includes(role) && !EXTRA_ATLAS_ROLES[role]) errors.push(`role ${role} is neither a pilot role nor an extra atlas role`)
  }
  for (const role of directoryRoles) if (!canonical.has(role)) errors.push(`pilot role ${role} has no atlas family`)
  for (const role of Object.keys(EXTRA_ATLAS_ROLES)) {
    if (!canonical.has(role)) errors.push(`extra role ${role} has no atlas family`)
    if (directoryRoles.includes(role)) errors.push(`extra role ${role} is already a pilot role`)
  }

  for (const [role, routes] of Object.entries(suiteRoutes)) {
    const table = ROUTE_MODULES[role]
    if (!table) { errors.push(`suite role ${role} has no route table`); continue }
    for (const route of routes) {
      const target = table[route]
      if (target === undefined) errors.push(`route ${role}/${route} is not classified`)
      else if (target !== CROSS_MODULE && !modules.has(target)) errors.push(`route ${role}/${route} names unknown module ${target}`)
    }
    for (const route of Object.keys(table)) if (!routes.includes(route)) errors.push(`route ${role}/${route} is classified but does not exist`)
  }
  for (const role of Object.keys(ROUTE_MODULES)) if (!suiteRoutes[role]) errors.push(`route table for ${role}, which is not a suite role`)

  const designResolve = resolveWith(DESIGN_PERSONA_ALIASES, canonical)
  for (const persona of designPersonas) if (!designResolve(persona).length) errors.push(`design persona ${persona} does not resolve to an atlas role`)
  for (const [alias, targets] of Object.entries(DESIGN_PERSONA_ALIASES)) for (const target of targets) if (!canonical.has(target)) errors.push(`design alias ${alias} names unknown role ${target}`)

  for (const role of platformRoles) {
    if (NON_PERSON_PLATFORM_ROLES[role]) continue
    const viaPilot = Object.entries(pilotPlatformRoles).filter(([, mapped]) => mapped.includes(role)).map(([pilot]) => pilot)
    if (!viaPilot.length && !ATLAS_PLATFORM_ROLE_ALIASES[role]) errors.push(`platform role ${role} does not resolve to an atlas role`)
  }
  for (const [role, targets] of Object.entries(ATLAS_PLATFORM_ROLE_ALIASES)) {
    if (!platformRoles.includes(role)) errors.push(`platform alias ${role} is not a platform role`)
    for (const target of targets) {
      if (!canonical.has(target)) errors.push(`platform alias ${role} names unknown role ${target}`)
      if ((pilotPlatformRoles[target] || []).includes(role)) errors.push(`platform alias ${role} -> ${target} repeats PILOT_PLATFORM_ROLES`)
    }
  }

  for (const role of demoRoles) if (!(DEMO_ROLE_ALIASES[role] || []).length) errors.push(`demo role ${role} does not resolve to an atlas role`)
  for (const role of Object.keys(DEMO_ROLE_ALIASES)) if (!demoRoles.includes(role)) errors.push(`demo alias ${role} is not a demo role`)
  for (const [alias, targets] of Object.entries(DEMO_ROLE_ALIASES)) for (const target of targets) if (!canonical.has(target)) errors.push(`demo alias ${alias} names unknown role ${target}`)

  for (const id of moduleIds) if (!demoModuleIds.includes(id) && !ATLAS_MODULE_LABELS[id]) errors.push(`module ${id} has no label`)
  for (const id of Object.keys(ATLAS_MODULE_LABELS)) if (!modules.has(id)) errors.push(`label for unknown module ${id}`)

  for (const [pkg, step] of Object.entries(PILOT_API_STEPS)) if (planStepIds && !planStepIds.includes(step)) errors.push(`platform API step ${step} for ${pkg} is not in the plan`)
  for (const pkg of new Set(Object.values(suitePackages))) if (!PILOT_API_STEPS[pkg]) errors.push(`suite package ${pkg} has no platform API step`)
  return errors
}

/** The plan workstream that holds one UI development epic per catalog package. */
export const UI_DEVELOPMENT_WORKSTREAM_TITLE = 'UI development'

/**
 * Catalog packages that render screens or UI components of their own, as recorded by the UI reviews (steps 8.x.1).
 * Every other package renders no UI; its screens, if any, live in the packages that serve its module.
 * Local-only tooling (see isLocalOnlyPackage) is never named here or in the generated contract.
 */
export const UI_RENDERING_PACKAGES = Object.freeze([
  'campus-life', 'catalog', 'feedback', 'file-ingestion-manager', 'flow-designer', 'map-views', 'module-atlas', 'pmo',
  'root-app', 'setup-orchestrator', 'shared-personalization', 'shared-ui', 'student-portal', 'suite-showcase',
  'ui-admissions', 'ui-advisor', 'ui-aid', 'ui-applicant', 'ui-auditor', 'ui-campus', 'ui-catalog', 'ui-catalog-browse', 'ui-educator', 'ui-executive',
  'ui-governance', 'ui-health', 'ui-kernel', 'ui-lifecycle', 'ui-money', 'ui-operations', 'ui-policy', 'ui-programs',
  'ui-workflow', 'ui-prototype', 'ui-recruiting', 'ui-registrar', 'ui-reports', 'ui-requests', 'ui-scheduler', 'ui-services',
  'ui-student', 'ui-suite',
])

/**
 * A catalog package that only runs on a developer's machine: tooling with no dev surface. It is never built or
 * deployed, so the atlas (which ships in the suite) leaves it out; its UI epic is still a known package.
 */
export const isLocalOnlyPackage = (pkg) => pkg.kind === 'tooling' && !pkg.dev

/**
 * The package each UI development epic belongs to: the single module of the epic's first step.
 * `epics` is [{ id, title, steps: [{ modules }] }] from the UI development workstream.
 */
// Cross-package delivery initiatives supplement the canonical per-package UI epics.
// Their steps still contribute to package status and the plan overlay.
export const CROSS_PACKAGE_UI_EPICS = Object.freeze(['8.77', '8.78', '8.79', '8.81'])
export const isPackageUiEpic = (epic) => !CROSS_PACKAGE_UI_EPICS.includes(epic.id)

export const uiEpicPackage = (epic) => {
  const modules = epic.steps?.[0]?.modules || []
  return modules.length === 1 ? modules[0] : null
}

/**
 * Problems joining catalog packages to UI development epics. Empty when every package has exactly one epic.
 * `pendingPackageIds` are packages an open step is creating (scope.extra declares exactly packages/<id>/**; the PMO's
 * pendingPackages in packages/pmo/src/pending-packages.js decides, and scripts/build-module-atlas.mjs passes them). An
 * epic may name a pending package before it exists; it is not required to have an epic until it is a catalog package.
 */
export const atlasPackageErrors = ({ packageIds, epics, pendingPackageIds = [] }) => {
  const errors = []
  const known = new Set(packageIds)
  const pending = new Set(pendingPackageIds.filter((pkg) => !known.has(pkg)))
  const epicsOf = {}
  for (const epic of epics.filter(isPackageUiEpic)) {
    const pkg = uiEpicPackage(epic)
    if (!pkg) { errors.push(`UI epic ${epic.id} does not name exactly one package in its first step`); continue }
    if (!known.has(pkg) && !pending.has(pkg)) errors.push(`UI epic ${epic.id} names unknown package ${pkg}`)
    ;(epicsOf[pkg] ||= []).push(epic.id)
  }
  for (const pkg of packageIds) {
    if (!epicsOf[pkg]) errors.push(`package ${pkg} has no UI development epic`)
    else if (epicsOf[pkg].length > 1) errors.push(`package ${pkg} has more than one UI development epic: ${epicsOf[pkg].join(', ')}`)
  }
  for (const pkg of pending) {
    if (epicsOf[pkg]?.length > 1) errors.push(`pending package ${pkg} has more than one UI development epic: ${epicsOf[pkg].join(', ')}`)
  }
  for (const pkg of UI_RENDERING_PACKAGES) if (!known.has(pkg)) errors.push(`UI rendering package ${pkg} is not a catalog package`)
  return errors
}
