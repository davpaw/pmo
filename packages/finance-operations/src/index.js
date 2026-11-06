import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

export const financeOperationsModule = {
  name: '@highered/finance-operations',
  scope: 'institution',
  title: 'Finance operations',
  summary: 'Institutional finance workflow covering aid, billing, payment rails, posting controls, and operational exceptions.',
  lifecycleModel: STUDENT_LIFECYCLE_STATE_MODEL,
  activeWhen: ['applicant', 'admitted', 'enrolled', 'registered', 'active_student'],
  focusAreas: ['aid_posting', 'billing', 'ap_ar', 'revenue_controls'],
  workflow: {
    label: 'Finance operations workflow',
    stages: ['activity_capture', 'eligibility_check', 'posting_review', 'exception_resolution', 'closeout'],
    readinessRequirements: [
      'Student financial status and aid eligibility are available and current.',
      'Any holds, disbursement exceptions, or payment issues are explicitly attached to the case.',
      'Operational staff can see which payment rail or accounting event is being processed.'
    ],
    exceptionPaths: [
      'Manual review for aid or billing discrepancies that require institutional approval.',
      'Hold or document escalation when a student record is blocking posting or disbursement.',
      'Retry or queue routing for downstream financial system failures.'
    ],
    owner: 'Finance operations',
    handoffFrom: 'Aid eligibility',
    handoffTo: 'Student accounts or business operations',
  },
  policies: [
    'Finance actions should be traceable to the originating lifecycle event, student record, and posting approval path.',
    'Aid, billing, and payment status should stay clearly separated from admissions or academic decisioning logic.',
    'Operational exceptions must preserve the withhold, review, or retry state without mutating the student record without approval.'
  ],
}

export default financeOperationsModule

export * from './service.js'
export * from './published.js'
export * from './actions.js'
export * from './events.js'
