export { REVIEW_MESSAGES, messagesFor, plainOf } from './copy.js'
export { artifactModel, caseModel, docketListModel, errorKey, scoresFromForm } from './model.js'
export { renderCaseView, renderDocketCases, renderDocketList, renderReviewError } from './views.js'
export { renderReviewSection } from './section.js'
export { REVIEW_FOCUS, reviewActions, reviewPart, reviewBindings, runReviewAction, valuesOfForm } from './actions.js'
export { renderRollup, rollupModel } from './rollup.js'
export { ASSISTANT_ACTION, CLAIM_LIMIT, DISAGREEMENT_SPREAD, SUMMARY_INSTRUCTIONS, assistCase, assistantInput } from './assistant.js'
export { REVIEW_PATHS, REVIEW_UNITS, platformAssistantAnswer, platformCaseModel, platformDocketRows, platformReviewAct, platformReviewBindings, platformReviewActions, platformRollup, readStateOf, renderPlatformReviewSection, reviewAllows, reviewPlatform, reviewReadPath, reviewResources } from './platform.js'
export { renderAssistant } from './assistant-view.js'

export const uiReviewPackage = {
  name: '@highered/ui-review',
  scope: 'ui-domain',
  title: 'Review workspace UI',
  summary: 'Shared screens for committee review: dockets, cases, audited artifacts, score sheets, discussion, votes and the decision form.',
  policies: [
    'Reads and acts only through the review workspace domain; visibility, eligibility and quorum are the domain\'s, never decided in a view.',
    'English and Spanish catalogs carry the same keys; dates and numbers use the shared formatters (G-036).',
  ],
}

export default uiReviewPackage
