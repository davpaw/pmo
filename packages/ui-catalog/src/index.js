import { wizardActionType } from '@highered/shared-ui'
import { definePart, defineModule, personOf, roleOf, routeAssistant, routeLabel } from '@highered/ui-kernel'
import { decisionInboxRoute, requestsPart } from '@highered/ui-requests'
import { DEFAULT_PUBLICATION_RULES, applyPublicationRulesChange } from '@highered/catalog'
import { CATALOG_ERRORS, catalogData, conflictDecision, gateExceptionProposal, gateOf, openConflicts, publicationProposal, rangeProblems, releaseStatus } from './data.js'
import { renderPublicationRules, renderReleases } from './views.js'
import { renderSourceReview, wizardInfoFor } from './source-review-view.js'
import { SOURCE_NAMESPACE, SOURCE_WIZARD_ACTIONS, SOURCE_WIZARD_ID, nextSourceWizard, sourceStart, submitSourceWizard } from './source-wizard.js'
import { sourceLocaleOf } from './source-review-copy.js'
import { MANAGER_ASKS, MANAGER_INTENTS, REGISTRAR_ASKS, REGISTRAR_INTENTS } from './asks.js'
import { renderInbox } from './inbox-view.js'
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

  state: () => ({ publicationRules: DEFAULT_PUBLICATION_RULES, requests: [], publicationRuleErrors: [], gateExceptions: [], reviewConflictId: null, sourceDecisions: [], sourceWizards: {}, gateCheck: null, publicationGateHistory: [] }),
  onRoleChange: () => ({ publicationRuleErrors: [], gateCheck: null, sourceWizards: {} }),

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
      const gate = gateOf(state, releaseId)
      if (!gate.allowed) return ctx.refuse('PUBLICATION_BLOCKED')
      const proposal = publicationProposal({ id: ctx.newId('prop'), release, gate, conflicts: openConflicts(state), now: ctx.nowIso() })
      ctx.set({
        requests: [{ releaseId, proposalId: proposal.id }, ...state.requests.filter((item) => item.releaseId !== releaseId)],
        ...ctx.services.requests.propose(proposal),
        ...ctx.flash('Sent to the registrar'),
      })
      return { ok: true, proposalId: proposal.id, gate }
    },

    /** The manager asks the registrar for an exception to a failing gate. It needs a failing draft, a request text and a confirmation; the manager still cannot change the gate. */
    requestGateException(releaseId, note, confirmed) {
      if (!ctx.can('release.request')) return ctx.denied()
      const state = ctx.get()
      const release = catalogData().release(releaseId)
      if (!release || releaseStatus(state, release) !== 'draft') return { ok: false, code: 'NOT_FOUND' }
      const gate = gateOf(state, releaseId)
      if (gate.allowed) return { ok: false, code: 'NOT_NEEDED' }
      if (state.gateExceptions.some((item) => item.releaseId === releaseId)) return ctx.refuse('RELEASE_REQUESTED')
      if (confirmed !== true) return { ok: false, code: 'CONFIRMATION_REQUIRED' }
      if (ctx.degraded()) return ctx.paused()
      const text = ctx.reasonOf(note)
      if (text.length < 3) return ctx.fail('ACCESS_REASON_REQUIRED', { flash: ctx.flash('A request text is required.', 'warn').flash })
      const proposal = gateExceptionProposal({ id: ctx.newId('prop'), release, gate, note: text, now: ctx.nowIso() })
      ctx.set({
        gateExceptions: [{ releaseId, proposalId: proposal.id }, ...state.gateExceptions],
        ...ctx.services.requests.propose(proposal),
        ...ctx.flash('Exception request sent to the registrar'),
      })
      return { ok: true, proposalId: proposal.id }
    },

    /** Remembers which conflict the manager chose on Releases, so Source review opens on its comparison. It changes no record. */
    reviewConflict(conflictId) {
      if (!catalogData().conflicts().some((item) => item.id === conflictId)) return { ok: false, code: 'NOT_FOUND' }
      ctx.set({ reviewConflictId: conflictId })
      return { ok: true }
    },

    /**
     * A person's decision on source conflicts: approve one source's value for the draft, or send the conflict back to the department.
     * It needs a confirmation and a reason, is recorded once per conflict with the person's name, and never comes from the assistant.
     * One call may carry several conflicts (the bulk case); each is recorded on its own.
     */
    decideConflicts(conflictIds, choice, note, confirmed) {
      if (!ctx.can('release.request')) return ctx.denied()
      const state = ctx.get()
      const ids = [...new Set(conflictIds ?? [])]
      const conflicts = ids.map((id) => catalogData().conflicts({ status: 'review-required' }).find((item) => item.id === id))
      if (ids.length === 0 || conflicts.some((item) => !item)) return { ok: false, code: 'NOT_FOUND' }
      if (ids.some((id) => conflictDecision(state, id))) return { ok: false, code: 'ALREADY_DECIDED' }
      const source = choice === 'send-back' ? null : String(choice ?? '').replace(/^approve:/, '')
      if (source !== null && (!String(choice).startsWith('approve:') || conflicts.some((item) => !item.values.some((value) => value.source === source)))) return { ok: false, code: 'UNKNOWN_CHOICE' }
      if (confirmed !== true) return { ok: false, code: 'CONFIRMATION_REQUIRED' }
      if (ctx.degraded()) return ctx.paused()
      const text = ctx.reasonOf(note)
      if (text.length < 3) return ctx.fail('ACCESS_REASON_REQUIRED', { flash: ctx.flash('A reason is required to decide.', 'warn').flash })
      const at = ctx.nowIso(), by = personOf(state.role)
      const made = conflicts.map((item) => ({
        conflictId: item.id, courseId: item.courseId, field: item.field, decision: source === null ? 'send-back' : 'approve',
        source, value: source === null ? null : item.values.find((value) => value.source === source).value, reason: text, by, at,
      }))
      for (const item of made) ctx.set(ctx.record(item.decision === 'approve' ? 'catalog.source_value_approved' : 'catalog.source_sent_back', item.conflictId, `${item.courseId} ${item.field}: ${item.decision === 'approve' ? `${item.source} value ${item.value} approved` : 'sent back'}. ${text}`))
      ctx.set({ sourceDecisions: [...made, ...state.sourceDecisions], ...ctx.flash(source === null ? 'Sent back to the department' : 'Value approved for the draft') })
      return { ok: true, decided: made.length }
    },

    /**
     * A wizard button on a source-review decision (step 8.2.33): it changes only that wizard's own state in memory; nothing is decided
     * until Submit on Review, which calls decideConflicts below. `event.key` names the conflict or group being decided.
     */
    sourceWizard(event = {}) {
      if (!ctx.can('release.request')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get(), locale = sourceLocaleOf(state), wizards = state.sourceWizards ?? {}
      const set = (value) => { const next = { ...wizards }; if (value) next[event.key] = value; else delete next[event.key]; ctx.set({ sourceWizards: next }); return { ok: true } }
      if (event.type === 'clear') return set(null)
      const info = wizardInfoFor(state, event.key)
      if (!info) return { ok: false, code: 'NOT_FOUND' }
      const stored = wizards[event.key]
      if (event.type === 'start') {
        const kept = stored?.answers ? stored : { step: 'choice', answers: sourceStart(info) }
        return set({ ...kept, open: true, error: null, help: false })
      }
      if (event.type === 'invalid') { const done = submitSourceWizard(locale, info, stored); return set(done.ok ? stored : done.wizard) && { ok: false } }
      return set(nextSourceWizard(locale, info, stored, event))
    },

    /** The registrar tries values before saving: which are out of range, and what they would do. It changes no rule and writes no record. */
    checkPublicationRules(raw, flags = {}) {
      if (!ctx.can('rules.catalog')) return ctx.denied()
      const values = valuesOf(ctx.get().publicationRules, raw)
      const errors = rangeProblems(values)
      ctx.set({ gateCheck: { values, errors, confirmMissing: Boolean(flags.confirmMissing) } })
      return { ok: Object.keys(errors).length === 0 && !flags.confirmMissing, errors }
    },

    /** Only the registrar moves the gate. It applies to new requests; one already sent keeps what it was checked against. */
    setPublicationRules(patch) {
      if (!ctx.can('rules.catalog')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const result = applyPublicationRulesChange(state.publicationRules, patch)
      if (!result.ok) {
        const values = valuesOf(state.publicationRules, patch)
        return ctx.fail('CATALOG_RULE_REJECTED', { publicationRuleErrors: result.errors, gateCheck: { values, errors: rangeProblems(values), confirmMissing: false }, ...ctx.flash(result.errors[0], 'warn') })
      }
      if (JSON.stringify(result.rules) === JSON.stringify(state.publicationRules)) {
        ctx.set({ publicationRuleErrors: [], gateCheck: null, ...ctx.flash('Nothing changed') })
        return { ok: true, changed: false }
      }
      ctx.set({
        publicationRules: result.rules, publicationRuleErrors: [], gateCheck: null,
        publicationGateHistory: [{ at: ctx.nowIso(), by: ctx.actor(), maxOpenConflicts: result.rules.maxOpenConflicts, maxCourseDropPct: result.rules.maxCourseDropPct }, ...state.publicationGateHistory],
        ...ctx.record('policy.publication_gate_changed', 'publicationRules', `Publication gate changed to ${result.rules.maxOpenConflicts} open conflicts and ${result.rules.maxCourseDropPct}% course drop`),
        ...ctx.flash('Publication gate saved'),
      })
      return { ok: true, changed: true }
    },
  }),

  bindings: {
    click: { ...sourceWizardClicks(), 'review-conflict': (store, el) => { const result = store.reviewConflict(el.dataset.id); return result.ok ? store.navigate('source-review') : result } },
    submit: {
      'request-publication': (store, form) => new FormData(form).get('confirm') === 'yes' ? store.requestPublication(form.dataset.id) : { ok: false, code: 'CONFIRMATION_REQUIRED' },
      'gate-exception': (store, form) => { const data = new FormData(form); return store.requestGateException(form.dataset.id, String(data.get('note') ?? ''), data.get('confirm') === 'yes') },
      'publication-rules': (store, form, event) => {
        const data = new FormData(form)
        const raw = { maxOpenConflicts: String(data.get('maxOpenConflicts') ?? ''), maxCourseDropPct: String(data.get('maxCourseDropPct') ?? '') }
        if (event?.submitter?.value !== 'save') return store.checkPublicationRules(raw)
        if (data.get('confirm') !== 'yes') return store.checkPublicationRules(raw, { confirmMissing: true })
        const read = (name) => { const text = raw[name].trim(); return text === '' ? Number.NaN : Number(text) }
        return store.setPublicationRules({ maxOpenConflicts: read('maxOpenConflicts'), maxCourseDropPct: read('maxCourseDropPct') })
      },
      'gate-use-proposal': (store, form) => { const data = new FormData(form); return store.checkPublicationRules({ maxOpenConflicts: String(data.get('maxOpenConflicts') ?? ''), maxCourseDropPct: String(data.get('maxCourseDropPct') ?? '') }) },
    },
  },
})

const FOCUS_AFTER = ['next', 'back', 'edit']
/** The wizard's buttons, namespaced source-wz-* (the Housing, profile and metric wizards use their own), plus the start button. */
function sourceWizardClicks() {
  const handle = (store, el, ui) => {
    const root = el.closest?.('[data-source-wizard]'), key = root?.dataset?.sourceWizard ?? el.dataset.key
    const type = wizardActionType(el.dataset.action, SOURCE_NAMESPACE)
    const input = root?.querySelector?.('[data-wizard-input]')
    const text = input ? { id: input.dataset.wizardInput, value: input.value } : undefined
    const id = `#${SOURCE_WIZARD_ID}-${String(key).replace(/[^A-Za-z0-9_-]+/g, '-')}-title`
    if (type === 'submit') {
      const state = store.getState(), info = wizardInfoFor(state, key)
      if (!info) return { ok: false, code: 'NOT_FOUND' }
      const submitted = submitSourceWizard(sourceLocaleOf(state), info, state.sourceWizards?.[key])
      if (!submitted.ok) return store.sourceWizard({ key, type: 'invalid' })
      ui?.focusMain?.()
      const sent = store.decideConflicts(...submitted.args)
      if (sent.ok) store.sourceWizard({ key, type: 'clear' })
      return sent
    }
    if (FOCUS_AFTER.includes(type)) ui?.focusAfter?.(id)
    return store.sourceWizard({ key, type, value: el.dataset.value, id: el.dataset.id, text })
  }
  return { ...Object.fromEntries(SOURCE_WIZARD_ACTIONS.map((action) => [action, handle])), 'source-wizard-start': (store, el, ui) => { const key = el.dataset.key; ui?.focusAfter?.(`#${SOURCE_WIZARD_ID}-${String(key).replace(/[^A-Za-z0-9_-]+/g, '-')}-title`); return store.sourceWizard({ key, type: 'start' }) } }
}

/** The two values as text, from what was typed (or the patch), falling back to the rules in force. Not-a-number is the empty text. */
const valuesOf = (rules, raw) => Object.fromEntries(['maxOpenConflicts', 'maxCourseDropPct'].map((key) => {
  const value = raw?.[key] ?? rules[key]
  return [key, typeof value === 'number' ? (Number.isNaN(value) ? '' : String(value)) : String(value ?? '')]
}))

export const CATALOG_ROUTES = Object.freeze({
  releases: Object.freeze({ id: 'releases', label: routeLabel('catalog.route.releases', { 'en-US': 'Releases', 'es-US': 'Publicaciones' }), icon: '▤' }),
  rules: Object.freeze({ id: 'publication-gate', label: routeLabel('catalog.route.publication-gate', { 'en-US': 'Publication gate', 'es-US': 'Puerta de publicación' }), icon: '⚙' }),
  sourceReview: Object.freeze({ id: 'source-review', label: routeLabel('catalog.route.source-review', { 'en-US': 'Source review', 'es-US': 'Revisión de fuentes' }), icon: '≠' }),
})

const INBOX_ROUTE = Object.freeze({ ...decisionInboxRoute, label: routeLabel('catalog.route.inbox', { 'en-US': 'Decisions', 'es-US': 'Decisiones' }) })

/** Catalog manager module: see the releases and their conflicts, and ask the registrar to publish a draft. */
export const catalogManagerModule = defineModule({
  headerLayout: 'rail',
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
    intents: [...MANAGER_INTENTS],
  }),
  asks: MANAGER_ASKS,
  tour: [
    'See which release is published, and which source conflicts are still open in the draft.',
    'Ask the registrar to publish the draft. It goes only when the gate the registrar sets is met.',
    'You cannot approve your own request, and you cannot change the gate.',
  ],
})

/** Registrar module when the catalog runs alone: signs a release and sets the gate. The suite adds the same screens to the registrar's own module. */
export const registrarCatalogModule = defineModule({
  headerLayout: 'rail',
  id: 'registrar',
  platform: registrarCatalogPlatform,
  requires: [catalogPart],
  role: roleOf('registrar', 'inbox'),
  routes: [INBOX_ROUTE, CATALOG_ROUTES.rules],
  views: { inbox: renderInbox, 'publication-gate': renderPublicationRules },
  grants: ['rules.catalog'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?”',
    hint: 'For example: what needs my decision, or set the publication gate.',
    intents: [...REGISTRAR_INTENTS],
  }),
  asks: REGISTRAR_ASKS,
  tour: [
    'Decide a release with a reason. Nothing is published before you decide.',
    'Set how many open conflicts a draft may carry when it comes to you. The catalog manager cannot change this.',
  ],
})
