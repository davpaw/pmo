import { importSpecifiers } from './import-specifiers.js'
/**
 * Branching, commit and code-isolation rules. Pure and browser-safe: the CLI
 * feeds it facts from git, the UI feeds it the plan, tests feed it literals.
 */

import { COMPLETION_FIELDS, STEP_ID, validDate } from './schema.js'

const escapeRegExp = (text) => text.replace(/[.+^${}()|[\]\\]/g, '\\$&')

/** Translate a glob (`**`, `*`, `?`) to an anchored RegExp over posix paths. */
export const globToRegExp = (glob) => {
  let out = ''
  for (let i = 0; i < glob.length; i += 1) {
    const char = glob[i]
    if (char === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') {
          out += '(?:.*/)?'
          i += 2
        } else {
          out += '.*'
          i += 1
        }
      } else out += '[^/]*'
    } else if (char === '?') out += '[^/]'
    else out += escapeRegExp(char)
  }
  return new RegExp(`^${out}$`)
}

export const matchesAny = (path, globs) => globs.some((glob) => globToRegExp(glob).test(path))

/** Normalize a posix path; returns null if it climbs above the repo root. */
const normalize = (path) => {
  const out = []
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      if (out.length === 0) return null
      out.pop()
    } else out.push(part)
  }
  return out.join('/')
}

const dirname = (path) => path.split('/').slice(0, -1).join('/')

/* ------------------------------------------------------------------ branches */

/**
 * @returns {{ kind: 'step'|'plan'|'release'|'main'|'other', ok: boolean, stepId?: string, slug?: string, reason?: string }}
 */
export const classifyBranch = (name, project) => {
  if (project.branching.protected.includes(name)) {
    return { kind: 'main', ok: false, reason: `${name} is protected. Work on step/<id>-<slug> and open a pull request.` }
  }
  const step = new RegExp(project.branching.step).exec(name)
  if (step) return { kind: 'step', ok: true, stepId: step[1], slug: step[2] }
  const plan = new RegExp(project.branching.plan).exec(name)
  if (plan) return { kind: 'plan', ok: true, slug: plan[1] }
  const release = new RegExp(project.branching.release).exec(name)
  if (release) return { kind: 'release', ok: true, slug: release[1] }
  return {
    kind: 'other',
    ok: false,
    reason: `Branch "${name}" does not match step/<id>-<slug>, plan/<slug> or release/<slug>. Start work with: npm run pmo -- start <step id>`,
  }
}

/** @returns {string[]} problems; empty when the message is acceptable */
export const checkCommitMessage = (message, branch, project) => {
  const subject = String(message).split('\n')[0]
  if (new RegExp(project.commit.exempt).test(subject)) return []
  if (branch.kind === 'step') {
    const match = new RegExp(project.commit.stepPrefix).exec(subject)
    if (!match) return [`Commit subject must start with "[${branch.stepId}] ": "${subject}". Example: ${project.commit.example}`]
    if (match[1] !== branch.stepId) return [`Commit is tagged [${match[1]}] but this branch is for step ${branch.stepId}. One step per branch.`]
    return []
  }
  if (branch.kind === 'plan') {
    return new RegExp(project.commit.planPrefix).test(subject) ? [] : [`Commit subject on a plan branch must start with "plan: ": "${subject}"`]
  }
  if (branch.kind === 'release') {
    return new RegExp(project.commit.releasePrefix).test(subject) ? [] : [`Commit subject on a release branch must start with "release: ": "${subject}"`]
  }
  return [branch.reason ?? 'Commits are only allowed on step/, plan/ or release/ branches.']
}

/* --------------------------------------------------------------------- scope */

/** The globs a branch may change. `modules` is the catalog's modules by id; a module may declare `owns` globs. */
export const scopeFor = (branch, step, project, modules = {}) => {
  const always = project.alwaysAllowedPaths ?? []
  if (branch.kind === 'step') {
    const owned = (step?.modules ?? []).flatMap((id) => modules[id]?.owns ?? [`packages/${id}/**`])
    return {
      allow: [...owned, ...(step?.scope?.extra ?? []), ...(step?.scope?.contracts ?? []), ...(step?.scope?.docs ?? []), ...always],
      note: `step ${branch.stepId}: modules ${(step?.modules ?? []).join(', ') || '(none)'}`,
    }
  }
  if (branch.kind === 'plan') return { allow: ['packages/pmo/data/**', 'docs/**'], note: 'plan branch: PMO data and docs only' }
  if (branch.kind === 'release') {
    return { allow: ['integrity.lock.json', 'packages/*/package.json', 'package-lock.json'], note: 'release branch: integrity lock and versions only' }
  }
  return { allow: [], note: 'no scope: not on a step, plan or release branch' }
}

/**
 * Compare changed files with the branch scope and the frozen list.
 *
 * @param {string[]} files repo-relative posix paths
 * A frozen entry with `deleteUnlessExtra: true` lets a step that names the path in scope.extra delete it (`deleted` lists the paths the
 * branch deletes); adding or editing it stays frozen.
 *
 * @returns {{ file: string, rule: 'out-of-scope'|'frozen', reason: string }[]}
 */
export const checkChangedFiles = (files, branch, step, project, modules = {}, { workspaceLockOnly = false, deleted = [] } = {}) => {
  const { allow } = scopeFor(branch, step, project, modules)
  const extra = step?.scope?.extra ?? []
  const violations = []
  const removed = new Set(deleted)
  for (const file of files) {
    if (workspaceLockOnly && branch.kind === 'step' && file === 'package-lock.json') continue
    const frozen = (project.frozenPaths ?? []).find((entry) => globToRegExp(entry.glob).test(file))
    if (frozen) {
      const lifted =
        (frozen.unlessModule && (step?.modules ?? []).includes(frozen.unlessModule)) ||
        (frozen.allowOnBranchKind && frozen.allowOnBranchKind === branch.kind) ||
        (frozen.unlessExtra && matchesAny(file, extra)) ||
        (frozen.deleteUnlessExtra && removed.has(file) && matchesAny(file, extra))
      if (!lifted) {
        violations.push({ file, rule: 'frozen', reason: frozen.reason })
        continue
      }
    }
    if (!matchesAny(file, allow)) {
      violations.push({
        file,
        rule: 'out-of-scope',
        reason: branch.kind === 'step'
          ? `Not in step ${branch.stepId}'s scope. Add its module to the step (plan branch) or move this change to its own step.`
          : `Not allowed on a ${branch.kind} branch.`,
      })
    }
  }
  return violations
}

/* ------------------------------------------------------------------- imports */



/**
 * Import isolation over *added* lines only, so existing code is not re-litigated.
 *
 * @param {{ file: string, text: string }[]} added
 * @param {Record<string, { dependsOn: string[] }>} modulesById catalog modules, by package directory
 */
export const checkImports = (added, modulesById, project) => {
  const exempt = project.isolationExempt ?? []
  const declaredNow = new Map()
  for (const { file, text } of added) {
    const match = /^packages\/([^/]+)\/package\.json$/.exec(file)
    if (!match) continue
    for (const dep of text.matchAll(/"@highered\/([a-z0-9-]+)"/g)) {
      if (!declaredNow.has(match[1])) declaredNow.set(match[1], new Set())
      declaredNow.get(match[1]).add(dep[1])
    }
  }

  const violations = []
  for (const { file, text } of added) {
    const owner = /^packages\/([^/]+)\/(?!package\.json$)/.exec(file)?.[1]
    if (!owner || !/\.(?:js|mjs|cjs|jsx|ts|tsx)$/.test(file) || matchesAny(file, exempt)) continue
    for (const spec of importSpecifiers(text)) {
    if (spec === null) { violations.push({ file, rule: 'computed-import', reason: 'Computed module imports require a reviewed literal module mapping.', line: text.trim() }); continue }
    if (spec.startsWith('@highered/')) {
      const target = spec.slice('@highered/'.length).split('/')[0]
      const declared = new Set([...(modulesById[owner]?.dependsOn ?? []), ...(declaredNow.get(owner) ?? [])])
      if (target !== owner && !declared.has(target)) {
        violations.push({ file, rule: 'undeclared-dependency', reason: `imports ${spec} but ${owner} does not declare @highered/${target}. Add it to packages/${owner}/package.json in this step.`, line: text.trim() })
      }
    } else if (spec.startsWith('.')) {
      const resolved = normalize(`${dirname(file)}/${spec}`)
      if (resolved === null) {
        violations.push({ file, rule: 'escapes-repo', reason: `relative import ${spec} leaves the repository`, line: text.trim() })
      } else if (!resolved.startsWith(`packages/${owner}/`)) {
        if (resolved.startsWith('packages/')) {
          violations.push({ file, rule: 'deep-import', reason: `relative import into another package (${resolved}). Import @highered/<package> and declare it.`, line: text.trim() })
        } else if (!matchesAny(resolved, project.contractPaths ?? [])) {
          violations.push({ file, rule: 'outside-package', reason: `relative import reaches outside the package (${resolved}). Only src/contracts/** may be imported this way.`, line: text.trim() })
        }
      }
    }
  }
  }
  return violations
}

/* ------------------------------------------------------------- plan integrity */

const stable = (value) => JSON.stringify(value, (_key, v) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v)

const flatten = (plan) => {
  const nodes = new Map()
  for (const ws of plan?.workstreams ?? []) {
    nodes.set(ws.id, { level: 'workstream', value: { title: ws.title, summary: ws.summary } })
    for (const epic of ws.epics ?? []) {
      nodes.set(epic.id, { level: 'epic', value: { title: epic.title, summary: epic.summary } })
      for (const step of epic.steps ?? []) nodes.set(step.id, { level: 'step', value: step })
    }
  }
  return nodes
}

/**
 * On a step branch only the active step's completion fields may change.
 * On a plan branch anything goes (validatePlan still applies).
 *
 * @returns {string[]} problems
 */
export const checkPlanIntegrity = (basePlan, headPlan, branch) => {
  if (!['step', 'plan'].includes(branch.kind)) return []
  if (branch.kind === 'plan') {
    const before = flatten(basePlan); const after = flatten(headPlan); const problems = []
    for (const [id, node] of before) {
      if (node.level === 'step' && node.value.status !== 'roadmap' && stable(node) !== stable(after.get(id))) problems.push(`${id}: only roadmap steps may be changed or removed on a plan branch.`)
    }
    for (const [id, node] of after) {
      if (node.level === 'step' && (!before.has(id) || before.get(id).value.status === 'roadmap') && node.value.status !== 'roadmap') problems.push(`${id}: plan branches cannot set completion or status; use its step branch.`)
    }
    for (const [id, node] of after) {
      if (node.level !== 'step' || node.value.status !== 'roadmap') continue
      for (const field of COMPLETION_FIELDS.filter((name) => name !== 'status')) {
        if (stable(node.value[field]) !== stable(before.get(id)?.value[field])) problems.push(`${id}: plan branches cannot set ${field}; use its step branch.`)
      }
    }
    return problems
  }
  const base = flatten(basePlan)
  const head = flatten(headPlan)
  const problems = []
  const structure = (plan) => ({ ...plan, workstreams: plan.workstreams.map((w) => ({ ...w, epics: w.epics.map((e) => ({ ...e, steps: e.steps.map((s) => s.id) })) })) })
  for (const id of new Set([...base.keys(), ...head.keys()])) {
    const before = base.get(id)
    const after = head.get(id)
    if (!before) problems.push(`${id} was added. Adding plan items needs a plan/<slug> branch.`)
    else if (!after) problems.push(`${id} was removed. Removing plan items needs a plan/<slug> branch.`)
    else if (id !== branch.stepId && stable(before.value) !== stable(after.value)) {
      problems.push(`${id} changed. Only step ${branch.stepId} may change on this branch.`)
    } else if (id === branch.stepId && before.level === 'step') {
      const strip = (step) => Object.fromEntries(Object.entries(step).filter(([key]) => !COMPLETION_FIELDS.includes(key)))
      if (stable(strip(before.value)) !== stable(strip(after.value))) {
        const changed = [...new Set([...Object.keys(before.value), ...Object.keys(after.value)])]
          .filter((key) => !COMPLETION_FIELDS.includes(key) && stable(before.value[key]) !== stable(after.value[key]))
        problems.push(`Step ${id}: only ${COMPLETION_FIELDS.join(', ')} may change on a step branch (changed: ${changed.join(', ')}). Re-scoping needs a plan/<slug> branch.`)
      }
    }
  }
  if (stable(structure(basePlan)) !== stable(structure(headPlan))) problems.push('Plan hierarchy order or metadata changed; use a plan branch.')
  return problems
}

/**
 * Checks that must hold before a pull request is opened for a step.
 *
 * @param {{ pathExists: (path: string) => boolean }} context
 * @returns {string[]} problems
 */
export const checkReadyForPr = (step, context) => {
  const problems = []
  if (step.status !== 'complete') problems.push(`Step ${step.id} is "${step.status}" in plan.json. Mark it complete with evidence before opening the pull request.`)
  if (!Array.isArray(step.evidence) || step.evidence.length === 0) problems.push(`Step ${step.id} needs evidence paths.`)
  else for (const path of step.evidence) if (!context.pathExists(path)) problems.push(`Evidence path not found: ${path}`)
  if (!validDate(step.completedAt)) problems.push(`Step ${step.id} needs completedAt (YYYY-MM-DD).`)
  return problems
}

export const isStepId = (value) => STEP_ID.test(String(value))

/** Semantic manifest rules supplement path scopes. */
/**
 * True when a lockfile change only links brand-new workspace packages that the step itself creates:
 * every package.json behind a new `packages/<id>` entry is added in the same change, the step's
 * scope.extra declares it, and no other lock entry or top-level field moves. Anything else keeps the
 * dependency-edit rule.
 *
 * @param {{ file: string, before: string|null, after: string|null }[]} changes package manifests and the lock
 * @param {string[]} extra the step's scope.extra globs
 */
export const isNewWorkspaceLinkOnly = (changes, extra = []) => {
  const lock = changes.find((c) => c.file === 'package-lock.json')
  if (!lock || !lock.after) return false
  try {
    const before = lock.before ? JSON.parse(lock.before) : null
    const after = JSON.parse(lock.after)
    if (!before?.packages || !after.packages) return false
    const { packages: beforePackages, ...beforeRest } = before
    const { packages: afterPackages, ...afterRest } = after
    if (stable(beforeRest) !== stable(afterRest)) return false
    for (const key of Object.keys(beforePackages)) if (!(key in afterPackages) || stable(beforePackages[key]) !== stable(afterPackages[key])) return false
    const created = new Set(changes.filter((c) => /^packages\/[^/]+\/package\.json$/.test(c.file) && !c.before && c.after).map((c) => c.file.split('/')[1]))
    const added = Object.keys(afterPackages).filter((key) => !(key in beforePackages))
    if (!added.length) return false
    const linked = new Set()
    for (const key of added) {
      const workspace = /^packages\/([^/]+)$/.exec(key)
      if (workspace) {
        if (!created.has(workspace[1]) || !matchesAny(`packages/${workspace[1]}/package.json`, extra)) return false
        linked.add(workspace[1])
        continue
      }
      const link = /^node_modules\/(@[^/]+\/[^/]+|[^/@][^/]*)$/.exec(key)
      const entry = afterPackages[key]
      if (!link || stable(entry) !== stable({ resolved: entry.resolved, link: true }) || !/^packages\/[^/]+$/.test(entry.resolved ?? '') || !created.has(entry.resolved.split('/')[1])) return false
    }
    return added.every((key) => !key.startsWith('node_modules/') || linked.has(afterPackages[key].resolved.split('/')[1]))
  } catch { return false }
}

export const checkManifestChanges = (changes, branch, extra = []) => {
  const problems = []
  const manifests = changes.filter((c) => /(^|\/)package\.json$/.test(c.file))
  const parse = (value) => value ? JSON.parse(value) : {}
  const deps = (m) => Object.fromEntries(['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'].map((key) => [key, m[key] ?? {}]))
  try {
    for (const change of changes.filter((c) => /(^|\/)package(?:-lock)?\.json$/.test(c.file))) {
      const before = parse(change.before); const after = parse(change.after)
      if (branch.kind === 'release') {
        const withoutVersions = (value) => {
          const copy = structuredClone(value)
          delete copy.version
          if (change.file.endsWith('package-lock.json') && copy.packages) {
            for (const [path, entry] of Object.entries(copy.packages)) if (path === '' || path.startsWith('packages/')) delete entry.version
          }
          return copy
        }
        if (stable(withoutVersions(before)) !== stable(withoutVersions(after))) problems.push(`${change.file}: release branches may change versions only.`)
      }
    }
    if (branch.kind === 'step' && changes.some((c) => c.file === 'package-lock.json') && !isNewWorkspaceLinkOnly(changes, extra) && !manifests.some((c) => stable(deps(parse(c.before))) !== stable(deps(parse(c.after))))) problems.push('package-lock.json requires an accompanying package.json dependency change.')
  } catch { problems.push('Changed package manifests must be valid JSON.') }
  return problems
}
