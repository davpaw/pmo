import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

export * from './service.js'

export const businessOperationsModule = {
  name: '@highered/business-operations',
  scope: 'institution',
  title: 'Business operations',
  summary: 'Operational coordination for campus staffing, service delivery, governance, and reporting across institutional workflows.',
  lifecycleModel: STUDENT_LIFECYCLE_STATE_MODEL,
  activeWhen: ['applicant', 'admitted', 'enrolled', 'registered', 'active_student'],
  focusAreas: ['service_delivery', 'reporting', 'operations_routing', 'governance_review'],
  workflow: {
    label: 'Business operations workflow',
    stages: ['request_capture', 'triage', 'service_assignment', 'execution_tracking', 'closeout'],
    readinessRequirements: [
      'Operational requests are scoped to the correct domain, owner, and service window.',
      'Required roles and approvals are attached before the request enters execution.',
      'Outcome metrics and escalations remain visible after completion for audit and reporting.'
    ],
    exceptionPaths: [
      'Escalation when an operational step exceeds its service window or requires specialist review.',
      'Governance review when a request touches privacy, policy, or high-risk institutional controls.',
      'Routing to the appropriate campus team when the issue crosses domain boundaries.'
    ],
    owner: 'Business operations',
    handoffFrom: 'Student support or finance',
    handoffTo: 'Institutional operations or compliance',
  },
  policies: [
    'Business operations should coordinate work without becoming the source of truth for academic or student-record decisions.',
    'Service requests should include clear ownership, SLA expectations, and escalation paths.',
    'Institutional governance and policy exceptions must remain visible and reviewable.'
  ],
}

export default businessOperationsModule
