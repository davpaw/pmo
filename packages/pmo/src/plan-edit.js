/**
 * Adding a step to the plan without hand-editing plan.json.
 *
 * Pure and browser-safe: text in, text out. The plan file is large and laid
 * out by hand, so a step is inserted into the epic's `steps` array as text and
 * nothing else in the file moves; re-serialising the file would rewrite it.
 */

import { COMPLETION_FIELDS, EFFORT_POINTS, RISK_FACTOR, STEP_KINDS, validatePlan } from './schema.js'

/** The skeleton `pmo plan template` prints. Placeholders fail validation until they are filled. */
export const STEP_TEMPLATE = Object.freeze({
  title: '',
  summary: '',
  kind: 'build',
  modules: [''],
  dependsOn: [],
  effort: { size: 'M' },
  risk: { level: 'low', notes: '' },
  value: { score: 3, why: '' },
  tags: [],
  questions: [],
  acceptance: [''],
})

/** What each field of the skeleton accepts, for the lines printed beside it. */
export const TEMPLATE_HINTS = Object.freeze([
  'title, summary: required text',
  `kind: ${STEP_KINDS.join(' | ')} (default build)`,
  'modules: package directory names; more than one needs scope.crossModuleReason',
  'dependsOn: step ids that must be complete first',
  `effort.size: ${Object.keys(EFFORT_POINTS).join(' | ')}`,
  `risk.level: ${Object.keys(RISK_FACTOR).join(' | ')}; risk.notes: required text`,
  'value.score: integer 1-5; value.why: required text',
  'acceptance: at least one testable outcome',
  'questions: { id, ask, why, blocking, default }; a non-blocking question needs a default',
  'optional: scope { extra, contracts, docs, crossModuleReason }, externalDeps, tasks, env, tags',
  'id: omit to take the next free id in the epic; status is always roadmap',
])

/** Keys written on the first two lines of a step, in this order. The rest follow one to a line. */
const HEAD = ['id', 'title', 'summary']
const STATE = ['status', 'kind', 'modules', 'dependsOn']
const TAIL = ['scope', 'effort', 'risk', 'value', 'externalDeps', 'tags', 'questions', 'tasks', 'env', 'acceptance']
const DROP_WHEN_EMPTY = ['dependsOn', 'tags', 'questions', 'tasks', 'externalDeps']

const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

const findEpic = (plan, epicId) => {
  for (const ws of plan?.workstreams ?? []) for (const epic of ws.epics ?? []) if (epic.id === epicId) return epic
  return null
}

/** The next unused step id in an epic (e.g. "4.4.11"), or null when the epic does not exist. */
export const nextStepId = (plan, epicId) => {
  const epic = findEpic(plan, epicId)
  if (!epic) return null
  const last = (epic.steps ?? []).map((step) => Number(String(step.id).split('.')[2])).filter(Number.isInteger)
  return `${epicId}.${last.length === 0 ? 1 : Math.max(...last) + 1}`
}

/**
 * Turn a draft into a new step and check it against the plan schema.
 *
 * @param {object} plan the current plan
 * @param {string} epicId e.g. "4.4"
 * @param {object} draft the step as supplied; id optional
 * @param {{ moduleIds?: Iterable<string>, pathExists?: (path: string) => boolean }} [context]
 * @returns {{ step: object|null, problems: string[] }} step is null when there are problems
 */
export const prepareStep = (plan, epicId, draft, context = {}) => {
  const epic = findEpic(plan, epicId)
  if (!epic) return { step: null, problems: [`epic ${epicId} is not in the plan`] }
  if (!isPlainObject(draft)) return { step: null, problems: ['the step must be a JSON object'] }

  const problems = []
  for (const field of COMPLETION_FIELDS.filter((name) => name !== 'status')) {
    if (draft[field] !== undefined) problems.push(`${field} is set when a step is completed, not when it is added`)
  }
  if (draft.status !== undefined && draft.status !== 'roadmap') {
    problems.push(`a new step is added as roadmap, not ${JSON.stringify(draft.status)}`)
  }
  const used = new Set((epic.steps ?? []).map((step) => step.id))
  if (draft.id !== undefined) {
    if (!String(draft.id).startsWith(`${epicId}.`)) problems.push(`id ${draft.id} does not belong to epic ${epicId}`)
    else if (used.has(draft.id)) problems.push(`id ${draft.id} is already used`)
  }
  if (problems.length > 0) return { step: null, problems }

  const step = { id: draft.id ?? nextStepId(plan, epicId), ...draft, status: 'roadmap' }
  for (const key of DROP_WHEN_EMPTY) if (Array.isArray(step[key]) && step[key].length === 0) delete step[key]

  // Report what the new step adds, not what the plan already had to say.
  const before = new Set(validatePlan(plan, context))
  const candidate = structuredClone(plan)
  findEpic(candidate, epicId).steps.push(step)
  const added = validatePlan(candidate, context).filter((problem) => !before.has(problem))
  return added.length > 0 ? { step: null, problems: added } : { step, problems: [] }
}

/* ---------------------------------------------------------------- rendering */

/** `{ "a": 1 }` and `["a", "b"]`: the compact style the plan file uses inside a line. */
const compact = (value) => {
  if (Array.isArray(value)) return `[${value.map(compact).join(', ')}]`
  if (isPlainObject(value)) {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined)
    return entries.length === 0 ? '{}' : `{ ${entries.map(([k, v]) => `${JSON.stringify(k)}: ${compact(v)}`).join(', ')} }`
  }
  return JSON.stringify(value)
}

/** A step as the plan file lays it out: head, state, then one field to a line. */
export const renderStep = (step, indent) => {
  const field = (key) => `${JSON.stringify(key)}: ${compact(step[key])}`
  const present = (keys) => keys.filter((key) => step[key] !== undefined)
  const known = new Set([...HEAD, ...STATE, ...TAIL])
  const rest = Object.keys(step).filter((key) => !known.has(key))
  const lines = [
    present(HEAD).map(field).join(', '),
    present(STATE).map(field).join(', '),
    ...present(TAIL).map(field),
    ...rest.map(field),
  ].filter(Boolean)
  const inner = `${indent}  `
  return `${indent}{\n${lines.map((line) => `${inner}${line}`).join(',\n')}\n${indent}}`
}

/* ---------------------------------------------------------------- insertion */

/** JSON with object keys sorted, so two values compare equal whatever order their keys were written in. */
const canonical = (value) => JSON.stringify(value, (_, v) => (isPlainObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v))

/** Index of the `]` that closes the array opened at `open`, skipping strings. */
const closingBracket = (text, open) => {
  let depth = 0
  let inString = false
  for (let i = open; i < text.length; i += 1) {
    const ch = text[i]
    if (inString) {
      if (ch === '\\') i += 1
      else if (ch === '"') inString = false
    } else if (ch === '"') inString = true
    else if (ch === '[') depth += 1
    else if (ch === ']') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

/**
 * Insert a step at the end of an epic's steps in the plan file's text.
 * Throws if the epic cannot be found or if anything but the new step changed.
 *
 * @param {string} text plan.json
 * @param {string} epicId
 * @param {object} step
 * @returns {string} the new text
 */
export const insertStep = (text, epicId, step) => {
  const idAt = text.indexOf(`"id": "${epicId}"`)
  if (idAt < 0) throw new Error(`epic ${epicId} not found in the plan file`)
  const stepsAt = text.indexOf('"steps"', idAt)
  const open = stepsAt < 0 ? -1 : text.indexOf('[', stepsAt)
  const close = open < 0 ? -1 : closingBracket(text, open)
  if (close < 0) throw new Error(`could not find the steps of epic ${epicId}`)

  const lineStart = text.lastIndexOf('\n', stepsAt) + 1
  const stepsIndent = /^\s*/.exec(text.slice(lineStart, stepsAt))[0]
  const lastEnd = text.slice(0, close).trimEnd().length
  const next = `${text.slice(0, lastEnd)},\n${renderStep(step, `${stepsIndent}  `)}${text.slice(lastEnd, close)}${text.slice(close)}`

  const expected = JSON.parse(text)
  findEpic(expected, epicId).steps.push(step)
  if (canonical(JSON.parse(next)) !== canonical(expected)) {
    throw new Error('refusing to write: the insertion would change more than the new step')
  }
  return next
}
