import { defineModule, roleOf, routeAssistant } from '@highered/pilot-kernel'
import { decisionInboxRoute, decisionQueueIntent, renderDecisionInbox, requestsPart } from '@highered/pilot-requests'

/**
 * Advisor module: the decisions waiting on the advisor. Opening a request is
 * recorded and checked against the student's consent by the requests domain.
 */
export const advisorModule = defineModule({
  id: 'advisor',
  requires: [requestsPart],
  role: roleOf('advisor', 'inbox'),
  routes: [decisionInboxRoute],
  views: { inbox: renderDecisionInbox },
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
})
