export { ProposalError, createProposalService } from './proposal-service.js'

export const proposalsPackage = {
  name: '@highered/proposals',
  scope: 'shared',
  title: 'Proposals and approvals',
  approach: {
    lifecycle: 'drafted-policy-checked-simulated-awaiting-approval-approved-executed-observed',
    execution: 'single-gate-requires-approved-proposal-and-gateway-authorization',
    audit: 'hash-chained-append-only',
  },
}
