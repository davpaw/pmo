import { reviewPart, reviewPlatform } from '@highered/ui-review'
import { programsPlatform } from './api.js'
export { programsApi, programsPlatform, programsResources } from './api.js'
import { definePart, defineModule, roleOf, routeAssistant, routeLabel } from '@highered/ui-kernel'
import { decisionInboxRoute, decisionQueueIntent, requestsPart } from '@highered/ui-requests'
import { DEFAULT_REVIEW_RULES, applyReviewRulesChange } from '@highered/programs'
import { PROGRAMS_ERRORS, programsData, reviewProposal, revisionStatus } from './data.js'
import { renderImpact, renderRevisions, renderRules } from './views.js'
import { renderProgramReviews } from './review-view.js'
import { renderProgramsDecisions } from './decisions-view.js'

export * from './data.js'
export { renderCommitteeReview } from './committee-review.js'

/**
 * Programs domain: curriculum revisions, what each would newly require of how
 * many students, and who reviews it. The curriculum committee reviews a change;
 * once it would newly affect as many students as the dean's point, the dean does.
 * Only the dean moves that point, so the committee cannot widen its own reach.
 */
export const programsPart = definePart({
  id: 'programs',
  requires: [requestsPart, reviewPart],
  errors: PROGRAMS_ERRORS,

  state: () => ({
    reviewRules: DEFAULT_REVIEW_RULES,
    selectedRevisionId: programsData().reviewQueue()[0]?.id ?? null,
    reviews: [],
    ruleErrors: [],
  }),
  onRoleChange: () => ({ ruleErrors: [] }),

  actions: (ctx) => ({
    selectRevision(id) {
      if (!programsData().revision(id)) return { ok: false, code: 'NOT_FOUND' }
      ctx.set({ selectedRevisionId: id })
      return { ok: true }
    },

    /** The curriculum lead asks for review. The rule in force now picks the reviewer, and that choice is kept with the request. */
    requestReview(revisionId) {
      if (!ctx.can('revision.request')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const revision = programsData().revision(revisionId)
      if (!revision) return { ok: false, code: 'NOT_FOUND' }
      if (revisionStatus(state, revision) === 'approved') return ctx.refuse('REVISION_CLOSED')
      if (revisionStatus(state, revision) === 'awaiting-review') return ctx.refuse('ALREADY_REQUESTED')
      const report = programsData().impactReport(revisionId, state.reviewRules)
      const proposal = reviewProposal({ id: ctx.newId('prop'), report, now: ctx.nowIso() })
      ctx.set({
        reviews: [{ revisionId, proposalId: proposal.id }, ...state.reviews.filter((item) => item.revisionId !== revisionId)],
        ...ctx.services.requests.propose(proposal),
        ...ctx.flash(`Sent to the ${report.approval.escalated ? 'dean' : 'curriculum committee'}`),
      })
      return { ok: true, proposalId: proposal.id, approval: report.approval }
    },

    /** Only the dean moves the escalation point. It applies to new requests; one already sent keeps its reviewer. */
    setDeanFrom(value) {
      if (!ctx.can('rules.limits')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const result = applyReviewRulesChange(state.reviewRules, { deanFrom: value })
      if (!result.ok) return ctx.fail('RULE_REJECTED', { ruleErrors: result.errors, ...ctx.flash(result.errors[0].message, 'warn') })
      if (result.rules.deanFrom === state.reviewRules.deanFrom) {
        ctx.set({ ruleErrors: [], ...ctx.flash('Nothing changed') })
        return { ok: true, changed: false }
      }
      ctx.set({
        reviewRules: result.rules, ruleErrors: [],
        ...ctx.record('policy.review_rule_changed', 'deanFrom', `Dean’s escalation point changed from ${state.reviewRules.deanFrom} to ${result.rules.deanFrom} students`),
        ...ctx.flash('Escalation point saved'),
      })
      return { ok: true, changed: true }
    },
  }),

  bindings: {
    click: {
      'select-revision': (store, el) => store.selectRevision(el.dataset.id),
      'open-impact': (store, el) => { if (store.selectRevision(el.dataset.id).ok) store.navigate('impact') },
      'request-review': (store, el) => store.requestReview(el.dataset.id),
      // The assistant's drafted reason goes into the reason box only; the person still reads it, changes it and chooses Approve or Decline.
      'programs-use-draft': (_store, el) => {
        const field = el.closest('article')?.querySelector('textarea')
        if (!field) return { ok: false, code: 'NO_REASON_FIELD' }
        field.value = el.dataset.reason ?? ''
        field.focus?.()
        return { ok: true }
      },
    },
    submit: {
      'rules-configure': (store, form) => {
        const raw = String(new FormData(form).get('deanFrom') ?? '').trim()
        return store.setDeanFrom(raw === '' ? Number.NaN : Number(raw))
      },
    },
  },
})

const INBOX_ROUTE = Object.freeze({ ...decisionInboxRoute, label: routeLabel('programs.route.inbox', { 'en-US': 'Decisions', 'es-US': 'Decisiones' }) })

const ROUTES = Object.freeze({
  revisions: Object.freeze({ id: 'revisions', label: routeLabel('programs.route.revisions', { 'en-US': 'Revisions', 'es-US': 'Revisiones' }), icon: '▤' }),
  impact: Object.freeze({ id: 'impact', label: routeLabel('programs.route.impact', { 'en-US': 'Impact', 'es-US': 'Impacto' }), icon: '◎' }),
  rules: Object.freeze({ id: 'rules', label: routeLabel('programs.route.rules', { 'en-US': 'Review rules', 'es-US': 'Reglas de revisión' }), icon: '⚙' }),
  reviews: Object.freeze({ id: 'program-reviews', label: routeLabel('programs.route.program-reviews', { 'en-US': 'Program reviews', 'es-US': 'Revisiones de programa' }), icon: '✓' }),
})

/** "Where does it stand", "why did it come here", "summarize": the Decisions screen answers these in its assistant draft, which decides nothing. */
const standingIntent = { id: 'standing', match: /why|stand|status|summar|draft|came here|route/, route: 'inbox' }
const rulesIntent = { id: 'rules', match: /rule|threshold|escalat|limit|dean|who reviews|setting/, route: 'rules' }

/** Curriculum lead module: open a revision, see how many students it would newly affect, and send it for review. */
export const curriculumLeadModule = defineModule({
  headerLayout: 'rail',
  id: 'curriculum-lead',
  // The lead writes the change under review and is not on its panel, so the connected shell draws no committee review here (4.8.20).
  platform: programsPlatform('curriculum-lead'),
  requires: [programsPart],
  role: roleOf('curriculum-lead', 'revisions'),
  routes: [ROUTES.revisions, ROUTES.impact, ROUTES.reviews, ROUTES.rules],
  views: { revisions: renderRevisions, impact: renderImpact, 'program-reviews': renderProgramReviews, rules: renderRules },
  grants: ['revision.request'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “How many students does this affect?”',
    hint: 'For example: show the open revisions, see the impact of a change, or who reviews it.',
    intents: [
      { id: 'revisions', match: /revision|change|open|queue|program|major/, route: 'revisions' },
      { id: 'impact', match: /impact|affect|how many|students|review|send/, route: 'impact' },
      { id: 'program-reviews', match: /annual|program review|outcomes|follow-up/, route: 'program-reviews' },
      rulesIntent,
    ],
  }),
  tour: [
    'Pick an open revision. Impact is a count of students, never a list, and a small count is shown as a band.',
    'Send it for review. The committee reviews a change; at or above the dean’s point, the dean does.',
    'You cannot approve your own request, and you cannot change the dean’s point.',
  ],
})

const reviewerModule = (id, role, who, extra = {}) => defineModule({
  headerLayout: 'rail',
  id,
  // The panel roles draw committee review on their decisions inbox from the platform reads (4.8.19, granted by the platform in 4.8.20).
  platform: reviewPlatform(programsPlatform(role), 'inbox'),
  requires: [programsPart],
  role: roleOf(role, 'inbox'),
  routes: [INBOX_ROUTE, ROUTES.rules],
  views: { inbox: renderProgramsDecisions, rules: renderRules },
  grants: extra.grants || [],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?”',
    hint: 'For example: what needs my decision, or who reviews a large change.',
    intents: [decisionQueueIntent, standingIntent, rulesIntent],
  }),
  tour: extra.tour || [`Decide ${who} with a reason. The curriculum lead sees it, and nothing is approved before you decide.`],
})

/** Reviews changes below the dean’s point. Can read the rule, not change it. */
export const committeeModule = reviewerModule('curriculum-committee', 'curriculum-committee', 'requirement changes below the dean’s point')

/** Reviews larger changes, and sets the point at which a change comes to the dean. */
export const deanModule = reviewerModule('dean', 'dean', 'larger requirement changes', {
  grants: ['rules.limits'],
  tour: ['Decide larger requirement changes with a reason. The curriculum lead sees it, and nothing is approved before you decide.', 'Set the point at which a change comes to you. Zero means every change does.'],
})
