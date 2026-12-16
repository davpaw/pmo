import { createMessages } from '@highered/shared-ui'
import { ELIGIBILITY_RULE_LIMITS, applyEligibilityRuleChange } from '@highered/aid-eligibility'
import { ELIGIBILITY_MESSAGES } from './eligibility-copy.js'
import { currentRule, eligibilityData } from './data.js'
import { plainOf } from './plain.js'

/** The most characters a reason or a sentence may hold. */
export const ELIGIBILITY_REASON_MAX = 500
export const ELIGIBILITY_SENTENCE_MAX = 300
export const REVIEW_STATUSES = Object.freeze(['warning', 'suspended', 'plan-in-progress', 'appeal-pending'])

const GPA_WORDS = 'gpa|grade point|promedio|calificaci[oó]n'
const PACE_WORDS = 'pace|completion rate|completion|complete|ritmo|finalizaci[oó]n|tasa'
const NUMBER = '(\\d+(?:[.,]\\d+)?)'
const toNumber = (raw) => Number(String(raw).replace(',', '.'))

/** The number a sentence gives for one measure: a number right before the word, else the first number after it. */
const valueFor = (text, words, otherWords) => {
  const before = new RegExp(`${NUMBER}\\s*%?\\s*(?:${words})`, 'g')
  for (const match of text.matchAll(before)) {
    // A number that follows the other measure's word ("pace 70 gpa") belongs to that measure.
    const lead = text.slice(Math.max(0, match.index - 24), match.index)
    if (!new RegExp(`(?:${otherWords})\\W{0,3}$`).test(lead)) return toNumber(match[1])
  }
  const after = new RegExp(`(?:${words})[^\\d]{0,40}?${NUMBER}`).exec(text)
  return after ? toNumber(after[1]) : null
}

/**
 * Reads a minimum GPA and a minimum completion rate (pace) from a sentence such as "what if we raise the minimum GPA to
 * 2.25" (English or Spanish). It only suggests values for the two fields; nothing is previewed, sent or decided. A measure
 * the sentence does not name is left out. Returns null when neither is found.
 */
export const parseEligibilitySentence = (sentence) => {
  const text = String(sentence ?? '').trim().slice(0, ELIGIBILITY_SENTENCE_MAX).toLowerCase()
  const found = {}
  const gpa = valueFor(text, GPA_WORDS, PACE_WORDS)
  const pace = valueFor(text, PACE_WORDS, GPA_WORDS)
  if (Number.isFinite(gpa)) found.minGpa = gpa
  if (Number.isFinite(pace)) found.minPace = pace
  return Object.keys(found).length ? found : null
}

/** The students on a status, as masked references (never a name) with the figures the review holds. */
export const rosterFor = (status, service = eligibilityData()) => service.tables.sapReviews
  .filter((item) => item.status === status)
  .map((item) => {
    const id = String(item.studentId ?? '')
    return { tail: id.length > 4 ? id.slice(-4) : id.slice(-2), gpa: Number.isFinite(item.gpa) ? item.gpa : null, pace: Number.isFinite(item.pace) ? item.pace : null, term: item.term ? String(item.term) : null }
  })

/** How many students a limit allows to be newly put at risk: the whole students inside the share. */
export const limitStudents = (considered, pct) => Math.floor((considered * pct) / 100 + 1e-9)

const fieldsOf = (rule) => ({ minGpa: String(rule.minGpa), minPace: String(rule.minPace) })

/**
 * Models a what-if about the thresholds in words (G-037). It reads the effect from the same modeling the screen uses, fills
 * the fields, runs the preview and drafts a reason for the person to edit. It sends and decides nothing: only the person's
 * Send and confirmation reach the aid director, and the director decides.
 */
export const modelEligibility = (ctx, utterance) => {
  if (!ctx.can('eligibility.propose')) return null
  const parsed = parseEligibilitySentence(utterance)
  if (!parsed) return null
  const state = ctx.get()
  const messages = createMessages(ELIGIBILITY_MESSAGES, state.preferences || {})
  const number = (value, options) => new Intl.NumberFormat(messages.locale, options).format(value)
  const say = (id, values) => plainOf(messages.message(id, values))
  const answer = (lines) => ({ kind: 'info', utterance, scopesUsed: [], at: ctx.nowIso(), title: say('answer.title'), lines, action: { label: say('answer.open'), route: 'eligibility' } })
  const current = currentRule(state)
  const result = applyEligibilityRuleChange(current, { minGpa: parsed.minGpa ?? current.minGpa, minPace: parsed.minPace ?? current.minPace })
  if (!result.ok) {
    const { minGpa, minPace } = ELIGIBILITY_RULE_LIMITS
    return { ok: true, patch: { answer: answer([say('answer.refused', { gpaMin: number(minGpa.min, { minimumFractionDigits: 2 }), gpaMax: number(minGpa.max, { minimumFractionDigits: 2 }), paceMin: number(minPace.min), paceMax: number(minPace.max) })]) } }
  }
  const simulation = eligibilityData().simulate(current, result.rule)
  const pct = state.impactGate.maxNewlyAtRiskPct
  const allowed = simulation.newlyAtRiskShare * 100 <= pct
  // A count under the small-count limit arrives as text from the service; it is shown as that floor, never exactly.
  const count = (value) => (typeof value === 'number' ? number(value) : String(value))
  const rule = say('rule.text', { gpa: number(result.rule.minGpa, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), pace: number(result.rule.minPace) })
  const figures = { rule, newly: count(simulation.newlyAtRisk), clear: count(simulation.newlyClear), considered: number(simulation.considered), pct: number(pct), students: number(limitStudents(simulation.considered, pct)) }
  const lines = [say(allowed ? 'answer.within' : 'answer.over', figures), say('answer.filled')]
  const reason = say('draft.reason', figures).slice(0, ELIGIBILITY_REASON_MAX)
  return { ok: true, patch: {
    eligibilityDraft: { ...fieldsOf(result.rule), reason, sentence: String(utterance ?? '').slice(0, ELIGIBILITY_SENTENCE_MAX) },
    eligibilityPreview: { rule: result.rule, simulation, allowed },
    eligibilityRuleErrors: [], eligibilityStage: null, eligibilityNote: 'filled',
    answer: answer(lines),
  } }
}
