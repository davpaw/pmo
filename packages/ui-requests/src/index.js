import { definePart, personOf, ROLE_DIRECTORY } from '@highered/ui-kernel'
import { CONSENT_SCOPES, DEFAULT_CONSENT, REQUEST_ERRORS, seedProposals } from './data.js'
import { proposalDrawer, scopeLabel } from './ui.js'

export * from './data.js'
export * from './ui.js'
export { renderProposalReasoning } from './proposal-reasoning.js'
export { decisionTitle, renderDecisionHeader } from './decision-header.js'

/**
 * Requests domain: anything that needs a person to approve. It owns the
 * proposals, the student's consent choices, and the log of who opened a record.
 * Student, advisor and registrar modules all build on it; none of them import
 * each other.
 */
export const requestsPart = definePart({
  id: 'requests',
  errors: REQUEST_ERRORS,
  ledgerSeed: [
    { ago: 9800, actor: 'Registrar office', action: 'access.granted', subject: 'enrollment-record', summary: 'Enrollment verification for spring term' },
    { ago: 4300, actor: 'Financial aid office', action: 'access.granted', subject: 'aid-summary', summary: 'Annual aid review' },
    { ago: 1500, actor: 'Sam Patel', action: 'proposal.created', subject: 'prop-seed-2', summary: 'Program change: Psychology to Neuroscience' },
    { ago: 400, actor: 'Registrar office', action: 'access.denied', subject: 'student-health', summary: 'Restricted workspace. Payload withheld.', restricted: true },
    { ago: 95, actor: 'Jordan Lee', action: 'proposal.created', subject: 'prop-seed-1', summary: 'Credit overload: 19 credits' },
  ],

  state: (ctx) => {
    const ago = (minutes) => new Date(ctx.clock().getTime() - minutes * 60_000).toISOString()
    return {
      consent: { ...DEFAULT_CONSENT },
      consentHistory: [],
      accessLog: [
        { id: 'log-seed-2', at: ago(4300), actor: 'Financial aid office', what: 'Aid summary', reason: 'Annual aid review', outcome: 'allowed' },
        { id: 'log-seed-1', at: ago(9800), actor: 'Registrar office', what: 'Enrollment record', reason: 'Enrollment verification for spring term', outcome: 'allowed' },
      ],
      proposals: seedProposals(ctx.clock),
      selectedProposalId: null,
      access: null,
    }
  },

  onRoleChange: () => ({ selectedProposalId: null, access: null }),

  /** Other modules put a proposal in the queue through this, never by writing state. */
  service: (ctx) => ({
    propose: (proposal) => ({
      proposals: [...ctx.get().proposals, proposal],
      ...ctx.record('proposal.created', proposal.id, proposal.title),
    }),
    pendingFor: (role) => ctx.get().proposals.filter((p) => p.status === 'pending' && p.approverRole === role),
  }),

  actions: (ctx) => {
    const updateProposal = (id, change) => ctx.get().proposals.map((p) => (p.id === id ? { ...p, ...change(p) } : p))
    const logAccess = (entry) => ({
      accessLog: [{ id: ctx.newId('log'), at: ctx.nowIso(), actor: `${personOf('advisor')} (${ROLE_DIRECTORY.advisor.title})`, ...entry }, ...ctx.get().accessLog],
    })

    return {
      toggleConsent(scope) {
        if (!CONSENT_SCOPES.some((item) => item.id === scope)) return { ok: false, code: 'UNKNOWN_SCOPE' }
        const state = ctx.get()
        const enabled = !state.consent[scope]
        // Turning a permission off only reduces access, so it stays possible while changes are paused.
        if (enabled && ctx.degraded()) return ctx.paused()
        const answer = !enabled && state.answer?.scopesUsed?.includes(scope) ? null : state.answer
        ctx.set({
          consent: { ...state.consent, [scope]: enabled },
          consentHistory: [{ id: ctx.newId('consent'), at: ctx.nowIso(), scope, enabled }, ...state.consentHistory],
          answer,
          ...(ctx.degraded() ? {} : ctx.record(enabled ? 'consent.granted' : 'consent.withdrawn', scope, `${scopeLabel(scope)} turned ${enabled ? 'on' : 'off'}`)),
          ...ctx.flash(`${scopeLabel(scope)} ${enabled ? 'turned on' : 'turned off'}`, enabled ? 'ok' : 'warn'),
        })
        return { ok: true, enabled }
      },

      withdrawRequest(id) {
        const state = ctx.get()
        const target = state.proposals.find((p) => p.id === id && p.subjectIsYou && p.status === 'pending')
        if (!target) return { ok: false, code: 'NOT_PENDING' }
        if (ctx.degraded()) return ctx.paused()
        ctx.set({
          proposals: updateProposal(id, (p) => ({ status: 'withdrawn', timeline: [...p.timeline, { at: ctx.nowIso(), label: 'You withdrew this request' }] })),
          ...ctx.record('proposal.withdrawn', id, target.title),
          ...ctx.flash('Request withdrawn', 'warn'),
        })
        return { ok: true }
      },

      selectProposal(id) {
        const state = ctx.get()
        const proposal = state.proposals.find((p) => p.id === id)
        if (!proposal) return { ok: false, code: 'NOT_FOUND' }
        if (proposal.approverRole !== state.role) return ctx.denied()
        if (ctx.degraded()) {
          ctx.set({ selectedProposalId: id, access: { proposalId: id, outcome: 'denied', code: 'LEDGER_INTEGRITY' } })
          return { ok: false, code: 'LEDGER_INTEGRITY' }
        }
        if (proposal.subjectIsYou && !state.consent['records-release']) {
          ctx.set({
            selectedProposalId: id, access: { proposalId: id, outcome: 'denied', code: 'CONSENT_REQUIRED' },
            ...logAccess({ what: 'Academic plan', reason: 'Reviewing the plan change you requested', outcome: 'denied: no consent' }),
            ...ctx.record('access.denied', id, 'Student has not allowed staff record access'),
          })
          return { ok: false, code: 'CONSENT_REQUIRED' }
        }
        ctx.set({
          selectedProposalId: id, access: { proposalId: id, outcome: 'allowed', code: null },
          ...(proposal.subjectIsYou ? logAccess({ what: 'Academic plan', reason: 'Reviewing the plan change you requested', outcome: 'allowed' }) : {}),
          ...ctx.record('access.granted', id, `Opened: ${proposal.title}`),
        })
        return { ok: true }
      },

      decide(id, decision, reason) {
        const state = ctx.get()
        const proposal = state.proposals.find((p) => p.id === id)
        if (!proposal || proposal.approverRole !== state.role) return ctx.denied()
        if (!['approve', 'reject'].includes(decision)) return { ok: false, code: 'UNKNOWN_DECISION' }
        if (proposal.status !== 'pending') return { ok: false, code: 'NOT_PENDING' }
        if (ctx.degraded()) return ctx.paused()
        const why = ctx.reasonOf(reason)
        if (why.length < 3) return ctx.fail('ACCESS_REASON_REQUIRED', { flash: ctx.flash('A reason is required to decide.', 'warn').flash })
        const decider = personOf(state.role)
        if (proposal.subjectIsYou && !state.consent['records-release']) {
          ctx.set({
            proposals: updateProposal(id, (p) => ({ status: 'closed', closedReason: 'CONSENT_WITHDRAWN', timeline: [...p.timeline, { at: ctx.nowIso(), label: 'Closed: the student withdrew staff record access' }] })),
            ...logAccess({ what: 'Academic plan', reason: why, outcome: 'denied: no consent' }),
            ...ctx.record('proposal.closed', id, 'Closed: student withdrew staff record access'),
            ...ctx.flash('Closed: the student withdrew consent.', 'warn'),
          })
          return { ok: false, code: 'CONSENT_WITHDRAWN' }
        }
        const approved = decision === 'approve'
        ctx.set({
          proposals: updateProposal(id, (p) => ({
            status: approved ? 'approved' : 'rejected',
            decision: { by: decider, decision, reason: why, at: ctx.nowIso() },
            timeline: [
              ...p.timeline,
              { at: ctx.nowIso(), label: `${decider} ${approved ? 'approved' : 'declined'} this request` },
              ...(approved && p.kind === 'program-change' ? [{ at: ctx.nowIso(), label: 'Schedule options generated for Computer Science B.S.' }] : []),
            ],
          })),
          ...(proposal.subjectIsYou ? logAccess({ what: `Decision recorded: ${approved ? 'approved' : 'declined'}`, reason: why, outcome: 'allowed' }) : {}),
          ...ctx.record(approved ? 'proposal.approved' : 'proposal.declined', id, `${proposal.title}: ${why}`),
          ...ctx.flash(approved
            ? (proposal.kind === 'program-change' ? 'Approved. New Computer Science schedule options were generated for the student.' : 'Approved. The requester is notified.')
            : 'Declined. The requester sees your reason.'),
        })
        return { ok: true }
      },
    }
  },

  drawers: { proposal: proposalDrawer },

  bindings: {
    click: { 'select-proposal': (store, el) => store.selectProposal(el.dataset.id) },
    submit: { decide: (store, form, event) => store.decide(form.dataset.id, event.submitter?.value, form.elements.reason.value) },
  },
})

/** The queue intent decision-making roles share: "what needs my decision". */
export const decisionQueueIntent = {
  id: 'queue',
  match: /need|decision|queue|inbox|approve|pending|waiting/,
  route: 'inbox',
  describe: (ctx, item) => {
    const count = ctx.services.requests.pendingFor(ctx.role()).length
    return { title: `${count} ${count === 1 ? 'request needs' : 'requests need'} your decision`, lines: ['Oldest due first.'], action: { label: 'Open Decisions', route: item.id } }
  },
}

export const decisionInboxRoute = Object.freeze({ id: 'inbox', label: 'Decisions', icon: '✓' })

export { apiRequests, requestResources } from './api.js'
export { renderAskRequests } from './requests-view.js'
