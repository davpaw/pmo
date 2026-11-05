export { ProposalError, createProposalService } from './proposal-service.js'
export { ADJUSTABLE_FIELDS, MAX_STEP_CHANGES, adjustSteps } from '../../../src/contracts/proposal.js'
export { FREE_TEXT_KINDS, FREE_TEXT_LIMIT, REDACTED, REDACTION_REASONS, createFreeTextStore } from './free-text.js'

export const proposalsPackage = {
  name: '@highered/proposals',
  scope: 'shared',
  title: 'Proposals and approvals',
  summary: 'Proposal lifecycle from draft to observed, with a single execution gate that requires an approved proposal and gateway authorization.',
  approach: {
    lifecycle: 'drafted-policy-checked-simulated-awaiting-approval-approved-executed-observed',
    execution: 'single-gate-requires-approved-proposal-and-gateway-authorization',
    audit: 'hash-chained-append-only',
  },
}

export default proposalsPackage
