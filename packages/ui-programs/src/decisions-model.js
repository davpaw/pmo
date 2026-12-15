import { SMALL_COUNT } from '@highered/programs'

/**
 * The one shape the Decisions screen draws, from either source: a demonstration proposal (the requests domain) or a server
 * proposal read from the platform inbox. A field the source does not hold stays null and the screen says "not provided";
 * nothing is invented (G-036, step 8.21.10).
 */
const HOUR = 3_600_000
const DAY = 24 * HOUR
const KINDS = Object.freeze({ 'highered.programs.requirement-change': 'requirement-change', 'highered.programs.program-review': 'program-review' })

const count = (value) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null)
const time = (value) => { const at = Date.parse(value); return Number.isNaN(at) ? null : at }
const text = (value) => (typeof value === 'string' && value.trim() ? value : null)
const list = (value) => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]).filter((item) => typeof item === 'string' && item)

/** The demonstration record's due text ("2h", "7d") as milliseconds after it was requested; anything else is not guessed at. */
export const dueMs = (due) => {
  const match = /^(\d+)([hd])$/.exec(String(due ?? ''))
  return match ? Number(match[1]) * (match[2] === 'h' ? HOUR : DAY) : null
}

export const fromDemoProposal = (p) => {
  const facts = p.facts ?? {}
  const requestedAt = time(p.requestedAt), span = dueMs(p.due)
  return {
    id: p.id, source: 'demo', revision: null, title: p.title, kind: p.kind === 'requirement-change' ? 'requirement-change' : 'other',
    program: text(facts.program) ?? text(p.subjectName), course: text(facts.courseId), reference: text(facts.revisionId), change: text(p.plan?.[0]),
    askedBy: text(facts.requestedByRole), affected: count(facts.newlyRequired),
    figures: { students: count(facts.students), alreadyCompleted: count(facts.alreadyCompleted), newlyRequired: count(facts.newlyRequired) },
    threshold: count(facts.threshold), escalated: typeof facts.escalated === 'boolean' ? facts.escalated : null,
    reviewerRole: p.approverRole ?? null, requestedAt, dueAt: requestedAt !== null && span !== null ? requestedAt + span : null,
    pending: p.status === 'pending', effects: [], plan: list(p.plan), rationale: list(p.rationale), sources: list(p.citations),
    trace: Array.isArray(p.trace) ? p.trace : [], decision: p.decision ?? null,
  }
}

/** A proposal from the platform inbox. A reader without detail rights gets the summary only, so most fields can be null. */
export const fromServerProposal = (p) => {
  const unit = (p.workUnitIds ?? p.steps?.map((step) => step.workUnitId) ?? [])[0]
  const payload = p.steps?.[0]?.payload ?? {}
  const task = (p.approvalTasks ?? []).find((item) => item.status === 'open') ?? p.approvalTasks?.[0]
  const newly = count(p.facts?.server?.programs?.newlyRequired)
  const requestedAt = time(p.createdAt)
  return {
    id: p.id, source: 'server', revision: text(p.revision), title: text(p.id), kind: KINDS[unit] ?? 'other',
    program: text(payload.majorName), course: null, reference: text(payload.revisionId), change: list(p.rationale)[0] ?? null,
    askedBy: text(p.facts?.requestedBy?.id), affected: newly, figures: { students: null, alreadyCompleted: null, newlyRequired: newly },
    threshold: null, escalated: null, reviewerRole: text(p.decision?.requiredApprovals?.[0]?.role) ?? text(task?.role),
    requestedAt, dueAt: time(task?.dueAt), pending: p.status === 'awaiting_approval',
    effects: Array.isArray(p.effects) ? p.effects.filter((effect) => effect && typeof effect === 'object') : [],
    plan: [], rationale: list(p.rationale), sources: list(p.citations), trace: [], decision: null,
  }
}

/** Waiting items, soonest due first (no due time sorts last); decided items keep the order they were read in. */
export const byDue = (items) => [...items].sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity))

/** The band rule the platform uses: a count under SMALL_COUNT is never shown as a number. */
export const isBanded = (value) => value !== null && value > 0 && value < SMALL_COUNT
export { SMALL_COUNT }

/** How long a request has waited, as one unit of the largest whole kind: { value, unit } with a negative value for the past. */
export const ageOf = (item, now) => {
  if (item.requestedAt === null) return null
  const ms = Math.max(0, now - item.requestedAt)
  if (ms < HOUR) return { value: 0, unit: 'minute' }
  if (ms < DAY) return { value: -Math.floor(ms / HOUR), unit: 'hour' }
  return { value: -Math.floor(ms / DAY), unit: 'day' }
}

/** How far off the due time is, in the same form: positive when it is still ahead. */
export const dueIn = (item, now) => {
  if (item.dueAt === null) return null
  const ms = item.dueAt - now, abs = Math.abs(ms), sign = ms < 0 ? -1 : 1
  // What is left rounds up, so a request due in just under a week says 7 days; what is overdue rounds down.
  const whole = (unit) => (ms < 0 ? Math.floor(abs / unit) : Math.ceil(abs / unit))
  if (abs < HOUR) return { value: sign * whole(60_000), unit: 'minute', overdue: ms < 0 }
  if (abs < DAY) return { value: sign * whole(HOUR), unit: 'hour', overdue: ms < 0 }
  return { value: sign * whole(DAY), unit: 'day', overdue: ms < 0 }
}
