import { definePart } from '@highered/ui-kernel'

export const ADVISOR_SORTS = Object.freeze(['due', 'kind'])
export const ADVISOR_TABS = Object.freeze(['pending', 'decided'])

/** How the advisor has sorted and filtered the decision queue. A view choice only: it changes no request. */
export const advisorQueuePart = definePart({
  id: 'advisor-queue',
  state: () => ({ advisorQueue: { tab: 'pending', sort: 'due', kind: 'all' } }),
  actions: (ctx) => ({
    setAdvisorQueue(patch) {
      const current = ctx.get().advisorQueue
      const next = { ...current, ...patch }
      const kinds = new Set(['all', ...ctx.get().proposals.map((proposal) => proposal.kind)])
      if (!ADVISOR_TABS.includes(next.tab) || !ADVISOR_SORTS.includes(next.sort) || !kinds.has(next.kind)) return { ok: false, code: 'UNKNOWN_VIEW' }
      ctx.set({ advisorQueue: next })
      return { ok: true }
    },
  }),
  bindings: {
    click: { 'advisor-queue-tab': (store, el) => store.setAdvisorQueue({ tab: el.dataset.tab }) },
    change: {
      'advisor-queue-sort': (store, el) => store.setAdvisorQueue({ sort: el.value }),
      'advisor-queue-kind': (store, el) => store.setAdvisorQueue({ kind: el.value }),
    },
  },
})
