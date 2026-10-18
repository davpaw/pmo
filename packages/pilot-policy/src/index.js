import { defineModule, roleOf, routeAssistant } from '@highered/pilot-kernel'
import { governancePart, renderStudio, studioIntent, studioRoute } from '@highered/pilot-governance'

/**
 * Policy author module: draft a policy change, replay it on past cases, and
 * send it for review. The author can never review their own change.
 */
export const policyModule = defineModule({
  id: 'policy',
  requires: [governancePart],
  role: roleOf('policy', 'studio'),
  routes: [studioRoute],
  views: { studio: renderStudio },
  grants: ['policy.author'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Show policy drafts”',
    hint: 'For example: show policy drafts.',
    intents: [studioIntent],
  }),
  tour: [
    'Start a draft that raises the transfer limit, then run the simulation.',
    'Read the safeguard checks. A value that breaks a hard limit cannot be submitted.',
    'Submit it for review. Two reviewers are needed when the change loosens the rule.',
    'After approval, publish. The change is written to the audit ledger.',
  ],
})
