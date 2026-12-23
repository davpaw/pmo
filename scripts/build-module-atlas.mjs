// Builds src/contracts/module-atlas.generated.json: every designed module by every atlas role, joined from the module
// designs, the suite's role modules, the platform's workspace scopes, the demo's persona visibility and a snapshot of
// packages/pmo/data/plan.json, plus every catalog package (packages/pmo/data/catalog.generated.json) with its UI development
// epic. See docs/plans/MODULE-ATLAS-DESIGN.md.
//
//   node scripts/build-module-atlas.mjs                     write the file
//   node scripts/build-module-atlas.mjs --check             fail when the file differs from the sources, plan included
//   node scripts/build-module-atlas.mjs --check --registries fail when the registry part differs; the plan snapshot is
//                                                            only checked for steps that no longer exist (npm test)
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MODULE_DESIGNS } from '../src/contracts/module-designs.js'
import { DEMO_SERVICE_GRANTS } from '../src/contracts/access-policy.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../src/contracts/gw-mcp-work-units.js'
import { PILOT_PLATFORM_ROLES } from '../src/contracts/pilot-roles.js'
import {
  ATLAS_MODULE_LABELS, ATLAS_PLATFORM_ROLE_ALIASES, ATLAS_ROLE_FAMILIES, CROSS_MODULE, DEMO_ROLE_ALIASES, DESIGN_PERSONA_ALIASES,
  EXTRA_ATLAS_ROLES, NON_PERSON_PLATFORM_ROLES, PILOT_API_STEPS, ROUTE_MODULES, UI_DEVELOPMENT_WORKSTREAM_TITLE, UI_RENDERING_PACKAGES,
  ATLAS_CELL_STATES, ATLAS_COVERAGE, atlasCellState, atlasCoverageErrors, atlasMappingErrors, atlasPackageErrors, atlasRoleIds, isLocalOnlyPackage, isPackageUiEpic, uiEpicPackage,
} from '../src/contracts/module-atlas.js'
import { pendingPackages } from '../packages/pmo/src/pending-packages.js'
import { expandPlanFromDisk } from '../packages/pmo/src/node/archive.js'
import { suiteModules } from '../packages/ui-suite/src/suite.js'
import { resolveManifests } from '../packages/ui-suite/src/module-manifest.js'
import { scanManifestFiles } from '../packages/ui-suite/src/module-source.node.js'
import { ROLE_DIRECTORY } from '../packages/ui-kernel/src/roles.js'
import { PLATFORM_ROLES, READ_ONLY_ROLES, READ_ONLY_WORKSPACE_ACCESS_BY_ROLE, WORKSPACE_ACCESS_BY_ROLE } from '../packages/platform-server/src/auth.js'
import { ROLE_PROFILES } from '../packages/policy-engine/src/role-policies.js'
import { getVisibleProjectTree, projectTree } from '../src/portal-data-platform.js'
import { sampleUsers } from '../src/portal-data-core.js'

const root = fileURLToPath(new URL('..', import.meta.url))
export const ATLAS_PATH = join(root, 'src', 'contracts', 'module-atlas.generated.json')
const PLAN_PATH = 'packages/pmo/data/plan.json'
const CATALOG_PATH = 'packages/pmo/data/catalog.generated.json'

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
const unique = (items) => [...new Set(items)]

/** Which package each suite role comes from, read from the suite's module manifests (step 8.1.30). */
export const suitePackagesByRole = async () => Object.fromEntries(
  resolveManifests(scanManifestFiles()).entries.map((entry) => [entry.role, entry.package.replace('@highered/', '')]),
)

const planSteps = (plan) => {
  const steps = []
  const walk = (node) => {
    if (Array.isArray(node)) node.forEach(walk)
    else if (node && typeof node === 'object') {
      if (/^\d+\.\d+\.\d+$/.test(node.id || '') && node.status && node.title) steps.push(node)
      Object.values(node).forEach(walk)
    }
  }
  walk(plan)
  return steps
}

const planCommit = () => {
  try {
    const dirty = execFileSync('git', ['status', '--porcelain', '--', PLAN_PATH], { cwd: root, encoding: 'utf8' }).trim()
    if (dirty) return { commit: null, committedAt: null }
    const [commit, committedAt] = execFileSync('git', ['log', '-1', '--format=%H%n%cI', '--', PLAN_PATH], { cwd: root, encoding: 'utf8' }).trim().split('\n')
    return { commit: commit || null, committedAt: committedAt || null }
  } catch {
    return { commit: null, committedAt: null }
  }
}

/** The UI development workstream's epics, [{ id, title, steps }]; empty when the plan has no such workstream. */
const uiEpics = (plan) => (plan.workstreams || []).find((workstream) => workstream.title === UI_DEVELOPMENT_WORKSTREAM_TITLE)?.epics || []

/**
 * The plan with archived steps in full, as compact JSON. The atlas snapshot is computed from this, not from the bytes of
 * plan.json, so archiving completed steps (which only moves them to data/archive) leaves the snapshot's content and hash
 * unchanged. An archive that cannot be verified leaves its stub, so a bad archive shows as drift rather than as history.
 */
const sortedKeys = (value) => (Array.isArray(value) ? value.map(sortedKeys) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortedKeys(value[key])])) : value)
export const expandedPlanText = () => {
  const dataDir = join(root, dirname(PLAN_PATH))
  // Keys are sorted because an archive stores its records in sorted order; the hash must not depend on key order.
  return JSON.stringify(sortedKeys(expandPlanFromDisk(JSON.parse(readFileSync(join(root, PLAN_PATH), 'utf8')), dataDir)))
}

export const buildAtlas = async ({ planText = expandedPlanText(), catalogText = readFileSync(join(root, CATALOG_PATH), 'utf8') } = {}) => {
  const canonical = atlasRoleIds()
  const canonicalSet = new Set(canonical)
  const moduleIds = MODULE_DESIGNS.map((design) => design.moduleId)
  const demoItems = projectTree.flatMap((section) => section.items.map((item) => ({ section: section.id, ...item })))
  const pkgOfRole = await suitePackagesByRole()
  const planData = JSON.parse(planText)
  const steps = planSteps(planData)
  const catalog = JSON.parse(catalogText).modules
  const epics = uiEpics(planData)
  // Packages an open step is creating (the PMO's own rule): an epic may name one before it is a catalog package.
  const pending = pendingPackages(planData, { moduleIds: catalog.map((pkg) => pkg.id) })
  const platformRoles = unique([...Object.keys(WORKSPACE_ACCESS_BY_ROLE), ...Object.values(PLATFORM_ROLES)])

  const errors = atlasMappingErrors({
    moduleIds,
    suiteRoutes: Object.fromEntries(suiteModules.map((module) => [module.role.id, module.routes.map((route) => route.id)])),
    directoryRoles: Object.keys(ROLE_DIRECTORY),
    designPersonas: unique(MODULE_DESIGNS.flatMap((design) => [design.persona.primary, ...(design.persona.also || [])])),
    platformRoles,
    pilotPlatformRoles: PILOT_PLATFORM_ROLES,
    demoRoles: ROLE_PROFILES.map((profile) => profile.role),
    demoModuleIds: demoItems.map((item) => item.id),
    suitePackages: pkgOfRole,
    planStepIds: steps.map((step) => step.id),
  })
  errors.push(...atlasPackageErrors({ packageIds: catalog.map((pkg) => pkg.id), epics, pendingPackageIds: [...pending.keys()] }))
  if (errors.length) return { errors }

  // Platform role -> atlas roles: pilot-roles.js first, then the atlas's own additions.
  const platformToAtlas = {}
  for (const [pilot, mapped] of Object.entries(PILOT_PLATFORM_ROLES)) for (const role of mapped) (platformToAtlas[role] ||= []).push(pilot)
  for (const [role, targets] of Object.entries(ATLAS_PLATFORM_ROLE_ALIASES)) (platformToAtlas[role] ||= []).push(...targets)
  const platformRolesOfAtlas = (atlasRole) => Object.keys(platformToAtlas).filter((role) => platformToAtlas[role].includes(atlasRole)).sort()

  const familyOf = Object.fromEntries(ATLAS_ROLE_FAMILIES.flatMap((family) => family.roles.map((role) => [role, family.id])))
  const demoPersonasOf = (atlasRole) => sampleUsers.filter((user) => (user.roles || []).some((role) => (DEMO_ROLE_ALIASES[role] || []).includes(atlasRole))).map((user) => user.id).sort()
  const roles = canonical.map((id) => ({
    id,
    label: ROLE_DIRECTORY[id]?.label || EXTRA_ATLAS_ROLES[id],
    family: familyOf[id],
    inPilot: Boolean(ROLE_DIRECTORY[id] && pkgOfRole[id]),
    person: ROLE_DIRECTORY[id]?.person || null,
    pilotPackage: pkgOfRole[id] || null,
    platformRoles: platformRolesOfAtlas(id),
    serviceGrants: DEMO_SERVICE_GRANTS.filter(rule => rule.principals.roles.some(role => platformRolesOfAtlas(id).includes(role)))
      .flatMap(rule => rule.scope.workUnits.map(unitId => {
        const unit = GW_MCP_WORK_UNIT_REGISTRY.find(item => item.id === unitId)
        if (!unit) throw new Error(`Unknown demonstration service grant: ${unitId}`)
        return { id: unit.id, workspace: unit.moduleId, label: unit.label }
      })),
    demoPersonas: demoPersonasOf(id),
  }))

  const suitePackages = new Set(Object.values(pkgOfRole))
  // A designed module is served by its domain package (the catalog package whose gateway domain is the module) and
  // its pilot package.
  const domainPackageOf = Object.fromEntries(catalog.filter((pkg) => pkg.gateway?.domainId).map((pkg) => [pkg.gateway.domainId, pkg.id]))
  const modules = MODULE_DESIGNS.map((design) => {
    const demo = demoItems.find((item) => item.id === design.moduleId)
    const pkg = design.assets?.pilot || null
    return {
      id: design.moduleId,
      label: demo?.label || ATLAS_MODULE_LABELS[design.moduleId],
      family: design.family,
      depth: design.depth,
      pilotPackage: pkg,
      pilotPackageInSuite: Boolean(pkg && suitePackages.has(pkg)),
      designPersona: { primary: design.persona.primary, also: [...(design.persona.also || [])], ...(design.persona.contexts ? { contexts: design.persona.contexts.map(context => ({ ...context })) } : {}) },
      demoRoute: demo ? `demo.html#${demo.section}/${demo.id}` : null,
      packages: unique([domainPackageOf[design.moduleId], pkg].filter(Boolean)),
    }
  })

  // Every catalog package with the designed modules it serves and its UI development epic.
  const epicOf = Object.fromEntries(epics.filter(isPackageUiEpic).map((epic) => [uiEpicPackage(epic), epic]))
  const rendersUi = new Set(UI_RENDERING_PACKAGES)
  const packages = catalog.filter((pkg) => !isLocalOnlyPackage(pkg)).map((pkg) => ({
    id: pkg.id,
    title: pkg.title,
    kind: pkg.kind,
    rendersUi: rendersUi.has(pkg.id),
    modules: modules.filter((module) => module.packages.includes(pkg.id)).map((module) => module.id),
    uiEpic: { id: epicOf[pkg.id].id, title: epicOf[pkg.id].title },
  })).sort(byId)

  const cells = new Map()
  const cell = (moduleId, roleId) => {
    const key = `${moduleId}|${roleId}`
    if (!cells.has(key)) cells.set(key, { module: moduleId, role: roleId, pilotPages: [], demoRoutes: [], access: null, designed: null })
    return cells.get(key)
  }
  const crossModuleRoutes = []
  for (const module of suiteModules) for (const route of module.routes) {
    const target = ROUTE_MODULES[module.role.id][route.id]
    const page = { id: route.id, label: route.label, href: `#/${module.role.id}/${route.id}` }
    if (target === CROSS_MODULE) crossModuleRoutes.push({ role: module.role.id, ...page })
    else cell(target, module.role.id).pilotPages.push(page)
  }
  for (const user of sampleUsers) {
    const visible = new Set(getVisibleProjectTree(user).flatMap((section) => section.items.map((item) => item.id)))
    for (const item of demoItems) {
      if (!visible.has(item.id) || !moduleIds.includes(item.id)) continue
      const granting = (item.access || []).filter((role) => (user.roles || []).includes(role))
      for (const atlasRole of unique(granting.flatMap((role) => DEMO_ROLE_ALIASES[role] || []))) {
        cell(item.id, atlasRole).demoRoutes.push({ persona: user.id, href: `demo.html#${item.section}/${item.id}` })
      }
    }
  }
  for (const role of roles) for (const platformRole of role.platformRoles) {
    const readOnly = READ_ONLY_ROLES.includes(platformRole)
    for (const workspace of WORKSPACE_ACCESS_BY_ROLE[platformRole] || []) {
      if (!moduleIds.includes(workspace)) continue
      const target = cell(workspace, role.id)
      target.access = readOnly ? (target.access || 'read') : 'propose'
    }
    for (const workspace of READ_ONLY_WORKSPACE_ACCESS_BY_ROLE[platformRole] || []) {
      if (moduleIds.includes(workspace)) cell(workspace, role.id).access ||= 'read'
    }
  }
  const designTargets = (name) => (canonicalSet.has(name) ? [name] : [...(DESIGN_PERSONA_ALIASES[name] || [])])
  for (const design of MODULE_DESIGNS) {
    for (const role of designTargets(design.persona.primary)) cell(design.moduleId, role).designed = 'primary'
    for (const persona of design.persona.also || []) for (const role of designTargets(persona)) cell(design.moduleId, role).designed ||= 'also'
  }
  const roleOrder = Object.fromEntries(canonical.map((id, index) => [id, index]))
  const moduleOrder = Object.fromEntries(moduleIds.map((id, index) => [id, index]))
  const sortedCells = [...cells.values()]
    .map((item) => ({ ...item, pilotPages: item.pilotPages.sort(byId), demoRoutes: item.demoRoutes.sort((a, b) => (a.persona < b.persona ? -1 : 1)) }))
    .sort((a, b) => moduleOrder[a.module] - moduleOrder[b.module] || roleOrder[a.role] - roleOrder[b.role])

  // Plan snapshot: steps per module, the platform API step per pilot role, and each cell's state.
  const stepRecord = (step) => ({ id: step.id, title: step.title, status: step.status, completedAt: step.completedAt || null })
  const planModules = {}
  for (const module of modules) {
    const names = new Set([module.id, module.pilotPackage, module.pilotPackage?.replace(/^ui-/, 'pilot-')].filter(Boolean))
    planModules[module.id] = steps.filter((step) => (step.modules || []).some((name) => names.has(name))).map(stepRecord)
  }
  const stepById = Object.fromEntries(steps.map((step) => [step.id, step]))
  const platformApi = {}
  for (const role of roles) {
    const stepId = role.pilotPackage && PILOT_API_STEPS[role.pilotPackage]
    if (stepId) platformApi[role.id] = { step: stepId, status: stepById[stepId].status, completedAt: stepById[stepId].completedAt || null }
  }
  const states = {}
  const summary = Object.fromEntries(ATLAS_CELL_STATES.map((state) => [state.id, 0]))
  for (const item of sortedCells) {
    const state = atlasCellState({
      hasScreen: item.pilotPages.length > 0,
      apiComplete: platformApi[item.role]?.status === 'complete',
      demo: item.demoRoutes.length > 0,
      access: item.access,
      designed: item.designed,
      openSteps: planModules[item.module].filter((step) => step.status !== 'complete').length,
      coverage: ATLAS_COVERAGE[`${item.module}|${item.role}`]?.kind,
    })
    if (state) { states[`${item.module}|${item.role}`] = state; summary[state] += 1 }
  }
  const coverageErrors = atlasCoverageErrors({ cellKeys: sortedCells.map((item) => `${item.module}|${item.role}`), states, planSteps: steps, fileExists: (file) => existsSync(join(root, file)) })
  if (coverageErrors.length) return { errors: coverageErrors }
  const planPackages = Object.fromEntries(packages.map((pkg) => [pkg.id, (epicOf[pkg.id].steps || []).map(stepRecord)]))
  // A pending package is not built yet, so it is not in `packages`; its creating steps and UI epic are noted here.
  const planPendingPackages = Object.fromEntries([...pending.keys()].sort().map((id) => [id, {
    createdBy: pending.get(id).creators,
    uiEpic: epicOf[id] ? { id: epicOf[id].id, title: epicOf[id].title } : null,
    steps: (epicOf[id]?.steps || []).map(stepRecord),
  }]))
  const stepCounts = {}
  for (const step of steps) stepCounts[step.status] = (stepCounts[step.status] || 0) + 1

  return {
    errors: [],
    planStepIds: steps.map((step) => step.id),
    atlas: {
      note: 'Generated by scripts/build-module-atlas.mjs from the registries, packages/pmo/data/catalog.generated.json and packages/pmo/data/plan.json. Do not edit by hand.',
      version: 1,
      nonPersonPlatformRoles: NON_PERSON_PLATFORM_ROLES,
      roleFamilies: ATLAS_ROLE_FAMILIES.map((family) => ({ id: family.id, label: family.label })),
      roles,
      modules,
      packages,
      cells: sortedCells.filter((item) => states[`${item.module}|${item.role}`]),
      crossModuleRoutes,
      plan: {
        source: PLAN_PATH,
        ...planCommit(),
        sha256: createHash('sha256').update(planText).digest('hex'),
        stepCounts: Object.fromEntries(Object.entries(stepCounts).sort()),
        modules: planModules,
        platformApi,
        packages: planPackages,
        pendingPackages: planPendingPackages,
        states,
        coverage: Object.fromEntries(Object.entries(ATLAS_COVERAGE).filter(([key]) => states[key]).map(([key, entry]) => [key, entry])),
        summary,
      },
    },
  }
}

/** The atlas without the parts that move with plan.json, for the registry-only check. */
export const registryPart = ({ plan, ...rest }) => rest

/** Differences between the committed atlas and a fresh build; commit and committedAt are not compared. */
export const atlasDrift = (committed, fresh, { registriesOnly = false, planStepIds = [] } = {}) => {
  const problems = []
  const stable = ({ commit, committedAt, ...plan }) => plan
  if (JSON.stringify(registryPart(committed)) !== JSON.stringify(registryPart(fresh))) problems.push('the registry part is stale (routes, roles, scopes, designs or demo visibility changed)')
  if (registriesOnly) {
    const known = new Set(planStepIds)
    const named = [...Object.values(committed.plan?.modules || {}).flat().map((step) => step.id), ...Object.values(committed.plan?.platformApi || {}).map((api) => api.step), ...Object.values(committed.plan?.packages || {}).flat().map((step) => step.id), ...Object.values(committed.plan?.pendingPackages || {}).flatMap((pkg) => [...pkg.createdBy, ...pkg.steps.map((step) => step.id)])]
    for (const id of new Set(named)) if (!known.has(id)) problems.push(`the plan snapshot names step ${id}, which is no longer in the plan`)
  } else if (JSON.stringify(stable(committed.plan || {})) !== JSON.stringify(stable(fresh.plan))) {
    problems.push('the plan snapshot is stale against packages/pmo/data/plan.json')
  }
  return problems
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) {
  const check = process.argv.includes('--check')
  const registriesOnly = process.argv.includes('--registries')
  const { errors, atlas, planStepIds } = await buildAtlas()
  if (errors.length) {
    console.error(`module atlas: ${errors.length} mapping problem(s) in src/contracts/module-atlas.js`)
    for (const error of errors) console.error(`  - ${error}`)
    process.exit(1)
  }
  const text = `${JSON.stringify(atlas, null, 2)}\n`
  if (check) {
    let committed
    try { committed = JSON.parse(readFileSync(ATLAS_PATH, 'utf8')) } catch { console.error('module atlas: src/contracts/module-atlas.generated.json is missing; run node scripts/build-module-atlas.mjs'); process.exit(1) }
    const problems = atlasDrift(committed, atlas, { registriesOnly, planStepIds })
    if (problems.length) {
      for (const problem of problems) console.error(`module atlas: ${problem}`)
      console.error('Run node scripts/build-module-atlas.mjs and commit src/contracts/module-atlas.generated.json.')
      process.exit(1)
    }
    console.log(`ok: module atlas is current${registriesOnly ? ' (registries)' : ''}: ${atlas.modules.length} modules, ${atlas.packages.length} packages, ${atlas.roles.length} roles, ${atlas.cells.length} cells`)
  } else {
    writeFileSync(ATLAS_PATH, text)
    console.log(`wrote src/contracts/module-atlas.generated.json: ${atlas.modules.length} modules, ${atlas.packages.length} packages, ${atlas.roles.length} roles, ${atlas.cells.length} cells ${JSON.stringify(atlas.plan.summary)}`)
  }
}
