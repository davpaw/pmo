import { definePart } from '@highered/ui-kernel'

export const QUEUE_SORTS = Object.freeze(['waiting', 'need', 'status'])
export const QUEUE_FILTERS = Object.freeze(['all', 'needs-package', 'on-hold', 'offered', 'decided'])

/** How the aid officer has sorted and filtered the package queue. A view choice only: it changes no record. */
export const aidQueuePart = definePart({
  id: 'aid-queue',
  state: () => ({ aidQueue: { sort: 'waiting', filter: 'all' } }),
  actions: (ctx) => ({
    setAidQueueView(sort, filter) {
      const current = ctx.get().aidQueue
      if (!QUEUE_SORTS.includes(sort ?? current.sort) || !QUEUE_FILTERS.includes(filter ?? current.filter)) return { ok: false, code: 'UNKNOWN_VIEW' }
      ctx.set({ aidQueue: { sort: sort ?? current.sort, filter: filter ?? current.filter } })
      return { ok: true }
    },
  }),
  bindings: {
    change: {
      'aid-queue-sort': (store, el) => store.setAidQueueView(el.value, null),
      'aid-queue-filter': (store, el) => store.setAidQueueView(null, el.value),
    },
  },
})
