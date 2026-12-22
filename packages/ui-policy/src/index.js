import { reviewPart, reviewPlatform } from '@highered/ui-review'
import { defineModule, roleOf, routeAssistant } from '@highered/ui-kernel'
import { createPolicyWorkspace, policyWorkspaceRoutes, policyWorkspaceResource, renderPolicyWorkspaceUnavailable, governancePart, renderStudio, renderStudioBanner, renderStudioDrafts, renderStudioFindings, renderStudioHistory, renderStudioLab, renderStudioLibrary, renderStudioReview, studioIntent } from '@highered/ui-governance'
import { html } from '@highered/shared-ui'
import { renderCommitteeReview } from './committee-review.js'
import { policyHomeRoute, renderPolicyHome } from './policy-home.js'
export { renderCommitteeReview } from './committee-review.js'
export { POLICY_OUTCOMES, openPolicyCycle, policyDecisionHandoff, policyReviewPath, policyRubric, reviewerPanel } from './review-workspace.js'
const policyDomain = createPolicyWorkspace()
/**
 * Policy author module: draft a policy change, replay it on past cases, and
 * send it for review. The author can never review their own change.
 */
export const policyModule = defineModule({
  headerLayout: 'rail',
  id: 'policy',
  // The connected shell draws committee review on the policy review route from the platform reads (4.8.19).
  platform: reviewPlatform({
    roles: ['policy-author', 'policy-reviewer'],
    // Home reads the same inventory quietly, as housing Home does (8.14.40), so the connected landing declares a real read.
    routes: { 'policy-home': [{ ...policyWorkspaceResource, id: 'policy-home-inventory', quiet: true }], ...Object.fromEntries(policyWorkspaceRoutes.map(route => [route.id, [policyWorkspaceResource]])) },
    domain: policyDomain,
  }, 'policy-review'),
  requires: [governancePart, reviewPart],
  role: roleOf('policy', 'policy-home'),
  routes: [policyHomeRoute, ...policyWorkspaceRoutes],
  views: { 'policy-home': renderPolicyHome, ...Object.fromEntries(policyWorkspaceRoutes.map(route => [route.id, route.id === 'studio' ? (state,meta) => html`${renderStudioBanner(state)}${renderStudio(state,meta)}` : route.id === 'policy-drafts' ? (state,meta) => html`${renderStudioBanner(state)}${renderStudioDrafts(state,meta)}` : route.id === 'policy-findings' ? (state,meta) => html`${renderStudioBanner(state)}${renderStudioFindings(state,meta)}` : route.id === 'policy-history' ? (state,meta) => html`${renderStudioBanner(state)}${renderStudioHistory(state,meta)}` : route.id === 'policy-library' ? (state,meta) => html`${renderStudioBanner(state)}${renderStudioLibrary(state,meta)}` : route.id === 'policy-simulation' ? (state,meta) => html`${renderStudioBanner(state)}${renderStudioLab(state,meta)}` : route.id === 'policy-review' ? (state,meta) => html`${renderStudioBanner(state)}${renderCommitteeReview(state)}${renderStudioReview(state,meta)}` : renderPolicyWorkspaceUnavailable])) },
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
