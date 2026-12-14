export { POST_LIMIT, SMALL_COUNT, createReviewWorkspace } from './workspace.js'
export { REVIEW_UNIT_IDS, createReviewHandlers } from './handlers.js'

export const reviewWorkspacePackage = {
  name: '@highered/review-workspace',
  scope: 'institution',
  title: 'Review workspace',
  summary: 'Dockets and review cases for committee work: panels and rubrics, blind scoring, recusal, quorum, discussion and decisions, every step in a ledger.',
  approach: {
    rules: 'the shared contract in src/contracts/review-workspace.js; the service checks every change against it before keeping it',
    audit: 'every change and every artifact open or refusal is written to the ledger',
    privacy: 'counts under five are shown as a floor; a score sheet is hidden from everyone but its author until the reveal',
  },
}

export default reviewWorkspacePackage

export { ROLLUP_LIMIT, buildRollup, maskCells, rollupFrom } from './rollup.js'
export { CLAIM_LIMIT, SUMMARY_ACTION, SUMMARY_INSTRUCTIONS, createCaseSummary } from './summary.js'
