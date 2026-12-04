/**
 * Pending packages: modules that are not in the catalog yet because an open step is creating them.
 * Pure and browser-safe. No fs, no process, no git.
 *
 * A module id missing from the catalog is pending only while an open step (roadmap, incomplete or in progress)
 * declares exactly `<packageRoot>/<id>/**` in scope.extra. Any other glob, a complete step or a removed step does not
 * count, so a pending package cannot be used to name an arbitrary module. Once the package exists it is a catalog
 * module and no longer pending.
 */

export const PENDING_PACKAGE_ROOT = 'packages'

const PENDING_STATUSES = ['in_progress', 'incomplete', 'roadmap']
const ESCAPE = /[.*+?^${}()|[\]\\]/g

/** The scope.extra entry that declares a package `id` is being created. */
export const pendingPackageGlob = (id, packageRoot = PENDING_PACKAGE_ROOT) => `${packageRoot}/${id}/**`

/** The package id an exact `<packageRoot>/<id>/**` glob declares, or null for any other glob. */
export const declaredPackage = (glob, packageRoot = PENDING_PACKAGE_ROOT) => {
  if (typeof glob !== 'string') return null
  const match = new RegExp(`^${packageRoot.replace(ESCAPE, '\\$&')}/([a-z0-9][a-z0-9._-]*)/\\*\\*$`).exec(glob)
  return match && !match[1].includes('..') ? match[1] : null
}

const planSteps = (plan) => (Array.isArray(plan?.workstreams) ? plan.workstreams : [])
  .flatMap((ws) => (Array.isArray(ws?.epics) ? ws.epics : []))
  .flatMap((epic) => (Array.isArray(epic?.steps) ? epic.steps : []))
  .filter((step) => step && typeof step === 'object')

/**
 * Packages that open steps are creating and the catalog does not have yet.
 *
 * @param {object} plan
 * @param {{ moduleIds?: Iterable<string>, packageRoot?: string }} [context]
 *   moduleIds: catalog module ids; a declared package already among them is not pending.
 * @returns {Map<string, { creators: string[], namedBy: string[] }>} package id -> the open steps that declare it and
 *   the steps that name it as a module
 */
export const pendingPackages = (plan, { moduleIds, packageRoot = PENDING_PACKAGE_ROOT } = {}) => {
  const known = new Set(moduleIds ?? [])
  const pending = new Map()
  const steps = planSteps(plan)
  for (const step of steps) {
    if (!PENDING_STATUSES.includes(step.status)) continue
    const extra = Array.isArray(step.scope?.extra) ? step.scope.extra : []
    for (const glob of extra) {
      const id = declaredPackage(glob, packageRoot)
      if (!id || known.has(id)) continue
      if (!pending.has(id)) pending.set(id, { creators: [], namedBy: [] })
      const entry = pending.get(id)
      if (!entry.creators.includes(String(step.id))) entry.creators.push(String(step.id))
    }
  }
  for (const step of steps) {
    for (const id of Array.isArray(step.modules) ? step.modules : []) {
      const entry = pending.get(id)
      if (entry && !entry.namedBy.includes(String(step.id))) entry.namedBy.push(String(step.id))
    }
  }
  return pending
}

/** One note per pending package, for validate and check output. These are notes, not problems. */
export const pendingPackageNotes = (plan, context = {}) => [...pendingPackages(plan, context)].map(([id, { creators, namedBy }]) => {
  const named = namedBy.length ? `; named by ${namedBy.join(', ')}` : ''
  return `pending package "${id}": not in the catalog yet; open step ${creators.join(', ')} declares ${pendingPackageGlob(id, context.packageRoot)}${named}`
})
