import { defineModule, roleOf, routeAssistant } from '@highered/pilot-kernel'
import { governancePart, renderStudio, studioIntent, studioRoute } from '@highered/pilot-governance'
import { renderOps } from './views.js'

export * from './data.js'

export const OPS_ROUTE = Object.freeze({ id: 'ops', label: 'Operations', icon: '⚙' })

/**
 * Operations module: platform health, the audit ledger's integrity, and the
 * demo fault that proves the platform pauses every write when the record
 * cannot be trusted. Operations is also a policy reviewer.
 */
export const operationsModule = defineModule({
  id: 'operations',
  requires: [governancePart],
  role: roleOf('admin', 'ops'),
  routes: [OPS_ROUTE, studioRoute],
  views: { ops: renderOps, studio: renderStudio },
  grants: ['ledger.verify', 'platform.inject-fault', 'platform.recover', 'policy.review'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Is the platform healthy?”',
    hint: 'For example: is the platform healthy, or show policy drafts.',
    intents: [
      { id: 'ops', match: /health|degrad|recover|outage|service|operations|system status/, route: 'ops' },
      studioIntent,
    ],
  }),
  bindings: {
    submit: { recover: (store, form) => store.recover(form.elements.reason.value) },
  },
  tour: [
    'Inject a ledger fault. Every screen shows that changes are paused.',
    'Recover with a reason. The ledger is restored from backup and the recovery is recorded.',
    'Review a policy draft from the studio: approve or reject with a reason.',
  ],
})
