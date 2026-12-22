import { POLICIES, isValidValue, reviewersRequired, simulatePolicy } from './policies.js'

/**
 * The policy assistant of the standalone studio (8.20.17, G-003, G-037, G-007).
 *
 * It has the same interface the platform's policy assistant has (platform-server policy-assistant.js): a request goes in, and
 * either a proposal or a refusal with a reason comes out. A proposal is a draft that waits for a person to take it; the assistant
 * has no way to simulate, submit, review or publish, and the studio store gives it none. The reading is deterministic and local, so
 * it is also the offline fallback: no model is called and no key is needed. The platform build reads the request on the server.
 *
 * A request that names a condition the sample policies do not hold (who it applies to, a standing, a date) is refused with the
 * reason; it is never applied partly.
 */
export const POLICY_ASSISTANT = Object.freeze({ id: 'policy-assistant', workUnit: 'policy-draft-proposal', effect: 'propose', canPublish: false, canApprove: false })
export const REQUEST_MAX = 300

const fold = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** The conditions the sample policies cannot hold. The kind names the reason shown to the author. */
export const UNSUPPORTED_CUES = Object.freeze([
  ['standing', /\b(good standing|academic standing|probation|standing|buen estado|situacion academica|buena situacion)\b/],
  ['class year', /\b(seniors?|juniors?|sophomores?|freshm[ae]n|first[- ]year|ultimo ano|estudiantes de ultimo|primer ano|segundo ano)\b/],
  ['level', /\b(graduate|undergraduates?|posgrado|pregrado|graduados?)\b/],
  ['group', /\b(international|athletes?|veterans?|honors|internacionales|atletas|veteranos)\b/],
  ['grades', /\b(gpa|promedio)\b/],
  ['status', /\b(full[- ]time|part[- ]time|in[- ]state|out[- ]of[- ]state|major|majors|tiempo completo|medio tiempo)\b/],
  ['condition', /\b(if|unless|except|only|who|whose|whenever|when|provided|as long as|si|salvo|excepto|solo|unicamente|quienes|cuyo|cuyos|cuando|siempre que|a menos que)\b/],
])
const POLICY_WORDS = Object.freeze([
  ['pol-transfer', /transfer|traslado|transferencia/],
  ['pol-waitlist', /wait ?list|offer|hours?|lista de espera|oferta|horas?/],
  ['pol-overload', /overload|credit|load|sobrecarga|credito|carga/],
])

/**
 * Read a sentence. Returns { ok: true, policyId, value, words } or { ok: false, code, cue? } where code is one of EMPTY,
 * UNSUPPORTED_CONDITION, NO_POLICY, NO_VALUE, AMBIGUOUS_VALUE, OUT_OF_RANGE, NO_CHANGE.
 */
export const interpretRequest = (request, currentValue = (policy) => policy.param.value) => {
  const words = String(request ?? '').trim().slice(0, REQUEST_MAX)
  if (!words) return { ok: false, code: 'EMPTY' }
  const text = fold(words)
  for (const [cue, pattern] of UNSUPPORTED_CUES) if (pattern.test(text)) return { ok: false, code: 'UNSUPPORTED_CONDITION', cue }
  const rule = POLICY_WORDS.find(([, pattern]) => pattern.test(text))
  if (!rule) return { ok: false, code: 'NO_POLICY' }
  const policy = POLICIES.find((entry) => entry.id === rule[0])
  const numbers = [...new Set(text.match(/(?<![\d.])\d{1,3}(?![\d.])/g) || [])]
  if (!numbers.length) return { ok: false, code: 'NO_VALUE', policyId: policy.id }
  const chosen = numbers.length === 1 ? numbers[0] : /(?:^|\b)(?:to|a|at|en|hasta|de)\s+(\d{1,3})(?![\d.])/.exec(text)?.[1]
  if (!chosen) return { ok: false, code: 'AMBIGUOUS_VALUE', policyId: policy.id }
  const value = Number(chosen)
  if (!isValidValue(policy, value)) return { ok: false, code: 'OUT_OF_RANGE', policyId: policy.id }
  if (value === currentValue(policy)) return { ok: false, code: 'NO_CHANGE', policyId: policy.id }
  return { ok: true, policyId: policy.id, value, words }
}

/**
 * What a reviewer reads: the figures behind the plain-language effect, from the replay at the proposed value. `recorded` is true once
 * a person has run and recorded the simulation; before that the figures are a preview and the sentence says so.
 */
export const effectOf = (policy, draft) => {
  const sim = draft.simulation || simulatePolicy(policy, draft.currentValue, draft.newValue)
  return {
    from: draft.currentValue, to: draft.newValue, total: sim.total, before: sim.before, after: sim.after, changed: sim.changed, direction: sim.direction,
    reviewers: draft.required ?? reviewersRequired(policy, sim), recorded: Boolean(draft.simulation), at: draft.simulation?.at || '',
  }
}
