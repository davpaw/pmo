import { createFormatters } from '@highered/shared-ui'
import { decisionQueueIntent } from '@highered/ui-requests'
import { askLabel, askMessage } from './asks-copy.js'
import { catalogData, conflictDecision, gateOf, openConflicts, releaseStatus } from './data.js'
import { draftAgainstGate } from './gate-view.js'
import { plainOf } from './gate-copy.js'
import { RELEASES_MESSAGES, releasesMessage } from './releases-copy.js'
import { conflictRow, groupConflicts } from './releases-view.js'
import { proposalFor } from './source-review-view.js'
import { reviewMessage } from './source-review-copy.js'

/**
 * The asks of the catalog roles (step 8.2.41): what "What can I do?" offers, the answer and change boxes that show the few figures
 * that matter on a screen (at most three values each), and the answers the module's own assistant gives when one is asked. Every
 * answer explains or suggests; a change ask opens a screen and decides nothing, so approval, consent and audit stay where they were
 * (the confirmed Send form, the decision wizard, the gate form; G-037). Words are in asks-copy.js, in en-US and es-US (G-036).
 */
const say = (state, id, values) => plainOf(askMessage(state, id, values))
const money = (state) => { const format = createFormatters(state.preferences); return { n: (value) => plainOf(format.number(value)), pct: (value) => plainOf(format.number(value / 100, { style: 'percent', maximumFractionDigits: 1 })) } }

/** The boxes and answers read the module's own records, which exist only in the local demo; with a platform API the server's reads fill the screen and nothing here is shown. */
const local = (state) => state.publicationRules !== undefined && Array.isArray(state.requests)

const draftsOf = (state) => catalogData().releases().filter((release) => releaseStatus(state, release) === 'draft')
const publishedOf = () => catalogData().releases().find((release) => release.status === 'published') ?? null
const waitingOf = (state) => catalogData().conflicts({ status: 'review-required' }).filter((item) => !conflictDecision(state, item.id)).map(conflictRow)
const selectedOf = (state) => { const waiting = waitingOf(state); return waiting.find((row) => row.id === state.reviewConflictId) ?? waiting[0] ?? null }
const failingOf = (state) => draftsOf(state).map((release) => draftAgainstGate(state, release)).find((item) => !item.conflictsOk || !item.dropOk) ?? null

const value = (state, id, text) => ({ label: say(state, id), value: String(text) })

/** The three boxes of Releases, two of Source review and two of Publication gate, as ask.box rules. */
const draftBox = { relevant: (state) => local(state) && draftsOf(state).length > 0, explain: askLabel('box.draft.explain'), values: (state) => {
  const draft = draftsOf(state)[0], { n } = money(state)
  return [value(state, 'value.version', draft.id), value(state, 'value.courses', n(draft.courseCount)), value(state, 'value.conflicts', n(openConflicts(state).length))]
} }
const publishedBox = { relevant: (state) => local(state) && publishedOf() !== null, explain: askLabel('box.published.explain'), values: (state) => {
  const release = publishedOf(), { n } = money(state)
  return [value(state, 'value.version', release.id), value(state, 'value.courses', n(release.courseCount))]
} }
const publishBox = { relevant: (state) => local(state) && draftsOf(state).length > 0, explain: askLabel('box.publish.explain'), values: (state) => {
  const draft = draftsOf(state)[0], { n } = money(state)
  return [value(state, 'value.gate', say(state, gateOf(state, draft.id).allowed ? 'value.met' : 'value.blocked')), value(state, 'value.open', n(gateOf(state, draft.id).openConflicts))]
} }
const conflictsBox = { relevant: (state) => local(state) && waitingOf(state).length + (state.sourceDecisions ?? []).length > 0, explain: askLabel('box.conflicts.explain'), values: (state) => {
  const { n } = money(state)
  return [value(state, 'value.waiting', n(waitingOf(state).length)), value(state, 'value.decided', n((state.sourceDecisions ?? []).length))]
} }
const decideBox = { relevant: (state) => local(state) && selectedOf(state) !== null, explain: askLabel('box.decide.explain'), values: (state) => {
  const row = selectedOf(state), proposal = proposalFor(row), { n } = money(state)
  const source = plainOf(reviewMessage(state, `source.${proposal.proposed.source}`))
  return [value(state, 'value.course', row.code), value(state, 'value.suggested', `${source} ${n(proposal.proposed.value)}`)]
} }
const gateBox = { relevant: local, explain: askLabel('box.gate.explain'), values: (state) => {
  const { n, pct } = money(state), rules = state.publicationRules
  const held = draftsOf(state).map((release) => draftAgainstGate(state, release)).filter((item) => !item.conflictsOk || !item.dropOk).length
  return [value(state, 'value.allowedConflicts', n(rules.maxOpenConflicts)), value(state, 'value.allowedDrop', pct(rules.maxCourseDropPct)), value(state, 'value.held', n(held))]
} }
const exceptionBox = { relevant: (state) => local(state) && failingOf(state) !== null && !(state.gateExceptions ?? []).some((item) => item.releaseId === failingOf(state).release.id), explain: askLabel('box.exception.explain'), values: (state) => {
  const failing = failingOf(state)
  return [value(state, 'value.draft', failing.release.id), value(state, 'value.check', say(state, failing.conflictsOk ? 'value.checkDrop' : 'value.checkConflicts'))]
} }
const setGateBox = { relevant: local, explain: askLabel('box.setGate.explain'), values: (state) => {
  const { n, pct } = money(state), rules = state.publicationRules, last = (state.publicationGateHistory ?? [])[0]
  return [value(state, 'value.allowedConflicts', n(rules.maxOpenConflicts)), value(state, 'value.allowedDrop', pct(rules.maxCourseDropPct)), value(state, 'value.lastChange', last ? plainOf(createFormatters(state.preferences).date(last.at)) : say(state, 'value.initial'))]
} }
const decisionsBox = { relevant: (state) => local(state) && Array.isArray(state.proposals), explain: askLabel('box.decisions.explain'), values: (state) => {
  const mine = state.proposals.filter((item) => item.approverRole === state.role), { n } = money(state)
  return [value(state, 'value.waiting', n(mine.filter((item) => item.status === 'pending').length)), value(state, 'value.decided', n(mine.filter((item) => item.status !== 'pending').length))]
} }

const ask = (id, kind, route, grant, key, box) => ({ id, kind, route, grant, title: askLabel(`ask.${key}`), example: askLabel(`ask.${key}.example`), ...(box ? { box } : {}) })

/** The catalog manager's asks (grant release.request), at most 8. */
export const MANAGER_ASKS = Object.freeze([
  ask('draft', 'answer', 'releases', 'release.request', 'draft', draftBox),
  ask('published', 'answer', 'releases', 'release.request', 'published', publishedBox),
  ask('publish', 'change', 'releases', 'release.request', 'publish', publishBox),
  ask('conflicts', 'answer', 'source-review', 'release.request', 'conflicts', conflictsBox),
  ask('decide', 'change', 'source-review', 'release.request', 'decide', decideBox),
  ask('gate', 'answer', 'publication-gate', 'release.request', 'gate', gateBox),
  ask('exception', 'change', 'publication-gate', 'release.request', 'exception', exceptionBox),
])

/** The registrar's asks (grant rules.catalog). */
export const REGISTRAR_ASKS = Object.freeze([
  ask('decisions', 'answer', 'inbox', 'rules.catalog', 'decisions', decisionsBox),
  ask('gate', 'answer', 'publication-gate', 'rules.catalog', 'gate', gateBox),
  ask('set-gate', 'change', 'publication-gate', 'rules.catalog', 'setGate', setGateBox),
])

/** The page explanations (what About this page returns), keyed by route. */
export const EXPLAIN = Object.freeze({
  releases: askLabel('explain.releases'), 'source-review': askLabel('explain.sourceReview'), 'publication-gate': askLabel('explain.gate'), inbox: askLabel('explain.inbox'),
})

const OPEN = { releases: 'open.releases', 'source-review': 'open.sourceReview', 'publication-gate': 'open.gate', inbox: 'open.inbox' }
const open = (state, item) => ({ label: say(state, OPEN[item.id]), route: item.id })
/** With a platform API configured there are no local records to describe, so the answer only opens the screen. */
const described = (fn) => (ctx, item) => local(ctx.get()) ? fn(ctx, item) : { title: say(ctx.get(), OPEN[item.id]), lines: [], action: open(ctx.get(), item) }

/** What changed from the published release: the draft's course count against the published one, from the release records. */
const changed = (ctx, item) => {
  const state = ctx.get(), m = (id, values) => plainOf(releasesMessage(state, id, values))
  const drafts = draftsOf(state), published = publishedOf()
  if (drafts.length === 0 || !published) return { title: say(state, 'answer.changed.title'), lines: [m('diff.none')], action: open(state, item) }
  const draft = drafts[0], delta = draft.courseCount - published.courseCount
  return { title: say(state, 'answer.changed.title'), action: open(state, item), lines: [
    m('diff.counts', { draft: draft.id, published: published.id, count: draft.courseCount, before: published.courseCount }),
    m(delta === 0 ? 'diff.same' : delta > 0 ? 'diff.more' : 'diff.fewer', { count: Math.abs(delta) }),
    m('diff.conflicted', { count: openConflicts(state).length }),
    m('diff.limit'),
  ].map((line) => line.replace(/\s+/g, ' ')) }
}

/** Whether the draft can be sent: the gate result and, when it is blocked, why and the assistant's draft of the next step. */
const canPublish = (ctx, item) => {
  const state = ctx.get(), m = (id, values) => plainOf(releasesMessage(state, id, values)), { n } = money(state)
  const draft = draftsOf(state)[0]
  if (!draft) return { title: say(state, 'answer.publish.title'), lines: [say(state, 'answer.publish.none')], action: open(state, item) }
  const gate = gateOf(state, draft.id), rules = state.publicationRules
  const blockerKey = (blocker) => blocker.startsWith('open-conflicts') ? 'blocker.open-conflicts' : blocker.startsWith('course-drop') ? 'blocker.course-drop' : 'blocker.other'
  const named = (prefix, key) => (`${prefix}.${key}` in RELEASES_MESSAGES['en-US'] ? m(`${prefix}.${key}`) : key)
  const groups = groupConflicts(openConflicts(state).map(conflictRow)).map((group) => group.gaps.length === 0 || group.low === group.high
    ? m('assist.same', { field: named('field', group.field), count: group.count, subjects: group.subjects.join(', '), difference: n(group.gaps.length ? group.low : 0) })
    : m('assist.range', { field: named('field', group.field), count: group.count, subjects: group.subjects.join(', '), low: n(group.low), high: n(group.high) }))
  const lines = gate.allowed ? [say(state, 'answer.publish.met')] : [
    say(state, 'answer.publish.blocked', { reasons: gate.blockers.map((blocker) => m(blockerKey(blocker))).join(' ') }),
    m('assist.draft'), m('assist.why', { found: gate.openConflicts, allowed: n(rules.maxOpenConflicts) }), ...groups, m('assist.next'),
  ]
  return { title: say(state, 'answer.publish.title'), lines, action: open(state, item) }
}

/** The assistant's suggestion for the conflict now selected in Source review. It approves and sends nothing. */
const suggest = (ctx, item) => {
  const state = ctx.get(), row = selectedOf(state), { n } = money(state)
  if (!row) return { title: say(state, 'answer.suggest.title'), lines: [say(state, 'answer.suggest.none')], action: open(state, item) }
  const proposal = proposalFor(row), r = (id, values) => plainOf(reviewMessage(state, id, values))
  const english = (prefix, key) => r(`${prefix}.${key}`)
  const field = english('field', row.field), course = row.title ? `${row.code} ${row.title}` : row.code, difference = n(proposal.gap ?? 0)
  const lines = [
    say(state, 'answer.suggest.course', { course, field, difference }),
    r('assist.proposal', { source: english('source', proposal.proposed.source), value: n(proposal.proposed.value) }),
    ...(proposal.typo ? [r('assist.typo', { value: n(proposal.typo.value) })] : []),
    say(state, 'answer.suggest.reasonSendBack', { reason: r('assist.reasonSendBack', { field, course, difference }) }),
    say(state, 'answer.suggest.note'),
  ]
  return { title: say(state, 'answer.suggest.title'), lines, action: open(state, item) }
}

const waiting = (ctx, item) => {
  const state = ctx.get()
  return { title: say(state, 'answer.waiting.title'), lines: [say(state, 'answer.waiting.count', { count: waitingOf(state).length })], action: open(state, item) }
}
const gateAnswer = (ctx, item) => {
  const state = ctx.get(), { n, pct } = money(state), rules = state.publicationRules
  return { title: say(state, 'answer.gate.title'), lines: [say(state, 'answer.gate.rule', { conflicts: n(rules.maxOpenConflicts), drop: pct(rules.maxCourseDropPct) })], action: open(state, item) }
}
const exception = (ctx, item) => {
  const state = ctx.get()
  return { title: say(state, 'answer.exception.title'), lines: [say(state, failingOf(state) ? 'answer.exception.line' : 'answer.exception.none')], action: open(state, item) }
}
const setGate = (ctx, item) => {
  const state = ctx.get()
  return { title: say(state, 'answer.setGate.title'), lines: [say(state, 'answer.setGate.line')], action: open(state, item) }
}

const gateIntent = { id: 'publication-gate', match: /gate|rule|limit|conflict allowed|setting|who decides|permite|permitid|puerta|l[ií]mite/, route: 'publication-gate', describe: described(gateAnswer) }

/** Intents in order: the box asks first (in en-US and es-US), then the module's earlier plain-language routes. */
export const MANAGER_INTENTS = Object.freeze([
  { id: 'changed', match: /what changed|compare to|diff|cambi[oó]|comparar con/, route: 'releases', describe: described(changed) },
  { id: 'can-publish', match: /can i (?:publish|send)|publish|puedo publicar|publicar/, route: 'releases', describe: described(canPublish) },
  { id: 'suggest', match: /suggest|propose|sugerir|sugiere|proponer/, route: 'source-review', describe: described(suggest) },
  { id: 'waiting', match: /which conflicts|conflicts? wait|qu[eé] conflictos|conflictos? esper/, route: 'source-review', describe: described(waiting) },
  { id: 'exception', match: /exception|excepci[oó]n/, route: 'publication-gate', describe: described(exception) },
  { id: 'gate-allowed', match: /what is allowed|qu[eé] se permite/, route: 'publication-gate', describe: described(gateAnswer) },
  { id: 'releases', match: /release|draft|publish|conflict|catalog|source|versi[oó]n|borrador|conflicto|cat[aá]logo|fuente/, route: 'releases' },
  { id: 'source-review', match: /source review|mapping|compare|conflict value|revisi[oó]n de fuentes/, route: 'source-review' },
  gateIntent,
])

export const REGISTRAR_INTENTS = Object.freeze([
  { id: 'change-limits', match: /change the limits|set the (?:gate|limits)|cambiar los l[ií]mites/, route: 'publication-gate', describe: described(setGate) },
  { id: 'gate-allowed', match: /what is allowed|qu[eé] se permite/, route: 'publication-gate', describe: described(gateAnswer) },
  { ...decisionQueueIntent, match: /need|decision|decisi|queue|inbox|approve|pending|waiting|necesit|pendiente|bandeja/ },
  gateIntent,
])
