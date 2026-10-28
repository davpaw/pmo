export { DEFAULT_PROGRAMS, STAFF_ROLES, interpretUtterance, parseDeadline } from './interpret.js'
export { STEP_UP_CHANNELS, createStepUp } from './step-up.js'
export { COMPLETION_ROUTES, SCREEN_BASELINES, createScreensMetric } from './metrics.js'
export { ADJUSTABLE_FIELDS, buildInbox, buildProposalCard, controlsFor, describeImpact, refOf, urgencyOf } from './inbox.js'
export { actorFromSubject, createIntentDesk } from './desk.js'
export { createApproverInbox } from './approver-inbox.js'
export { createChannelGateway } from './channels.js'
export { APPROVER_ACTORS, PERSONA_TASKS, defaultApproverFor, landingViewFor } from './personas.js'
export {
  bindInbox, bindIntentBar, escapeHtml, renderInbox, renderIntentBar, renderMetricsStrip, renderProposalCard,
} from './render.js'
export {
  DEMO_DIRECTORY, DEMO_NOW, DEMO_SEEDS, PROPOSALS_KEY, createDemoClock, createDemoExperience,
} from './demo.js'

export const intentExperiencePackage = {
  name: '@highered/intent-experience',
  scope: 'shared',
  title: 'Intent-first experience',
  summary: 'Intent-first experience: one Intent and Proposal shape across every channel, with the inbox as the staff front door.',
  policies: [
    'Staff start in the inbox and everyone can start from the intent bar; module screens are drill-down, not the front door.',
    'Every channel produces the same Intent and Proposal objects; the desk adds no rules of its own.',
    'An approver sees the plan, the reasons, the policy trace and the simulated impact before deciding, and must give a reason.',
    'Approving over SMS or voice needs a verified, single-use, proposal-bound step-up code.',
    'Against the platform server, every session reads the same approver queue, and a decision made on a proposal that changed since it was opened is refused with the current state.',
    'Modify revises the proposal in place: the id stays, the version advances, approvals reset, and the new version goes back through policy and simulation.',
  ],
}

export default intentExperiencePackage
