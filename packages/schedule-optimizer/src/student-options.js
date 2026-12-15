/**
 * Registration options for one student (step 8.27.43).
 *
 * The solver proposes; the student picks (G-003). Options are built only from sections the college published and from what
 * the college recorded: its rules (REGISTRATION_CALENDAR_JSON, each rule carrying a checkable `kind` and its numbers) and the
 * student's own registered classes and holds. A limit is never made up: with no recorded credit maximum, with a rule the
 * generator cannot check, or with a blocking hold, nothing is generated and the result says why (`status: 'unavailable'`).
 *
 * Checkable rule kinds (all numbers and days are the college's):
 *   { id, level, label, kind: 'credits', min?, max? }     the term's credits, registered plus this option
 *   { id, level, label, kind: 'days-off', days: ['F'] }   no class, registered or added, on those days
 *   { id, level, label, kind: 'earliest-start', time }    no class starts before the time ("09:00")
 *   { id, level, label, kind: 'latest-end', time }        no class ends after the time ("17:00")
 *
 * An option that breaks a must-meet rule is never offered (G-020: hard constraints are not relaxed silently). Selection runs on the
 * in-process reference solver for the `schedule-cpsat/1` format, the same one the engine adapter tests use; the real solver
 * service (step 4.4.7) is not built, and the result says so in `solver`.
 */
import { CPSAT_PROTOCOL } from './cpsat-model.js'
import { createReferenceSolverTransport } from './cpsat-reference-solver.js'

export const STUDENT_OPTION_SOLVER = Object.freeze({
  id: 'in-process-reference',
  runtime: 'reference-stub',
  realServiceStep: '4.4.7',
  limit: 'The real solver service (step 4.4.7) is not built; options are selected by the in-process reference solver.',
})
export const STUDENT_OPTION_STRATEGIES = Object.freeze(['mornings', 'afternoons', 'fewest-days'])
export const UNAVAILABLE_REASONS = Object.freeze(['no_rules', 'unverifiable_rule', 'no_credit_limit', 'hold', 'no_sections', 'none_meets_rules'])
export const RULE_KINDS = Object.freeze(['credits', 'days-off', 'earliest-start', 'latest-end'])

const DAY_IDS = ['M', 'Tu', 'W', 'Th', 'F', 'Sa', 'Su']
const LEVELS = ['must', 'nice', 'note']
const clockMinutes = (value) => { const match = /^(\d{2}):(\d{2})$/.exec(String(value ?? '')); return match && Number(match[1]) < 24 && Number(match[2]) < 60 ? Number(match[1]) * 60 + Number(match[2]) : null }
const credit = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null

/** One recorded rule as a checkable rule, or the rule marked unchecked when its kind or numbers are missing. Nothing is guessed. */
export const parseStudentRule = (rule) => {
  if (!rule || typeof rule !== 'object' || typeof rule.id !== 'string' || !LEVELS.includes(rule.level) || typeof rule.label !== 'string') return null
  const base = { id: rule.id, level: rule.level, label: rule.label }
  let check = null
  if (rule.kind === 'credits') {
    const min = credit(rule.min), max = credit(rule.max)
    if ((min !== null || max !== null) && (min === null || max === null || min <= max)) check = { kind: 'credits', min, max }
  } else if (rule.kind === 'days-off') {
    if (Array.isArray(rule.days) && rule.days.length && rule.days.every((day) => DAY_IDS.includes(day))) check = { kind: 'days-off', days: [...new Set(rule.days)] }
  } else if (rule.kind === 'earliest-start' || rule.kind === 'latest-end') {
    const at = clockMinutes(rule.time)
    if (at !== null) check = { kind: rule.kind, at }
  }
  return { ...base, check }
}

/** The recorded rules for a term out of the setting's text, as the college wrote them; [] when absent or unreadable. */
export const studentRulesFromCalendar = (source, term) => {
  let data
  try { data = JSON.parse(String(source ?? '')) } catch { return [] }
  const entry = Array.isArray(data?.terms) ? data.terms.find((item) => item?.term === term) : null
  const seen = new Set(), rules = []
  for (const option of Array.isArray(entry?.options) ? entry.options : []) {
    for (const raw of Array.isArray(option?.rules) ? option.rules : []) {
      const rule = parseStudentRule(raw)
      // The same rule id recorded on several options is one rule; the first statement of it is used.
      if (rule && !seen.has(rule.id)) { seen.add(rule.id); rules.push(rule) }
    }
  }
  return rules
}

const minutesOf = (section) => ({ start: clockMinutes(section.start), end: clockMinutes(section.end) })
const meets = (a, b) => a.days.some((day) => b.days.includes(day)) && a.start < b.end && b.start < a.end

/** Whether a whole term plan (registered classes plus an option's sections, each with credits) meets one checkable rule. */
export const planMeetsRule = (rule, plan) => {
  const { check } = rule
  if (!check) return null
  const credits = plan.reduce((total, item) => total + item.credits, 0)
  if (check.kind === 'credits') return (check.min === null || credits >= check.min) && (check.max === null || credits <= check.max)
  if (check.kind === 'days-off') return plan.every((item) => !item.days.some((day) => check.days.includes(day)))
  if (check.kind === 'earliest-start') return plan.every((item) => item.startMin >= check.at)
  return plan.every((item) => item.endMin <= check.at)
}

const planItem = (section, credits) => ({ ...section, credits, startMin: clockMinutes(section.start), endMin: clockMinutes(section.end) })

const bonus = (strategy, section, registeredDays) => {
  const start = clockMinutes(section.start) ?? 720
  if (strategy === 'mornings') return Math.max(0, 900 - Math.floor(start / 2))
  if (strategy === 'afternoons') return Math.max(0, Math.floor(start / 2) - 300)
  return section.days.filter((day) => registeredDays.has(day)).length * 100 + Math.max(0, 5 - section.days.length) * 20
}

const unavailable = (reason, extra = {}) => ({ status: 'unavailable', reason, proposal: true, solver: STUDENT_OPTION_SOLVER, options: [], withheldOptions: [], ...extra })

/**
 * @param {object} input
 * @param {string} input.term
 * @param {Array} input.sections   published sections of the term: { id, courseId, number, days, start, end, modality, status?, seatsOpen? }
 * @param {Array} input.registered the student's registered classes: { courseId, days, start, end, credits }
 * @param {Array} [input.waitlist] the student's waitlisted classes: { courseId }
 * @param {Array} [input.holds]    the student's holds: { blocksRegistration }
 * @param {Array} input.rules      parseStudentRule results (the college's records)
 * @param {(courseId: string) => number|null} input.creditsOf the college's credits for a course, or null when unrecorded
 */
export const generateStudentOptions = async ({ term, sections = [], registered = [], waitlist = [], holds = [], rules = [], creditsOf = () => null, transport = createReferenceSolverTransport(), seed = 1 } = {}) => {
  if (holds.some((hold) => hold.blocksRegistration)) return unavailable('hold')
  if (!rules.length) return unavailable('no_rules')
  const unchecked = rules.filter((rule) => rule.level === 'must' && !rule.check).map((rule) => rule.id)
  if (unchecked.length) return unavailable('unverifiable_rule', { ruleIds: unchecked })
  const creditRule = rules.find((rule) => rule.level === 'must' && rule.check?.kind === 'credits' && rule.check.max !== null)
  if (!creditRule) return unavailable('no_credit_limit')

  const held = registered.map((item) => planItem(item, Number(item.credits) || 0))
  const heldCourses = new Set([...registered, ...waitlist].map((item) => item.courseId))
  const registeredCredits = held.reduce((total, item) => total + item.credits, 0)
  const room = creditRule.check.max - registeredCredits
  const pool = []
  let withoutCredits = 0
  for (const section of sections) {
    if (heldCourses.has(section.courseId) || section.status === 'full' || section.seatsOpen === 0) continue
    const { start, end } = minutesOf(section)
    if (start === null || end === null || !Array.isArray(section.days) || !section.days.length) continue
    if (held.some((item) => meets({ days: item.days, start: item.startMin, end: item.endMin }, { days: section.days, start, end }))) continue
    const credits = creditsOf(section.courseId)
    if (!Number.isFinite(credits)) { withoutCredits += 1; continue }
    if (credits > room) continue
    pool.push(planItem(section, credits))
  }
  if (!pool.length) return unavailable('no_sections', { withoutCredits })

  const registeredDays = new Set(held.flatMap((item) => item.days))
  const options = [], withheldOptions = []
  const seen = new Set()
  let solverStatus = 'optimal'
  for (const strategy of STUDENT_OPTION_STRATEGIES) {
    const value = new Map(pool.map((item) => [item.id, 1000 + bonus(strategy, item, registeredDays)]))
    // One option per section; one section per course; no two sections share a half hour of a day; at most as many sections as the credit maximum allows.
    const groups = new Map()
    for (const item of pool) {
      for (const day of item.days) for (let slot = Math.floor(item.startMin / 30); slot * 30 < item.endMin; slot += 1) {
        const id = `slot-${day}-${slot}`
        groups.set(id, [...(groups.get(id) ?? []), item.id])
      }
    }
    const smallest = Math.min(...pool.map((item) => item.credits))
    const request = {
      protocol: CPSAT_PROTOCOL, seed, budget: { maxSeconds: 2, maxNodes: 20_000 }, hint: [],
      options: pool.map((item) => ({ id: item.id, offeringId: item.courseId, value: value.get(item.id) })),
      groups: [
        ...[...groups.entries()].filter(([, ids]) => ids.length > 1).map(([id, optionIds]) => ({ id, kind: 'time', limit: 1, optionIds })),
        ...(smallest > 0 ? [{ id: 'load', kind: 'credits', limit: Math.floor(room / smallest), optionIds: pool.map((item) => item.id) }] : []),
      ],
    }
    const response = await transport.solve(request)
    if (!Array.isArray(response?.chosenOptionIds)) continue
    if (response.status === 'feasible') solverStatus = 'feasible'
    if (response.status === 'infeasible' || response.status === 'unknown') continue
    // The group limit counts sections, so a mix of credit sizes can still be over: drop the least wanted until it fits.
    const chosen = pool.filter((item) => response.chosenOptionIds.includes(item.id)).sort((a, b) => value.get(b.id) - value.get(a.id) || a.id.localeCompare(b.id))
    while (chosen.length && registeredCredits + chosen.reduce((total, item) => total + item.credits, 0) > creditRule.check.max) chosen.pop()
    if (!chosen.length) continue
    const key = chosen.map((item) => item.id).sort().join('|')
    if (seen.has(key)) continue
    seen.add(key)
    const plan = [...held, ...chosen]
    const verdicts = rules.map((rule) => ({ id: rule.id, level: rule.level, label: rule.label, met: planMeetsRule(rule, plan), checked: Boolean(rule.check) }))
    const id = `gen-${strategy}`
    const broken = verdicts.filter((rule) => rule.level === 'must' && rule.met !== true).map((rule) => rule.id)
    if (broken.length) { withheldOptions.push({ id, strategy, brokenRuleIds: broken }); continue }
    options.push({
      id, strategy, source: 'generated',
      credits: chosen.reduce((total, item) => total + item.credits, 0), termCredits: plan.reduce((total, item) => total + item.credits, 0),
      courses: chosen.map((item) => ({ sectionId: item.id, courseId: item.courseId, number: item.number, days: item.days, start: item.start, end: item.end, modality: item.modality })),
      rules: verdicts,
    })
  }
  if (!options.length) return unavailable('none_meets_rules', { withheldOptions, candidateSections: pool.length, withoutCredits })
  return { status: 'generated', term, proposal: true, solver: { ...STUDENT_OPTION_SOLVER, status: solverStatus }, options, withheldOptions, candidateSections: pool.length, withoutCredits, registeredCredits }
}
