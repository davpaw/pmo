import project from '../data/project.json' with { type: 'json' }
import { validPrReference } from './pull-requests.js'
import { pendingPackages } from './pending-packages.js'
import { isStub, stubProblems } from './archive-stub.js'
/**
 * Plan schema: vocabulary, validation and the one place the numbers are defined.
 * Pure and browser-safe. No fs, no process, no git.
 *
 * The plan is a tree: workstream (1) -> epic (1.2) -> step (1.2.3). A step is
 * the unit a person or agent is asked to implement: "implement step 2.3.1".
 */

export const STATUSES = ['complete', 'in_progress', 'incomplete', 'roadmap']
export const OPEN_STATUSES = ['in_progress', 'incomplete', 'roadmap']
export const STEP_KINDS = ['build', 'decision', 'external']
export const EFFORT_POINTS = { XS: 1, S: 2, M: 3, L: 5, XL: 8 }
export const RISK_FACTOR = { low: 1, medium: 0.8, high: 0.6 }

/**
 * What a step changes for a new customer's setup: nothing, a setting or credential
 * (config), or the data a college loads (data). The last two must be carried by
 * setup-orchestrator and customer-onboarding (G-031).
 */
export const ONBOARDING_IMPACTS = ['none', 'config', 'data']
export const ONBOARDING_MODULES = ['setup-orchestrator', 'customer-onboarding']

export const STEP_ID = /^\d+\.\d+\.\d+$/
export const EPIC_ID = /^\d+\.\d+$/
export const WORKSTREAM_ID = /^\d+$/

/** Fields a step branch may change on the active step (see project.json completion). */
export const COMPLETION_FIELDS = ['status', 'evidence', 'completedAt', 'notes']

export const validDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const isStringList = (v) => Array.isArray(v) && v.every((s) => typeof s === 'string' && s.trim() !== '')
const parseId = (id) => id.split('.').map(Number)

/** Compare "2.10.1" style ids numerically. */
export const compareIds = (a, b) => {
  const left = parseId(a)
  const right = parseId(b)
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? -1) - (right[i] ?? -1)
    if (diff !== 0) return diff
  }
  return 0
}

export const isOpen = (step) => OPEN_STATUSES.includes(step.status)

/**
 * Validate a plan. Returns a list of human-readable problems (empty when valid).
 *
 * @param {object} plan
 * @param {{ moduleIds?: Iterable<string>, pathExists?: (path: string) => boolean, packageRoot?: string, verifyArchive?: (stub: object) => string | null }} [context]
 *   verifyArchive: given an archived-step stub, returns a problem or null (omit it where no files can be read).
 *   moduleIds: package directory names that exist; pathExists: checks `evidence` paths. A module missing from
 *   moduleIds is accepted while an open step declares `<packageRoot>/<module>/**` in scope.extra (pending-packages.js).
 */
export const validatePlan = (plan, context = {}) => {
  const problems = []
  const add = (where, message) => problems.push(`${where}: ${message}`)
  if (!isObject(plan)) return ['plan: must be an object']
  const moduleIds = context.moduleIds
    ? new Set([...context.moduleIds, ...pendingPackages(plan, { moduleIds: context.moduleIds, packageRoot: context.packageRoot }).keys()])
    : null
  if (!Array.isArray(plan.workstreams) || plan.workstreams.length === 0) {
    return ['plan: workstreams must be a non-empty array']
  }

  const steps = new Map()
  const seen = new Set()
  const claim = (id, where) => {
    if (seen.has(id)) add(where, `duplicate id ${id}`)
    seen.add(id)
  }

  for (const ws of plan.workstreams) {
    const wsWhere = `workstream ${ws?.id}`
    if (!WORKSTREAM_ID.test(String(ws?.id))) add(wsWhere, 'id must be a number like "2"')
    claim(String(ws?.id), wsWhere)
    if (!ws?.title) add(wsWhere, 'title is required')
    if (!ws?.summary) add(wsWhere, 'summary is required')
    if (!Array.isArray(ws?.epics) || ws.epics.length === 0) add(wsWhere, 'epics must be a non-empty array')

    for (const epic of Array.isArray(ws?.epics) ? ws.epics : []) {
      const epicWhere = `epic ${epic?.id}`
      if (!EPIC_ID.test(String(epic?.id))) add(epicWhere, 'id must look like "2.3"')
      else if (!String(epic.id).startsWith(`${ws.id}.`)) add(epicWhere, `id must start with "${ws.id}."`)
      claim(String(epic?.id), epicWhere)
      if (!epic?.title) add(epicWhere, 'title is required')
      if (!epic?.summary) add(epicWhere, 'summary is required')
      if (!Array.isArray(epic?.steps) || epic.steps.length === 0) add(epicWhere, 'steps must be a non-empty array')

      for (const step of Array.isArray(epic?.steps) ? epic.steps : []) {
        const where = `step ${step?.id}`
        if (!STEP_ID.test(String(step?.id))) add(where, 'id must look like "2.3.1"')
        else if (!String(step.id).startsWith(`${epic.id}.`)) add(where, `id must start with "${epic.id}."`)
        claim(String(step?.id), where)
        steps.set(String(step?.id), step)
        validateStep(step, where, { add, moduleIds, pathExists: context.pathExists })
        // An archived step's record is checked against its archive file, never against the modules or paths that exist now.
        if (isStub(step) && context.verifyArchive) {
          const problem = context.verifyArchive(step)
          if (problem) add(where, problem)
        }
      }
    }
  }

  for (const [id, step] of steps) {
    for (const dep of Array.isArray(step?.dependsOn) ? step.dependsOn : []) {
      const target = steps.get(dep)
      if (!target) add(`step ${id}`, `dependsOn unknown step ${dep}`)
      else if (dep === id) add(`step ${id}`, 'cannot depend on itself')
      else if (step.status === 'complete' && target.status !== 'complete') {
        add(`step ${id}`, `is complete but depends on ${dep}, which is ${target.status}`)
      }
    }
  }

  const cycle = findCycle(steps)
  if (cycle) problems.push(`plan: dependency cycle ${cycle.join(' -> ')}`)
  return problems
}

/** A serial group names work that edits one shared file; steps in a group are never claimed at the same time. */
export const SERIAL_GROUP = /^[a-z0-9][a-z0-9-]{0,48}$/

const validateStep = (step, where, { add, moduleIds, pathExists }) => {
  if (!isObject(step)) return add(where, 'must be an object')
  if (isStub(step)) {
    for (const problem of stubProblems(step)) add(where, problem)
    return undefined
  }
  if (!step.title) add(where, 'title is required')
  if (!step.summary) add(where, 'summary is required')
  if (!STATUSES.includes(step.status)) add(where, `status must be one of ${STATUSES.join(', ')}`)
  if (step.kind !== undefined && !STEP_KINDS.includes(step.kind)) add(where, `kind must be one of ${STEP_KINDS.join(', ')}`)
  if (step.dismissedPullRequests !== undefined && (!Array.isArray(step.dismissedPullRequests) || step.dismissedPullRequests.some((ref) => !validPrReference(ref) || typeof ref.reason !== 'string' || ref.reason.trim().length < 12))) add(where, 'dismissedPullRequests must name PR references and a reviewable reason of at least 12 characters')
  if (step.requiresPullRequests !== undefined && (!Array.isArray(step.requiresPullRequests) || step.requiresPullRequests.some((ref) => !validPrReference(ref)) || new Set(step.requiresPullRequests.map((ref) => `${ref.repository || ''}#${ref.number}`)).size !== step.requiresPullRequests.length)) add(where, 'requiresPullRequests must contain distinct positive PR numbers and optional owner/repository names')
  if (step.dependsOn !== undefined && !isStringList(step.dependsOn)) add(where, 'dependsOn must be a list of step ids')
  if (step.tags !== undefined && !isStringList(step.tags)) add(where, 'tags must be a list of strings')
  if (step.serial !== undefined && !(typeof step.serial === 'string' && SERIAL_GROUP.test(step.serial))) add(where, 'serial must be a group name: lowercase letters, digits and hyphens, starting with a letter or digit')
  if (step.tasks !== undefined && !isStringList(step.tasks)) add(where, 'tasks must be a list of strings')

  if (step.modules !== undefined) {
    if (!isStringList(step.modules)) add(where, 'modules must be a list of package directory names')
    else if (moduleIds) {
      for (const id of step.modules) if (!moduleIds.has(id)) add(where, `unknown module "${id}"`)
    }
  }

  if (step.completedAt !== undefined && !validDate(step.completedAt)) add(where, 'completedAt must be a real YYYY-MM-DD date')
  if (step.status === 'complete' && !step.completedAt && !(project.completion.legacyUndatedSteps ?? []).includes(step.id)) add(where, 'a newly completed step needs completedAt')
  if (step.env !== undefined) {
    if (!isObject(step.env)) add(where, 'env must be an object')
    else {
      for (const field of ['keys', 'required', 'services']) if (step.env[field] !== undefined && !isStringList(step.env[field])) add(where, `env.${field} must be a list of strings`)
      if (Array.isArray(step.env.required) && step.env.required.some((key) => !Array.isArray(step.env.keys) || !step.env.keys.includes(key))) add(where, 'env.required must be a subset of env.keys')
      if (step.env.ports !== undefined && (!Array.isArray(step.env.ports) || step.env.ports.some((port) => !Number.isInteger(port) || port < 1 || port > 65535))) add(where, 'env.ports must contain valid TCP port numbers')
    }
  }
  if (step.status === 'complete') {
    if (!isStringList(step.evidence) || step.evidence.length === 0) {
      add(where, 'a complete step needs evidence: the paths that prove it')
    } else if (pathExists) {
      for (const path of step.evidence) if (!pathExists(path)) add(where, `evidence path not found: ${path}`)
    }
    return undefined
  }

  // Open steps carry everything needed to decide and to implement.
  if (!isStringList(step.modules) || step.modules.length === 0) add(where, 'modules is required (package directory names)')
  if (step.modules?.length > 1 && !step.scope?.crossModuleReason) {
    add(where, 'a step touching more than one module needs scope.crossModuleReason')
  }
  if (!isObject(step.effort) || !(step.effort.size in EFFORT_POINTS)) {
    add(where, `effort.size must be one of ${Object.keys(EFFORT_POINTS).join(', ')}`)
  }
  if (!isObject(step.risk) || !(step.risk.level in RISK_FACTOR) || !step.risk.notes) {
    add(where, `risk needs level (${Object.keys(RISK_FACTOR).join(', ')}) and notes`)
  }
  if (!isObject(step.value) || !Number.isInteger(step.value.score) || step.value.score < 1 || step.value.score > 5 || !step.value.why) {
    add(where, 'value needs an integer score 1-5 and why')
  }
  if (!isStringList(step.acceptance) || step.acceptance.length === 0) add(where, 'acceptance must list at least one testable outcome')
  if (step.scope !== undefined) {
    if (!isObject(step.scope)) add(where, 'scope must be an object')
    else {
      if (step.scope.upstreamExceptions !== undefined && (!Array.isArray(step.scope.upstreamExceptions) || step.scope.upstreamExceptions.some(entry => typeof entry?.path !== 'string' || entry.path.startsWith('/') || entry.path.split('/').some(part => !part || part === '..' || part === '.') || typeof entry.reason !== 'string' || entry.reason.trim().length < 20))) add(where, 'scope.upstreamExceptions needs safe package-relative paths and reviewed reasons of at least 20 characters')
      for (const key of ['extra', 'contracts', 'docs']) {
        if (step.scope[key] !== undefined && !isStringList(step.scope[key])) add(where, `scope.${key} must be a list of path globs`)
      }
      if (step.scope.onboardingReason !== undefined && (typeof step.scope.onboardingReason !== 'string' || step.scope.onboardingReason.trim() === '')) {
        add(where, 'scope.onboardingReason must be a non-empty string')
      }
    }
  }
  validateOnboarding(step, where, add)
  if (step.questions !== undefined) {
    if (!Array.isArray(step.questions)) add(where, 'questions must be a list')
    else {
      step.questions.forEach((q, i) => {
        if (!q?.id || !q?.ask || !q?.why || typeof q.blocking !== 'boolean') {
          add(where, `questions[${i}] needs id, ask, why and blocking (true/false)`)
        } else if (!q.blocking && (q.default === undefined || q.default === '')) {
          add(where, `question "${q.id}" is non-blocking and needs a default`)
        }
      })
    }
  }
  if (step.env !== undefined && !isObject(step.env)) add(where, 'env must be an object')
  return undefined
}

/** An open step says whether it changes what a new customer must configure or load, and where that is carried. */
const validateOnboarding = (step, where, add) => {
  if (!ONBOARDING_IMPACTS.includes(step.onboarding)) {
    add(where, `onboarding must be one of ${ONBOARDING_IMPACTS.join(', ')}`)
    return
  }
  if (step.onboarding === 'none' || !isStringList(step.modules)) return
  const missing = ONBOARDING_MODULES.filter((id) => !step.modules.includes(id))
  const reason = step.scope?.onboardingReason
  if (missing.length > 0 && !(typeof reason === 'string' && reason.trim() !== '')) {
    add(where, `onboarding is ${step.onboarding}, so modules must include ${missing.join(' and ')}, or scope.onboardingReason must say where it is covered`)
  }
}

const findCycle = (steps) => {
  const state = new Map()
  const path = []
  const visit = (id) => {
    state.set(id, 1)
    path.push(id)
    for (const dep of Array.isArray(steps.get(id)?.dependsOn) ? steps.get(id).dependsOn : []) {
      if (!steps.has(dep)) continue
      if (state.get(dep) === 1) return [...path.slice(path.indexOf(dep)), dep]
      if (!state.has(dep)) {
        const found = visit(dep)
        if (found) return found
      }
    }
    path.pop()
    state.set(id, 2)
    return null
  }
  for (const id of steps.keys()) {
    if (!state.has(id)) {
      const found = visit(id)
      if (found) return found
    }
  }
  return null
}

/**
 * Check the intake workflow: every transition joins statuses that exist, every
 * status can be reached from the initial one, the approval and hand-off moves
 * the PMO depends on exist, and nothing leaves In Delivery for Approved for Build.
 */
const validateTransitions = (project, names, context) => {
  const problems = []
  const transitions = Array.isArray(project.transitions) ? project.transitions : []
  if (!names.has(project.initialStatus)) problems.push('initialStatus must be one of the statuses')
  if (transitions.length === 0) return [...problems, 'transitions must be a non-empty array']
  const edges = []
  for (const transition of transitions) {
    const label = `transition ${transition?.name}`
    if (!transition?.name || !transition?.movedBy) problems.push(`${label} needs a name and movedBy`)
    const from = Array.isArray(transition?.from) ? transition.from : []
    if (from.length === 0) problems.push(`${label} needs from`)
    for (const status of [...from, transition?.to]) if (!names.has(status)) problems.push(`${label} uses unknown status ${status}`)
    for (const status of from) edges.push([status, transition?.to])
  }
  const has = (from, to) => edges.some(([a, b]) => a === from && b === to)
  const { approvedStatus, handoffStatus } = context
  if (approvedStatus && !edges.some(([from, to]) => to === approvedStatus && from !== handoffStatus)) problems.push(`nothing moves an issue into "${approvedStatus}"`)
  if (approvedStatus && handoffStatus) {
    if (!has(approvedStatus, handoffStatus)) problems.push(`the PMO moves an issue from "${approvedStatus}" to "${handoffStatus}", so that transition must exist`)
    if (has(handoffStatus, approvedStatus)) problems.push(`"${handoffStatus}" must not move back to "${approvedStatus}"`)
  }
  const reached = new Set([project.initialStatus])
  for (let grew = true; grew;) {
    grew = false
    for (const [from, to] of edges) if (reached.has(from) && !reached.has(to)) { reached.add(to); grew = true }
  }
  for (const name of names) if (!reached.has(name)) problems.push(`status "${name}" cannot be reached from "${project.initialStatus}"`)
  return problems
}

/**
 * Validate the Jira structure. `context` carries the names the feedback
 * gateway uses, so the file and the code cannot drift apart.
 *
 * @param {object} jira
 * @param {{ project?: string, approvedStatus?: string, handoffStatus?: string, handedOffLabel?: string, labelKeys?: string[] }} [context]
 */
export const validateJira = (jira, context = {}) => {
  const problems = []
  const add = (where, message) => problems.push(`jira ${where}: ${message}`)
  if (!isObject(jira)) return ['jira: must be an object']
  const keys = new Set()
  const projects = Array.isArray(jira.projects) ? jira.projects : []
  if (projects.length === 0) add('projects', 'must be a non-empty array')

  for (const project of projects) {
    const where = `project ${project?.key}`
    if (!/^[A-Z][A-Z0-9]{1,9}$/.test(String(project?.key))) add(where, 'key must look like HEDFB')
    if (keys.has(project?.key)) add(where, 'duplicate key')
    keys.add(project?.key)
    for (const field of ['name', 'purpose']) if (!project?.[field]) add(where, `${field} is required`)
    if (!['intake', 'delivery'].includes(project?.role)) add(where, 'role must be intake or delivery')
    if (!isObject(project?.access) || Object.keys(project.access).length === 0) add(where, 'access is required')
    if (!Array.isArray(project?.issueTypes) || project.issueTypes.length === 0 || project.issueTypes.some((type) => !type?.name || !type?.use)) add(where, 'issueTypes need a name and a use')
    const statuses = Array.isArray(project?.statuses) ? project.statuses : []
    if (statuses.length === 0) add(where, 'statuses must be a non-empty array')
    const names = new Set()
    for (const status of statuses) {
      if (!status?.name || !status?.meaning || !status?.movedBy) add(where, `status ${status?.name} needs name, meaning and movedBy`)
      if (!['todo', 'in_progress', 'done'].includes(status?.category)) add(where, `status ${status?.name} category must be todo, in_progress or done`)
      if (names.has(status?.name)) add(where, `duplicate status ${status?.name}`)
      names.add(status?.name)
    }
    if (project?.role === 'intake') {
      if (context.project && project.key !== context.project) add(where, `the feedback gateway files into ${context.project}`)
      for (const name of [context.approvedStatus, context.handoffStatus].filter(Boolean)) if (!names.has(name)) add(where, `status "${name}" is used by the PMO and must exist`)
      if (!Array.isArray(project.approvalChecklist) || project.approvalChecklist.length === 0) add(where, 'approvalChecklist is required')
      problems.push(...validateTransitions(project, names, context).map((message) => `jira ${where}: ${message}`))
      const labels = Object.keys(project.labels ?? {})
      for (const label of [context.handedOffLabel, ...(context.labelKeys ?? [])].filter(Boolean)) if (!labels.includes(label)) add(where, `labels must describe "${label}"`)
    }
  }
  for (const role of ['intake', 'delivery']) if (!projects.some((project) => project?.role === role)) add('projects', `needs a ${role} project`)

  if (!isObject(jira.sourceOfTruth) || !jira.sourceOfTruth.rule) add('sourceOfTruth', 'needs a rule')
  const loop = Array.isArray(jira.loop) ? jira.loop : []
  if (loop.length === 0) add('loop', 'must list the stages')
  loop.forEach((stage, index) => {
    if (stage?.n !== index + 1) add('loop', `stage ${index + 1} must be numbered ${index + 1}`)
    for (const field of ['stage', 'where', 'owner', 'exit']) if (!stage?.[field]) add('loop', `stage ${index + 1} needs ${field}`)
  })
  for (const filter of Array.isArray(jira.filters) ? jira.filters : []) if (!filter?.name || !filter?.jql) add('filters', 'each filter needs a name and jql')
  if (!isStringList(jira.dataHandling) || jira.dataHandling.length === 0) add('dataHandling', 'must state how personal data is handled')
  return problems
}

/** Validate guardrails shape; returns problems. */
export const validateGuardrails = (guardrails, context = {}) => {
  const problems = []
  const ids = new Set()
  for (const rule of guardrails?.rules ?? []) {
    const where = `guardrail ${rule?.id}`
    if (!/^G-\d{3}$/.test(String(rule?.id))) problems.push(`${where}: id must look like G-001`)
    if (ids.has(rule?.id)) problems.push(`${where}: duplicate id`)
    ids.add(rule?.id)
    for (const key of ['title', 'rule', 'source']) if (!rule?.[key]) problems.push(`${where}: ${key} is required`)
    if (!['test', 'validator', 'hook', 'ci', 'manual'].includes(rule?.enforcement?.kind)) problems.push(`${where}: enforcement.kind is invalid`)
    if (rule?.enforcement?.kind !== 'manual' && !rule?.enforcement?.ref) problems.push(`${where}: enforcement.ref is required`)
    if (!['must', 'should'].includes(rule?.severity)) problems.push(`${where}: severity must be must or should`)
    if (!isStringList(rule?.appliesTo) || rule.appliesTo.length === 0) problems.push(`${where}: appliesTo is required`)
    const ref = rule?.enforcement?.ref
    if (context.pathExists && typeof ref === 'string' && /^(test|packages)\/\S+\.test\.js$/.test(ref) && !context.pathExists(ref)) {
      problems.push(`${where}: enforcement ref not found: ${ref}`)
    }
  }
  if (!Array.isArray(guardrails?.rules) || guardrails.rules.length === 0) problems.push('guardrails: rules must be a non-empty array')
  return problems
}
