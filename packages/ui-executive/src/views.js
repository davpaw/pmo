import { html, raw, statusPill } from '@highered/shared-ui'
import { bar, pausedNote } from '@highered/ui-kernel'
import { FORECAST_BASE, FUNNEL, INTERVENTIONS, OUTREACH_LEVELS, SCENARIO_LIMITS, SEGMENTS, forecast } from './data.js'

const number = (value) => new Intl.NumberFormat('en-US').format(value)
const percentChange = (value, prior) => `${value >= prior ? '+' : ''}${(((value - prior) / prior) * 100).toFixed(1)}%`

const slider = (id, label, field, value, limits, display) => html`<div class="field">
  <label for="${id}">${label}: <output for="${id}">${display}</output></label>
  <input id="${id}" type="range" min="${limits.min}" max="${limits.max}" step="1" value="${value}" data-change="scenario" data-field="${field}" />
</div>`

export const renderForecast = (state) => {
  const f = forecast(state.scenario)
  const max = Math.max(f.demand, f.seats, f.high)
  const pending = (id) => state.proposals.some((p) => p.interventionId === id && p.status === 'pending')
  const segment = (id) => SEGMENTS.find((entry) => entry.id === id)
  return html`<div class="stack">
    <header class="page-head"><div><h1>Enrollment forecast</h1>
      <p class="muted">A model of fall yield from counts alone. No student record is opened.</p></div></header>
    ${pausedNote(state)}
    <section class="card" aria-labelledby="scen-title">
      <h2 id="scen-title">Scenario</h2>
      <div class="fields">
        ${slider('sc-aid', 'Aid discount rate', 'aidPct', f.scenario.aidPct, SCENARIO_LIMITS.aidPct, `${f.scenario.aidPct}% (now ${FORECAST_BASE.aidPct}%)`)}
        ${slider('sc-outreach', 'Outreach', 'outreach', f.scenario.outreach, SCENARIO_LIMITS.outreach, OUTREACH_LEVELS[f.scenario.outreach])}
        ${slider('sc-sections', 'Extra sections', 'sections', f.scenario.sections, SCENARIO_LIMITS.sections, `${f.scenario.sections} (${f.scenario.sections * FORECAST_BASE.seatsPerSection} seats)`)}
      </div>
    </section>
    <section class="card" aria-labelledby="out-title" aria-live="polite">
      <h2 id="out-title">Forecast</h2>
      <dl class="stats">
        <div class="stat"><dt>Expected enrolled</dt><dd>${number(f.expected)}</dd><small>Range ${number(f.low)} to ${number(f.high)}</small></div>
        <div class="stat"><dt>Yield</dt><dd>${f.yieldPct}%</dd><small>Of ${number(FORECAST_BASE.admits)} admitted</small></div>
        <div class="stat ${f.utilizationPct >= 100 ? 'stat--warn' : ''}"><dt>Seats</dt><dd>${f.utilizationPct}% full</dd><small>${number(f.seats)} available</small></div>
        <div class="stat"><dt>Net tuition</dt><dd>$${f.netRevenueM}M</dd><small>After aid</small></div>
      </dl>
      <h3>Demand against seats</h3>
      <ul class="bars">
        <li class="bar-row"><span>Seats</span>${bar(f.seats, max, 'bar-fill--prior')}<span class="num">${number(f.seats)}</span></li>
        <li class="bar-row"><span>Demand</span>${bar(f.demand, max, f.unmet > 0 ? 'bar-fill--warn' : '')}<span class="num">${number(f.demand)}</span></li>
        <li class="bar-row"><span>Enrolled</span>${bar(f.expected, max, 'bar-fill--ok')}<span class="num">${number(f.expected)}</span></li>
      </ul>
      ${f.notes.map((note) => html`<p class="notice notice--warn">${note}</p>`)}
    </section>
    <section class="card" aria-labelledby="fun-title">
      <h2 id="fun-title">Funnel against last year</h2>
      <div class="table-wrap"><table class="data">
        <caption class="sr-only">Admissions funnel</caption>
        <thead><tr><th scope="col">Stage</th><th scope="col" class="num">This year</th><th scope="col" class="num">Last year</th><th scope="col" class="num">Change</th></tr></thead>
        <tbody>${FUNNEL.map((row) => html`<tr><td>${row.stage}</td><td class="num">${number(row.value)}</td><td class="num">${number(row.prior)}</td><td class="num">${percentChange(row.value, row.prior)}</td></tr>`)}</tbody>
      </table></div>
    </section>
    <section class="card" aria-labelledby="seg-title">
      <h2 id="seg-title">Where the risk is</h2>
      <div class="table-wrap"><table class="data">
        <caption class="sr-only">Groups at risk, counts only</caption>
        <thead><tr><th scope="col">Group</th><th scope="col" class="num">Admits</th><th scope="col">Risk</th><th scope="col">Cause</th></tr></thead>
        <tbody>${SEGMENTS.map((row) => html`<tr><td>${row.name}</td><td class="num">${row.size}</td><td>${row.risk}</td><td>${row.cause}</td></tr>`)}</tbody>
      </table></div>
    </section>
    <section class="card" aria-labelledby="rec-title">
      <h2 id="rec-title">Recommended actions</h2>
      <p class="muted">You cannot change sections yourself. Sending one creates a request the registrar decides.</p>
      <ul class="plain">${INTERVENTIONS.map((item) => html`<li class="reco">
        <div><strong>${item.title}</strong><p class="muted">${item.effect} · ${item.revenue}</p><p class="muted">For: ${segment(item.segment)?.name}</p></div>
        ${pending(item.id) ? statusPill({ label: 'With the registrar', tone: 'warn' }) : html`<button type="button" class="btn btn--primary" data-action="propose-intervention" data-id="${item.id}">Send to registrar</button>`}
      </li>`)}</ul>
    </section>
  </div>`
}

