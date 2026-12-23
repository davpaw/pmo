import { moneyPlatform } from './api.js'
export { moneyApi, moneyResources } from './api.js'
import { definePart, defineModule, roleOf, routeAssistant, routeLabel } from '@highered/ui-kernel'
import { decisionInboxRoute, decisionQueueIntent, requestsPart } from '@highered/ui-requests'
import { DEFAULT_IMPACT_GATE, IMPACT_GATE_CEILING, applyImpactGateChange, applyEligibilityRuleChange } from '@highered/aid-eligibility'
import { DEFAULT_PLAN_TERMS, PLAN_TERM_LIMITS, applyPlanTermsChange, evaluatePlanRequest } from '@highered/finance-operations'
import { createFormatters, createMessages, toHtml } from '@highered/shared-ui'
import { PLAN_TERMS_MESSAGES } from './plan-terms-copy.js'
import { fieldsFromTerms, fieldsFromTyped, planTermIssues, termsFromFields } from './plan-terms.js'
import { ACCOUNTS_ERRORS, AID_TERMS, ELIGIBILITY_ERRORS, latestGateResult, changeStatus, currentRule, eligibilityData, financeData, ruleProposal } from './data.js'
import { parsePlanSentence } from './plan-check-logic.js'
import { MISMATCH_KINDS, RECONCILIATION_MESSAGES, REVIEW_KINDS } from './reconciliation-copy.js'
import { plainOf } from './plain.js'
import { ACCOUNTS_ASKS, DIRECTOR_ASKS, REVIEWER_ASKS } from './page-asks.js'
import { reconciliationSnapshot } from './views.js'
import { renderAccounts, renderAidTerms, renderDisbursement, renderEligibility, renderImpactGate, renderMultiYear, renderPlanCheck, renderPlanTerms, renderReconciliation } from './views.js'
import { describeExceptions, renderAidExceptions } from './exception-view.js'
import { disbursementPart } from './disbursement-part.js'
import { describeDisbursement } from './disbursement-view.js'
import { describeQueue, renderMoneyDecisions } from './decisions-view.js'
import { DEFAULT_RENEWAL_RATE, aidYearsAnswer, isRenewalRate } from './aid-years.js'
import { cleanTermsRequest, termsAnswer } from './aid-terms-more.js'
import { ELIGIBILITY_REASON_MAX, ELIGIBILITY_SENTENCE_MAX, REVIEW_STATUSES, modelEligibility, parseEligibilitySentence } from './eligibility-more.js'

export * from './data.js'
export { renderAccounts, renderAccountsSummary, renderAidTerms, renderDisbursement, renderEligibility, renderImpactGate, renderMultiYear, renderPlanCheck, renderPlanTerms, renderReconciliation } from './views.js'

/** The reviewer asks the director to approve the thresholds. The gate in force now must be met; the reason is the reviewer's own text. */
const sendEligibility = (ctx, patch, reason = '') => {
  if (!ctx.can('eligibility.propose')) return ctx.denied()
  if (ctx.degraded()) return ctx.paused()
  const state = ctx.get()
  const current = currentRule(state)
  const result = applyEligibilityRuleChange(current, patch)
  if (!result.ok) return ctx.fail('ELIGIBILITY_RULE_REJECTED', { eligibilityRuleErrors: result.errors, ...ctx.flash(result.errors[0], 'warn') })
  if (result.rule.minGpa === current.minGpa && result.rule.minPace === current.minPace) return ctx.refuse('ELIGIBILITY_UNCHANGED')
  if (state.eligibilityChanges.some((item) => item.rule.minGpa === result.rule.minGpa && item.rule.minPace === result.rule.minPace && changeStatus(state, item) === 'awaiting-director')) return ctx.refuse('ELIGIBILITY_REQUESTED')
  const simulation = eligibilityData().simulate(current, result.rule)
  // Every proposal that reaches the check is listed, blocked or passed. The modeled count is already a floor when small.
  const check = (outcome) => ({ impactGateChecks: [{ id: ctx.newId('check'), rule: result.rule, outcome, newlyAtRisk: simulation.newlyAtRisk, limitPct: state.impactGate.maxNewlyAtRiskPct, at: ctx.nowIso() }, ...state.impactGateChecks] })
  if (!withinGate(simulation, state.impactGate)) { ctx.set(check('blocked')); return ctx.refuse('ELIGIBILITY_BLOCKED') }
  const note = String(reason ?? '').trim().slice(0, ELIGIBILITY_REASON_MAX)
  const change = { id: ctx.newId('elig'), rule: result.rule, proposalId: null, at: ctx.nowIso(), reason: note }
  const proposal = ruleProposal({ id: ctx.newId('prop'), change, current, simulation, gate: state.impactGate, now: ctx.nowIso(), reason: note })
  change.proposalId = proposal.id
  ctx.set({ ...check('passed'), eligibilityChanges: [change, ...state.eligibilityChanges], eligibilityPreview: null, eligibilityRuleErrors: [], eligibilityDraft: null, eligibilityStage: null, eligibilityNote: null, ...ctx.services.requests.propose(proposal), ...ctx.flash('Sent to the aid director') })
  return { ok: true, changeId: change.id, proposalId: proposal.id }
}

const withinGate = (simulation, gate) => simulation.newlyAtRiskShare * 100 <= gate.maxNewlyAtRiskPct

/**
 * Eligibility domain: an aid reviewer proposes new thresholds, the change is
 * checked against the impact gate the aid director sets, and only the director
 * decides it. The reviewer cannot loosen the gate that checks their own
 * proposal, and nothing here reopens an award that was already decided.
 */
export const eligibilityPart = definePart({
  id: 'money-eligibility',
  requires: [requestsPart],
  errors: ELIGIBILITY_ERRORS,

  state: () => ({ impactGate: DEFAULT_IMPACT_GATE, impactGateSet: null, impactGateDraft: null, impactGateError: null, impactGateChecks: [], impactGateNotes: [], impactGateNoteStage: null, eligibilityChanges: [], eligibilityPreview: null, eligibilityRuleErrors: [], eligibilityDraft: null, eligibilityNote: null, eligibilityStage: null, eligibilityRoster: null, aidRenewalRate: DEFAULT_RENEWAL_RATE, aidRenewalError: false, termsRequestDraft: null, termsRequestStage: null, termsRequestError: false, termsRequests: [] }),
  onRoleChange: () => ({ eligibilityRuleErrors: [], eligibilityPreview: null, eligibilityDraft: null, eligibilityNote: null, eligibilityStage: null, eligibilityRoster: null, impactGateDraft: null, impactGateError: null, impactGateNoteStage: null, aidRenewalRate: DEFAULT_RENEWAL_RATE, aidRenewalError: false, termsRequestDraft: null, termsRequestStage: null, termsRequestError: false }),

  actions: (ctx) => ({
    /** Check a proposed threshold against the ranges and the director's gate, and show the modeled effect. Nothing is sent. */
    previewEligibility(patch) {
      if (!ctx.can('eligibility.propose')) return ctx.denied()
      const state = ctx.get()
      const current = currentRule(state)
      const result = applyEligibilityRuleChange(current, patch)
      if (!result.ok) return ctx.fail('ELIGIBILITY_RULE_REJECTED', { eligibilityRuleErrors: result.errors, eligibilityPreview: null, ...ctx.flash(result.errors[0], 'warn') })
      const simulation = eligibilityData().simulate(current, result.rule)
      ctx.set({ eligibilityRuleErrors: [], eligibilityStage: null, eligibilityDraft: { reason: '', sentence: '', ...state.eligibilityDraft, minGpa: String(result.rule.minGpa), minPace: String(result.rule.minPace) }, eligibilityPreview: { rule: result.rule, simulation, allowed: withinGate(simulation, state.impactGate) } })
      return { ok: true }
    },

    /** What is typed in the fields. Changing a value clears the preview, so Send can only follow a preview of the values shown. It decides nothing. */
    draftEligibility(fields = {}) {
      if (!ctx.can('eligibility.propose')) return ctx.denied()
      const draft = { minGpa: '', minPace: '', reason: '', sentence: '', ...ctx.get().eligibilityDraft }
      for (const [key, max] of [['minGpa', 12], ['minPace', 12], ['reason', ELIGIBILITY_REASON_MAX], ['sentence', ELIGIBILITY_SENTENCE_MAX]]) if (key in fields) draft[key] = String(fields[key] ?? '').slice(0, max)
      ctx.set({ eligibilityDraft: draft, eligibilityPreview: null, eligibilityStage: null, eligibilityNote: null, eligibilityRuleErrors: [] })
      return { ok: true }
    },

    /** Fills the two fields from a sentence as a draft. Only the fields change: nothing is previewed, sent or decided. */
    fillEligibilityFromSentence(sentence) {
      if (!ctx.can('eligibility.propose')) return ctx.denied()
      const state = ctx.get()
      const parsed = parseEligibilitySentence(sentence)
      const current = currentRule(state)
      const draft = { reason: '', ...state.eligibilityDraft, sentence: String(sentence ?? '').slice(0, ELIGIBILITY_SENTENCE_MAX) }
      draft.minGpa = parsed && 'minGpa' in parsed ? String(parsed.minGpa) : draft.minGpa || String(current.minGpa)
      draft.minPace = parsed && 'minPace' in parsed ? String(parsed.minPace) : draft.minPace || String(current.minPace)
      ctx.set({ eligibilityDraft: draft, eligibilityPreview: null, eligibilityStage: null, eligibilityRuleErrors: [], eligibilityNote: parsed ? 'filled' : 'none' })
      return { ok: Boolean(parsed), parsed }
    },

    /** Opens the confirmation. Only values already previewed and within the limit can be sent; nothing is sent yet. */
    askSendEligibility() {
      if (!ctx.can('eligibility.propose')) return ctx.denied()
      const state = ctx.get()
      const preview = state.eligibilityPreview
      const draft = state.eligibilityDraft
      if (!preview?.allowed || !draft || Number(draft.minGpa) !== preview.rule.minGpa || Number(draft.minPace) !== preview.rule.minPace) return ctx.refuse('ELIGIBILITY_NOT_PREVIEWED')
      ctx.set({ eligibilityStage: 'confirm' })
      return { ok: true }
    },

    cancelSendEligibility() {
      if (!ctx.can('eligibility.propose')) return ctx.denied()
      ctx.set({ eligibilityStage: null })
      return { ok: true }
    },

    /** Sends the previewed thresholds only after the person confirmed. The aid director still decides; the assistant never calls this. */
    confirmSendEligibility() {
      if (!ctx.can('eligibility.propose')) return ctx.denied()
      const state = ctx.get()
      if (state.eligibilityStage !== 'confirm' || !state.eligibilityPreview?.allowed || !state.eligibilityDraft) return ctx.refuse('ELIGIBILITY_NOT_PREVIEWED')
      return sendEligibility(ctx, { minGpa: state.eligibilityPreview.rule.minGpa, minPace: state.eligibilityPreview.rule.minPace }, state.eligibilityDraft.reason)
    },

    /** Opens or closes the list of students on one review status (masked references; never shown for a floored count). */
    toggleEligibilityRoster(status) {
      if (!ctx.can('eligibility.propose') && !ctx.can('rules.eligibility')) return ctx.denied()
      if (!REVIEW_STATUSES.includes(status)) return ctx.refuse('ELIGIBILITY_RULE_REJECTED')
      ctx.set({ eligibilityRoster: ctx.get().eligibilityRoster === status ? null : status })
      return { ok: true }
    },

    /** The reviewer asks the director to approve the thresholds. The gate in force now must be met. */
    proposeEligibility(patch, reason = '') {
      return sendEligibility(ctx, patch, reason)
    },

    /**
     * The renewal rate the reviewer models for next year. It is a modeling assumption held on this screen only: it
     * changes no award, no rule and no policy, and is not recorded as a decision.
     */
    setRenewalRate(rate) {
      if (!ctx.can('eligibility.propose')) return ctx.denied()
      if (!isRenewalRate(rate)) return ctx.fail('RENEWAL_RATE_REJECTED', { aidRenewalError: true })
      ctx.set({ aidRenewalRate: rate, aidRenewalError: false })
      return { ok: true }
    },

    /** Only the director moves the gate. It applies to new requests; one already sent keeps what it was checked against. */
    setImpactGate(patch) {
      if (!ctx.can('rules.eligibility')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const result = applyImpactGateChange(state.impactGate, patch)
      if (!result.ok) return ctx.fail('ELIGIBILITY_RULE_REJECTED', { eligibilityRuleErrors: result.errors, impactGateError: Number.isFinite(patch.maxNewlyAtRiskPct) && patch.maxNewlyAtRiskPct > IMPACT_GATE_CEILING ? 'over-ceiling' : 'invalid', ...ctx.flash(result.errors[0], 'warn') })
      if (result.gate.maxNewlyAtRiskPct === state.impactGate.maxNewlyAtRiskPct) {
        ctx.set({ eligibilityRuleErrors: [], impactGateError: null, impactGateDraft: null, ...ctx.flash('Nothing changed') })
        return { ok: true, changed: false }
      }
      ctx.set({
        impactGate: result.gate, impactGateSet: { by: ctx.actor(), at: ctx.nowIso() }, impactGateDraft: null, impactGateError: null, eligibilityRuleErrors: [],
        ...ctx.record('policy.eligibility_impact_gate_changed', 'impactGate', `Impact gate changed from ${state.impactGate.maxNewlyAtRiskPct}% to ${result.gate.maxNewlyAtRiskPct}% of students newly at risk`),
        ...ctx.flash('Impact gate saved'),
      })
      return { ok: true, changed: true }
    },

    /** The reviewer drafts a request to the aid director about the terms. Nothing is sent: the draft is shown and the person confirms next. */
    draftTermsRequest(input) {
      if (!ctx.can('eligibility.propose')) return ctx.denied()
      const request = cleanTermsRequest(input)
      if (!request) return ctx.fail('TERMS_REQUEST_REJECTED', { termsRequestError: true, termsRequestStage: null })
      ctx.set({ termsRequestDraft: request, termsRequestStage: null, termsRequestError: false })
      return { ok: true }
    },

    askSendTermsRequest() {
      if (!ctx.can('eligibility.propose')) return ctx.denied()
      if (!ctx.get().termsRequestDraft) return ctx.refuse('TERMS_REQUEST_NOT_CONFIRMED')
      ctx.set({ termsRequestStage: 'confirm' })
      return { ok: true }
    },

    cancelTermsRequest() {
      if (!ctx.can('eligibility.propose')) return ctx.denied()
      ctx.set({ termsRequestStage: null })
      return { ok: true }
    },

    /** Sends the request only after the person confirmed it. It is a recorded message: no term, rule or award changes. */
    sendTermsRequest() {
      if (!ctx.can('eligibility.propose')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      if (state.termsRequestStage !== 'confirm' || !state.termsRequestDraft) return ctx.refuse('TERMS_REQUEST_NOT_CONFIRMED')
      const note = { id: ctx.newId('terms'), by: ctx.actor(), at: ctx.nowIso(), ...state.termsRequestDraft }
      ctx.set({
        termsRequests: [note, ...state.termsRequests], termsRequestDraft: null, termsRequestStage: null,
        ...ctx.record('eligibility.terms_request_sent', note.id, `Request to the aid director about the ${note.topic} terms`),
        ...ctx.flash('Request sent to the aid director'),
      })
      return { ok: true, requestId: note.id }
    },

    /** The reviewer asks to send the drafted note. Nothing is sent yet: the person confirms next. */
    askSendGateNote() {
      if (!ctx.can('eligibility.propose')) return ctx.denied()
      const state = ctx.get()
      if (!latestGateResult(state) || latestGateResult(state).fits) return ctx.refuse('GATE_NOTE_NOT_NEEDED')
      ctx.set({ impactGateNoteStage: 'confirm' })
      return { ok: true }
    },

    cancelGateNote() {
      if (!ctx.can('eligibility.propose')) return ctx.denied()
      ctx.set({ impactGateNoteStage: null })
      return { ok: true }
    },

    /** Sends the note only after the person confirmed it. It is a recorded message: the limit and every proposal stay as they are. */
    sendGateNote() {
      if (!ctx.can('eligibility.propose')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const latest = latestGateResult(state)
      if (state.impactGateNoteStage !== 'confirm' || !latest || latest.fits) return ctx.refuse('GATE_NOTE_NOT_CONFIRMED')
      const note = { id: ctx.newId('note'), by: ctx.actor(), at: ctx.nowIso(), rule: latest.rule, newlyAtRisk: latest.newlyAtRisk, limitPct: latest.limitPct }
      ctx.set({
        impactGateNotes: [note, ...state.impactGateNotes], impactGateNoteStage: null,
        ...ctx.record('eligibility.gate_note_sent', note.id, `Note to the aid director about a proposal over the ${latest.limitPct}% limit`),
        ...ctx.flash('Note sent to the aid director'),
      })
      return { ok: true, noteId: note.id }
    },

    /** What the director has typed in the limit field, so the screen can show it as a number of students before it is saved. */
    draftImpactGate(raw) {
      if (!ctx.can('rules.eligibility')) return ctx.denied()
      const text = String(raw ?? '').trim()
      ctx.set({ impactGateDraft: text === '' ? null : text, impactGateError: null, eligibilityRuleErrors: [] })
      return { ok: true }
    },
  }),

  bindings: {
    change: {
      'impact-gate-draft': (store, element) => store.draftImpactGate(element.value),
      'eligibility-draft': (store, element) => { const data = new FormData(element.form); return store.draftEligibility({ minGpa: String(data.get('minGpa') ?? ''), minPace: String(data.get('minPace') ?? ''), reason: String(data.get('reason') ?? '') }) },
    },
    click: {
      'eligibility-roster': (store, element) => store.toggleEligibilityRoster(element.dataset.item),
      'eligibility-send-ask': (store) => store.askSendEligibility(),
      'eligibility-send-yes': (store) => store.confirmSendEligibility(),
      'eligibility-send-cancel': (store) => store.cancelSendEligibility(),
      'gate-note-ask': (store) => store.askSendGateNote(),
      'gate-note-send': (store) => store.sendGateNote(),
      'gate-note-cancel': (store) => store.cancelGateNote(),
      'terms-request-ask': (store) => store.askSendTermsRequest(),
      'terms-request-send': (store) => store.sendTermsRequest(),
      'terms-request-cancel': (store) => store.cancelTermsRequest(),
    },
    submit: {
      'terms-request': (store, form) => { const data = new FormData(form); return store.draftTermsRequest({ topic: String(data.get('topic') ?? ''), reason: String(data.get('reason') ?? '') }) },
      'renewal-rate': (store, form) => {
        const raw = String(new FormData(form).get('rate') ?? '').trim()
        return store.setRenewalRate(raw === '' ? Number.NaN : Number(raw))
      },
      'eligibility-rule': (store, form) => {
        const data = new FormData(form)
        const number = (name) => { const raw = String(data.get(name) ?? '').trim(); return raw === '' ? Number.NaN : Number(raw) }
        const patch = { minGpa: number('minGpa'), minPace: number('minPace') }
        return store.previewEligibility(patch)
      },
      'eligibility-sentence': (store, form) => store.fillEligibilityFromSentence(String(new FormData(form).get('sentence') ?? '')),
      'impact-gate': (store, form) => {
        const raw = String(new FormData(form).get('maxNewlyAtRiskPct') ?? '').trim()
        return store.setImpactGate({ maxNewlyAtRiskPct: raw === '' ? Number.NaN : Number(raw) })
      },
    },
  },
})

/**
 * Accounts domain: student accounts sets who may be offered a payment plan and
 * how many installments it may have. Plans themselves are requested by
 * students and decided by this office; those decisions live in the platform.
 */
export const accountsPart = definePart({
  id: 'money-accounts',
  errors: ACCOUNTS_ERRORS,

  state: () => ({ planTerms: DEFAULT_PLAN_TERMS, planTermsErrors: [], planTermsIssues: [], planTermsDraft: null, planTermsChanges: [], planCheck: null, planCheckErrors: [], planCheckDraft: null, planCheckNote: null, reconciliationRun: null }),
  onRoleChange: () => ({ reconciliationRun: null,  planTermsErrors: [], planTermsIssues: [], planTermsDraft: null, planCheck: null, planCheckErrors: [], planCheckDraft: null, planCheckNote: null }),

  actions: (ctx) => ({
    /**
     * Save new terms. Nothing changes unless every value is within the limits. A saved change keeps who made it, when, the
     * old and new values and the reason given, in the change history and in the audit record. No other approver is needed.
     */
    setPlanTerms(patch, reason = '') {
      if (!ctx.can('rules.plans')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const before = state.planTerms
      const note = String(reason ?? '').trim().slice(0, 200)
      const result = applyPlanTermsChange(before, patch)
      if (!result.ok) {
        const typed = { ...before, ...patch }
        return ctx.fail('PLAN_TERMS_REJECTED', { planTermsErrors: result.errors, planTermsIssues: planTermIssues(typed), planTermsDraft: { ...fieldsFromTyped(typed), reason: note }, ...ctx.flash(result.errors[0], 'warn') })
      }
      if (result.terms.maxInstallments === before.maxInstallments && result.terms.minBalanceCents === before.minBalanceCents) {
        ctx.set({ planTermsErrors: [], planTermsIssues: [], planTermsDraft: null, ...ctx.flash('Nothing changed') })
        return { ok: true, changed: false }
      }
      const change = { id: ctx.newId('terms'), by: ctx.actor(), at: ctx.nowIso(), before: { maxInstallments: before.maxInstallments, minBalanceCents: before.minBalanceCents }, after: { maxInstallments: result.terms.maxInstallments, minBalanceCents: result.terms.minBalanceCents }, reason: note }
      ctx.set({
        planTerms: result.terms, planTermsErrors: [], planTermsIssues: [], planTermsDraft: null, planTermsChanges: [change, ...state.planTermsChanges],
        ...ctx.record('policy.plan_terms_changed', 'planTerms', `Plan terms changed from ${before.maxInstallments} installments over $${before.minBalanceCents / 100} to ${result.terms.maxInstallments} over $${result.terms.minBalanceCents / 100}${note ? `. Reason: ${note}` : ''}`),
        ...ctx.flash('Plan terms saved'),
      })
      return { ok: true, changed: true, changeId: change.id }
    },

    /** What has been typed in the fields, so the screen can show the modeled effect before anything is saved. */
    draftPlanTerms(fields) {
      if (!ctx.can('rules.plans')) return ctx.denied()
      ctx.set({ planTermsDraft: { maxInstallments: String(fields.maxInstallments ?? ''), minBalance: String(fields.minBalance ?? ''), reason: String(fields.reason ?? '').slice(0, 200) }, planTermsErrors: [], planTermsIssues: [] })
      return { ok: true }
    },

    /** What is typed in the two fields (kept as typed so the screen can name an out-of-range value before a check). It decides nothing. */
    draftPlanCheck(patch = {}) {
      if (!ctx.can('rules.plans')) return ctx.denied()
      const last = ctx.get().planCheck
      const draft = { balance: last ? String(last.balanceCents / 100) : '', installments: last && last.requested !== null ? String(last.requested) : '', sentence: '', ...(ctx.get().planCheckDraft || {}) }
      for (const key of ['balance', 'installments', 'sentence']) if (key in patch) draft[key] = String(patch[key] ?? '').slice(0, 300)
      ctx.set({ planCheckDraft: draft, planCheckErrors: [], planCheckNote: null })
      return { ok: true }
    },

    /** Fills the two fields from a sentence. Only the fields change: nothing is checked, sent or decided. */
    fillPlanCheckFromSentence(sentence) {
      if (!ctx.can('rules.plans')) return ctx.denied()
      const parsed = parsePlanSentence(sentence)
      const draft = { balance: '', installments: '', ...(ctx.get().planCheckDraft || {}), sentence: String(sentence ?? '').slice(0, 300) }
      if (parsed) { if (parsed.balance) draft.balance = parsed.balance; if (parsed.installments) draft.installments = parsed.installments }
      ctx.set({ planCheckDraft: draft, planCheckErrors: [], planCheckNote: parsed ? 'filled' : 'none' })
      return { ok: Boolean(parsed), parsed }
    },

    /**
     * Read the reconciliation figures again and keep the ones shown before, so the screen can say what changed. It reads
     * only: no record, ledger entry or plan is changed by checking again.
     */
    refreshReconciliation(source = financeData().reconciliation()) {
      if (!ctx.can('rules.plans')) return ctx.denied()
      const state = ctx.get()
      const now = reconciliationSnapshot(source, ctx.nowIso())
      const before = state.reconciliationRun?.current ?? { ...reconciliationSnapshot(source, null), at: null }
      ctx.set({ reconciliationRun: { current: now, previous: before } })
      return { ok: true }
    },

    /** Would a plan of this many installments fit the terms now in force? It decides nothing and sends nothing. */
    checkPlanRequest({ balanceCents, installments }) {
      if (!ctx.can('rules.plans')) return ctx.denied()
      const bad = !Number.isInteger(balanceCents) || balanceCents < 0 || balanceCents > 100_000_000
        || !Number.isInteger(installments) || installments < 0 || installments > 24
      if (bad) return ctx.fail('PLAN_CHECK_REJECTED', { planCheck: null, planCheckErrors: ['rejected'] })
      const result = evaluatePlanRequest({ balanceCents, installments, terms: ctx.get().planTerms, asOf: ctx.nowIso() })
      ctx.set({ planCheck: { ...result, balanceCents, terms: ctx.get().planTerms }, planCheckErrors: [], planCheckNote: null })
      return { ok: true, fits: result.fits }
    },
  }),

  bindings: {
    change: {
      'plan-terms-draft': (store, element) => {
        const data = new FormData(element.form)
        return store.draftPlanTerms({ maxInstallments: data.get('maxInstallments'), minBalance: data.get('minBalance'), reason: data.get('reason') })
      },
      'plan-check-draft': (store, element) => store.draftPlanCheck({ balance: element.form.elements.namedItem('balance').value, installments: element.form.elements.namedItem('installments').value }),
    },
    click: {
      'reconciliation-refresh': (store) => store.refreshReconciliation(),
      'plan-check-use': (store, element) => store.draftPlanCheck({ installments: element.dataset.installments }),
    },
    submit: {
      'plan-check-sentence': (store, form) => store.fillPlanCheckFromSentence(String(new FormData(form).get('sentence') ?? '')),
      'plan-check': (store, form) => {
        const data = new FormData(form)
        const number = (name) => { const raw = String(data.get(name) ?? '').trim(); return raw === '' ? Number.NaN : Number(raw) }
        const dollars = number('balance')
        store.draftPlanCheck({ balance: String(data.get('balance') ?? ''), installments: String(data.get('installments') ?? '') })
        return store.checkPlanRequest({ balanceCents: Number.isFinite(dollars) ? Math.round(dollars * 100) : Number.NaN, installments: number('installments') })
      },
      'plan-terms': (store, form) => {
        const data = new FormData(form)
        return store.setPlanTerms(termsFromFields({ maxInstallments: data.get('maxInstallments'), minBalance: data.get('minBalance') }), data.get('reason'))
      },
    },
  },
})

export const MONEY_ROUTES = Object.freeze({
  eligibility: Object.freeze({ id: 'eligibility', label: routeLabel('money.route.eligibility', { 'en-US': 'Eligibility', 'es-US': 'Elegibilidad' }), icon: '✓' }),
  gate: Object.freeze({ id: 'impact-gate', label: routeLabel('money.route.impact-gate', { 'en-US': 'Impact gate', 'es-US': 'Control de impacto' }), icon: '⚙' }),
  accounts: Object.freeze({ id: 'accounts', label: routeLabel('money.route.accounts', { 'en-US': 'Accounts', 'es-US': 'Cuentas' }), icon: '$' }),
  terms: Object.freeze({ id: 'plan-terms', label: routeLabel('money.route.plan-terms', { 'en-US': 'Plan terms', 'es-US': 'Condiciones del plan' }), icon: '⚙' }),
  exceptions: Object.freeze({ id: 'aid-exceptions', label: routeLabel('money.route.aid-exceptions', { 'en-US': 'Exceptions', 'es-US': 'Excepciones' }), icon: '!' }),
  reconciliation: Object.freeze({ id: 'reconciliation', label: routeLabel('money.route.reconciliation', { 'en-US': 'Reconciliation', 'es-US': 'Conciliación' }), icon: '≠' }),
  planCheck: Object.freeze({ id: 'plan-check', label: routeLabel('money.route.plan-check', { 'en-US': 'Plan check', 'es-US': 'Revisión del plan' }), icon: '?' }),
  disbursement: Object.freeze({ id: 'aid-disbursement', label: routeLabel('money.route.aid-disbursement', { 'en-US': 'Disbursement', 'es-US': 'Desembolso' }), icon: '→' }),
  multiYear: Object.freeze({ id: 'aid-multi-year', label: routeLabel('money.route.aid-multi-year', { 'en-US': 'Aid by year', 'es-US': 'Ayuda por año' }), icon: '≡' }),
  aidTerms: Object.freeze({ id: 'aid-terms', label: routeLabel('money.route.aid-terms', { 'en-US': 'Timeframe and renewal', 'es-US': 'Plazo y renovación' }), icon: '⌛' }),
})

/** The Aid by year intent answers as a modeled draft; it explains and proposes nothing that changes a record. */
const withAidYearsAnswers = (base) => ({
  ...base,
  ask: (ctx, utterance) => {
    const result = base.ask(ctx, utterance)
    if (base.interpret(utterance) !== 'aid-years-model' || !ctx.routes().some((entry) => entry.id === 'aid-multi-year')) return result
    return { ok: true, patch: { answer: { scopesUsed: [], at: ctx.nowIso(), utterance, ...aidYearsAnswer(ctx, utterance) } } }
  },
})

/** A what-if about the thresholds in words fills the fields, runs the preview and drafts a reason; the person sends it. */
const withEligibilityWhatIf = (base) => ({
  ...base,
  ask: (ctx, utterance, about) => {
    const modeled = modelEligibility(ctx, utterance)
    return modeled || base.ask(ctx, utterance, about)
  },
})

const ruleIntent = { id: 'impact-gate', match: /gate|limit|newly at risk|who decides|setting/, route: 'impact-gate' }

/** Aid reviewer: see where eligibility stands and propose thresholds the director can approve. */
export const aidReviewerModule = defineModule({
  headerLayout: 'rail',
  id: 'aid-review',
  platform: moneyPlatform('aid-reviewer'),
  requires: [eligibilityPart, disbursementPart],
  role: roleOf('aid-reviewer', 'eligibility'),
  routes: [MONEY_ROUTES.eligibility, MONEY_ROUTES.exceptions, MONEY_ROUTES.disbursement, MONEY_ROUTES.multiYear, MONEY_ROUTES.aidTerms, MONEY_ROUTES.gate],
  views: { eligibility: renderEligibility, 'aid-exceptions': renderAidExceptions, 'aid-disbursement': renderDisbursement, 'aid-multi-year': renderMultiYear, 'aid-terms': renderAidTerms, 'impact-gate': renderImpactGate },
  grants: ['eligibility.propose'],
  asks: REVIEWER_ASKS,
  assistant: withEligibilityWhatIf(withAidYearsAnswers(routeAssistant({
    placeholder: 'Ask, e.g. “What happens if the GPA threshold changes?”',
    hint: 'For example: show eligibility, preview a threshold, or what the limit allows.',
    intents: [{ id: 'aid-years-model', match: /renew(?!al terms?)|renov(?!ación)|\d+ ?%|award counts?|recuentos? de premios|\b36[07]\b|differ|difier/, route: 'aid-multi-year' }, { id: 'aid-disbursement', match: /disburs|expected date|late aid|paid out|awards? (are )?waiting|why.*(late|delayed|waiting)/, route: 'aid-disbursement', describe: (ctx) => describeDisbursement(ctx.get()) }, { id: 'aid-multi-year', match: /multi-?year|borrow|loan|next year|aid year/, route: 'aid-multi-year' }, { id: 'aid-terms', match: /timeframe|credits attempted|renewal term|requirement|counter|who changes|plazo|condiciones de renovaci/, route: 'aid-terms', describe: (ctx) => termsAnswer(ctx, AID_TERMS) }, { id: 'eligibility', match: /eligib|threshold|gpa|pace|sap|rule|preview|risk/, route: 'eligibility' }, { id: 'aid-exceptions', match: /exception|appeal|override/, route: 'aid-exceptions', describe: (ctx) => describeExceptions(ctx.get()) }, ruleIntent],
  }))),
  tour: [
    'Enter new thresholds and preview the modeled effect. Counts under five are shown as a floor.',
    'Send it to the aid director. It goes only when the limit the director sets is met.',
    'You cannot change that limit, so you cannot loosen the check on your own proposal.',
  ],
})

const DECISIONS_ROUTE = Object.freeze({ ...decisionInboxRoute, label: routeLabel('money.route.inbox', { 'en-US': 'Decisions', 'es-US': 'Decisiones' }) })

/** Aid director: decides threshold changes and sets how many students a change may newly put at risk. */
export const aidDirectorModule = defineModule({
  headerLayout: 'rail',
  id: 'aid-director',
  platform: moneyPlatform('aid-director'),
  requires: [eligibilityPart],
  role: roleOf('aid-director', 'inbox'),
  routes: [DECISIONS_ROUTE, MONEY_ROUTES.gate, MONEY_ROUTES.eligibility, MONEY_ROUTES.aidTerms],
  views: { inbox: renderMoneyDecisions, 'impact-gate': renderImpactGate, eligibility: renderEligibility, 'aid-terms': renderAidTerms },
  grants: ['rules.eligibility'],
  asks: DIRECTOR_ASKS,
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?”',
    hint: 'For example: what needs my decision, or set the impact limit.',
    intents: [{ ...decisionQueueIntent, describe: (ctx) => describeQueue(ctx.get()) }, { id: 'aid-terms', match: /timeframe|credits attempted|renewal term|requirement|counter|who changes|plazo|condiciones de renovaci/, route: 'aid-terms', describe: (ctx) => termsAnswer(ctx, AID_TERMS) }, ruleIntent, { id: 'eligibility', match: /eligib|threshold|gpa|pace|sap|rule|risk/, route: 'eligibility' }],
  }),
  tour: [
    'Approve or decline a threshold change with a reason. The modeled effect is on the request.',
    'Set how many students a change may newly put at risk before it can come to you.',
  ],
})

/** Student accounts: who may be offered a payment plan, and over how many installments. */
const planTermsAssistant = routeAssistant({
  placeholder: 'Ask, e.g. “How many accounts owe?”',
  hint: 'For example: who owes, or set the payment-plan terms.',
  intents: [
    { id: 'accounts', match: /owe|balance|account|receivable|outstanding/, route: 'accounts' },
    { id: 'reconciliation', match: /reconcil|disagree|mismatch|exception/, route: 'reconciliation' },
    { id: 'plan-check', match: /check|fit|would|could/, route: 'plan-check' },
    { id: 'plan-terms', match: /plan|installment|terms|minimum|setting/, route: 'plan-terms' },
  ],
})

const WHAT_IF = /\b(?:what if|what happens|suppose|if)\b|qu[eé] pasa|y si /i
const toAmount = (found) => (found ? Number(found[1].replaceAll(',', '')) : null)
const numberAfter = (text, words) => toAmount(new RegExp(`(?:${words})\\D{0,24}?\\$?\\s*(\\d[\\d,]*(?:\\.\\d+)?)`, 'i').exec(text))
const numberBefore = (text, words) => toAmount(new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*(?:${words})`, 'i').exec(text))

/**
 * Models a what-if about the plan terms in words (G-037). It reads the effect from the same modeling the screen uses and
 * fills the Plan terms fields for the person to review. It saves nothing: only Save the terms changes a record.
 */
const modelPlanTerms = (ctx, utterance) => {
  if (!ctx.can('rules.plans') || !WHAT_IF.test(utterance)) return null
  const floor = numberAfter(utterance, 'minimum|smallest|least|floor|m[ií]nimo|menor|balance|saldo')
  const words = 'installments?|payments?|cuotas?'
  const count = numberBefore(utterance, words) ?? numberAfter(utterance, words)
  if (floor === null && count === null) return null
  const state = ctx.get()
  const typed = termsFromFields({ maxInstallments: count ?? state.planTerms.maxInstallments, minBalance: floor ?? state.planTerms.minBalanceCents / 100 })
  const messages = createMessages(PLAN_TERMS_MESSAGES, state.preferences || {})
  const formats = createFormatters(state.preferences || {})
  const money = (cents) => new Intl.NumberFormat(formats.locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(cents / 100)
  const say = (id, values) => toHtml(messages.message(id, values))
  const lines = []
  if (planTermIssues(typed).length === 0) {
    const impact = financeData().termsImpact(state.planTerms, typed)
    lines.push(say('answer.effect', { count: typed.maxInstallments, floor: money(typed.minBalanceCents), after: impact.after, considered: impact.accountsConsidered, before: impact.before }))
  } else {
    const { maxInstallments: limits, minBalanceCents: floors } = PLAN_TERM_LIMITS
    lines.push(say('answer.refused', { countMin: limits.min, countMax: limits.max, floorMax: money(floors.max) }))
  }
  lines.push(say('answer.filled'))
  const draft = { ...(Number.isFinite(typed.maxInstallments) && Number.isFinite(typed.minBalanceCents) ? fieldsFromTyped(typed) : fieldsFromTerms(state.planTerms)), reason: '' }
  return { ok: true, patch: { planTermsDraft: draft, planTermsErrors: [], planTermsIssues: [], answer: { kind: 'info', utterance, scopesUsed: [], at: ctx.nowIso(), title: say('answer.title'), lines, action: { label: say('answer.open'), route: 'plan-terms' } } } }
}

const WHY_RECORDS = /(?:why|cause|explain|draft|note|por qu[eé]|causa|explic|borrador|nota)[^]*(?:reconcil|disagree|mismatch|exception|records?|ledger|concilia|registros?|coinciden|discrepan)|(?:reconcil|disagree|mismatch|exception|concilia|discrepan)[^]*(?:why|cause|explain|draft|note|por qu[eé]|causa|explic|borrador|nota)/i

/**
 * Explains the likely cause of each mismatch the figures show and drafts a note for the right office (G-037). It reads the
 * same figures as the screen. It sends nothing and writes nothing: a person reviews and sends any note, and the ledger is
 * never changed from here.
 */
export const explainReconciliation = (ctx, utterance, result = financeData().reconciliation()) => {
  if (!ctx.can('rules.plans') || !WHY_RECORDS.test(utterance)) return null
  const state = ctx.get()
  const messages = createMessages(RECONCILIATION_MESSAGES, state.preferences || {})
  const formats = createFormatters(state.preferences || {})
  const number = (value) => new Intl.NumberFormat(formats.locale).format(value)
  const money = (cents) => new Intl.NumberFormat(formats.locale, { style: 'currency', currency: 'USD' }).format(cents / 100)
  const say = (id, values) => plainOf(messages.message(id, values))
  const open = [...MISMATCH_KINDS, ...REVIEW_KINDS].filter((kind) => result.byKind[kind].accounts > 0)
  const lines = open.length === 0 ? [say('answer.allAgree')] : open.flatMap((kind) => {
    const item = result.byKind[kind]
    const figures = { accounts: number(item.accounts), amount: money(item.differenceCents) }
    return [
      say('answer.cause', { label: say(`kind.${kind}.label`), ...figures, cause: say(`kind.${kind}.cause`) }),
      say('answer.draft', { office: say(`kind.${kind}.office`), draft: say(`kind.${kind}.draft`, figures) }),
    ]
  })
  if (open.length > 0) lines.push(say('answer.review'))
  return { ok: true, patch: { answer: { kind: 'info', utterance, scopesUsed: [], at: ctx.nowIso(), title: say('answer.title'), lines, action: { label: say('answer.open'), route: 'reconciliation' } } } }
}

export const accountsModule = defineModule({
  headerLayout: 'rail',
  id: 'student-accounts',
  platform: moneyPlatform('student-accounts'),
  requires: [accountsPart],
  role: roleOf('student-accounts', 'accounts'),
  routes: [MONEY_ROUTES.accounts, MONEY_ROUTES.reconciliation, MONEY_ROUTES.planCheck, MONEY_ROUTES.terms],
  views: { accounts: renderAccounts, reconciliation: renderReconciliation, 'plan-check': renderPlanCheck, 'plan-terms': renderPlanTerms },
  grants: ['rules.plans'],
  asks: ACCOUNTS_ASKS,
  assistant: { ...planTermsAssistant, ask: (ctx, utterance, about) => modelPlanTerms(ctx, utterance) || explainReconciliation(ctx, utterance) || planTermsAssistant.ask(ctx, utterance, about) },
  tour: [
    'See how many accounts owe and how many could be offered a plan. Counts only, no names.',
    'Set the installments and the smallest balance offered a plan. Each change is recorded.',
  ],
})
