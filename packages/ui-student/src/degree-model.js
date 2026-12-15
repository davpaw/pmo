import { degreeFor } from './data.js'
import { todayKey } from './schedule-model.js'

// The Degree progress screen's numbers, with no markup. Connected, every figure is a field of the platform's audit
// (highered.academics.degree-progress); in the demonstration the same shape is built from the fixture degree. A what-if only
// changes the credits taken each term, so it moves the finish date by whole terms from the audit's own credits left and is
// always an unofficial estimate. Nothing is invented: requirements the college has not loaded are said to be unloaded (8.27.14).
export const PROGRESS_UNIT = 'highered.academics.degree-progress'
export const PACES = Object.freeze([6, 9, 12, 15, 18])
export const BASE_PACE = 15
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

const bodyOf = (state) => { const held = state.resources?.[PROGRESS_UNIT]; return held?.status === 'loaded' || held?.data ? (held.data?.data ?? held.data) : null }
const whole = (value) => (Number.isFinite(value) && value >= 0 ? Math.round(value) : 0)
const sum = (rows) => rows.reduce((total, row) => total + row.credits, 0)

/** Terms needed to finish `credits` at `pace` credits a term. */
export const termsFor = (credits, pace) => (credits > 0 && pace > 0 ? Math.ceil(credits / pace) : 0)

/** Month and year the n-th term from now ends, counting fall and spring terms only: fall ends in December, spring in May. */
export const termEnd = (dayKey, terms) => {
  const [year, month] = dayKey.split('-').map(Number)
  // The next term is fall (ends December) from June to November, otherwise spring (ends May, next year after December).
  let fall = month >= 6 && month <= 11, y = month === 12 ? year + 1 : year
  for (let index = 1; index < terms; index++) { if (fall) { fall = false; y += 1 } else fall = true }
  return { year: y, month: fall ? 12 : 5 }
}
const shiftTerms = (finish, terms) => {
  let { year, month } = finish
  for (let index = 0; index < Math.abs(terms); index++) {
    if (terms > 0) { if (month <= 5) month = 12; else { month = 5; year += 1 } } else if (month === 12) month = 5; else { month = 12; year -= 1 }
  }
  return { year, month }
}
const parseFinish = (text) => { const found = /([A-Za-z]+)\s+(\d{4})/.exec(String(text)); const month = MONTHS.indexOf((found?.[1] ?? '').toLowerCase()) + 1; return found && month ? { year: Number(found[2]), month } : null }

const fromServer = (state) => {
  const audit = bodyOf(state)
  if (!audit || audit.found !== true) return null
  const loaded = Number.isFinite(audit.coreRequired)
  const left = (audit.coreRemaining ?? []).map((course) => ({ code: String(course.code ?? course.id), title: String(course.title ?? ''), credits: whole(course.credits), group: null, offered: null, id: String(course.id) }))
  const earned = whole(audit.creditsEarned), required = whole(audit.creditsToGraduate), creditsLeft = whole(audit.creditsLeft)
  const baseTerms = Number.isFinite(audit.projection?.termsNeeded) ? audit.projection.termsNeeded : termsFor(creditsLeft, BASE_PACE)
  return {
    source: 'server', program: String(audit.major ?? ''), changed: false, requirementsLoaded: loaded,
    earned, required, creditsLeft,
    groups: [
      { id: 'core', unit: 'courses', done: loaded ? whole(audit.coreDone) : null, total: loaded ? whole(audit.coreRequired) : null },
      { id: 'credits', unit: 'credits', done: earned, total: required },
    ],
    remaining: left, courseCount: loaded ? left.length : null,
    baseFinish: termEnd(todayKey(state), baseTerms), baseTerms, pace: BASE_PACE, assumes: audit.projection?.assumes ?? null, advisor: audit.advisor?.name ?? null,
  }
}

const fromDemo = (state) => {
  const degree = degreeFor(state)
  const earned = degree.groups.reduce((total, group) => total + group.done, 0), required = degree.groups.reduce((total, group) => total + group.total, 0)
  const creditsLeft = required - earned
  return {
    source: 'demo', program: degree.program, changed: degree.changed === true, requirementsLoaded: true,
    earned, required, creditsLeft,
    groups: degree.groups.map((group) => ({ id: group.label, label: group.label, unit: 'credits', done: group.done, total: group.total })),
    remaining: degree.remaining.map((course) => ({ ...course, id: course.code })), courseCount: degree.remaining.length,
    baseFinish: parseFinish(degree.finish) ?? termEnd(todayKey(state), termsFor(creditsLeft, BASE_PACE)), baseTerms: termsFor(creditsLeft, BASE_PACE), pace: BASE_PACE, assumes: null, advisor: null,
  }
}

export const degreeOf = (state) => (state.resources ? fromServer(state) : fromDemo(state))

/** The unofficial effect of taking `pace` credits a term: terms to finish and the month the last term ends. */
export const whatIf = (model, pace) => {
  const terms = termsFor(model.creditsLeft, pace)
  return { pace, terms, finish: shiftTerms(model.baseFinish, terms - model.baseTerms), shift: terms - model.baseTerms }
}

export const emptyDegreeUi = () => ({ pace: null, plan: null, confirm: false, notice: null })
export const coursesCredits = sum
