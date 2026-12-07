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

/** The five cell states, best first. */
export const ATLAS_CELL_STATES = Object.freeze([
  Object.freeze({ id: 'live-api', glyph: '●', label: 'Live on platform API' }),
  Object.freeze({ id: 'pilot-fixture', glyph: '◐', label: 'Pilot screen, fixture data' }),
  Object.freeze({ id: 'demo-only', glyph: '◇', label: 'Demo only' }),
  Object.freeze({ id: 'no-screen-open-work', glyph: '○', label: 'Access, no screen · open steps' }),
  Object.freeze({ id: 'gap', glyph: '!', label: 'Gap · no step covers it' }),
])

/** Roles with no pilot role yet. Each is named by a design, a platform role or a demo persona. */
export const EXTRA_ATLAS_ROLES = Object.freeze({
  prospect: 'Prospect (guest)',
  educator: 'Educator',
  'health-staff': 'Health staff',
  'compliance-officer': 'Compliance officer',
  proxy: 'Proxy (family)',
  staff: 'Staff (general)',
})

/** Column groups, in display order. Every canonical role appears exactly once. */
export const ATLAS_ROLE_FAMILIES = Object.freeze([
  Object.freeze({ id: 'learners', label: 'Learners', roles: Object.freeze(['student', 'applicant', 'prospect']) }),
  Object.freeze({ id: 'academic', label: 'Academic', roles: Object.freeze(['advisor', 'educator', 'registrar', 'curriculum-lead', 'curriculum-committee', 'dean', 'catalog-manager', 'scheduler']) }),
  Object.freeze({ id: 'front-door', label: 'Front door', roles: Object.freeze(['admissions', 'recruiter', 'enrollment-manager', 'talent-lead']) }),
  Object.freeze({ id: 'money', label: 'Money', roles: Object.freeze(['aid', 'aid-reviewer', 'aid-director', 'student-accounts']) }),
  Object.freeze({ id: 'services-campus', label: 'Services and campus', roles: Object.freeze(['support-coach', 'id-office', 'health-staff', 'housing-coordinator', 'dining-manager', 'parking-manager', 'safety-responder', 'events-moderator', 'student-affairs']) }),
  Object.freeze({ id: 'institution', label: 'Institution and governance', roles: Object.freeze(['staff', 'admin', 'department-admin', 'access-admin', 'policy', 'auditor', 'compliance-officer', 'executive', 'institutional-research', 'data-steward', 'proxy']) }),
])

/** Labels for designed modules that the demo does not show as a top-level module. */
export const ATLAS_MODULE_LABELS = Object.freeze({
  catalog: 'Course catalog',
  'schedule-optimizer': 'Schedule optimizer',
  'student-aid': 'Student aid',
  'aid-eligibility': 'Aid eligibility',
  'campus-life': 'Campus life',
})

/** Which module each pilot route serves, for every route of every role in suiteModules. */
export const ROUTE_MODULES = Object.freeze({
  student: Object.freeze({ home: CROSS_MODULE, schedule: 'registration', requests: CROSS_MODULE, progress: 'academics', money: 'finances', 'academic-support': 'support', trust: CROSS_MODULE, profile: 'people' }),
  advisor: Object.freeze({ inbox: 'academics' }),
  policy: Object.freeze({ studio: CROSS_MODULE, 'policy-library': CROSS_MODULE, 'policy-drafts': CROSS_MODULE, 'policy-simulation': CROSS_MODULE, 'policy-findings': CROSS_MODULE, 'policy-review': CROSS_MODULE, 'policy-history': CROSS_MODULE }),
  registrar: Object.freeze({ inbox: 'registration', studio: CROSS_MODULE, enrollment: 'enrollment', 'record-corrections': 'records', 'publication-gate': 'catalog', 'scenario-gate': 'schedule-optimizer' }),
  auditor: Object.freeze({ audit: 'compliance' }),
  admin: Object.freeze({ ops: 'operations', studio: CROSS_MODULE }),
  executive: Object.freeze({ forecast: 'reports', 'report-subscriptions': 'reports' }),
  applicant: Object.freeze({ journey: 'admissions', notices: 'admissions' }),
  admissions: Object.freeze({ applications: 'admissions' }),
  aid: Object.freeze({ aid: 'student-aid', 'aid-appeals': 'student-aid' }),
  recruiter: Object.freeze({ pipeline: 'recruiting', campaigns: 'recruiting', targets: 'recruiting' }),
  'enrollment-manager': Object.freeze({ inbox: 'enrollment', targets: 'recruiting' }),
  'talent-lead': Object.freeze({ inbox: 'recruiting', targets: 'recruiting' }),
  'curriculum-lead': Object.freeze({ revisions: 'programs', impact: 'programs', 'program-reviews': 'programs', rules: 'programs' }),
  'curriculum-committee': Object.freeze({ inbox: 'programs', rules: 'programs' }),
  dean: Object.freeze({ inbox: 'programs', rules: 'programs' }),
  'catalog-manager': Object.freeze({ releases: 'catalog', 'source-review': 'catalog', 'publication-gate': 'catalog' }),
  scheduler: Object.freeze({ scenario: 'schedule-optimizer', inbox: 'schedule-optimizer', 'scenario-gate': 'schedule-optimizer' }),
  'aid-reviewer': Object.freeze({ eligibility: 'aid-eligibility', 'aid-exceptions': 'student-aid', 'aid-disbursement': 'student-aid', 'aid-multi-year': 'student-aid', 'aid-terms': 'student-aid', 'impact-gate': 'aid-eligibility' }),
  'aid-director': Object.freeze({ inbox: 'student-aid', 'impact-gate': 'aid-eligibility', eligibility: 'aid-eligibility', 'aid-terms': 'student-aid' }),
  'student-accounts': Object.freeze({ accounts: 'finances', reconciliation: 'finances', 'plan-check': 'finances', 'plan-terms': 'finances' }),
  'support-coach': Object.freeze({ caseload: 'support', routing: 'support' }),
  'id-office': Object.freeze({ credentials: 'student-id', production: 'student-id' }),
  'department-admin': Object.freeze({ access: 'people', inbox: 'people', separation: 'people', reviews: 'people' }),
  'access-admin': Object.freeze({ inbox: 'people', access: 'people', separation: 'people', reviews: 'people' }),
  'housing-coordinator': Object.freeze({ housing: 'dorms' }),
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
  'ui-money': '5.2.21',
  'ui-reports': '5.2.22',
})

/** Every canonical atlas role id, in column order. */
export const atlasRoleIds = () => ATLAS_ROLE_FAMILIES.flatMap((family) => family.roles)

/**
 * One cell's state, best first. `hasScreen` and `demo` come from the registries; `apiComplete` and `openSteps` from the
 * plan snapshot. Returns null for a cell no source puts the role in.
 */
export const atlasCellState = ({ hasScreen, apiComplete, demo, access, designed, openSteps }) => {
  if (hasScreen) return apiComplete ? 'live-api' : 'pilot-fixture'
  if (demo) return 'demo-only'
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
  'campus-life', 'catalog', 'feedback', 'file-ingestion-manager', 'flow-designer', 'map-views', 'pmo',
  'root-app', 'setup-orchestrator', 'shared-personalization', 'shared-ui', 'suite-showcase',
  'ui-admissions', 'ui-advisor', 'ui-aid', 'ui-applicant', 'ui-auditor', 'ui-campus', 'ui-catalog', 'ui-executive',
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
export const uiEpicPackage = (epic) => {
  const modules = epic.steps?.[0]?.modules || []
  return modules.length === 1 ? modules[0] : null
}

/**
 * Problems joining catalog packages to UI development epics. Empty when every package has exactly one epic.
 * `pendingPackageIds` are packages an open step is creating (scope.extra declares exactly packages/<id>/**; the PMO's
 * pendingPackages in packages/pmo/src/pending-packages.js decides, and scripts/build-module-atlas.mjs passes them). An
 * epic may name a pending package before it exists; it is not required to have an epic until it is a catalog package.
 * `retiredPackageIds` are packages the project retired (its moduleRenames): their UI epic stays in the plan as history and is
 * skipped rather than reported as an unknown package.
 */
export const atlasPackageErrors = ({ packageIds, epics, pendingPackageIds = [], retiredPackageIds = [] }) => {
  const errors = []
  const known = new Set(packageIds)
  const pending = new Set(pendingPackageIds.filter((pkg) => !known.has(pkg)))
  const retired = new Set(retiredPackageIds.filter((pkg) => !known.has(pkg)))
  const epicsOf = {}
  for (const epic of epics) {
    const pkg = uiEpicPackage(epic)
    if (!pkg) { errors.push(`UI epic ${epic.id} does not name exactly one package in its first step`); continue }
    if (retired.has(pkg)) continue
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
