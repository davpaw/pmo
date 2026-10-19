/**
 * How a child module attaches to the shell.
 *
 * The registry (`modulePackageRegistry`) declares each package with a scope: `student`, `institution` or
 * `shared`. A student or institution module is a child of that side of the shell; a shared module (theme,
 * personalization) is available to both. Three things keep one child from breaking the shell:
 *
 *  - the declared graph is checked up front (`checkAttachments`): no unknown or circular dependency, no
 *    student module that needs an institution module or the other way round, no shared module that needs
 *    a child;
 *  - children load in dependency order (`loadOrder`), so a module never starts before what it needs;
 *  - the shell isolates a child (`createModuleShell`): a module that fails to start is marked failed, its
 *    dependents are marked blocked, and every other module carries on.
 */

import { MODULE_SCOPES } from './module-manifest.js'

export const ATTACHMENT_PARENTS = Object.freeze(['student', 'institution'])
export const SHARED_SCOPE = 'shared'

const byName = (registry) => new Map(registry.map((item) => [item.packageName, item]))

/** Problems with the declared graph, empty when every child can attach. `knownPackages` is the set of packages that exist. */
export const checkAttachments = (registry, { knownPackages } = {}) => {
  const problems = []
  const seen = new Set()
  for (const item of registry) {
    if (seen.has(item.packageName)) problems.push(`${item.packageName} is registered twice`)
    seen.add(item.packageName)
  }
  const index = byName(registry)

  for (const item of registry) {
    const { packageName: name, scope } = item
    if (!MODULE_SCOPES.includes(scope)) { problems.push(`${name} has scope "${scope}", which is not one of ${MODULE_SCOPES.join(', ')}`); continue }
    if (knownPackages && !knownPackages.has(name)) problems.push(`${name} is registered but there is no such package`)
    for (const dependency of item.dependsOn || []) {
      const target = index.get(dependency)
      if (dependency === name) { problems.push(`${name} depends on itself`); continue }
      if (!target) { problems.push(`${name} depends on ${dependency}, which is not registered`); continue }
      if (scope === SHARED_SCOPE && target.scope !== SHARED_SCOPE) problems.push(`${name} is shared but depends on the ${target.scope} module ${dependency}`)
      else if (scope !== SHARED_SCOPE && target.scope !== SHARED_SCOPE && target.scope !== scope) problems.push(`${name} (${scope}) depends on the ${target.scope} module ${dependency}; only shared modules may be used across the two sides`)
    }
  }

  // Circular dependencies: walk each module's chain once.
  const state = new Map()
  const visit = (name, path) => {
    if (state.get(name) === 'done') return
    if (state.get(name) === 'active') { problems.push(`circular dependency: ${[...path.slice(path.indexOf(name)), name].join(' -> ')}`); return }
    state.set(name, 'active')
    for (const dependency of index.get(name)?.dependsOn || []) if (index.has(dependency) && dependency !== name) visit(dependency, [...path, name])
    state.set(name, 'done')
  }
  for (const item of registry) visit(item.packageName, [])
  return problems
}

/**
 * Dependencies first, otherwise in registry order. A module caught in a circular dependency is left out,
 * so the order is always safe to start in; `checkAttachments` reports why.
 */
export const loadOrder = (registry) => {
  const index = byName(registry)
  const order = []
  const state = new Map()
  const visit = (name) => {
    if (state.has(name)) return
    state.set(name, 'active')
    for (const dependency of index.get(name)?.dependsOn || []) {
      if (index.has(dependency) && state.get(dependency) !== 'active') visit(dependency)
    }
    if ((index.get(name)?.dependsOn || []).every((dependency) => !index.has(dependency) || order.includes(dependency))) order.push(name)
    state.set(name, 'done')
  }
  for (const item of registry) visit(item.packageName)
  return order
}

/** Which modules need this one, directly. */
export const dependentsOf = (registry, packageName) => registry.filter((item) => (item.dependsOn || []).includes(packageName)).map((item) => item.packageName)

/**
 * A shell that children attach to. Starting a child is the child's own `mount` function (it may be
 * asynchronous); the shell records the result and never lets a child's failure escape.
 *
 * States: `attached`, `failed` (its mount threw), `blocked` (something it needs is not attached),
 * `detached`, and `pending` (registered, not yet attached).
 */
export const createModuleShell = (registry) => {
  const index = byName(registry)
  const states = new Map(registry.map((item) => [item.packageName, { state: 'pending', reason: null }]))
  const set = (name, state, reason = null) => { states.set(name, { state, reason }); return { ok: state === 'attached', packageName: name, state, reason } }
  const attachedNow = (name) => states.get(name)?.state === 'attached'

  const attach = async (packageName, mount = () => {}) => {
    const item = index.get(packageName)
    if (!item) return { ok: false, packageName, state: 'unknown', reason: 'not registered' }
    if (attachedNow(packageName)) return { ok: true, packageName, state: 'attached', reason: null }
    const missing = (item.dependsOn || []).filter((dependency) => !attachedNow(dependency))
    if (missing.length) return set(packageName, 'blocked', `needs ${missing.join(', ')}`)
    try {
      await mount(item)
    } catch (error) {
      return set(packageName, 'failed', String(error?.message || error).slice(0, 200))
    }
    return set(packageName, 'attached')
  }

  /** Attach every registered module in dependency order; `mounts` maps a package name to its mount function. */
  const attachAll = async (mounts = {}) => {
    for (const name of loadOrder(registry)) await attach(name, mounts[name])
    for (const item of registry) if (states.get(item.packageName).state === 'pending') set(item.packageName, 'blocked', 'in a circular dependency')
    return snapshot()
  }

  /** Detach a module; refused while an attached module still needs it. */
  const detach = (packageName) => {
    if (!index.has(packageName)) return { ok: false, packageName, state: 'unknown', reason: 'not registered' }
    const needing = dependentsOf(registry, packageName).filter(attachedNow)
    if (needing.length) return { ok: false, packageName, state: states.get(packageName).state, reason: `still needed by ${needing.join(', ')}` }
    set(packageName, 'detached')
    return { ok: true, packageName, state: 'detached', reason: null }
  }

  const snapshot = () => {
    const rows = registry.map((item) => ({ packageName: item.packageName, title: item.title, scope: item.scope, dependsOn: [...(item.dependsOn || [])], ...states.get(item.packageName) }))
    const counts = {}
    for (const row of rows) counts[row.state] = (counts[row.state] || 0) + 1
    return {
      counts,
      shared: rows.filter((row) => row.scope === SHARED_SCOPE),
      parents: Object.fromEntries(ATTACHMENT_PARENTS.map((parent) => [parent, rows.filter((row) => row.scope === parent)])),
    }
  }

  return Object.freeze({ attach, attachAll, detach, snapshot, stateOf: (name) => states.get(name)?.state || 'unknown' })
}
