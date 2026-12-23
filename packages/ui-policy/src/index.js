import { reviewPart, reviewPlatform } from '@highered/ui-review'
import { defineModule, definePart, roleOf, routeAssistant, routeLabel } from '@highered/ui-kernel'
import { createPolicyWorkspace, policyWorkspaceRoutes, policyWorkspaceResource, governancePart, renderStudio, renderStudioBanner, renderStudioDrafts, renderStudioFindings, renderStudioHistory, renderStudioLab, renderStudioLibrary, renderStudioReview, studioIntent } from '@highered/ui-governance'
import { html } from '@highered/shared-ui'
import { detailsOpen, summaryView, transferAsk } from './summary.js'
import { renderCommitteeReview } from './committee-review.js'
import { policyHomeRoute, renderPolicyHome } from './policy-home.js'
import { policyMobile, policyMobileIntents } from './policy-mobile.js'
export { renderCommitteeReview } from './committee-review.js'
export { POLICY_OUTCOMES, openPolicyCycle, policyDecisionHandoff, policyReviewPath, policyRubric, reviewerPanel } from './review-workspace.js'
const policyDomain = createPolicyWorkspace()
// The shared workspace routes carry English labels owned by ui-governance; this module names them as translated messages.
export const POLICY_ROUTE_MESSAGES = Object.freeze({
  studio: { 'en-US': 'Overview', 'es-US': 'Resumen' },
  'policy-library': { 'en-US': 'Policy library', 'es-US': 'Biblioteca de políticas' },
  'policy-drafts': { 'en-US': 'My drafts', 'es-US': 'Mis borradores' },
  'policy-simulation': { 'en-US': 'Simulation lab', 'es-US': 'Laboratorio de simulación' },
  'policy-findings': { 'en-US': 'Findings', 'es-US': 'Hallazgos' },
  'policy-review': { 'en-US': 'Review queue', 'es-US': 'Cola de revisión' },
  'policy-history': { 'en-US': 'History', 'es-US': 'Historial' },
})
const policyRoutes = Object.freeze(policyWorkspaceRoutes.map(route => Object.freeze({ ...route, label: routeLabel(`policy.route.${route.id}`, POLICY_ROUTE_MESSAGES[route.id]) })))
const policyDisclosure = definePart({
  id: 'policy-disclosure',
  actions: ctx => ({
    togglePolicyDetails(route) {
      if (!policyWorkspaceRoutes.some(item => item.id === route)) return { ok: false, code: 'UNKNOWN_ROUTE' }
      const open = ctx.get().openPolicyViews ?? {}
      ctx.set({ openPolicyViews: { ...open, [route]: !detailsOpen(ctx.get(), route) } })
      return { ok: true }
    },
  }),
  bindings: { click: { 'policy-details': (store, el) => store.togglePolicyDetails(el.dataset.id) } },
})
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
    routes: { 'policy-home': [{ ...policyWorkspaceResource, id: 'policy-home-inventory', quiet: true }, { ...policyWorkspaceResource, id: 'policy-home-findings', path: '/v1/platform/policy-findings', quiet: true }, { ...policyWorkspaceResource, id: 'policy-home-drafts', path: '/v1/platform/policies/drafts', quiet: true }], ...Object.fromEntries(policyWorkspaceRoutes.map(route => [route.id, [policyWorkspaceResource]])) },
    domain: policyDomain,
  }, 'policy-review'),
  requires: [governancePart, reviewPart, policyDisclosure],
  role: roleOf('policy', 'policy-home'),
  routes: [policyHomeRoute, ...policyRoutes],
  views: {
    'policy-home': renderPolicyHome,
    ...Object.fromEntries(Object.entries({
      studio: renderStudio, 'policy-drafts': renderStudioDrafts, 'policy-findings': renderStudioFindings,
      'policy-history': renderStudioHistory, 'policy-library': renderStudioLibrary, 'policy-simulation': renderStudioLab,
      'policy-review': (state, meta) => html`${renderCommitteeReview(state)}${renderStudioReview(state, meta)}`,
    }).map(([route, render]) => [route, summaryView(route, (state, meta) => html`${renderStudioBanner(state)}${render(state, meta)}`)])),
  },
  asks: [transferAsk],
  grants: ['policy.author'],
  // The mobile home (8.20.15): four cards over existing screens, after the AI section. Each card only opens a screen.
  mobile: policyMobile,
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Show policy drafts”',
    hint: 'For example: show policy drafts.',
    intents: [...policyMobileIntents, { id: 'transfer-policy', match: /transfer|transferencia/, route: 'policy-home' }, studioIntent],
  }),
  tour: [
    'Start a draft that raises the transfer limit, then run the simulation.',
    'Read the safeguard checks. A value that breaks a hard limit cannot be submitted.',
    'Submit it for review. Two reviewers are needed when the change loosens the rule.',
    'After approval, publish. The change is written to the audit ledger.',
  ],
})
