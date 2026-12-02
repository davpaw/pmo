/**
 * Module renames.
 *
 * A host that renames a package records it in project.json:
 *
 *   "moduleRenames": [{ "from": "pilot-kernel", "to": "ui-kernel",
 *     "fromPath": "packages/pilot-kernel", "toPath": "packages/ui-kernel", "step": "5.2.5" }]
 *
 * Plan history keeps the ids and evidence paths it was written with. Every
 * reader resolves them through this table, so a completed step that names
 * the old module stays valid and an edit that only swaps an old id for its
 * renamed id is not a change.
 */

const isText = (value) => typeof value === 'string' && value.trim().length > 0
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const trimSlash = (path) => path.replace(/\/+$/, '')

const usable = (renames) => (Array.isArray(renames) ? renames.filter((r) => isObject(r) && isText(r.from) && isText(r.to)) : [])

/** Follows a module id through the rename table, including chains. Cycles stop at the first repeat. */
export const resolveModuleId = (id, renames = []) => {
  const map = new Map(usable(renames).map((r) => [r.from, r.to]))
  const seen = new Set()
  let current = id
  while (map.has(current) && !seen.has(current)) {
    seen.add(current)
    current = map.get(current)
  }
  return current
}

/** Rewrites a path (or glob) that starts with a renamed package directory. */
export const resolveModulePath = (path, renames = []) => {
  if (typeof path !== 'string') return path
  const prefixes = usable(renames).filter((r) => isText(r.fromPath) && isText(r.toPath))
    .map((r) => ({ from: trimSlash(r.fromPath), to: trimSlash(r.toPath) }))
  let current = path
  for (let i = 0; i <= prefixes.length; i += 1) {
    const hit = prefixes.find((p) => current === p.from || current.startsWith(`${p.from}/`))
    if (!hit) break
    current = hit.to + current.slice(hit.from.length)
  }
  return current
}

const uniq = (list) => [...new Set(list)]

const resolveStep = (step, renames) => {
  if (!isObject(step)) return step
  const next = { ...step }
  if (Array.isArray(step.modules)) next.modules = uniq(step.modules.map((id) => (typeof id === 'string' ? resolveModuleId(id, renames) : id)))
  if (Array.isArray(step.evidence)) next.evidence = step.evidence.map((path) => resolveModulePath(path, renames))
  if (isObject(step.scope)) {
    const scope = { ...step.scope }
    for (const key of ['extra', 'contracts', 'docs']) {
      if (Array.isArray(scope[key])) scope[key] = scope[key].map((path) => resolveModulePath(path, renames))
    }
    next.scope = scope
  }
  return next
}

/**
 * The plan as every reader should see it: module ids, evidence and scope
 * paths resolved through the rename table. Returns the input unchanged when
 * there is nothing to resolve.
 */
export const resolvePlanRenames = (plan, renames = []) => {
  if (!usable(renames).length || !isObject(plan) || !Array.isArray(plan.workstreams)) return plan
  return {
    ...plan,
    workstreams: plan.workstreams.map((ws) => (!isObject(ws) || !Array.isArray(ws.epics) ? ws : {
      ...ws,
      epics: ws.epics.map((epic) => (!isObject(epic) || !Array.isArray(epic.steps) ? epic : {
        ...epic,
        steps: epic.steps.map((step) => resolveStep(step, renames)),
      })),
    })),
  }
}

/**
 * Problems with the rename table itself.
 *
 * @param {unknown} renames project.json moduleRenames
 * @param {{ moduleIds?: Iterable<string> }} [context] package directory names that exist
 * @returns {string[]}
 */
export const validateModuleRenames = (renames, context = {}) => {
  if (renames === undefined) return []
  if (!Array.isArray(renames)) return ['moduleRenames: must be a list']
  const problems = []
  const moduleIds = context.moduleIds ? new Set(context.moduleIds) : null
  const sources = new Set()
  renames.forEach((rename, i) => {
    const where = `moduleRenames[${i}]`
    if (!isObject(rename)) return problems.push(`${where}: must be an object`)
    if (!isText(rename.from) || !isText(rename.to)) return problems.push(`${where}: from and to are required`)
    if (rename.from === rename.to) problems.push(`${where}: from and to are the same`)
    if (sources.has(rename.from)) problems.push(`${where}: "${rename.from}" is renamed more than once`)
    sources.add(rename.from)
    if (isText(rename.fromPath) !== isText(rename.toPath)) problems.push(`${where}: fromPath and toPath go together`)
    if (rename.step !== undefined && !isText(rename.step)) problems.push(`${where}: step must be a step id`)
    if (moduleIds) {
      if (moduleIds.has(rename.from)) problems.push(`${where}: "${rename.from}" is still a package; a renamed module must not exist under its old id`)
      const target = resolveModuleId(rename.from, renames)
      if (target === rename.from) problems.push(`${where}: "${rename.from}" renames in a cycle`)
      else if (!moduleIds.has(target)) problems.push(`${where}: "${rename.from}" resolves to "${target}", which is not a package`)
    }
  })
  return problems
}
