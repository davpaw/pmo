import { servicePlatform } from './api.js'
import { definePart, defineModule, roleOf, routeAssistant, routeLabel } from '@highered/ui-kernel'
import { decisionInboxRoute, decisionQueueIntent, renderDecisionInbox, requestsPart } from '@highered/ui-requests'
import { DEFAULT_SUPPORT_RULE, applySupportRuleChange } from '@highered/student-support'
import { DEFAULT_ISSUE_RULE, applyIssueRuleChange } from '@highered/student-id'
import { DEFAULT_REVIEW_RULE, DEFAULT_SEPARATION_RULES, applyReviewRuleChange, applySeparationChange } from '@highered/people'
import {
  ACCESS_ERRORS, ID_ERRORS, SUPPORT_ERRORS, clashWith, departments, effectiveRoles, peopleData, reviewProposal, roleRequestProposal,
} from './data.js'
import { renderAccess, renderCaseload, renderCredentials, renderProduction, renderReviewSchedule, renderRouting, renderSeparation } from './views.js'

export * from './data.js'
export { renderAccess, renderCaseload, renderCredentials, renderProduction, renderReviewSchedule, renderRouting, renderSeparation } from './views.js'

/**
 * Support domain: the support coach sets how long a case may wait before it is
 * flagged. The caseload is counts only; a student's own cases open in the
 * platform with a stated reason, and a referral waits for the student's consent.
 */
export const supportPart = definePart({
  id: 'services-support',
  errors: SUPPORT_ERRORS,

  state: () => ({ supportRule: DEFAULT_SUPPORT_RULE, supportRuleErrors: [] }),
  onRoleChange: () => ({ supportRuleErrors: [] }),

  actions: (ctx) => ({
    setSupportRule(patch) {
      if (!ctx.can('rules.support')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const result = applySupportRuleChange(state.supportRule, patch)
      if (!result.ok) return ctx.fail('SUPPORT_RULE_REJECTED', { supportRuleErrors: result.errors, ...ctx.flash(result.errors[0], 'warn') })
      if (result.rule.staleAfterDays === state.supportRule.staleAfterDays) {
        ctx.set({ supportRuleErrors: [], ...ctx.flash('Nothing changed') })
        return { ok: true, changed: false }
      }
      ctx.set({
        supportRule: result.rule, supportRuleErrors: [],
        ...ctx.record('policy.support_wait_changed', 'supportRule', `Case wait changed from ${state.supportRule.staleAfterDays} to ${result.rule.staleAfterDays} days`),
        ...ctx.flash('Setting saved'),
      })
      return { ok: true, changed: true }
    },
  }),

  bindings: {
    submit: {
      'support-rule': (store, form) => {
        const raw = String(new FormData(form).get('staleAfterDays') ?? '').trim()
        return store.setSupportRule({ staleAfterDays: raw === '' ? Number.NaN : Number(raw) })
      },
    },
  },
})

/**
 * Identity domain: the ID office chooses which access systems must be in sync
 * before a card counts as ready to issue. Replacements and access fixes are
 * asked for by students and decided by this office in the platform.
 */
export const idPart = definePart({
  id: 'services-id',
  errors: ID_ERRORS,

  state: () => ({ issueRule: DEFAULT_ISSUE_RULE, issueRuleErrors: [] }),
  onRoleChange: () => ({ issueRuleErrors: [] }),

  actions: (ctx) => ({
    setIssueRule(patch) {
      if (!ctx.can('rules.issue')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const result = applyIssueRuleChange(state.issueRule, patch)
      if (!result.ok) return ctx.fail('ISSUE_RULE_REJECTED', { issueRuleErrors: result.errors, ...ctx.flash(result.errors[0], 'warn') })
      const before = state.issueRule.requiredSystems
      if (before.length === result.rule.requiredSystems.length && before.every((system) => result.rule.requiredSystems.includes(system))) {
        ctx.set({ issueRuleErrors: [], ...ctx.flash('Nothing changed') })
        return { ok: true, changed: false }
      }
      ctx.set({
        issueRule: result.rule, issueRuleErrors: [],
        ...ctx.record('policy.issue_rule_changed', 'issueRule', `Systems required before issue changed from ${before.join(', ')} to ${result.rule.requiredSystems.join(', ')}`),
        ...ctx.flash('Setting saved'),
      })
      return { ok: true, changed: true }
    },
  }),

  bindings: {
    submit: {
      'issue-rule': (store, form) => store.setIssueRule({ requiredSystems: new FormData(form).getAll('system').map(String) }),
    },
  },
})

/**
 * People domain: a department administrator asks for a role to be granted or
 * removed, the request is checked against the separation rules in force, and
 * only the access administrator decides it. The administrator also keeps the
 * rules, and opens access reviews that the department certifies, so no one
 * checks or certifies their own request.
 */
export const accessPart = definePart({
  id: 'services-access',
  requires: [requestsPart],
  errors: ACCESS_ERRORS,

  state: () => ({ separationRules: DEFAULT_SEPARATION_RULES, roleRequests: [], accessReviews: [], accessErrors: [], reviewRule: DEFAULT_REVIEW_RULE, reviewRuleErrors: [] }),
  onRoleChange: () => ({ accessErrors: [], reviewRuleErrors: [] }),

  actions: (ctx) => ({
    requestRole({ staffId, role, action = 'grant' } = {}) {
      if (!ctx.can('access.request')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const people = peopleData()
      const id = String(staffId ?? '').trim()
      if (!people.isStaff(id) || !people.knownRoles().includes(role) || !['grant', 'remove'].includes(action)) {
        return ctx.fail('ACCESS_REQUEST_REJECTED', { accessErrors: ['Check the staff id and choose a role from the list.'], ...ctx.flash('Request not valid', 'warn') })
      }
      const held = effectiveRoles(state, id)
      if (action === 'grant' && held.includes(role)) return ctx.refuse('ROLE_HELD')
      if (action === 'remove' && !held.includes(role)) return ctx.refuse('ROLE_NOT_HELD')
      const waiting = state.roleRequests.some((item) => item.staffId === id && item.role === role && item.action === action
        && state.proposals.find((proposal) => proposal.id === item.proposalId)?.status === 'pending')
      if (waiting) return ctx.refuse('ROLE_REQUESTED')
      if (action === 'grant') {
        const clash = clashWith(held, role, state.separationRules)
        if (clash) return ctx.fail('ROLE_CONFLICT', { accessErrors: [`${id} holds ${clash.replace(/-/g, ' ')}, which the rules keep apart from ${role.replace(/-/g, ' ')}.`], ...ctx.flash('Roles that must stay apart', 'warn') })
      }
      const change = { id: ctx.newId('role'), staffId: id, role, action, proposalId: null }
      const proposal = roleRequestProposal({ id: ctx.newId('prop'), change, held, rules: state.separationRules, now: ctx.nowIso() })
      change.proposalId = proposal.id
      ctx.set({ roleRequests: [change, ...state.roleRequests], accessErrors: [], ...ctx.services.requests.propose(proposal), ...ctx.flash('Sent to the access administrator') })
      return { ok: true, changeId: change.id, proposalId: proposal.id }
    },

    /** The administrator opens a review of one department; its own administrator certifies it. */
    openAccessReview(scope) {
      if (!ctx.can('access.review')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      if (!departments().includes(scope)) return ctx.refuse('REVIEW_UNKNOWN')
      if (state.accessReviews.some((item) => item.scope === scope && state.proposals.find((proposal) => proposal.id === item.proposalId)?.status === 'pending')) return ctx.refuse('REVIEW_REQUESTED')
      const review = { id: ctx.newId('review'), scope, proposalId: null }
      const proposal = reviewProposal({ id: ctx.newId('prop'), scope, queue: peopleData().reviewQueue(scope), now: ctx.nowIso() })
      review.proposalId = proposal.id
      ctx.set({ accessReviews: [review, ...state.accessReviews], accessErrors: [], ...ctx.services.requests.propose(proposal), ...ctx.flash('Sent to the department administrator') })
      return { ok: true, reviewId: review.id, proposalId: proposal.id }
    },

    /** Only the access administrator changes the rules, so a department cannot loosen the check on its own request. */
    setSeparationRules(patch) {
      if (!ctx.can('rules.separation')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const result = applySeparationChange(state.separationRules, patch, peopleData().knownRoles())
      if (!result.ok) return ctx.fail('SEPARATION_REJECTED', { accessErrors: result.errors, ...ctx.flash(result.errors[0], 'warn') })
      ctx.set({
        separationRules: result.rules, accessErrors: [],
        ...ctx.record('policy.separation_rules_changed', 'separationRules', `Separation rules changed from ${state.separationRules.length} to ${result.rules.length} pairs`),
        ...ctx.flash('Rules saved'),
      })
      return { ok: true }
    },

    /** Only the access administrator sets how often access is reviewed; the limits are fixed in the policy contract. */
    setReviewRule(patch) {
      if (!ctx.can('rules.review')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const result = applyReviewRuleChange(state.reviewRule, patch)
      if (!result.ok) return ctx.fail('REVIEW_RULE_REJECTED', { reviewRuleErrors: result.errors, ...ctx.flash(result.errors[0], 'warn') })
      if (result.rule.intervalDays === state.reviewRule.intervalDays && result.rule.graceDays === state.reviewRule.graceDays) {
        ctx.set({ reviewRuleErrors: [], ...ctx.flash('Nothing changed') })
        return { ok: true, changed: false }
      }
      ctx.set({
        reviewRule: result.rule, reviewRuleErrors: [],
        ...ctx.record('policy.review_rule_changed', 'reviewRule', `Review cadence changed from ${state.reviewRule.intervalDays} to ${result.rule.intervalDays} days, grace from ${state.reviewRule.graceDays} to ${result.rule.graceDays} days`),
        ...ctx.flash('Setting saved'),
      })
      return { ok: true, changed: true }
    },
  }),

  bindings: {
    submit: {
      'review-rule': (store, form) => {
        const data = new FormData(form)
        const number = (name) => { const raw = String(data.get(name) ?? '').trim(); return raw === '' ? Number.NaN : Number(raw) }
        return store.setReviewRule({ intervalDays: number('intervalDays'), graceDays: number('graceDays') })
      },
      'role-request': (store, form) => {
        const data = new FormData(form)
        return store.requestRole({ staffId: String(data.get('staffId') ?? ''), role: String(data.get('role') ?? ''), action: String(data.get('action') ?? 'grant') })
      },
      'access-review': (store, form) => store.openAccessReview(String(new FormData(form).get('scope') ?? '')),
      'separation-add': (store, form) => {
        const data = new FormData(form)
        return store.setSeparationRules({ add: [[String(data.get('roleA') ?? ''), String(data.get('roleB') ?? '')]] })
      },
      'separation-remove': (store, form) => store.setSeparationRules({ remove: [String(new FormData(form).get('pair') ?? '').split('|')] }),
    },
  },
})

const DECISIONS_ROUTE = Object.freeze({ ...decisionInboxRoute, label: routeLabel('services.route.inbox', { 'en-US': 'Decisions', 'es-US': 'Decisiones' }) })

export const SERVICES_ROUTES = Object.freeze({
  caseload: Object.freeze({ id: 'caseload', label: routeLabel('services.route.caseload', { 'en-US': 'Caseload', 'es-US': 'Casos' }), icon: '☰' }),
  credentials: Object.freeze({ id: 'credentials', label: routeLabel('services.route.credentials', { 'en-US': 'Credentials', 'es-US': 'Credenciales' }), icon: '▣' }),
  access: Object.freeze({ id: 'access', label: routeLabel('services.route.access', { 'en-US': 'Access', 'es-US': 'Acceso' }), icon: '⚿' }),
  separation: Object.freeze({ id: 'separation', label: routeLabel('services.route.separation', { 'en-US': 'Separation of duties', 'es-US': 'Separación de funciones' }), icon: '⚙' }),
  routing: Object.freeze({ id: 'routing', label: routeLabel('services.route.routing', { 'en-US': 'Case routing', 'es-US': 'Asignación de casos' }), icon: '⇄' }),
  production: Object.freeze({ id: 'production', label: routeLabel('services.route.production', { 'en-US': 'Card production', 'es-US': 'Producción de tarjetas' }), icon: '▤' }),
  reviews: Object.freeze({ id: 'reviews', label: routeLabel('services.route.reviews', { 'en-US': 'Review schedule', 'es-US': 'Calendario de revisiones' }), icon: '◷' }),
})

/** Support coach: how many cases are open and waiting, and how long a case may wait. */
export const supportCoachModule = defineModule({
  headerLayout: 'rail',
  id: 'support-coach',
  platform: servicePlatform('support-coach'),
  requires: [supportPart],
  role: roleOf('support-coach', 'caseload'),
  routes: [SERVICES_ROUTES.caseload, SERVICES_ROUTES.routing],
  views: { caseload: renderCaseload, routing: renderRouting },
  grants: ['rules.support'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “How many cases are waiting?”',
    hint: 'For example: show the caseload, or change how long a case may wait.',
    intents: [{ id: 'routing', match: /rout|hand.?off|where.*go/, route: 'routing' }, { id: 'caseload', match: /case|wait|consent|referral|coach|setting|stale/, route: 'caseload' }],
  }),
  tour: [
    'See how many cases are open, waiting too long, or need a consent check. Counts only, no names.',
    'Set how many days a case may wait before it is flagged. Each change is recorded.',
    'See how many open cases can go on to the office that owns them and how many wait for the student’s consent.',
  ],
})

/** ID office: which cards are ready, and which systems must be in sync before one is issued. */
export const idOfficeModule = defineModule({
  headerLayout: 'rail',
  id: 'id-office',
  platform: servicePlatform('id-office'),
  requires: [idPart],
  role: roleOf('id-office', 'credentials'),
  routes: [SERVICES_ROUTES.credentials, SERVICES_ROUTES.production],
  views: { credentials: renderCredentials, production: renderProduction },
  grants: ['rules.issue'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “How many cards are held?”',
    hint: 'For example: show cards ready to issue, or which systems must be in sync.',
    intents: [{ id: 'production', match: /produc|print|queue|pickup|pick.?up|wait/, route: 'production' }, { id: 'credentials', match: /card|credential|photo|sync|issue|access|system|setting/, route: 'credentials' }],
  }),
  tour: [
    'See how many cards are ready, held by an access sync, or waiting on a photo. Counts only, no card numbers.',
    'Choose which access systems must be in sync before a card is issued.',
    'See how many cards are at each production stage and how long photos, printing, pickup and the first sync take.',
  ],
})

/** Department administrator: ask for a role to be granted or removed, and certify the department's access. */
export const departmentAdminModule = defineModule({
  headerLayout: 'rail',
  id: 'department-admin',
  platform: servicePlatform('department-admin'),
  requires: [accessPart],
  role: roleOf('department-admin', 'access'),
  routes: [SERVICES_ROUTES.access, DECISIONS_ROUTE, SERVICES_ROUTES.separation, SERVICES_ROUTES.reviews],
  views: { access: renderAccess, inbox: renderDecisionInbox, separation: renderSeparation, reviews: renderReviewSchedule },
  grants: ['access.request'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?”',
    hint: 'For example: ask for a role, what needs certifying, or which roles are kept apart.',
    intents: [decisionQueueIntent, { id: 'access', match: /role|access|request|grant|remove|staff/, route: 'access' }, { id: 'reviews', match: /schedule|due|overdue|cadence|expir/, route: 'reviews' }, { id: 'separation', match: /separat|apart|conflict|duties/, route: 'separation' }],
  }),
  tour: [
    'Ask for a role to be granted or removed. A request that would pair two separated roles is stopped before it is sent.',
    'Certify the access a review asks you about, with a reason.',
  ],
})

/** Access administrator: decides role requests, keeps the separation rules, and opens access reviews. */
export const accessAdminModule = defineModule({
  headerLayout: 'rail',
  id: 'access-admin',
  platform: servicePlatform('access-admin'),
  requires: [accessPart],
  role: roleOf('access-admin', 'inbox'),
  routes: [DECISIONS_ROUTE, SERVICES_ROUTES.access, SERVICES_ROUTES.separation, SERVICES_ROUTES.reviews],
  views: { inbox: renderDecisionInbox, access: renderAccess, separation: renderSeparation, reviews: renderReviewSchedule },
  grants: ['rules.separation', 'access.review', 'rules.review'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?”',
    hint: 'For example: what needs my decision, open a review, or change the separation rules.',
    intents: [decisionQueueIntent, { id: 'reviews', match: /schedule|due|overdue|cadence|expir/, route: 'reviews' }, { id: 'separation', match: /separat|apart|conflict|duties|rule/, route: 'separation' }, { id: 'access', match: /role|access|review|staff/, route: 'access' }],
  }),
  tour: [
    'Approve or decline a role request with a reason. The separation check is on the request.',
    'Keep the rules for roles that must stay apart. The protected rules stay.',
    'Open an access review for a department; its administrator certifies it.',
    'See when each department’s access is next due for review, and set how often that is.',
  ],
})
