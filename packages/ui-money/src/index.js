import { moneyPlatform } from './api.js'
export { moneyApi, moneyResources } from './api.js'
import { definePart, defineModule, roleOf, routeAssistant } from '@highered/ui-kernel'
import { decisionInboxRoute, decisionQueueIntent, requestsPart } from '@highered/ui-requests'
import { DEFAULT_IMPACT_GATE, IMPACT_GATE_CEILING, applyImpactGateChange, applyEligibilityRuleChange } from '@highered/aid-eligibility'
import { DEFAULT_PLAN_TERMS, applyPlanTermsChange, evaluatePlanRequest } from '@highered/finance-operations'
import { ACCOUNTS_ERRORS, ELIGIBILITY_ERRORS, latestGateResult, changeStatus, currentRule, eligibilityData, ruleProposal } from './data.js'
import { parsePlanSentence } from './plan-check-logic.js'
import { renderAccounts, renderAidTerms, renderDisbursement, renderEligibility, renderImpactGate, renderMultiYear, renderPlanCheck, renderPlanTerms, renderReconciliation } from './views.js'
import { renderAidExceptions } from './exception-view.js'
import { disbursementPart } from './disbursement-part.js'
import { describeDisbursement } from './disbursement-view.js'
import { describeQueue, renderMoneyDecisions } from './decisions-view.js'

export * from './data.js'
export { renderAccounts, renderAccountsSummary, renderAidTerms, renderDisbursement, renderEligibility, renderImpactGate, renderMultiYear, renderPlanCheck, renderPlanTerms, renderReconciliation } from './views.js'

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

  state: () => ({ impactGate: DEFAULT_IMPACT_GATE, impactGateSet: null, impactGateDraft: null, impactGateError: null, impactGateChecks: [], impactGateNotes: [], impactGateNoteStage: null, eligibilityChanges: [], eligibilityPreview: null, eligibilityRuleErrors: [] }),
  onRoleChange: () => ({ eligibilityRuleErrors: [], eligibilityPreview: null, impactGateDraft: null, impactGateError: null, impactGateNoteStage: null }),

  actions: (ctx) => ({
    /** Check a proposed threshold against the ranges and the director's gate, and show the modeled effect. Nothing is sent. */
    previewEligibility(patch) {
      if (!ctx.can('eligibility.propose')) return ctx.denied()
      const state = ctx.get()
      const current = currentRule(state)
      const result = applyEligibilityRuleChange(current, patch)
      if (!result.ok) return ctx.fail('ELIGIBILITY_RULE_REJECTED', { eligibilityRuleErrors: result.errors, eligibilityPreview: null, ...ctx.flash(result.errors[0], 'warn') })
      const simulation = eligibilityData().simulate(current, result.rule)
      ctx.set({ eligibilityRuleErrors: [], eligibilityPreview: { rule: result.rule, simulation, allowed: withinGate(simulation, state.impactGate) } })
      return { ok: true }
    },

    /** The reviewer asks the director to approve the thresholds. The gate in force now must be met. */
    proposeEligibility(patch) {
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
      const change = { id: ctx.newId('elig'), rule: result.rule, proposalId: null }
      const proposal = ruleProposal({ id: ctx.newId('prop'), change, current, simulation, gate: state.impactGate, now: ctx.nowIso() })
      change.proposalId = proposal.id
      ctx.set({ ...check('passed'), eligibilityChanges: [change, ...state.eligibilityChanges], eligibilityPreview: null, eligibilityRuleErrors: [], ...ctx.services.requests.propose(proposal), ...ctx.flash('Sent to the aid director') })
      return { ok: true, changeId: change.id, proposalId: proposal.id }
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
    },
    click: {
      'gate-note-ask': (store) => store.askSendGateNote(),
      'gate-note-send': (store) => store.sendGateNote(),
      'gate-note-cancel': (store) => store.cancelGateNote(),
    },
    submit: {
      'eligibility-rule': (store, form, event) => {
        const data = new FormData(form)
        const number = (name) => { const raw = String(data.get(name) ?? '').trim(); return raw === '' ? Number.NaN : Number(raw) }
        const patch = { minGpa: number('minGpa'), minPace: number('minPace') }
        return event?.submitter?.value === 'send' ? store.proposeEligibility(patch) : store.previewEligibility(patch)
      },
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

  state: () => ({ planTerms: DEFAULT_PLAN_TERMS, planTermsErrors: [], planCheck: null, planCheckErrors: [], planCheckDraft: null, planCheckNote: null }),
  onRoleChange: () => ({ planTermsErrors: [], planCheck: null, planCheckErrors: [], planCheckDraft: null, planCheckNote: null }),

  actions: (ctx) => ({
    setPlanTerms(patch) {
      if (!ctx.can('rules.plans')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const result = applyPlanTermsChange(state.planTerms, patch)
      if (!result.ok) return ctx.fail('PLAN_TERMS_REJECTED', { planTermsErrors: result.errors, ...ctx.flash(result.errors[0], 'warn') })
      const before = state.planTerms
      if (result.terms.maxInstallments === before.maxInstallments && result.terms.minBalanceCents === before.minBalanceCents) {
        ctx.set({ planTermsErrors: [], ...ctx.flash('Nothing changed') })
        return { ok: true, changed: false }
      }
      ctx.set({
        planTerms: result.terms, planTermsErrors: [],
        ...ctx.record('policy.plan_terms_changed', 'planTerms', `Plan terms changed from ${before.maxInstallments} installments over $${before.minBalanceCents / 100} to ${result.terms.maxInstallments} over $${result.terms.minBalanceCents / 100}`),
        ...ctx.flash('Plan terms saved'),
      })
      return { ok: true, changed: true }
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
      'plan-check-draft': (store, element) => store.draftPlanCheck({ balance: element.form.elements.namedItem('balance').value, installments: element.form.elements.namedItem('installments').value }),
    },
    click: {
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
        const number = (name) => { const raw = String(data.get(name) ?? '').trim(); return raw === '' ? Number.NaN : Number(raw) }
        const dollars = number('minBalance')
        return store.setPlanTerms({ maxInstallments: number('maxInstallments'), minBalanceCents: Number.isFinite(dollars) ? Math.round(dollars * 100) : Number.NaN })
      },
    },
  },
})

export const MONEY_ROUTES = Object.freeze({
  eligibility: Object.freeze({ id: 'eligibility', label: 'Eligibility', icon: '✓' }),
  gate: Object.freeze({ id: 'impact-gate', label: 'Impact gate', icon: '⚙' }),
  accounts: Object.freeze({ id: 'accounts', label: 'Accounts', icon: '$' }),
  terms: Object.freeze({ id: 'plan-terms', label: 'Plan terms', icon: '⚙' }),
  exceptions: Object.freeze({ id: 'aid-exceptions', label: 'Exceptions', icon: '!' }),
  reconciliation: Object.freeze({ id: 'reconciliation', label: 'Reconciliation', icon: '≠' }),
  planCheck: Object.freeze({ id: 'plan-check', label: 'Plan check', icon: '?' }),
  disbursement: Object.freeze({ id: 'aid-disbursement', label: 'Disbursement', icon: '→' }),
  multiYear: Object.freeze({ id: 'aid-multi-year', label: 'Aid by year', icon: '≡' }),
  aidTerms: Object.freeze({ id: 'aid-terms', label: 'Timeframe and renewal', icon: '⌛' }),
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
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What happens if the GPA threshold changes?”',
    hint: 'For example: show eligibility, preview a threshold, or what the limit allows.',
    intents: [{ id: 'aid-disbursement', match: /disburs|expected date|late aid|paid out|awards? (are )?waiting|why.*(late|delayed|waiting)/, route: 'aid-disbursement', describe: (ctx) => describeDisbursement(ctx.get()) }, { id: 'aid-multi-year', match: /multi-?year|borrow|loan|next year|aid year/, route: 'aid-multi-year' }, { id: 'aid-terms', match: /timeframe|credits attempted|renewal term|requirement|counter/, route: 'aid-terms' }, { id: 'eligibility', match: /eligib|threshold|gpa|pace|sap|rule|preview|risk/, route: 'eligibility' }, { id: 'aid-exceptions', match: /exception|appeal|override/, route: 'aid-exceptions' }, ruleIntent],
  }),
  tour: [
    'Enter new thresholds and preview the modeled effect. Counts under five are shown as a floor.',
    'Send it to the aid director. It goes only when the limit the director sets is met.',
    'You cannot change that limit, so you cannot loosen the check on your own proposal.',
  ],
})

/** Aid director: decides threshold changes and sets how many students a change may newly put at risk. */
export const aidDirectorModule = defineModule({
  headerLayout: 'rail',
  id: 'aid-director',
  platform: moneyPlatform('aid-director'),
  requires: [eligibilityPart],
  role: roleOf('aid-director', 'inbox'),
  routes: [decisionInboxRoute, MONEY_ROUTES.gate, MONEY_ROUTES.eligibility, MONEY_ROUTES.aidTerms],
  views: { inbox: renderMoneyDecisions, 'impact-gate': renderImpactGate, eligibility: renderEligibility, 'aid-terms': renderAidTerms },
  grants: ['rules.eligibility'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?”',
    hint: 'For example: what needs my decision, or set the impact limit.',
    intents: [{ ...decisionQueueIntent, describe: (ctx) => describeQueue(ctx.get()) }, { id: 'aid-terms', match: /timeframe|credits attempted|renewal term|requirement|counter/, route: 'aid-terms' }, ruleIntent, { id: 'eligibility', match: /eligib|threshold|gpa|pace|sap|rule|risk/, route: 'eligibility' }],
  }),
  tour: [
    'Approve or decline a threshold change with a reason. The modeled effect is on the request.',
    'Set how many students a change may newly put at risk before it can come to you.',
  ],
})

/** Student accounts: who may be offered a payment plan, and over how many installments. */
export const accountsModule = defineModule({
  headerLayout: 'rail',
  id: 'student-accounts',
  platform: moneyPlatform('student-accounts'),
  requires: [accountsPart],
  role: roleOf('student-accounts', 'accounts'),
  routes: [MONEY_ROUTES.accounts, MONEY_ROUTES.reconciliation, MONEY_ROUTES.planCheck, MONEY_ROUTES.terms],
  views: { accounts: renderAccounts, reconciliation: renderReconciliation, 'plan-check': renderPlanCheck, 'plan-terms': renderPlanTerms },
  grants: ['rules.plans'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “How many accounts owe?”',
    hint: 'For example: who owes, or set the payment-plan terms.',
    intents: [
      { id: 'accounts', match: /owe|balance|account|receivable|outstanding/, route: 'accounts' },
      { id: 'reconciliation', match: /reconcil|disagree|mismatch|exception/, route: 'reconciliation' },
      { id: 'plan-check', match: /check|fit|would|could/, route: 'plan-check' },
      { id: 'plan-terms', match: /plan|installment|terms|minimum|setting/, route: 'plan-terms' },
    ],
  }),
  tour: [
    'See how many accounts owe and how many could be offered a plan. Counts only, no names.',
    'Set the installments and the smallest balance offered a plan. Each change is recorded.',
  ],
})
