import { defineModule, roleOf, routeAssistant } from '@highered/pilot-kernel'
import { decisionInboxRoute, decisionQueueIntent, renderDecisionInbox, requestsPart } from '@highered/pilot-requests'
import { governancePart, renderStudio, studioIntent, studioRoute } from '@highered/pilot-governance'
import { lifecyclePart } from '@highered/pilot-lifecycle'
import { CATALOG_ROUTES, catalogPart, renderPublicationRules } from '@highered/pilot-catalog'
import { SCHEDULER_ROUTES, renderScheduleGate, schedulerPart } from '@highered/pilot-scheduler'
import { renderEnrollment } from './views-enrollment.js'

export const ENROLLMENT_ROUTE = Object.freeze({ id: 'enrollment', label: 'Enrollment', icon: '☷' })

/**
 * Registrar module: decisions that change capacity or records, review of
 * policy changes, and the enrollment pipeline with its holds. The registrar
 * clears a hold only with a reason, and only the holds this office owns.
 */
export const registrarModule = defineModule({
  id: 'registrar',
  requires: [requestsPart, governancePart, lifecyclePart, catalogPart, schedulerPart],
  role: roleOf('registrar', 'inbox'),
  routes: [decisionInboxRoute, studioRoute, ENROLLMENT_ROUTE, CATALOG_ROUTES.rules, SCHEDULER_ROUTES.gate],
  views: { inbox: renderDecisionInbox, studio: renderStudio, enrollment: renderEnrollment, 'publication-gate': renderPublicationRules, 'scenario-gate': renderScheduleGate },
  grants: ['policy.review', 'enrollment.clear-hold', 'rules.catalog', 'rules.schedule', 'handoff.prepare'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?” or “Show policy drafts”',
    hint: 'For example: what needs my decision, show policy drafts, or show enrollment.',
    intents: [
      { id: 'enrollment', match: /enroll|hold|registration|matricul|pipeline/, route: 'enrollment' },
      { id: 'publication-gate', match: /catalog release|publication|conflict allowed/, route: 'publication-gate' },
      { id: 'scenario-gate', match: /scenario|unassigned|schedule gate|handoff/, route: 'scenario-gate' },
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
    'Set how many open source conflicts a catalog release may carry and how many sections a schedule scenario may leave unassigned, then prepare the review-only handoff. Neither the catalog manager nor the scheduler can change these.',
  ],
})
