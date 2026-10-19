import { html } from '@highered/shared-ui'
import { chip, pausedNote } from '@highered/pilot-kernel'
import { ELIGIBILITY_RULE_LIMITS, IMPACT_GATE_CEILING } from '@highered/aid-eligibility'
import { DEFAULT_PLAN_TERMS, PLAN_TERM_LIMITS } from '@highered/finance-operations'
import { STATUS_CHIP, changeStatus, currentRule, eligibilityData, financeData, ruleText } from './data.js'

const errorsOf = (list) => list.length > 0 && html`<div class="notice notice--warn" role="alert"><ul class="plain">${list.map((item) => html`<li>${item}</li>`)}</ul></div>`
const dollars = (cents) => `$${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}`

const renderChanges = (state) => (state.eligibilityChanges.length === 0
  ? html`<p class="small muted">No threshold change has been sent yet.</p>`
  : html`<ul class="plain">${state.eligibilityChanges.map((change) => {
    const [label, tone] = STATUS_CHIP[changeStatus(state, change)]
    return html`<li class="row row--between" data-change="${change.id}"><span>${ruleText(change.rule)}</span>${chip(label, tone)}</li>`
  })}</ul>`)

const renderPreview = (state) => {
  const preview = state.eligibilityPreview
  if (!preview) return ''
  const { simulation } = preview
  return html`<div class="card" aria-live="polite">
    <div class="row row--between"><h3>Modeled effect</h3>${chip(preview.allowed ? 'Within the limit' : 'Over the limit', preview.allowed ? 'ok' : 'warn')}</div>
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
        <button type="submit" class="btn" name="intent" value="preview">Preview the effect</button>
        <button type="submit" class="btn btn--primary" name="intent" value="send">Send to the aid director</button>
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
        <button type="submit" class="btn btn--primary">Save</button>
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
      <button type="submit" class="btn btn--primary">Save</button>
    </form>
    <div class="card">
      <h3>Effect on who qualifies</h3>
      <p>${impact.after} of ${impact.accountsConsidered} accounts without a plan could be offered one under these terms, against ${impact.before} under the starting terms.</p>
      <p class="small muted">Modeled from current balances. A plan is requested by the student and decided by this office.</p>
    </div>
  </section>`
}
