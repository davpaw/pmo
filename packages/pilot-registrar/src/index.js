import { defineModule, roleOf, routeAssistant } from '@highered/pilot-kernel'
import { decisionInboxRoute, decisionQueueIntent, renderDecisionInbox, requestsPart } from '@highered/pilot-requests'
import { governancePart, renderStudio, studioIntent, studioRoute } from '@highered/pilot-governance'
import { lifecyclePart } from '@highered/pilot-lifecycle'
import { renderEnrollment } from './views-enrollment.js'

export const ENROLLMENT_ROUTE = Object.freeze({ id: 'enrollment', label: 'Enrollment', icon: '☷' })

/**
 * Registrar module: decisions that change capacity or records, review of
 * policy changes, and the enrollment pipeline with its holds. The registrar
 * clears a hold only with a reason, and only the holds this office owns.
 */
export const registrarModule = defineModule({
  id: 'registrar',
  requires: [requestsPart, governancePart, lifecyclePart],
  role: roleOf('registrar', 'inbox'),
  routes: [decisionInboxRoute, studioRoute, ENROLLMENT_ROUTE],
  views: { inbox: renderDecisionInbox, studio: renderStudio, enrollment: renderEnrollment },
  grants: ['policy.review', 'enrollment.clear-hold'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?” or “Show policy drafts”',
    hint: 'For example: what needs my decision, show policy drafts, or show enrollment.',
    intents: [
      { id: 'enrollment', match: /enroll|hold|registration|matricul|pipeline/, route: 'enrollment' },
      studioIntent,
      decisionQueueIntent,
    ],
  }),
  bindings: {
    submit: { 'clear-hold': (store, form) => store.clearHold(form.dataset.id, form.dataset.hold, form.elements.reason.value) },
  },
  tour: [
    'Open the request the executive sent and approve it with a reason.',
    'Review a policy draft from the studio. You cannot review a draft you wrote.',
    'In Enrollment, clear a registration hold with a reason. The student can then register.',
  ],
})
