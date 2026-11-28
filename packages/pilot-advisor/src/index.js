import { apiRequests, requestResources } from '@highered/pilot-requests'
import { defineModule, readGate, roleOf, routeAssistant } from '@highered/pilot-kernel'
import { decisionInboxRoute, decisionQueueIntent, renderDecisionInbox, requestsPart } from '@highered/pilot-requests'

/** The platform read the advisor's screen shows. */
export const ADVISOR_READS = Object.freeze({ queue: 'platform.proposals' })

/**
 * Advisor module: the decisions waiting on the advisor. Opening a request is
 * recorded and checked against the student's consent by the requests domain.
 */
export const advisorModule = defineModule({
  platform: { roles: ['advisor'], domain: apiRequests, routes: { inbox: [requestResources.inbox] } },
  id: 'advisor',
  requires: [requestsPart],
  role: roleOf('advisor', 'inbox'),
  routes: [decisionInboxRoute],
  views: { inbox: readGate(ADVISOR_READS.queue, renderDecisionInbox) },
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
})
