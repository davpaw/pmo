import { apiRequests, requestResources } from '@highered/ui-requests'
import { defineModule, readGate, roleOf, routeAssistant, routeLabel } from '@highered/ui-kernel'
import { withCatalogBrowse } from '@highered/ui-catalog-browse'
import { decisionInboxRoute, decisionQueueIntent, requestsPart } from '@highered/ui-requests'
import { advisorQueuePart } from './advisor-queue-part.js'
import { renderAdvisorDecisions } from './advisor-decisions-view.js'

/** The advisor's one screen is the shared decision inbox, named by a translated route label (step 8.10.13). */
export const ADVISOR_ROUTES = Object.freeze([
  Object.freeze({ ...decisionInboxRoute, label: routeLabel('advisor.route.inbox', { 'en-US': 'Decisions', 'es-US': 'Decisiones' }) }),
])

/** The platform read the advisor's screen shows. */
export const ADVISOR_READS = Object.freeze({ queue: 'platform.proposals' })

/**
 * Advisor module: the decisions waiting on the advisor. Opening a request is
 * recorded and checked against the student's consent by the requests domain.
 */
export const advisorModule = defineModule(withCatalogBrowse({
  headerLayout: 'rail',
  platform: { roles: ['advisor'], domain: apiRequests, routes: { inbox: [requestResources.inbox] } },
  id: 'advisor',
  requires: [requestsPart, advisorQueuePart],
  role: roleOf('advisor', 'inbox'),
  routes: [...ADVISOR_ROUTES],
  views: { inbox: readGate(ADVISOR_READS.queue, renderAdvisorDecisions) },
  reads: {
    [ADVISOR_READS.queue]: {
      label: 'the decision inbox',
      notLoaded: 'The requests waiting on you have not been read, so an empty inbox here would mean nothing. It does not mean no student is waiting on a decision.',
      noResult: 'Nothing is waiting on you. Every request assigned to you has been decided.',
      partial: 'Some requests assigned to you could not be read. Check again before you treat the inbox as complete.',
    },
  },
  grants: [],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?”',
    hint: 'For example: what needs my decision.',
    intents: [decisionQueueIntent],
  }),
  tour: [
    'Open a request from a student. If the student has turned off staff record access, you are blocked and the attempt is logged.',
    'Add a reason and approve or decline. The student sees your reason.',
    'Reasons are required, and every decision is written to the audit ledger.',
  ],
}, { role: 'advisor' }))
