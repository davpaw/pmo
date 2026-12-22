import { PolicyWorkflowError } from './policy-lifecycle.js'

/**
 * The policy assistant (8.20.17, G-003, G-037).
 *
 * An author states a change in words. The assistant turns it into a proposal: a revision of one published policy that waits as
 * `proposed` until a person takes it, then follows the same path as any draft (simulation, submission to the approval inbox, two
 * reviewers because the origin is automated). The assistant is an automated actor, so the lifecycle itself refuses it every other
 * move: it cannot adopt, simulate, submit, review or publish. It proposes inside the asking person's own write scope.
 *
 * The reading is deterministic and runs in this process: no model is called and no key is needed, so it is also the offline
 * fallback a model-backed reader would sit behind. A request that names a condition the policy does not hold (who it applies to,
 * a standing, a date) is refused with a reason; it is never applied partly. A refusal records the code only, never the words.
 */
export const POLICY_ASSISTANT_ACTOR = Object.freeze({ id: 'policy-assistant', kind: 'agent', roles: Object.freeze([]) })
/** The work the assistant is bound to. It proposes; it never carries a change out. */
export const POLICY_ASSISTANT_UNIT = 'policy-draft-proposal'
export const REQUEST_MAX = 300

const fold = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Conditions this assistant cannot model. Naming one refuses the request. */
const CUES = [
  ['standing', /\b(good standing|academic standing|probation|standing|buen estado|situacion academica|buena situacion)\b/],
  ['class year', /\b(seniors?|juniors?|sophomores?|freshm[ae]n|first[- ]year|ultimo ano|estudiantes de ultimo|primer ano|segundo ano)\b/],
  ['level', /\b(graduate|undergraduates?|posgrado|pregrado|graduados?)\b/],
  ['group', /\b(international|athletes?|veterans?|honors|internacionales|atletas|veteranos)\b/],
  ['grades', /\b(gpa|promedio)\b/],
  ['status', /\b(full[- ]time|part[- ]time|in[- ]state|out[- ]of[- ]state|major|majors|tiempo completo|medio tiempo)\b/],
  ['condition', /\b(if|unless|except|only|who|whose|whenever|when|provided|as long as|si|salvo|excepto|solo|unicamente|quienes|cuyo|cuyos|cuando|siempre que|a menos que)\b/],
]
const SUPPLIED = [/(?:^|\b)(?:to|a|at|en|hasta|de)\s+(\d{1,3})(?![\d.])/]

/** The conditions in a policy's tree that compare a source to a number. */
export const numericBounds = (nodes, found = []) => {
  for (const node of Array.isArray(nodes) ? nodes : [nodes]) {
    if (!node || typeof node !== 'object') continue
    if (typeof node.value === 'number' && Number.isFinite(node.value) && node.source?.path && node.valueFrom === undefined) found.push(node)
    if (Array.isArray(node.conditions)) numericBounds(node.conditions, found)
    if (node.condition) numericBounds(node.condition, found)
  }
  return found
}

const TOKEN_MIN = 4
const tokens = (value) => fold(value).split(/[^a-z0-9]+/).filter((word) => word.length >= TOKEN_MIN)

/**
 * Read a sentence against the policies an author may draft. Returns the one policy and number it names, or a refusal:
 * EMPTY, UNSUPPORTED_CONDITION (with the matched cue's kind), NO_POLICY, AMBIGUOUS_POLICY, NO_VALUE, AMBIGUOUS_VALUE,
 * NO_NUMERIC_CONDITION, AMBIGUOUS_CONDITION, NO_CHANGE.
 */
export const interpretPolicyRequest = (request, candidates, { policyId } = {}) => {
  const words = String(request ?? '').trim().slice(0, REQUEST_MAX)
  if (!words) return { ok: false, code: 'EMPTY' }
  const text = fold(words)
  for (const [kind, pattern] of CUES) if (pattern.test(text)) return { ok: false, code: 'UNSUPPORTED_CONDITION', cue: kind }
  const numbers = [...new Set(text.match(/(?<![\d.])\d{1,3}(?![\d.])/g) || [])]
  let named = candidates.filter((policy) => (policyId ? policy.id === policyId : fold(policy.id) && text.includes(fold(policy.id))) )
  if (!named.length && !policyId) {
    const scored = candidates.map((policy) => ({ policy, score: tokens(policy.title).filter((word) => text.includes(word)).length })).filter((entry) => entry.score > 0)
    const best = Math.max(0, ...scored.map((entry) => entry.score))
    named = scored.filter((entry) => entry.score === best).map((entry) => entry.policy)
  }
  if (!named.length) return { ok: false, code: 'NO_POLICY' }
  if (named.length > 1) return { ok: false, code: 'AMBIGUOUS_POLICY' }
  const policy = named[0]
  if (!numbers.length) return { ok: false, code: 'NO_VALUE' }
  let chosen = numbers.length === 1 ? numbers[0] : SUPPLIED[0].exec(text)?.[1]
  if (!chosen) return { ok: false, code: 'AMBIGUOUS_VALUE' }
  const bounds = numericBounds(policy.conditions)
  if (!bounds.length) return { ok: false, code: 'NO_NUMERIC_CONDITION', policyId: policy.id }
  if (bounds.length > 1) return { ok: false, code: 'AMBIGUOUS_CONDITION', policyId: policy.id }
  const value = Number(chosen)
  if (value === bounds[0].value) return { ok: false, code: 'NO_CHANGE', policyId: policy.id }
  return { ok: true, policy, bound: bounds[0], value, words }
}

const REFUSAL_MESSAGES = {
  EMPTY: 'Say what change you want.',
  UNSUPPORTED_CONDITION: 'The request names a condition this policy does not hold (who it applies to, a standing or a date). Nothing was drafted. Draft the change yourself or state only the number.',
  NO_POLICY: 'The request does not name a policy you may change.',
  AMBIGUOUS_POLICY: 'The request fits more than one policy. Name one.',
  NO_VALUE: 'The request names no number.',
  AMBIGUOUS_VALUE: 'The request names more than one number. Say which is the new value.',
  NO_NUMERIC_CONDITION: 'That policy has no number to change.',
  AMBIGUOUS_CONDITION: 'That policy has more than one number. Draft the change yourself.',
  NO_CHANGE: 'The new value matches the current policy.',
}

const clone = (value) => JSON.parse(JSON.stringify(value))
const nextDay = (iso) => new Date(Date.parse(iso) + 86400000).toISOString().slice(0, 10)

/**
 * @param {{ policies: object, catalog: object, now: () => string, audit: Function }} deps
 *   audit(type, actor, payload) records an event with the code and ids only.
 */
export const createPolicyAssistant = ({ policies, catalog, now = () => new Date().toISOString(), audit = () => {} }) => ({
  /** A person asks. Returns { draft, interpretation }, or throws a PolicyWorkflowError(ASSISTANT_REFUSED) carrying the reason. */
  propose(actor, body = {}) {
    if (actor?.kind !== 'person' || !(actor.roles || []).includes('policy-author')) throw new PolicyWorkflowError('ROLE_REQUIRED', 'Only a policy author can ask the assistant for a change.')
    const candidates = policies.active().filter((policy) => catalog.can(actor, policy, 'write'))
    const read = interpretPolicyRequest(body.request, candidates, { policyId: typeof body.policyId === 'string' ? body.policyId : undefined })
    if (!read.ok) {
      audit('policy.assistant_refused', actor, { code: read.code, ...(read.policyId ? { policyId: read.policyId } : {}) })
      const error = new PolicyWorkflowError('ASSISTANT_REFUSED', REFUSAL_MESSAGES[read.code])
      error.reason = { code: read.code, ...(read.cue ? { cue: read.cue } : {}), ...(read.policyId ? { policyId: read.policyId } : {}) }
      throw error
    }
    const candidate = clone(read.policy)
    const target = numericBounds(candidate.conditions)[0]
    const from = target.value
    target.value = read.value
    candidate.effectiveFrom = nextDay(now())
    delete candidate.effectiveUntil
    const interpretation = { policyId: read.policy.id, title: read.policy.title, path: target.source.path, operator: target.operator, from, to: read.value, fromVersion: read.policy.version }
    const draft = policies.propose({
      actor: POLICY_ASSISTANT_ACTOR,
      onBehalfOf: actor,
      policy: candidate,
      changeNote: `Proposed by the policy assistant: ${read.policy.title}, ${target.source.path} ${from} to ${read.value}.`,
      basis: `Requested by ${actor.id}`,
      assistant: { workUnit: POLICY_ASSISTANT_UNIT, request: read.words, interpretation },
    })
    audit('policy.assistant_proposed', actor, { draftId: draft.id, policyId: read.policy.id, from, to: read.value })
    return { draft, interpretation }
  },
})
