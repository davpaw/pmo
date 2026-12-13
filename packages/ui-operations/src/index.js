import { defineModule, renderApiRecord, roleOf, routeAssistant } from '@highered/ui-kernel'
import { createGovernanceApi, governancePart, governanceResources, renderStudio, studioIntent, studioRoute } from '@highered/ui-governance'
import { html } from '@highered/shared-ui'
import { renderOps } from './views.js'

export * from './data.js'

export const OPS_ROUTE = Object.freeze({ id: 'ops', label: 'Operations', icon: '⚙' })

const operationsResources = Object.freeze([
  { id: 'health', label: 'Platform health', path: '/v1/platform/health' },
  { id: 'audit-verify', label: 'Audit integrity', path: '/v1/platform/audit/verify' },
  { id: 'facility-status', label: 'Facility status and maintenance', path: '/v1/operations/facility-status' },
])
const reviewApi = createGovernanceApi({ reviewer: true })
const canReview = store => store.getState().actor?.roles?.includes('policy-reviewer')
const operationsApi = {
  ...reviewApi,
  submit(store, path, body) {
    return canReview(store) ? reviewApi.submit(store, path, body) : { ok: false, code: 'ROLE_REQUIRED' }
  },
  bindings: {
    ...reviewApi.bindings,
    submit: {
      'api-policy-review': (store, form) => canReview(store)
        ? reviewApi.bindings.submit['api-policy-review'](store, form)
        : { ok: false, code: 'ROLE_REQUIRED' },
    },
  },
  render(id, body, state) {
    if (id === 'health') return html`${renderApiRecord(body)}<p>The server reports overall health only. Per-service latency, event backlog and rate-limit counts are not available here.</p>`
    if (id === 'audit-verify') return html`${renderApiRecord(body)}<p>Recovery and fault injection are not available from this connected workspace.</p>`
    if (id === 'facility-status') return html`${renderApiRecord(body)}<p>Facility status includes recorded maintenance. A combined campus exception board is not available from the server.</p>`
    return createGovernanceApi({ reviewer: state.actor?.roles?.includes('policy-reviewer') }).render(id, body)
  },
}

/**
 * Operations module: platform health, the audit ledger's integrity, and the
 * demo fault that proves the platform pauses every write when the record
 * cannot be trusted. Policy review needs its separately assigned canonical role.
 */
export const operationsModule = defineModule({
  headerLayout: 'rail',
  id: 'operations',
  platform: {
    roles: ['operations-manager', 'institution-admin', 'policy-reviewer'],
    routes: { ops: operationsResources, studio: [governanceResources.policies, governanceResources.drafts] },
    domain: operationsApi,
  },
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
