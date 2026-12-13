import { auditApi, auditResources } from './api.js'
import { LEDGER_FILTERS, defineModule, roleOf, routeAssistant } from '@highered/ui-kernel'
import { RETENTION } from './data.js'
import { renderAudit } from './views.js'

export { RETENTION } from './data.js'

export const AUDIT_ROUTE = Object.freeze({ id: 'audit', label: 'Audit', icon: '⌕' })

/**
 * Auditor module: read the ledger, verify the chain, review who accessed what,
 * and preview retention. It reads everything and changes nothing, so it has no
 * write actions beyond filtering and an explicit preview.
 */
export const auditorModule = defineModule({
  headerLayout: 'rail',
  id: 'auditor',
  platform: { roles: ['auditor'], readOnly: true, routes: { audit: auditResources }, domain: auditApi },
  role: roleOf('auditor', 'audit'),
  routes: [AUDIT_ROUTE],
  views: { audit: renderAudit },
  grants: ['ledger.verify', 'retention.preview'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Verify the ledger”',
    hint: 'For example: verify the ledger, or show the access log.',
    intents: [{ id: 'audit', match: /ledger|audit|verify|integrity|retention|access log/, route: 'audit' }],
  }),
  state: () => ({ auditFilter: 'all', retentionPreview: null }),
  actions: (ctx) => ({
    setAuditFilter(filter) {
      if (!LEDGER_FILTERS.includes(filter)) return { ok: false, code: 'UNKNOWN_FILTER' }
      ctx.set({ auditFilter: filter })
      return { ok: true }
    },
    previewRetention() {
      if (!ctx.can('retention.preview')) return ctx.denied()
      ctx.set({
        retentionPreview: { at: ctx.nowIso(), items: RETENTION.map((item) => ({ id: item.id, restricted: Boolean(item.restricted), expiring: item.expiring })) },
        ...ctx.flash('Preview only. Nothing was deleted.'),
      })
      return { ok: true }
    },
  }),
  bindings: {
    click: { 'preview-retention': (store) => store.previewRetention() },
    change: { 'audit-filter': (store, el) => store.setAuditFilter(el.value) },
  },
  tour: [
    'Choose Verify chain. The result and the time are shown.',
    'Filter the ledger by kind. Entries the role may not read show only what was withheld.',
    'Preview retention. Nothing is deleted and health records stay hidden.',
  ],
})
