import { definePart, defineModule, roleOf, routeAssistant } from '@highered/ui-kernel'
import { decisionInboxRoute, decisionQueueIntent, renderDecisionInbox, requestsPart } from '@highered/ui-requests'
import { DEFAULT_PUBLICATION_RULES, applyPublicationRulesChange } from '@highered/catalog'
import { CATALOG_ERRORS, catalogData, publicationProposal, releaseStatus } from './data.js'
import { renderPublicationRules, renderReleases } from './views.js'
import { renderSourceReview } from './source-review-view.js'
import { catalogManagerPlatform, registrarCatalogPlatform } from './api.js'

export * from './data.js'
export { renderPublicationRules, renderReleases } from './views.js'
export { CATALOG_API_PATHS, CATALOG_UNAVAILABLE, CATALOG_WORK_UNITS, LIFECYCLE_TEXT, catalogApi, catalogManagerPlatform, catalogResources, createCatalogApi, registrarCatalogPlatform } from './api.js'

/**
 * Catalog domain: releases, their open source conflicts, and the gate a draft
 * must pass before the registrar is asked to publish it. Only the registrar
 * moves the gate, so the catalog manager cannot loosen the check on their own work.
 */
export const catalogPart = definePart({
  id: 'catalog',
  requires: [requestsPart],
  errors: CATALOG_ERRORS,

  state: () => ({ publicationRules: DEFAULT_PUBLICATION_RULES, requests: [], publicationRuleErrors: [] }),
  onRoleChange: () => ({ publicationRuleErrors: [] }),

  actions: (ctx) => ({
    /** The catalog manager asks the registrar to publish a draft. The gate in force now must be met. */
    requestPublication(releaseId) {
      if (!ctx.can('release.request')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const release = catalogData().release(releaseId)
      if (!release) return { ok: false, code: 'NOT_FOUND' }
      if (releaseStatus(state, release) === 'published') return ctx.refuse('RELEASE_CLOSED')
      if (releaseStatus(state, release) === 'awaiting-registrar') return ctx.refuse('RELEASE_REQUESTED')
      const gate = catalogData().publicationGate(releaseId, state.publicationRules)
      if (!gate.allowed) return ctx.refuse('PUBLICATION_BLOCKED')
      const proposal = publicationProposal({ id: ctx.newId('prop'), release, gate, conflicts: catalogData().conflicts({ status: 'review-required' }), now: ctx.nowIso() })
      ctx.set({
        requests: [{ releaseId, proposalId: proposal.id }, ...state.requests.filter((item) => item.releaseId !== releaseId)],
        ...ctx.services.requests.propose(proposal),
        ...ctx.flash('Sent to the registrar'),
      })
      return { ok: true, proposalId: proposal.id, gate }
    },

    /** Only the registrar moves the gate. It applies to new requests; one already sent keeps what it was checked against. */
    setPublicationRules(patch) {
      if (!ctx.can('rules.catalog')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const result = applyPublicationRulesChange(state.publicationRules, patch)
      if (!result.ok) return ctx.fail('CATALOG_RULE_REJECTED', { publicationRuleErrors: result.errors, ...ctx.flash(result.errors[0], 'warn') })
      if (JSON.stringify(result.rules) === JSON.stringify(state.publicationRules)) {
        ctx.set({ publicationRuleErrors: [], ...ctx.flash('Nothing changed') })
        return { ok: true, changed: false }
      }
      ctx.set({
        publicationRules: result.rules, publicationRuleErrors: [],
        ...ctx.record('policy.publication_gate_changed', 'publicationRules', `Publication gate changed to ${result.rules.maxOpenConflicts} open conflicts and ${result.rules.maxCourseDropPct}% course drop`),
        ...ctx.flash('Publication gate saved'),
      })
      return { ok: true, changed: true }
    },
  }),

  bindings: {
    click: { 'request-publication': (store, el) => store.requestPublication(el.dataset.id) },
    submit: {
      'publication-rules': (store, form) => {
        const read = (name) => { const raw = String(new FormData(form).get(name) ?? '').trim(); return raw === '' ? Number.NaN : Number(raw) }
        return store.setPublicationRules({ maxOpenConflicts: read('maxOpenConflicts'), maxCourseDropPct: read('maxCourseDropPct') })
      },
    },
  },
})

export const CATALOG_ROUTES = Object.freeze({
  releases: Object.freeze({ id: 'releases', label: 'Releases', icon: '▤' }),
  rules: Object.freeze({ id: 'publication-gate', label: 'Publication gate', icon: '⚙' }),
  sourceReview: Object.freeze({ id: 'source-review', label: 'Source review', icon: '≠' }),
})

const gateIntent = { id: 'publication-gate', match: /gate|rule|limit|conflict allowed|setting|who decides/, route: 'publication-gate' }

/** Catalog manager module: see the releases and their conflicts, and ask the registrar to publish a draft. */
export const catalogManagerModule = defineModule({
  id: 'catalog-manager',
  platform: catalogManagerPlatform,
  requires: [catalogPart],
  role: roleOf('catalog-manager', 'releases'),
  routes: [CATALOG_ROUTES.releases, CATALOG_ROUTES.sourceReview, CATALOG_ROUTES.rules],
  views: { releases: renderReleases, 'source-review': renderSourceReview, 'publication-gate': renderPublicationRules },
  grants: ['release.request'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Can I publish the draft?”',
    hint: 'For example: show the releases, which conflicts are open, or what the gate allows.',
    intents: [
      { id: 'releases', match: /release|draft|publish|conflict|catalog|source/, route: 'releases' },
      { id: 'source-review', match: /source review|mapping|compare|conflict value/, route: 'source-review' },
      gateIntent,
    ],
  }),
  tour: [
    'See which release is published, and which source conflicts are still open in the draft.',
    'Ask the registrar to publish the draft. It goes only when the gate the registrar sets is met.',
    'You cannot approve your own request, and you cannot change the gate.',
  ],
})

/** Registrar module when the catalog runs alone: signs a release and sets the gate. The suite adds the same screens to the registrar's own module. */
export const registrarCatalogModule = defineModule({
  id: 'registrar',
  platform: registrarCatalogPlatform,
  requires: [catalogPart],
  role: roleOf('registrar', 'inbox'),
  routes: [decisionInboxRoute, CATALOG_ROUTES.rules],
  views: { inbox: renderDecisionInbox, 'publication-gate': renderPublicationRules },
  grants: ['rules.catalog'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?”',
    hint: 'For example: what needs my decision, or set the publication gate.',
    intents: [decisionQueueIntent, gateIntent],
  }),
  tour: [
    'Decide a release with a reason. Nothing is published before you decide.',
    'Set how many open conflicts a draft may carry when it comes to you. The catalog manager cannot change this.',
  ],
})
