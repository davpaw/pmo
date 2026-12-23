import { definePart } from '@highered/ui-kernel'

/** What is waiting for student affairs: only the pending proposals the server returned for this office, as given. */
export const waitingDecisions = (state) => (state.proposals ?? []).filter((proposal) => proposal.approverRole === 'student-affairs' && proposal.status === 'pending').map((proposal) => {
  const announcement = proposal.kind === 'campus-announcement'
  const due = /^(\d{1,3})([mhd])$/.exec(String(proposal.due ?? ''))
  return {
    id: proposal.id, kind: announcement ? 'campus-announcement' : 'other', title: String(proposal.title ?? '').replace(/^Announce:\s*/, ''), audience: proposal.subjectName ?? '',
    due: due ? { n: Number(due[1]), unit: due[2] } : null, dueText: proposal.due ?? '', requestedAt: proposal.requestedAt ?? null,
    reach: proposal.impact?.['people reached'] ?? null, risk: proposal.impact?.['screening result'] ?? null, terms: proposal.impact?.['review terms hit'] ?? 0,
  }
})

/**
 * The assistant on the student-affairs Decisions screen. It summarises the waiting requests from what is on screen and drafts a
 * decline reason into the existing reason box. It dispatches nothing and never approves or declines: the decision, with the
 * approver's reason, is recorded only by the existing Approve or Decline form (G-037).
 */
export const decisionsReviewPart = definePart({
  id: 'campus-decisions-review',
  state: () => ({ saDecAsk: false }),
  onRoleChange: () => ({ saDecAsk: false }),
  actions: (ctx) => ({
    askDecisions() {
      if (ctx.get().role !== 'student-affairs') return ctx.denied()
      ctx.set({ saDecAsk: true })
      return { ok: true }
    },
    draftDecisionReason({ id, text } = {}) {
      if (ctx.get().role !== 'student-affairs') return ctx.denied()
      if (!waitingDecisions(ctx.get()).some((row) => row.id === id)) return { ok: false, code: 'NOT_WAITING' }
      if (ctx.get().selectedProposalId !== id) ctx.set({ selectedProposalId: id })
      const field = globalThis.document?.getElementById?.('reason')
      // Filled last and with no further state change, because a change redraws the form and would clear the box.
      if (!field) return { ok: false, code: 'NO_REASON_FIELD' }
      field.value = String(text ?? '').slice(0, 500)
      field.focus?.()
      return { ok: true }
    },
  }),
  bindings: { click: {
    'decisions-ask': (store) => store.askDecisions(),
    'decisions-draft-reason': (store, el) => store.draftDecisionReason({ id: el.dataset.id, text: el.dataset.text }),
  } },
})
