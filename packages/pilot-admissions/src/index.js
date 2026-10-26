import { defineModule, roleOf, routeAssistant } from '@highered/pilot-kernel'
import { lifecyclePart, createLifecyclePart } from '@highered/pilot-lifecycle'
import { renderApplications } from './views.js'

export const ADMISSIONS_ROUTE = Object.freeze({ id: 'applications', label: 'Applications', icon: '☰' })

/**
 * Admissions module: review applications and record a decision. Each decision
 * needs a reason, is recorded in the ledger, and tells the applicant through
 * their account rather than email or text.
 */
export const createAdmissionsModule = ({ criteria } = {}) => defineModule({
  id: 'admissions',
  requires: [criteria === undefined ? lifecyclePart : createLifecyclePart({ admissionsCriteria: criteria })],
  role: roleOf('admissions', 'applications'),
  routes: [ADMISSIONS_ROUTE],
  views: { applications: renderApplications },
  grants: ['application.open', 'admissions.review'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Show applications to review”',
    hint: 'For example: show applications to review.',
    intents: [{ id: 'applications', match: /applica|review|applicant|waitlist|admit|decision|queue|seat/, route: 'applications' }],
  }),
  bindings: {
    submit: { 'application-decision': (store, form, event) => store.decideApplication(form.dataset.id, event.submitter?.value, form.elements.reason.value) },
  },
  tour: [
    'Open an application. Read the file, the rule trace and the suggested decision.',
    'Decide with a reason. Admit is refused when no seat is left; use the waitlist.',
    'The applicant is told through their account. Nothing sensitive goes to email or text.',
  ],
})

export const admissionsModule = createAdmissionsModule()
