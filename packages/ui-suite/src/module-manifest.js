import { ROLE_DIRECTORY } from '@highered/ui-kernel'

/**
 * Module manifests: how the suite learns which role modules to load (step 8.1.30).
 *
 * A manifest file belongs to one package and lists the role modules that package exports:
 *
 *   { "package": "@highered/ui-recruiting",
 *     "modules": [ { "id": "recruiter", "role": "recruiter", "entry": "recruitingModule", "enabled": true, "order": 110 } ] }
 *
 *   id       the module's own id (module.id)
 *   role     the role it serves; must be a role in the kernel's role directory (module.role.id)
 *   entry    the name the package exports the module under
 *   enabled  false leaves the module out of the suite without deleting anything
 *   order    where the role switcher lists it; lower first, ties by id
 *   replaces the id of another module this one stands in for. The replaced module is not loaded, the replacement serves
 *            the same role and, unless it sets its own `order`, takes the replaced module's place in the role switcher
 *
 * Files are found in `packages/ui-*\/module.json` (where a package will keep its own) and in `ui-suite/manifests/`
 * (where today's modules are declared until each package takes over). Everything here is pure and browser-safe;
 * the file scan is in module-source.node.js and the build-time loader in module-source.vite.js.
 */

const PACKAGE_NAME = /^@highered\/ui-[a-z0-9-]+$/
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/
const KEYS = new Set(['id', 'role', 'entry', 'enabled', 'order', 'replaces'])

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

/** Problems with one manifest file; an empty list means it is well formed. `source` names the file in every message. */
export const manifestProblems = (file, source, roles = ROLE_DIRECTORY) => {
  const problems = []
  const add = (where, message) => problems.push(`${source}${where ? ` ${where}` : ''}: ${message}`)
  if (!isObject(file)) return [`${source}: a manifest must be an object`]
  if (typeof file.package !== 'string' || !PACKAGE_NAME.test(file.package)) add('', `package must be a package name like "@highered/ui-student", got ${JSON.stringify(file.package)}`)
  if (!Array.isArray(file.modules) || file.modules.length === 0) {
    add('', 'modules must be a non-empty list')
    return problems
  }
  file.modules.forEach((module, index) => {
    const where = `modules[${index}]`
    if (!isObject(module)) return add(where, 'must be an object')
    for (const key of Object.keys(module)) if (!KEYS.has(key)) add(where, `unknown field "${key}"`)
    if (typeof module.id !== 'string' || !module.id) add(where, 'id is required')
    if (typeof module.role !== 'string' || !module.role) add(where, 'role is required')
    else if (!Object.hasOwn(roles, module.role)) add(where, `unknown role "${module.role}"; roles come from the kernel's role directory`)
    if (typeof module.entry !== 'string' || !module.entry) add(where, `entry is required: the name ${file.package ?? 'the package'} exports the module under`)
    else if (!IDENTIFIER.test(module.entry)) add(where, `entry must be an exported name, got ${JSON.stringify(module.entry)}`)
    if (module.enabled !== undefined && typeof module.enabled !== 'boolean') add(where, 'enabled must be true or false')
    if (module.order !== undefined && !Number.isFinite(module.order)) add(where, 'order must be a number')
    if (module.replaces !== undefined && (typeof module.replaces !== 'string' || !module.replaces)) add(where, 'replaces must be the id of the module it stands in for')
  })
  return problems
}

/**
 * Turn manifest files into the ordered list of modules to load.
 *
 * Two enabled modules may not share an id or a role, so a role has exactly one module. A module takes over a role from
 * another by naming it in `replaces`; that is the only way two manifests can serve one role. A conflict is an error
 * that names both manifests, never a silent winner.
 *
 * @param {{ source: string, json?: object, error?: string }[]} files
 * @returns {{ entries: { id: string, role: string, package: string, entry: string, order: number, source: string }[], replaced: { id: string, by: string }[], problems: string[] }}
 */
export const resolveManifests = (files, roles = ROLE_DIRECTORY) => {
  const problems = []
  const declared = []
  for (const { source, json, error } of files) {
    if (error) {
      problems.push(`${source}: not valid JSON (${error})`)
      continue
    }
    const found = manifestProblems(json, source, roles)
    problems.push(...found)
    if (found.length) continue
    for (const module of json.modules) {
      declared.push({ id: module.id, role: module.role, package: json.package, entry: module.entry, order: module.order, replaces: module.replaces, enabled: module.enabled !== false, source })
    }
  }

  const byId = new Map()
  for (const entry of declared) if (!byId.has(entry.id)) byId.set(entry.id, entry)
  const active = declared.filter((entry) => entry.enabled)

  // Who replaces whom. Only a replacement that is itself valid takes effect; every other case is reported.
  const replacers = new Map()
  for (const entry of active) {
    if (!entry.replaces) continue
    const target = byId.get(entry.replaces)
    if (!target) problems.push(`${entry.source}: "${entry.id}" replaces "${entry.replaces}", which no manifest declares`)
    else if (target === entry) problems.push(`${entry.source}: "${entry.id}" cannot replace itself`)
    else if (target.role !== entry.role) problems.push(`${entry.source}: "${entry.id}" serves role "${entry.role}" but replaces "${target.id}" (${target.source}), which serves "${target.role}"; a replacement must serve the same role`)
    else replacers.set(target.id, [...(replacers.get(target.id) ?? []), entry])
  }
  const replacedBy = new Map()
  for (const [targetId, list] of replacers) {
    if (list.length > 1) problems.push(`"${targetId}" is replaced by both ${list.map((entry) => `"${entry.id}" (${entry.source})`).join(' and ')}; only one module can take its place`)
    else if (replacers.has(list[0].id)) problems.push(`${list[0].source}: "${list[0].id}" replaces "${targetId}" but is itself replaced by "${replacers.get(list[0].id)[0].id}"; a chain of replacements is not supported`)
    else replacedBy.set(targetId, list[0])
  }

  // A replacement without its own order takes the replaced module's place; a replaced module is dropped.
  const entries = active.filter((entry) => !replacedBy.has(entry.id)).map((entry) => {
    const target = entry.replaces ? byId.get(entry.replaces) : null
    const order = entry.order ?? (target && replacedBy.get(target.id) === entry ? target.order : undefined) ?? 1000
    return { id: entry.id, role: entry.role, package: entry.package, entry: entry.entry, order, source: entry.source }
  })

  const seen = { id: new Map(), role: new Map() }
  for (const entry of entries) {
    for (const key of ['id', 'role']) {
      const first = seen[key].get(entry[key])
      if (first) problems.push(`${entry.source}: ${key} "${entry[key]}" is also declared in ${first}; two modules cannot share a ${key}${key === 'role' ? ' (a module takes over a role by naming the other in "replaces")' : ''}`)
      else seen[key].set(entry[key], entry.source)
    }
  }
  entries.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
  return { entries, replaced: [...replacedBy].map(([id, by]) => ({ id, by: by.id })), problems }
}

/**
 * The parts of a role module the host cannot run without: a landing route that exists, a view for every route, and a
 * label for every platform read the module shows. definePart checks these when a module is defined; checking again
 * when the suite loads it also covers a module that was assembled by hand, such as a replacement from elsewhere.
 * @returns {string[]} problems, empty when the module meets the contract
 */
export const moduleContractProblems = (module) => {
  const name = module?.id ?? '(no id)'
  if (!module || typeof module !== 'object') return ['is not a module object']
  const problems = []
  const routes = Array.isArray(module.routes) ? module.routes : []
  if (!module.role?.id) problems.push(`${name} has no role`)
  if (routes.length === 0) problems.push(`${name} has no routes`)
  else if (!routes.some((route) => route.id === module.role?.landing)) problems.push(`${name} lands on "${module.role?.landing}", which is not one of its routes`)
  for (const route of routes) if (typeof module.views?.[route.id] !== 'function') problems.push(`${name} has no view for route "${route.id}"`)
  for (const [unit, read] of Object.entries(module.reads ?? {})) if (typeof read?.label !== 'string' || !read.label) problems.push(`${name} reads "${unit}" but gives it no label`)
  return problems
}

/**
 * Load each entry's module and check it is the module the manifest says it is.
 * @param {ReturnType<typeof resolveManifests>['entries']} entries
 * @param {(packageName: string) => Promise<object>|object} loadPackage returns a package's exports
 */
export const assembleModules = async (entries, loadPackage) => {
  const problems = []
  const modules = []
  const loaded = new Map()
  for (const entry of entries) {
    if (!loaded.has(entry.package)) {
      try { loaded.set(entry.package, await loadPackage(entry.package)) } catch (error) { loaded.set(entry.package, error) }
    }
    const exports = loaded.get(entry.package)
    if (exports instanceof Error) { problems.push(`${entry.source}: could not load ${entry.package}: ${exports.message}`); continue }
    const module = exports?.[entry.entry]
    if (!module) { problems.push(`${entry.source}: ${entry.package} does not export "${entry.entry}"`); continue }
    if (module.id !== entry.id) { problems.push(`${entry.source}: ${entry.package}#${entry.entry} has id "${module.id}", the manifest says "${entry.id}"`); continue }
    if (module.role?.id !== entry.role) { problems.push(`${entry.source}: ${entry.package}#${entry.entry} serves role "${module.role?.id}", the manifest says "${entry.role}"`); continue }
    const broken = moduleContractProblems(module)
    if (broken.length) { problems.push(...broken.map((problem) => `${entry.source}: ${entry.package}#${entry.entry}: ${problem}`)); continue }
    modules.push(module)
  }
  return { modules, problems }
}

/** Throw one error listing every problem, so a broken manifest is fixed in one pass. */
export const failOnProblems = (problems) => {
  if (problems.length) throw new Error(`The suite's module manifests are not valid:\n  - ${problems.join('\n  - ')}`)
}

/** The suite's modules from manifest files and a package loader. */
export const modulesFromManifests = async (files, loadPackage, roles = ROLE_DIRECTORY) => {
  const resolved = resolveManifests(files, roles)
  failOnProblems(resolved.problems)
  const assembled = await assembleModules(resolved.entries, loadPackage)
  failOnProblems(assembled.problems)
  return assembled.modules
}
