import { button, createFormatters, createMessages, html, statusPill } from '@highered/shared-ui'
import { pausedNote } from '@highered/ui-kernel'
import { ELIGIBILITY_RULE_LIMITS, IMPACT_GATE_CEILING } from '@highered/aid-eligibility'
import { DEFAULT_PLAN_TERMS, PLAN_TERM_LIMITS } from '@highered/finance-operations'
import { SAP_TERM_LIMITS } from '../../../src/contracts/money-policies.js'
import { AID_TERMS_MESSAGES } from './aid-terms-copy.js'
import { AID_TERMS, STATUS_CHIP, aidData, changeStatus, currentRule, eligibilityData, financeData, ruleText } from './data.js'

const errorsOf = (list) => list.length > 0 && html`<div class="notice notice--warn" role="alert"><ul class="plain">${list.map((item) => html`<li>${item}</li>`)}</ul></div>`
const dollars = (cents) => `$${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}`

const renderChanges = (state) => (state.eligibilityChanges.length === 0
  ? html`<p class="small muted">No threshold change has been sent yet.</p>`
  : html`<ul class="plain">${state.eligibilityChanges.map((change) => {
    const [label, tone] = STATUS_CHIP[changeStatus(state, change)]
    return html`<li class="row row--between" data-change="${change.id}"><span>${ruleText(change.rule)}</span>${statusPill({ label, tone })}</li>`
  })}</ul>`)

const renderPreview = (state) => {
  const preview = state.eligibilityPreview
  if (!preview) return ''
  const { simulation } = preview
  return html`<div class="card" aria-live="polite">
    <div class="row row--between"><h3>Modeled effect</h3>${statusPill({ label: preview.allowed ? 'Within the limit' : 'Over the limit', tone: preview.allowed ? 'ok' : 'warn' })}</div>
    <p class="small muted">${ruleText(preview.rule)}. Modeled from current standing; counts under five are shown as a floor.</p>
    <dl class="impact">
      <div><dt>Students considered</dt><dd>${simulation.considered}</dd></div>
      <div><dt>At risk now</dt><dd>${simulation.before}</dd></div>
      <div><dt>At risk under the change</dt><dd>${simulation.after}</dd></div>
      <div><dt>Newly at risk</dt><dd>${simulation.newlyAtRisk}</dd></div>
      <div><dt>Newly clear</dt><dd>${simulation.newlyClear}</dd></div>
    </dl>
    ${!preview.allowed && html`<p class="small muted">The aid director allows a change to newly put at most ${state.impactGate.maxNewlyAtRiskPct}% of students at risk, so this cannot be sent yet.</p>`}
  </div>`
}

export const renderEligibility = (state) => {
  const rule = currentRule(state)
  const reviews = eligibilityData().reviewSummary()
  const reviewer = state.role === 'aid-reviewer'
  return html`<section aria-labelledby="elig-h">
    <h2 id="elig-h">Eligibility</h2>
    ${pausedNote(state)}
    ${errorsOf(state.eligibilityRuleErrors)}
    <div class="card">
      <h3>In force now</h3>
      <p>${ruleText(rule)}</p>
      <p class="small muted">Illustrative thresholds. The institution’s own policy governs real decisions, and a result here is never an award decision.</p>
      <dl class="impact">
        <div><dt>Reviews open</dt><dd>${reviews.total}</dd></div>
        ${Object.entries(reviews.byStatus).map(([status, count]) => html`<div><dt>${status.replace(/-/g, ' ')}</dt><dd>${count}</dd></div>`)}
      </dl>
    </div>
    ${reviewer ? html`<form class="card" data-form="eligibility-rule">
      <h3>Propose new thresholds</h3>
      <div class="fields">
        <div class="field"><label for="elig-gpa">Lowest GPA</label>
          <input id="elig-gpa" name="minGpa" type="number" min="${ELIGIBILITY_RULE_LIMITS.minGpa.min}" max="${ELIGIBILITY_RULE_LIMITS.minGpa.max}" step="0.05" value="${rule.minGpa}" /></div>
        <div class="field"><label for="elig-pace">Lowest pace, in percent of credits earned</label>
          <input id="elig-pace" name="minPace" type="number" min="${ELIGIBILITY_RULE_LIMITS.minPace.min}" max="${ELIGIBILITY_RULE_LIMITS.minPace.max}" step="1" value="${rule.minPace}" /></div>
      </div>
      <p class="small muted">The aid director allows a change to newly put at most ${state.impactGate.maxNewlyAtRiskPct}% of students at risk.</p>
      <div class="row">
        ${button({ label: 'Preview the effect', type: 'submit', name: 'intent', value: 'preview' })}
        ${button({ label: 'Send to the aid director', kind: 'primary', type: 'submit', name: 'intent', value: 'send' })}
      </div>
    </form>
    ${renderPreview(state)}` : ''}
    <div class="card"><h3>Changes</h3>${renderChanges(state)}</div>
  </section>`
}

export const renderImpactGate = (state) => {
  const gate = state.impactGate
  const director = state.role === 'aid-director'
  return html`<section aria-labelledby="gate-h">
    <h2 id="gate-h">Impact gate</h2>
    ${pausedNote(state)}
    ${errorsOf(state.eligibilityRuleErrors)}
    ${director ? html`<form class="card" data-form="impact-gate">
        <h3>How many students a change may newly put at risk</h3>
        <div class="fields">
          <div class="field"><label for="gate-pct">Share of students, in percent</label>
            <input id="gate-pct" name="maxNewlyAtRiskPct" type="number" min="0" max="${IMPACT_GATE_CEILING}" step="0.5" value="${gate.maxNewlyAtRiskPct}" /></div>
        </div>
        <p class="small muted">The most allowed is ${IMPACT_GATE_CEILING}%. It applies to new proposals; one already sent keeps what it was checked against.</p>
        ${button({ label: 'Save', kind: 'primary', type: 'submit' })}
      </form>
      <div class="card"><h3>Changes</h3>${renderChanges(state)}</div>`
      : html`<div class="card">
        <h3>What the director allows</h3>
        <p>A threshold change may newly put up to ${gate.maxNewlyAtRiskPct}% of students at risk.</p>
        <p class="small muted">Only the aid director changes this, so a reviewer cannot loosen the check on their own proposal.</p>
      </div>`}
  </section>`
}

export const renderAccounts = (state) => {
  const summary = financeData().receivables(state.planTerms)
  return html`<section aria-labelledby="acct-h">
    <h2 id="acct-h">Accounts</h2>
    ${pausedNote(state)}
    <div class="card">
      <h3>Balances</h3>
      <dl class="impact">
        <div><dt>Accounts owing</dt><dd>${summary.accountsOwing}</dd></div>
        <div><dt>Outstanding</dt><dd>${dollars(summary.outstandingCents)}</dd></div>
        <div><dt>Active plans</dt><dd>${summary.activePlans}</dd></div>
        <div><dt>Could be offered a plan</dt><dd>${summary.eligibleForPlan}</dd></div>
        <div><dt>Below the plan minimum</dt><dd>${summary.belowMinimum}</dd></div>
        <div><dt>Aid verifications open</dt><dd>${summary.verificationPending}</dd></div>
      </dl>
      <p class="small muted">Counts and totals only. An individual account opens in the platform with a stated reason.</p>
    </div>
  </section>`
}

export const renderPlanTerms = (state) => {
  const terms = state.planTerms
  const impact = financeData().termsImpact(DEFAULT_PLAN_TERMS, terms)
  const { maxInstallments: count, minBalanceCents: floor } = PLAN_TERM_LIMITS
  return html`<section aria-labelledby="terms-h">
    <h2 id="terms-h">Plan terms</h2>
    ${pausedNote(state)}
    ${errorsOf(state.planTermsErrors)}
    <form class="card" data-form="plan-terms">
      <h3>Who may be offered a payment plan</h3>
      <div class="fields">
        <div class="field"><label for="terms-count">Installments, at most</label>
          <input id="terms-count" name="maxInstallments" type="number" min="${count.min}" max="${count.max}" step="1" value="${terms.maxInstallments}" /></div>
        <div class="field"><label for="terms-floor">Smallest balance offered a plan, in dollars</label>
          <input id="terms-floor" name="minBalance" type="number" min="${floor.min / 100}" max="${floor.max / 100}" step="10" value="${terms.minBalanceCents / 100}" /></div>
      </div>
      <p class="small muted">Between ${count.min} and ${count.max} installments, and a smallest balance up to ${dollars(floor.max)}. Each change is recorded.</p>
      ${button({ label: 'Save', kind: 'primary', type: 'submit' })}
    </form>
    <div class="card">
      <h3>Effect on who qualifies</h3>
      <p>${impact.after} of ${impact.accountsConsidered} accounts without a plan could be offered one under these terms, against ${impact.before} under the starting terms.</p>
      <p class="small muted">Modeled from current balances. A plan is requested by the student and decided by this office.</p>
    </div>
  </section>`
}

const RECONCILIATION_LABEL = Object.freeze({
  'aid-disbursed-not-posted': 'Aid disbursed but not on the account',
  'aid-posted-without-award': 'Aid on the account with no disbursed award',
  'aid-posted-above-award': 'More aid on the account than was disbursed',
  'plan-payments-differ': 'Plan payments differ from the ledger',
  'credit-balance': 'Account in credit',
})

export const renderReconciliation = (state) => {
  const result = financeData().reconciliation()
  const { ledger } = result
  return html`<section aria-labelledby="recon-h">
    <h2 id="recon-h">Reconciliation</h2>
    ${pausedNote(state)}
    <div class="card">
      <h3>Ledger</h3>
      <dl class="impact">
        <div><dt>Accounts</dt><dd>${result.accounts}</dd></div>
        <div><dt>Accounts with an exception</dt><dd>${result.accountsWithExceptions}</dd></div>
        <div><dt>Charges</dt><dd>${dollars(ledger.chargesCents)}</dd></div>
        <div><dt>Aid posted</dt><dd>${dollars(ledger.aidCents)}</dd></div>
        <div><dt>Payments</dt><dd>${dollars(ledger.paymentsCents)}</dd></div>
        <div><dt>Balance</dt><dd>${dollars(ledger.balanceCents)}</dd></div>
      </dl>
    </div>
    <div class="card">
      <h3>Where records do not agree</h3>
      <ul class="plain">${Object.entries(result.byKind).map(([kind, item]) => html`<li class="row row--between" data-kind="${kind}"><span>${RECONCILIATION_LABEL[kind]}</span><span>${item.accounts} accounts, ${dollars(item.differenceCents)}</span></li>`)}</ul>
      ${!result.awardsChecked && html`<p class="small muted">Aid awards are not loaded, so the aid checks were skipped.</p>`}
      <p class="small muted">Counts and totals only. The accounts themselves open in the platform with a stated reason.</p>
    </div>
  </section>`
}

const PLAN_REASON = Object.freeze({
  'plan-in-place': 'A plan is already in place.',
  'no-balance': 'There is no balance to spread.',
  'below-minimum': 'The balance is below the smallest balance offered a plan.',
  'too-few-installments': 'A plan needs at least two installments.',
  'too-many-installments': 'That is more installments than the terms allow.',
})

export const renderPlanCheck = (state) => {
  const check = state.planCheck
  return html`<section aria-labelledby="check-h">
    <h2 id="check-h">Check a plan request</h2>
    ${pausedNote(state)}
    ${errorsOf(state.planCheckErrors)}
    <form class="card" data-form="plan-check">
      <h3>Would this plan fit the terms?</h3>
      <div class="fields">
        <div class="field"><label for="check-balance">Balance, in dollars</label>
          <input id="check-balance" name="balance" type="number" min="0" max="1000000" step="1" value="${check ? check.balanceCents / 100 : ''}" /></div>
        <div class="field"><label for="check-count">Installments</label>
          <input id="check-count" name="installments" type="number" min="0" max="24" step="1" value="${check && check.requested !== null ? check.requested : state.planTerms.maxInstallments}" /></div>
      </div>
      <p class="small muted">Under the terms now in force: up to ${state.planTerms.maxInstallments} installments, for a balance of at least ${dollars(state.planTerms.minBalanceCents)}. This decides nothing; a plan is requested by the student and decided by this office.</p>
      ${button({ label: 'Check', kind: 'primary', type: 'submit' })}
    </form>
    ${check && html`<div class="card" aria-live="polite">
      <div class="row row--between"><h3>Result</h3>${statusPill({ label: check.fits ? 'Fits the terms' : 'Does not fit', tone: check.fits ? 'ok' : 'warn' })}</div>
      ${check.fits
        ? html`<ol class="plain">${check.schedule.map((item) => html`<li class="row row--between"><span>Installment ${item.number}${item.dueOn ? html`, due ${item.dueOn}` : ''}</span><span>${dollars(item.amountCents)}</span></li>`)}</ol>`
        : html`<ul class="plain">${check.reasons.map((code) => html`<li>${PLAN_REASON[code] || code}</li>`)}</ul>`}
    </div>`}
  </section>`
}

const DISBURSEMENT_STATE = Object.freeze({ disbursed: 'Paid', ready: 'Ready to disburse', delayed: 'Waiting on documents', 'not-accepted': 'Waiting on the student', declined: 'Declined', unknown: 'Status not recognised' })
const DISBURSEMENT_BASIS = Object.freeze({ published: 'Date published', posted: 'Date posted to the account', scheduled: 'Scheduled from the term start', 'after-decision': 'After the student decides', 'after-documents': 'After documents arrive', 'no-term': 'No term to schedule from', 'not-recorded': 'Paid, date not recorded', none: 'No date' })

export const renderDisbursement = (state) => {
  const result = aidData().disbursementOverview()
  return html`<section aria-labelledby="disb-h">
    <h2 id="disb-h">Disbursement dates</h2>
    ${pausedNote(state)}
    <div class="card">
      <h3>Where awards stand</h3>
      <dl class="impact">
        <div><dt>Awards</dt><dd>${result.awards}</dd></div>
        <div><dt>Late</dt><dd>${result.late}</dd></div>
        <div><dt>Next expected</dt><dd>${result.nextExpectedOn || 'None scheduled'}</dd></div>
        ${Object.entries(result.byState).map(([key, count]) => html`<div><dt>${DISBURSEMENT_STATE[key] || key}</dt><dd>${count}</dd></div>`)}
      </dl>
    </div>
    <div class="card">
      <h3>How each date is known</h3>
      <ul class="plain">${Object.entries(result.byDateBasis).map(([key, count]) => html`<li class="row row--between"><span>${DISBURSEMENT_BASIS[key] || key}</span><span>${count}</span></li>`)}</ul>
      <p class="small muted">As of ${result.asOf}. Counts only; a student sees their own dates, and an award waits on the student or on documents until then.</p>
    </div>
  </section>`
}

export const renderMultiYear = (state) => {
  const result = aidData().multiYearOverview()
  return html`<section aria-labelledby="years-h">
    <h2 id="years-h">Aid across years</h2>
    ${pausedNote(state)}
    <div class="card">
      <h3>By aid year</h3>
      <ul class="plain">${result.years.map((year) => html`<li class="row row--between" data-year="${year.aidYear}"><span>${year.aidYear}, ${year.awards} awards</span><span>${dollars(year.totalCents)}</span></li>`)}</ul>
    </div>
    <div class="card">
      <h3>Borrowing and the year ahead</h3>
      <dl class="impact">
        <div><dt>Students with aid</dt><dd>${result.students}</dd></div>
        <div><dt>Loans to date</dt><dd>${dollars(result.loanToDateCents)}</dd></div>
        <div><dt>Students with renewable aid</dt><dd>${result.withOutlook}</dd></div>
        <div><dt>Next year if all renews</dt><dd>${dollars(result.ifRenewedCents)}</dd></div>
      </dl>
      <p class="small muted">Modeled, not promised: renewable aid renews only while a student meets its terms, and loans are not carried forward. Totals only.</p>
    </div>
  </section>`
}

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
  </section>`
}
