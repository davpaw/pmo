import { button, createFormatters, createMessages, html, statusPill, toHtml } from '@highered/shared-ui'
import { pausedNote } from '@highered/ui-kernel'
import { ELIGIBILITY_RULE_LIMITS, IMPACT_GATE_CEILING, SMALL_COUNT } from '@highered/aid-eligibility'
import { DEFAULT_PLAN_TERMS, INSTALLMENT_INTERVAL_DAYS, PLAN_TERM_LIMITS } from '@highered/finance-operations'
import { SAP_TERM_LIMITS } from '../../../src/contracts/money-policies.js'
import { AID_TERMS_MESSAGES } from './aid-terms-copy.js'
import { nearLimitCard, plainRuleCard, whoCard } from './aid-terms-more.js'
import { ELIGIBILITY_MESSAGES } from './eligibility-copy.js'
import { IMPACT_GATE_MESSAGES } from './impact-gate-copy.js'
import { ACCOUNTS_MESSAGES } from './accounts-copy.js'
import { PLAN_CHECK_MESSAGES } from './plan-check-copy.js'
import { MISMATCH_KINDS, RECONCILIATION_MESSAGES, REVIEW_KINDS } from './reconciliation-copy.js'
import { PLAN_CHECK_LIMITS, planAdvice, planInputErrors } from './plan-check-logic.js'
import { PLAN_TERMS_MESSAGES } from './plan-terms-copy.js'
import { balanceBands, bandOf, planTermIssues, termsFromFields } from './plan-terms.js'
import { AID_TERMS, STATUS_CHIP, latestGateResult, aidData, changeStatus, currentRule, eligibilityData, financeData, ruleText } from './data.js'

const errorsOf = (list) => list.length > 0 && html`<div class="notice notice--warn" role="alert"><ul class="plain">${list.map((item) => html`<li>${item}</li>`)}</ul></div>`
const dollars = (cents) => `$${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}`

const eligibilityText = (state) => {
  const messages = createMessages(ELIGIBILITY_MESSAGES, state.preferences || {})
  const number = (value, options) => new Intl.NumberFormat(messages.locale, options).format(value)
  const t = (id, values) => messages.message(id, values)
  const rule = (value) => toHtml(t('rule.text', { gpa: number(value.minGpa, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), pace: number(value.minPace) }))
  // A count under the small-count limit is a floor, never exact, so a count cannot point at one student.
  const count = (value) => (typeof value === 'number' ? (value > 0 && value < SMALL_COUNT ? t('count.floor', { count: number(SMALL_COUNT) }) : number(value)) : t('count.floor', { count: number(SMALL_COUNT) }))
  return { t, number, rule, count }
}

const renderChanges = (state) => {
  const { t, rule } = eligibilityText(state)
  return state.eligibilityChanges.length === 0
    ? html`<p class="small muted">${t('changes.none')}</p>`
    : html`<ul class="plain">${state.eligibilityChanges.map((change) => {
      const status = changeStatus(state, change)
      return html`<li class="row row--between" data-change="${change.id}"><span>${rule(change.rule)}</span>${statusPill({ label: t(`change.${status}`), tone: STATUS_CHIP[status][1] })}</li>`
    })}</ul>`
}

const impactRows = (t, count, simulation) => html`<dl class="impact">
      <div><dt>${t('impact.considered')}</dt><dd>${count(simulation.considered)}</dd></div>
      <div><dt>${t('impact.before')}</dt><dd>${count(simulation.before)}</dd></div>
      <div><dt>${t('impact.after')}</dt><dd>${count(simulation.after)}</dd></div>
      <div><dt>${t('impact.newlyAtRisk')}</dt><dd>${count(simulation.newlyAtRisk)}</dd></div>
      <div><dt>${t('impact.newlyClear')}</dt><dd>${count(simulation.newlyClear)}</dd></div>
    </dl>`

const renderPreview = (state) => {
  const preview = state.eligibilityPreview
  if (!preview) return ''
  const { t, number, rule, count } = eligibilityText(state)
  return html`<div class="card" aria-live="polite" data-eligibility-preview>
    <div class="row row--between"><h3>${t('preview.title')}</h3>${statusPill({ label: preview.allowed ? t('preview.within') : t('preview.over'), tone: preview.allowed ? 'ok' : 'warn' })}</div>
    <p class="small muted">${t('preview.basis', { rule: rule(preview.rule), count: number(SMALL_COUNT) })}</p>
    ${impactRows(t, count, preview.simulation)}
    ${!preview.allowed && html`<p class="small muted">${t('preview.blocked', { pct: number(state.impactGate.maxNewlyAtRiskPct) })}</p>`}
  </div>`
}

/** The proposal the director has not yet decided, with the effect modeled when it was sent. */
const pendingChange = (state) => state.eligibilityChanges.find((change) => changeStatus(state, change) === 'awaiting-director')

const renderPending = (state) => {
  const { t, number, rule, count } = eligibilityText(state)
  const change = pendingChange(state)
  const proposal = change && state.proposals.find((item) => item.id === change.proposalId)
  if (!proposal) return html`<div class="card" data-eligibility-pending="none"><h3>${t('pending.title')}</h3><p class="small muted">${t('pending.none')}</p></div>`
  const effect = proposal.impact || {}
  const limit = /^\d+(?:\.\d+)?/.exec(String(effect['limit on newly at risk'] ?? ''))
  return html`<div class="card" data-eligibility-pending="${proposal.id}">
    <h3>${t('pending.title')}</h3>
    <p>${t('pending.rule', { rule: rule(change.rule) })}</p>
    <p class="small muted">${t('pending.intro')}</p>
    ${impactRows(t, count, { considered: effect['students considered'], before: effect['at risk now'], after: effect['at risk under the change'], newlyAtRisk: effect['newly at risk'], newlyClear: effect['newly clear'] })}
    <p class="small muted">${t('pending.basis', { count: number(SMALL_COUNT) })}</p>
    ${limit && html`<p class="small muted">${t('pending.limit', { pct: number(Number(limit[0])) })}</p>`}
    ${state.role === 'aid-director' && html`<button type="button" class="btn" data-action="navigate" data-route="inbox">${t('pending.open')}</button>`}
  </div>`
}

const REVIEW_STATUSES = ['warning', 'suspended', 'plan-in-progress', 'appeal-pending']

export const renderEligibility = (state) => {
  const rule = currentRule(state)
  const reviews = eligibilityData().reviewSummary()
  const reviewer = state.role === 'aid-reviewer'
  const { t, number, rule: ruleLine, count } = eligibilityText(state)
  const statuses = Object.entries(reviews.byStatus)
  const masked = statuses.some(([, value]) => value > 0 && value < SMALL_COUNT)
  return html`<section aria-labelledby="elig-h" data-eligibility>
    <h1 id="elig-h">${t('title')}</h1>
    ${pausedNote(state)}
    ${errorsOf(state.eligibilityRuleErrors)}
    <div class="card" data-eligibility-force>
      <h3>${t('force.title')}</h3>
      <p>${ruleLine(rule)}</p>
      <p class="small muted" data-eligibility-caution>${t('force.caution')}</p>
    </div>
    <div class="card" data-eligibility-reviews>
      <h3>${t('reviews.title')}</h3>
      <p data-reviews-total>${t('reviews.total', { count: reviews.total })}</p>
      <dl class="impact">
        ${statuses.map(([status, value]) => html`<div data-review-status="${status}"><dt>${REVIEW_STATUSES.includes(status) ? t(`status.${status}`) : status}</dt><dd>${count(value)}</dd>${REVIEW_STATUSES.includes(status) && html`<dd class="small muted">${t(`status.${status}.def`)}</dd>`}</div>`)}
      </dl>
      <p class="small muted">${masked ? t('reviews.floor', { count: number(SMALL_COUNT) }) : t('reviews.sum')}</p>
      <p class="small muted" data-reviews-private>${t('reviews.private')}</p>
      <p class="small muted">${t('reviews.trend')}</p>
    </div>
    ${renderPending(state)}
    ${reviewer ? html`<form class="card" data-form="eligibility-rule">
      <h3>${t('propose.title')}</h3>
      <div class="fields">
        <div class="field"><label for="elig-gpa">${t('propose.gpa')}</label>
          <input id="elig-gpa" name="minGpa" type="number" min="${ELIGIBILITY_RULE_LIMITS.minGpa.min}" max="${ELIGIBILITY_RULE_LIMITS.minGpa.max}" step="0.05" value="${rule.minGpa}" /></div>
        <div class="field"><label for="elig-pace">${t('propose.pace')}</label>
          <input id="elig-pace" name="minPace" type="number" min="${ELIGIBILITY_RULE_LIMITS.minPace.min}" max="${ELIGIBILITY_RULE_LIMITS.minPace.max}" step="1" value="${rule.minPace}" /></div>
      </div>
      <p class="small muted">${t('propose.gate', { pct: number(state.impactGate.maxNewlyAtRiskPct) })}</p>
      <div class="row">
        ${button({ label: t('propose.preview'), type: 'submit', name: 'intent', value: 'preview' })}
        ${button({ label: t('propose.send'), kind: 'primary', type: 'submit', name: 'intent', value: 'send' })}
      </div>
    </form>
    ${renderPreview(state)}` : ''}
    <div class="card"><h3>${t('changes.title')}</h3>${renderChanges(state)}</div>
  </section>`
}

export const renderImpactGate = (state) => {
  const gate = state.impactGate
  const director = state.role === 'aid-director'
  const messages = createMessages(IMPACT_GATE_MESSAGES, state.preferences || {})
  const t = (id, values) => messages.message(id, values)
  const number = (value, options) => new Intl.NumberFormat(messages.locale, options).format(value)
  const when = (value) => new Intl.DateTimeFormat(messages.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: state.preferences?.timeZone || 'UTC' }).format(new Date(value))
  const max = number(IMPACT_GATE_CEILING)
  const rule = eligibilityText(state).rule
  // The limit as a number of students: the whole students a share of those with coursework allows.
  const considered = eligibilityData().simulate(currentRule(state), currentRule(state)).considered
  const allowed = (pct) => Math.floor((pct / 100) * considered)
  const draftText = state.impactGateDraft
  const draft = draftText === null || draftText === '' ? Number.NaN : Number(draftText)
  const shown = draftText ?? gate.maxNewlyAtRiskPct
  const latest = director ? null : latestGateResult(state)
  const noteCount = (value) => (typeof value === 'number' ? (value > 0 && value < SMALL_COUNT ? t('count.floor', { count: number(SMALL_COUNT) }) : number(value)) : t('count.floor', { count: number(SMALL_COUNT) }))
  const noteValues = (item) => ({ gpa: number(item.rule.minGpa, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), pace: number(item.rule.minPace), count: noteCount(item.newlyAtRisk), pct: number(item.limitPct) })
  return html`<section aria-labelledby="gate-h" data-impact-gate>
    <h1 id="gate-h">${t('title')}</h1>
    ${pausedNote(state)}
    ${state.impactGateError && html`<div class="notice notice--warn" role="alert" data-gate-error="${state.impactGateError}"><p>${t(`error.${state.impactGateError}`, { max })}</p></div>`}
    ${director ? html`<p>${t('intro')}</p>
      <button type="button" class="btn" data-action="navigate" data-route="eligibility">${t('intro.link')}</button>
      <div class="card" data-gate-current>
        <h3>${t('current.title')}</h3>
        <p data-gate-value>${t('current.value', { pct: number(gate.maxNewlyAtRiskPct) })}</p>
        <p class="small muted" data-gate-setby>${state.impactGateSet ? t('current.setBy', { who: state.impactGateSet.by, when: when(state.impactGateSet.at) }) : t('current.start')}</p>
        <p class="small muted" data-gate-headcount>${t('current.headcount', { count: allowed(gate.maxNewlyAtRiskPct), total: number(considered) })}</p>
        <p class="small muted">${t('current.applies')}</p>
      </div>
      <form class="card" data-form="impact-gate" novalidate>
        <div class="fields">
          <div class="field"><label for="gate-pct">${t('field.label')}</label>
            <input id="gate-pct" name="maxNewlyAtRiskPct" type="number" min="0" max="${IMPACT_GATE_CEILING}" step="0.5" value="${shown}" data-change="impact-gate-draft" /></div>
        </div>
        <p class="small muted">${t('field.help', { max })}</p>
        ${Number.isFinite(draft) && draft >= 0 && draft <= IMPACT_GATE_CEILING && html`<p data-gate-typed aria-live="polite">${t('field.headcount', { count: allowed(draft), total: number(considered) })}</p>`}
        ${Number.isFinite(draft) && draft > IMPACT_GATE_CEILING && html`<p data-gate-typed="over" aria-live="polite">${t('field.over', { max })}</p>`}
        <p class="small muted">${t('field.recorded')}</p>
        ${button({ label: t('field.save'), kind: 'primary', type: 'submit' })}
      </form>
      <div class="card" data-gate-checks>
        <h3>${t('checks.title')}</h3>
        ${state.impactGateChecks.length === 0
          ? html`<p class="small muted">${t('checks.none')}</p>`
          : html`<ul class="plain">${state.impactGateChecks.map((item) => html`<li data-check="${item.id}" data-outcome="${item.outcome}"><div class="row row--between"><span>${rule(item.rule)}</span>${statusPill({ label: t(`checks.${item.outcome}`), tone: item.outcome === 'passed' ? 'ok' : 'warn' })}</div>
            <span class="small muted">${t('checks.detail', { count: typeof item.newlyAtRisk === 'number' && !(item.newlyAtRisk > 0 && item.newlyAtRisk < SMALL_COUNT) ? number(item.newlyAtRisk) : toHtml(t('count.floor', { count: number(SMALL_COUNT) })), pct: number(item.limitPct), when: when(item.at) })}</span></li>`)}</ul>`}
      </div>
      <div class="card" data-gate-notes>
        <h3>${t('notes.title')}</h3>
        ${state.impactGateNotes.length === 0
          ? html`<p class="small muted">${t('notes.none')}</p>`
          : html`<ul class="plain">${state.impactGateNotes.map((note) => html`<li data-note="${note.id}"><span class="small muted">${t('notes.from', { who: note.by, when: when(note.at) })}</span><p>${t('note.body', noteValues(note))}</p></li>`)}</ul>`}
      </div>`
      : html`<div class="card">
        <h3>${t('reviewer.title')}</h3>
        <p data-gate-limit>${t('reviewer.value', { pct: number(gate.maxNewlyAtRiskPct) })}</p>
        <p class="small muted">${t('reviewer.note')}</p>
      </div>
      <div class="card" data-gate-define>
        <h3>${t('define.title')}</h3>
        <p>${t('define.atRisk')}</p>
        <p data-gate-base>${t('define.base', { total: number(considered) })}</p>
        <p class="small muted">${t('define.floor', { count: number(SMALL_COUNT) })}</p>
        <p class="small muted" data-gate-setby>${state.impactGateSet ? t('define.setBy', { who: state.impactGateSet.by, when: when(state.impactGateSet.at) }) : t('define.start')}</p>
      </div>
      ${latest ? html`<div class="card" data-gate-fit="${latest.fits ? 'fits' : 'over'}" aria-live="polite">
        <h3>${t('fit.title')}</h3>
        <p class="small muted">${t(`fit.${latest.source}`)}${latest.at && html` ${t('fit.checkedOn', { when: when(latest.at) })}`}</p>
        <p>${t('fit.thresholds', { gpa: number(latest.rule.minGpa, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), pace: number(latest.rule.minPace) })}</p>
        <p data-gate-modeled>${t('fit.modeled', { count: noteCount(latest.newlyAtRisk), pct: number(latest.limitPct), total: number(latest.considered ?? considered) })}</p>
        <p>${statusPill({ label: t(latest.fits ? 'fit.within' : 'fit.over'), tone: latest.fits ? 'ok' : 'warn' })}</p>
      </div>
      ${!latest.fits && html`<div class="card" data-gate-note>
        <h3>${t('note.title')}</h3>
        <p class="small muted">${t('note.intro')}</p>
        <blockquote data-gate-note-text>${t('note.body', noteValues(latest))}</blockquote>
        ${state.impactGateNoteStage === 'confirm'
          ? html`<p role="alert" data-gate-note-confirm>${t('note.confirm', { pct: number(latest.limitPct) })}</p>
            <div class="row">${button({ label: t('note.yes'), kind: 'primary', data: { action: 'gate-note-send' } })}${button({ label: t('note.cancel'), data: { action: 'gate-note-cancel' } })}</div>`
          : button({ label: t('note.send'), kind: 'primary', data: { action: 'gate-note-ask' } })}
      </div>`}`
      : html`<div class="card"><p class="small muted" data-gate-fit="none">${t('fit.none')}</p></div>`}
      ${state.impactGateNotes.length > 0 && html`<p class="small muted" data-gate-note-sent role="status">${t('note.sent')}</p>`}`}
  </section>`
}

/**
 * The receivable summary. Ageing and trend are drawn only when the summary carries them (the server supplies them);
 * otherwise the screen says they are not supplied. Counts under the small-count limit are a floor; no account is named.
 */
export const renderAccountsSummary = (state, summary) => {
  const messages = createMessages(ACCOUNTS_MESSAGES, state.preferences || {})
  const t = (id, values) => messages.message(id, values)
  const number = (value, options) => new Intl.NumberFormat(messages.locale, options).format(value)
  const money = (cents) => new Intl.NumberFormat(messages.locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(cents / 100)
  const signed = (value) => number(value, { signDisplay: 'exceptZero' })
  const signedMoney = (cents) => new Intl.NumberFormat(messages.locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 0, signDisplay: 'exceptZero' }).format(cents / 100)
  const count = (value) => (value > 0 && value < SMALL_COUNT ? toHtml(t('count.floor', { count: number(SMALL_COUNT) })) : number(value))
  const rows = [
    ['owing', count(summary.accountsOwing), 'plan-check'], ['total', money(summary.outstandingCents), null], ['plans', count(summary.activePlans), 'plan-check'],
    ['eligible', count(summary.eligibleForPlan), 'plan-check'], ['below', count(summary.belowMinimum), 'plan-check'], ['aid', count(summary.verificationPending), 'reconciliation'],
  ]
  const ageing = Array.isArray(summary.ageing) && summary.ageing.length > 0 ? summary.ageing : null
  const trend = summary.trend && Number.isFinite(summary.trend.accountsOwing) && Number.isFinite(summary.trend.outstandingCents) ? summary.trend : null
  const bucket = (item) => (item.toDays === null || item.toDays === undefined ? t('ageing.over', { from: number(item.fromDays) }) : t('ageing.range', { from: number(item.fromDays), to: number(item.toDays) }))
  const terms = state.planTerms
  const termValues = { floor: money(terms.minBalanceCents), installments: number(terms.maxInstallments), eligible: count(summary.eligibleForPlan), below: count(summary.belowMinimum) }
  return html`<section aria-labelledby="acct-h" data-accounts>
    <h1 id="acct-h">${t('title')}</h1>
    ${pausedNote(state)}
    <p>${t('intro')}</p>
    <div class="card" data-accounts-balances>
      <h3>${t('balances.title')}</h3>
      <dl class="impact">
        ${rows.map(([id, value]) => html`<div data-count="${id}"><dt>${t(`${id}.label`)}</dt><dd>${value}</dd></div>`)}
      </dl>
      <ul class="plain" data-accounts-links>
        ${rows.filter((row) => row[2]).map(([id, , route]) => html`<li><button type="button" class="btn" data-action="navigate" data-route="${route}" data-count-link="${id}">${t(`${id}.link`)}</button></li>`)}
      </ul>
      <p class="small muted">${t('link.reason')}</p>
    </div>
    <div class="card" data-accounts-terms>
      <h3>${t('terms.title')}</h3>
      <p>${t('terms.now', termValues)}</p>
      <p class="small muted">${t('terms.effect')}</p>
      <button type="button" class="btn" data-action="navigate" data-route="plan-terms">${t('terms.link')}</button>
    </div>
    <div class="card" data-accounts-ageing>
      <h3>${t('ageing.title')}</h3>
      ${ageing ? html`<ul class="plain">${ageing.map((item) => html`<li data-bucket="${item.fromDays}"><strong>${bucket(item)}</strong> <span class="small muted">${t('ageing.row', { accounts: count(item.accounts), total: money(item.cents) })}</span></li>`)}</ul>` : html`<p class="small muted" data-unsupplied="ageing">${t('ageing.none')}</p>`}
    </div>
    <div class="card" data-accounts-trend>
      <h3>${t('trend.title')}</h3>
      ${trend ? html`<p>${t('trend.last', { accounts: count(trend.accountsOwing), total: money(trend.outstandingCents) })}</p>
        <p data-trend-change>${t('trend.change', { accounts: signed(summary.accountsOwing - trend.accountsOwing), total: signedMoney(summary.outstandingCents - trend.outstandingCents) })}</p>` : html`<p class="small muted" data-unsupplied="trend">${t('trend.none')}</p>`}
    </div>
    <div class="card" data-accounts-answers aria-live="polite">
      <h3>${t('answers.title')}</h3>
      <h4>${t('answers.moved.q')}</h4>
      <p>${trend ? t('answers.moved.yes', { accounts: signed(summary.accountsOwing - trend.accountsOwing), total: signedMoney(summary.outstandingCents - trend.outstandingCents) }) : t('answers.moved.none')}</p>
      <h4>${t('answers.plan.q')}</h4>
      <p>${t('answers.plan.a', termValues)}</p>
      <p class="small muted">${t('answers.note')}</p>
    </div>
  </section>`
}

export const renderAccounts = (state) => renderAccountsSummary(state, financeData().receivables(state.planTerms))

export const renderPlanTerms = (state) => {
  const messages = createMessages(PLAN_TERMS_MESSAGES, state.preferences || {})
  const formats = createFormatters(state.preferences || {})
  const t = (id, values) => messages.message(id, values)
  const number = (value) => new Intl.NumberFormat(formats.locale).format(value)
  const money = (cents) => new Intl.NumberFormat(formats.locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(cents / 100)
  const when = (value) => new Intl.DateTimeFormat(formats.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: formats.timeZone }).format(new Date(value))
  const { maxInstallments: count, minBalanceCents: floor } = PLAN_TERM_LIMITS
  const terms = state.planTerms
  const draft = state.planTermsDraft
  const typed = draft ? termsFromFields(draft) : terms
  const issues = draft ? planTermIssues(typed) : []
  const finance = financeData()
  const limits = { min: number(count.min), max: number(count.max) }
  const preview = draft && issues.length === 0 ? finance.termsImpact(terms, typed) : null
  const impact = preview || finance.termsImpact(DEFAULT_PLAN_TERMS, terms)
  const bands = balanceBands(finance)
  const total = bands.reduce((sum, band) => sum + band.accounts, 0)
  const marked = bandOf(bands, issues.length === 0 ? typed.minBalanceCents : terms.minBalanceCents)
  const counted = (value) => (value > 0 && value < SMALL_COUNT ? t('count.floor', { count: number(SMALL_COUNT) }) : number(value))
  const range = (band) => band.toCents === null ? t('range.from', { from: money(band.fromCents) }) : band.fromCents === 0 ? t('range.under', { to: money(band.toCents) }) : t('range.between', { from: money(band.fromCents), to: money(band.toCents - 100) })
  const last = state.planTermsChanges[0]
  return html`<section aria-labelledby="terms-h" data-plan-terms>
    <h1 id="terms-h">${t('title')}</h1>
    ${pausedNote(state)}
    ${issues.length > 0 && html`<div class="notice notice--warn" role="alert" data-terms-issues><ul class="plain">${issues.map((code) => html`<li data-terms-issue="${code}">${t(`issue.${code}`, { ...limits, max: code === 'balance-over' ? money(floor.max) : limits.max, min: code === 'balance-invalid' ? money(floor.min) : limits.min })}</li>`)}</ul></div>`}
    <p>${t('intro')}</p>
    <div class="card" data-terms-current>
      <h3>${t('current.title')}</h3>
      <p data-terms-value>${t('current.value', { count: terms.maxInstallments, floor: money(terms.minBalanceCents) })}</p>
      <p class="small muted" data-terms-setby>${last ? t('current.setBy', { who: last.by, when: when(last.at) }) : t('current.start')}</p>
    </div>
    <form class="card" data-form="plan-terms" novalidate>
      <h3>${t('form.title')}</h3>
      <div class="fields">
        <div class="field"><label for="terms-count">${t('field.count')}</label>
          <input id="terms-count" name="maxInstallments" type="number" inputmode="numeric" min="${count.min}" max="${count.max}" step="1" value="${draft ? draft.maxInstallments : terms.maxInstallments}" data-change="plan-terms-draft" />
          <p class="small muted">${t('field.countHelp', limits)}</p></div>
        <div class="field"><label for="terms-floor">${t('field.floor')}</label>
          <input id="terms-floor" name="minBalance" type="number" inputmode="decimal" min="${floor.min / 100}" max="${floor.max / 100}" step="10" value="${draft ? draft.minBalance : terms.minBalanceCents / 100}" data-change="plan-terms-draft" />
          <p class="small muted">${t('field.floorHelp', { min: money(floor.min), max: money(floor.max) })}</p></div>
        <div class="field"><label for="terms-reason">${t('field.reason')}</label>
          <input id="terms-reason" name="reason" type="text" maxlength="200" value="${draft?.reason ?? ''}" data-change="plan-terms-draft" />
          <p class="small muted">${t('field.reasonHelp')}</p></div>
      </div>
      <p class="small muted">${t('field.recorded')}</p>
      ${button({ label: t('field.save'), kind: 'primary', type: 'submit' })}
    </form>
    <div class="card" data-terms-effect="${preview ? 'preview' : issues.length > 0 ? 'refused' : 'saved'}" aria-live="polite">
      <h3>${t('effect.title')}</h3>
      ${issues.length > 0
        ? html`<p>${t('issue.preview')}</p>`
        : html`<p data-terms-sentence>${t(preview ? 'effect.preview' : 'effect.saved', { considered: impact.accountsConsidered, after: impact.after, before: impact.before })}</p>
          ${preview && html`<p data-terms-delta>${preview.change === 0 ? t('effect.same') : t(preview.change > 0 ? 'effect.more' : 'effect.fewer', { count: Math.abs(preview.change) })}</p>`}`}
      <p class="small muted">${t('effect.basis')}</p>
    </div>
    <div class="card" data-terms-chart>
      <h3>${t('chart.title')}</h3>
      <div class="table-wrap"><table><caption>${t('chart.caption')}</caption>
        <thead><tr><th scope="col">${t('chart.range')}</th><th scope="col">${t('chart.accounts')}</th><th scope="col">${t('chart.bar')}</th></tr></thead>
        <tbody>${bands.map((band, index) => html`<tr data-band="${band.fromCents}"${index === marked ? html` data-band-marked` : ''}>
          <th scope="row">${range(band)}${index === marked && html`<br /><strong class="small">${t('chart.marked')}</strong>`}</th>
          <td>${counted(band.accounts)}</td>
          <td><meter min="0" max="${Math.max(total, 1)}" value="${band.accounts}" aria-label="${t('chart.barLabel', { count: band.accounts, range: toHtml(range(band)) })}"></meter></td></tr>`)}</tbody></table></div>
      <p class="small muted">${t('chart.note', { count: number(SMALL_COUNT) })}</p>
    </div>
    <div class="card" data-terms-history>
      <h3>${t('history.title')}</h3>
      ${state.planTermsChanges.length === 0
        ? html`<p class="small muted" data-terms-history-none>${t('history.none')}</p>`
        : html`<ul class="plain">${state.planTermsChanges.map((change) => html`<li data-change="${change.id}"><span>${t('history.change', { who: change.by, when: when(change.at), beforeCount: number(change.before.maxInstallments), afterCount: number(change.after.maxInstallments), beforeFloor: money(change.before.minBalanceCents), afterFloor: money(change.after.minBalanceCents) })}</span>${change.reason && html`<br /><span class="small muted">${t('history.reason', { reason: change.reason })}</span>`}</li>`)}</ul>`}
    </div>
    <div class="card" data-terms-approval>
      <h3>${t('approval.title')}</h3>
      <p>${t('approval.body')}</p>
    </div>
    <div class="card" data-terms-assistant>
      <h3>${t('assistant.title')}</h3>
      <p class="small muted">${t('assistant.body')}</p>
    </div>
  </section>`
}

/** The figures of one run kept to compare the next with: how many accounts each check affects, and the amount. */
export const reconciliationSnapshot = (result, at) => ({ at, asOf: result.asOf, accountsWithExceptions: result.accountsWithExceptions, byKind: Object.fromEntries(Object.entries(result.byKind).map(([kind, item]) => [kind, { accounts: item.accounts, differenceCents: item.differenceCents }])) })

/**
 * `source.result` lets the caller pass the figures the server returned; otherwise they are read from the demonstration
 * finance service. The accounts themselves are never shown here: a check with accounts leads to the reason-gated check.
 */
export const renderReconciliation = (state, { result = financeData().reconciliation() } = {}) => {
  const messages = createMessages(RECONCILIATION_MESSAGES, state.preferences || {})
  const formats = createFormatters(state.preferences || {})
  const t = (id, values) => messages.message(id, values)
  const number = (value) => new Intl.NumberFormat(formats.locale).format(value)
  const money = (cents) => new Intl.NumberFormat(formats.locale, { style: 'currency', currency: 'USD' }).format(cents / 100)
  const when = (value) => new Intl.DateTimeFormat(formats.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: formats.timeZone }).format(new Date(value))
  const { ledger } = result
  const run = state.reconciliationRun
  const previous = run?.previous ?? null
  const mismatches = MISMATCH_KINDS.reduce((sum, kind) => sum + result.byKind[kind].accounts, 0)
  const change = (kind) => {
    if (!previous) return null
    const delta = result.byKind[kind].accounts - (previous.byKind[kind]?.accounts ?? 0)
    return delta === 0 ? t('change.flat') : t(delta > 0 ? 'change.up' : 'change.down', { count: Math.abs(delta) })
  }
  const row = (kind) => {
    const item = result.byKind[kind]
    return html`<tr data-kind="${kind}" data-accounts="${item.accounts}">
      <th scope="row" data-check-label>${t(`kind.${kind}.label`)}</th>
      <td data-check-count>${number(item.accounts)}</td>
      <td data-check-amount>${money(item.differenceCents)}</td>
      <td data-check-meaning>${t(`kind.${kind}.meaning`)}</td>
      ${previous ? html`<td data-check-change>${change(kind)}</td>` : ''}
      <td data-check-next>${item.accounts > 0 ? html`${t(`kind.${kind}.next`)}<br /><button type="button" class="ds-button ds-button--secondary" data-action="navigate" data-route="plan-check" data-count-link="${kind}">${t('check.open')}</button>` : t('check.none')}</td>
    </tr>`
  }
  const table = (kinds, caption) => html`<div class="table-wrap"><table><caption>${t(caption)}</caption>
    <thead><tr><th scope="col">${t('col.check')}</th><th scope="col">${t('col.accounts')}</th><th scope="col">${t('col.amount')}</th><th scope="col">${t('col.meaning')}</th>${previous ? html`<th scope="col">${t('col.change')}</th>` : ''}<th scope="col">${t('col.next')}</th></tr></thead>
    <tbody>${kinds.map(row)}</tbody></table></div>`
  return html`<section aria-labelledby="recon-h" data-reconciliation>
    <h1 id="recon-h">${t('title')}</h1>
    ${pausedNote(state)}
    <p>${t('intro')}</p>
    <div class="card" data-recon-asof>
      <h3>${t('asof.title')}</h3>
      <p data-recon-asof-value>${result.asOf && Number.isFinite(Date.parse(result.asOf)) ? t('asof.value', { when: when(result.asOf) }) : ''}</p>
      ${run && html`<p class="small muted" data-recon-refreshed aria-live="polite">${t('asof.refreshed', { when: when(run.current.at) })}</p>`}
      <p class="small muted">${t('asof.help')}</p>
      ${button({ label: t('asof.refresh'), data: { action: 'reconciliation-refresh' } })}
      <p class="small muted" data-recon-compared>${previous ? (previous.at ? t('change.compared', { when: when(previous.at) }) : t('change.comparedOpen')) : t('change.none')}</p>
    </div>
    <div class="card" data-recon-ledger>
      <h3>${t('ledger.title')}</h3>
      <dl class="impact">
        <div><dt>${t('ledger.accounts')}</dt><dd>${number(result.accounts)}</dd></div>
        <div><dt>${t('ledger.exceptions')}</dt><dd>${number(result.accountsWithExceptions)}</dd></div>
        <div><dt>${t('ledger.charges')}</dt><dd>${money(ledger.chargesCents)}</dd></div>
        <div><dt>${t('ledger.aid')}</dt><dd>${money(ledger.aidCents)}</dd></div>
        <div><dt>${t('ledger.payments')}</dt><dd>${money(ledger.paymentsCents)}</dd></div>
        <div><dt>${t('ledger.balance')}</dt><dd>${money(ledger.balanceCents)}</dd></div>
      </dl>
      <p class="small muted">${t('ledger.balanceHelp')}</p>
    </div>
    <div class="card" data-recon-checks>
      <h3>${t('checks.title')}</h3>
      ${result.awardsChecked ? (mismatches === 0 && html`<p data-recon-agree role="status">${t('all.agree')}</p>`) : html`<p class="small muted" data-recon-skipped>${t('awards.skipped')}</p>`}
      ${table(MISMATCH_KINDS, 'checks.caption')}
      <p class="small muted">${t('check.openNote')}</p>
    </div>
    <div class="card" data-recon-review>
      <h3>${t('review.title')}</h3>
      ${table(REVIEW_KINDS, 'review.caption')}
    </div>
    <p class="small muted">${t('scope')}</p>
    <div class="card" data-recon-assistant>
      <h3>${t('assistant.title')}</h3>
      <p class="small muted">${t('assistant.body')}</p>
    </div>
  </section>`
}

export const renderPlanCheck = (state) => {
  const check = state.planCheck
  const messages = createMessages(PLAN_CHECK_MESSAGES, state.preferences || {})
  const t = (id, values) => messages.message(id, values)
  const number = (value, options) => new Intl.NumberFormat(messages.locale, options).format(value)
  const money = (cents) => new Intl.NumberFormat(messages.locale, { style: 'currency', currency: 'USD', maximumFractionDigits: cents % 100 === 0 ? 0 : 2, minimumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100)
  const day = (iso) => new Intl.DateTimeFormat(messages.locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(iso))
  const terms = state.planTerms
  const draft = state.planCheckDraft
  const balanceValue = draft ? draft.balance : check ? String(check.balanceCents / 100) : ''
  const countValue = draft ? draft.installments : check && check.requested !== null ? String(check.requested) : String(terms.maxInstallments)
  const typed = { balance: draft ? draft.balance : '', installments: draft ? draft.installments : '' }
  const invalid = planInputErrors(typed, { requireAll: state.planCheckErrors.includes('rejected') })
  const errorText = (field) => t(`error.${field}.${invalid[field]}`, { max: field === 'balance' ? money(PLAN_CHECK_LIMITS.maxBalanceDollars * 100) : number(PLAN_CHECK_LIMITS.maxInstallments) })
  const advice = check ? planAdvice(check) : null
  const at = check ? check.terms : terms
  const ruleValues = (code) => ({ floor: money(at.minBalanceCents), max: number(at.maxInstallments), balance: money(check.balanceCents), count: check.requested === null ? t('result.count.unknown') : number(check.requested) })
  return html`<section aria-labelledby="check-h" data-plan-check>
    <h1 id="check-h">${t('title')}</h1>
    ${pausedNote(state)}
    ${state.planCheckErrors.includes('rejected') && html`<div class="notice notice--warn" role="alert" data-plan-error="rejected"><p>${t('error.rejected', { maxBalance: money(PLAN_CHECK_LIMITS.maxBalanceDollars * 100) })}</p></div>`}
    <p>${t('intro')}</p>
    <p data-plan-terms>${t('terms.now', { floor: money(terms.minBalanceCents), max: number(terms.maxInstallments) })}</p>
    <button type="button" class="btn" data-action="navigate" data-route="plan-terms">${t('terms.link')}</button>
    <form class="card" data-form="plan-check-sentence">
      <div class="field"><label for="check-sentence">${t('sentence.label')}</label>
        <input id="check-sentence" name="sentence" type="text" maxlength="300" value="${draft ? draft.sentence : ''}" aria-describedby="check-sentence-help" /></div>
      <p id="check-sentence-help" class="small muted">${t('sentence.help')}</p>
      ${button({ label: t('sentence.fill'), type: 'submit' })}
      ${state.planCheckNote && html`<p role="status" data-sentence-note="${state.planCheckNote}">${t(state.planCheckNote === 'filled' ? 'sentence.filled' : 'sentence.none')}</p>`}
    </form>
    <form class="card" data-form="plan-check" novalidate>
      <h2>${t('form.title')}</h2>
      <div class="fields">
        <div class="field"><label for="check-balance">${t('balance.label')}</label>
          <input id="check-balance" name="balance" type="number" min="0" max="${PLAN_CHECK_LIMITS.maxBalanceDollars}" step="1" value="${balanceValue}" data-change="plan-check-draft"${invalid.balance ? html` aria-invalid="true" aria-describedby="check-balance-error"` : ''} /></div>
        ${invalid.balance && html`<p id="check-balance-error" class="notice notice--warn" role="alert" data-input-error="balance">${errorText('balance')}</p>`}
        <div class="field"><label for="check-count">${t('installments.label')}</label>
          <input id="check-count" name="installments" type="number" min="0" max="${PLAN_CHECK_LIMITS.maxInstallments}" step="1" value="${countValue}" data-change="plan-check-draft"${invalid.installments ? html` aria-invalid="true" aria-describedby="check-count-error"` : ''} /></div>
        ${invalid.installments && html`<p id="check-count-error" class="notice notice--warn" role="alert" data-input-error="installments">${errorText('installments')}</p>`}
      </div>
      ${button({ label: t('submit'), kind: 'primary', type: 'submit' })}
    </form>
    <div role="status" aria-live="polite" aria-atomic="true" data-plan-result>${check && html`<div class="card" data-plan-result-card="${check.fits ? 'fits' : 'nofit'}">
      <div class="row row--between"><h2>${t('result.title')}</h2>${statusPill({ label: t(check.fits ? 'result.fits' : 'result.nofit'), tone: check.fits ? 'ok' : 'warn' })}</div>
      <p>${t(check.fits ? 'result.summary.fits' : 'result.summary.nofit', { balance: money(check.balanceCents), count: check.requested === null ? t('result.count.unknown') : number(check.requested) })}</p>
      <h3>${t('rule.title')}</h3>
      <ul class="plain" data-plan-rules>${advice.rules.map((code) => html`<li data-rule="${code}">${t(`rule.${code}`, ruleValues(code))}${check.fits ? '' : html` <span class="small muted">${t(`reason.${code}`)}</span>`}</li>`)}</ul>
      ${!check.fits && html`<h3>${t('change.title')}</h3>
        <ul class="plain" data-plan-changes>${advice.rules.map((code) => html`<li>${t(`change.${code}`, ruleValues(code))}</li>`)}</ul>
        <h3>${t('near.title')}</h3>
        ${advice.option
          ? html`<p data-plan-option>${t('near.option', { count: number(advice.option.installments), each: money(advice.option.eachCents) })}</p>
            <p class="small muted">${t('near.note')}</p>
            ${button({ label: t('near.use'), data: { action: 'plan-check-use', installments: String(advice.option.installments) } })}`
          : html`<p data-plan-option="none">${t('near.none')}</p>`}`}
      ${check.fits && html`<h3>${t('schedule.title')}</h3>
        <ol class="plain" data-plan-schedule>${check.schedule.map((item) => html`<li class="row row--between"><span>${item.dueOn ? t('schedule.row', { number: number(item.number), date: day(item.dueOn) }) : t('schedule.rowNoDate', { number: number(item.number) })}</span><span>${money(item.amountCents)}</span></li>`)}</ol>
        <p class="small muted">${t('schedule.note', { days: number(INSTALLMENT_INTERVAL_DAYS) })}</p>`}
    </div>`}</div>
  </section>`
}

export { renderDisbursement } from './disbursement-view.js'

export { renderMultiYear } from './aid-years.js'

/**
 * The terms come from the institution policy data. The policy data names no source document or effective date for a
 * term, so each shows as not supplied unless the caller passes `{ terms, provenance }` from the server:
 * { timeframe, requirements: { [id]: ... }, renewalTerms: { [award]: ... } }, each { source?, effectiveFrom? }.
 */
export const renderAidTerms = (state, { terms = AID_TERMS, provenance = {} } = {}) => {
  const { timeframe, requirements, renewalTerms } = terms
  const { maxAttemptedCredits: limit } = SAP_TERM_LIMITS
  const messages = createMessages(AID_TERMS_MESSAGES, state.preferences || {})
  const formats = createFormatters(state.preferences || {})
  const number = (value, options) => new Intl.NumberFormat(formats.locale, options).format(value)
  const day = (value) => new Intl.DateTimeFormat(formats.locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value))
  const t = (id, values) => messages.message(id, values)
  const awards = Object.entries(renewalTerms)
  const origin = (entry) => html`<p class="small muted" data-term-source>${entry?.source ? t('term.source', { source: entry.source }) : t('term.sourceNone')}</p>
    <p class="small muted" data-term-effective>${entry?.effectiveFrom ? t('term.effective', { date: day(entry.effectiveFrom) }) : t('term.effectiveNone')}</p>`
  const measure = (item) => t(`requirement.${item.source.kind}`, { name: item.source.counterId || item.source.tier || item.source.metric })
  return html`<section aria-labelledby="terms-aid-h" data-aid-terms>
    <h1 id="terms-aid-h">${t('title')}</h1>
    ${pausedNote(state)}
    <p>${t('intro')}</p>
    <p class="small muted">${t('terms.noStudents')}</p>
    ${plainRuleCard(state, terms)}
    <div class="card" data-term="timeframe">
      <h3>${t('timeframe.title')}</h3>
      ${timeframe
        ? html`<p data-term-value>${t('timeframe.set', { credits: number(timeframe.maxAttemptedCredits) })}</p>${origin(provenance.timeframe)}`
        : html`<p data-term-value="unset"><strong>${t('timeframe.unset')}</strong></p><p data-term-consequence>${t('timeframe.consequence')}</p>`}
      <p class="small muted" data-term-where>${t('timeframe.where', { min: number(limit.min), max: number(limit.max) })}</p>
      <p class="small muted" data-term-help>${t('timeframe.help')}</p>
    </div>
    <div class="card" data-term="requirements">
      <h3>${t('requirements.title')}</h3>
      <p data-term-skipped>${t('requirements.skipped')}</p>
      ${requirements.length
        ? html`<ul class="plain">${requirements.map((item) => html`<li data-requirement="${item.id}">${t(`requirement.${item.operator}`, { label: item.label || item.id, value: number(item.value) })}<br /><span class="small muted">${measure(item)}</span>${origin(provenance.requirements?.[item.id])}</li>`)}</ul>`
        : html`<p data-term-value="unset"><strong>${t('requirements.unset')}</strong></p><p data-term-consequence>${t('requirements.consequence')}</p>`}
      <p class="small muted" data-term-where>${t('requirements.where', { max: number(SAP_TERM_LIMITS.requirements.max) })}</p>
      <p class="small muted" data-term-help>${t('requirements.help')}</p>
    </div>
    <div class="card" data-term="renewal">
      <h3>${t('renewal.title')}</h3>
      ${awards.length
        ? html`<div class="table-wrap"><table><caption>${t('renewal.caption')}</caption><thead><tr><th scope="col">${t('renewal.award')}</th><th scope="col">${t('renewal.gpa')}</th><th scope="col">${t('renewal.pace')}</th></tr></thead><tbody>${awards.map(([name, award]) => html`<tr data-award="${name}"><th scope="row">${name}</th><td>${award.minGpa === undefined ? t('renewal.inherit') : number(award.minGpa, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td><td>${award.minPace === undefined ? t('renewal.inherit') : t('renewal.percent', { value: number(award.minPace) })}</td></tr>`)}</tbody></table></div>
          ${awards.map(([name]) => html`<div data-award-origin="${name}">${origin(provenance.renewalTerms?.[name])}</div>`)}`
        : html`<p data-term-value="unset"><strong>${t('renewal.unset')}</strong></p><p data-term-consequence>${t('renewal.consequence')}</p>`}
      <p class="small muted" data-term-where>${t('renewal.where')}</p>
    </div>
    ${nearLimitCard(state, terms)}
    ${whoCard(state)}
  </section>`
}
