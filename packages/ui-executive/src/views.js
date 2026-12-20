import { createFormatters, html, raw, statusPill, button } from '@highered/shared-ui'
import { bar, pausedNote } from '@highered/ui-kernel'
import { FORECAST_BASE, FORECAST_BASIS, FUNNEL, INTERVENTIONS, OUTREACH_LEVELS, SCENARIO_LIMITS, SEGMENTS, forecast } from './data.js'
import { messagesFor, plainOf } from './forecast-copy.js'
import { renderProvostHome } from './provost-home.js'
import { renderPolicyChange } from './policy-change.js'
import { FIELDS, SAVED_LIMIT, isCurrent, measuresOf } from './scenario-model.js'

/**
 * The executive's Forecast screen (8.16.2). Every figure group says where it comes from (modeled or observed, and as of when), each
 * slider shows its scenario and current value, a scenario can be reset, saved (two) and compared, each recommendation shows its
 * assumption and the counts behind it, and a short reading says the result in plain words. The assistant's suggested settings are
 * shown here for the executive to confirm; nothing is applied by the assistant. All words are in forecast-copy.js and every number
 * goes through the shared formatters (G-036), so the page reads the same in English and Spanish, at 200% text and right to left.
 */
const textOf = (state) => {
  const messages = messagesFor(state.preferences)
  const formats = createFormatters(state.preferences)
  const say = (id, values) => messages.message(id, values)
  const plain = (id, values) => plainOf(messages.message(id, values))
  const n = (value, options) => plainOf(formats.number(value, options))
  const pct = (value, digits = 0) => n(value / 100, { style: 'percent', maximumFractionDigits: digits })
  const money = (millions) => plainOf(formats.currency(millions * 1e6, 'USD', { notation: 'compact', maximumFractionDigits: 1 }))
  const date = (value) => plainOf(formats.date(value))
  return { say, plain, n, pct, money, date, formats }
}

/** The scenario's three settings as the words a person reads, for the sliders, the comparison and the assistant. */
export const scenarioWords = (state, scenario) => {
  const { plain, pct } = textOf(state)
  return {
    aidPct: pct(scenario.aidPct, 0), outreach: plain(`level.${scenario.outreach}`),
    sections: plain('scenario.sectionsText', { count: scenario.sections, seats: scenario.sections * FORECAST_BASE.seatsPerSection }),
  }
}

const basisLine = (state, kind) => {
  const { say, plain, date } = textOf(state)
  const basis = FORECAST_BASIS[kind]
  return html`<p class="muted" data-basis="${basis.basis}">${statusPill({ label: plain(`basis.${basis.basis}`, { date: date(basis.asOf) }), tone: basis.basis === 'modeled' ? 'warn' : 'ok' })}${FORECAST_BASIS.sample ? html` <span>${say('basis.sample')}</span>` : ''}</p>`
}

const slider = (id, label, field, value, limits, valueText, scale = '') => html`<div class="field">
  <label for="${id}">${label}</label>
  <input id="${id}" type="range" min="${limits.min}" max="${limits.max}" step="1" value="${value}" data-change="scenario" data-field="${field}" aria-valuetext="${valueText.scenario}" aria-describedby="${id}-values" />
  <p id="${id}-values" class="muted"><output for="${id}">${valueText.line}</output>${scale ? html` ${scale}` : ''}</p>
</div>`

const suggestion = (state, text) => {
  const { say, plain } = text, s = state.forecastSuggestion
  if (!s) return ''
  const from = scenarioWords(state, state.scenario), to = scenarioWords(state, s.settings)
  const label = { aidPct: plain('scenario.aid'), outreach: plain('scenario.outreach'), sections: plain('scenario.sections') }
  return html`<section class="card" aria-labelledby="sug-title" data-forecast-suggestion role="region">
    <h2 id="sug-title">${say('suggestion.title')}</h2>
    <p class="muted">${say('suggestion.said', { text: s.text })}</p>
    <ul class="plain">${FIELDS.map((field) => html`<li>${say('suggestion.line', { field: label[field], from: from[field], to: to[field] })}</li>`)}</ul>
    ${s.clamped?.length ? html`<p class="notice notice--warn">${say('suggestion.clamped')}</p>` : ''}
    <p class="muted">${say('suggestion.note')}</p>
    <div class="row">${button({ label: say('suggestion.apply'), kind: 'primary', data: { action: 'apply-scenario-suggestion' } })}
      ${button({ label: say('suggestion.dismiss'), kind: 'quiet', data: { action: 'dismiss-scenario-suggestion' } })}</div>
  </section>`
}

const compare = (state, text) => {
  const { say, plain, n, pct, money } = text, saved = state.forecastSaved ?? []
  if (!saved.length) return html`<section class="card" aria-labelledby="cmp-title" data-forecast-compare><h2 id="cmp-title">${say('compare.title')}</h2><p>${say('compare.empty')}</p></section>`
  const columns = [...saved.map((scenario, index) => ({ head: plain('compare.saved', { n: index + 1 }), measures: measuresOf(scenario), index })), { head: plain('compare.sliders'), measures: measuresOf(state.scenario), index: -1 }]
  const rows = [
    ['compare.aid', (m) => pct(m.scenario.aidPct)],
    ['compare.outreach', (m) => plain(`level.${m.scenario.outreach}`)],
    ['compare.sections', (m) => plain('scenario.sectionsText', { count: m.scenario.sections, seats: m.scenario.sections * FORECAST_BASE.seatsPerSection })],
    ['compare.enrolled', (m) => n(m.expected)],
    ['compare.yield', (m) => pct(m.yieldPct, 1)],
    ['compare.full', (m) => pct(m.utilizationPct)],
    ['compare.tuition', (m) => money(m.netRevenueM)],
  ]
  return html`<section class="card" aria-labelledby="cmp-title" data-forecast-compare>
    <h2 id="cmp-title">${say('compare.title')}</h2>
    ${basisLine(state, 'modeled')}
    <div class="table-wrap" role="group" aria-label="${plain('compare.caption')}" tabindex="0"><table class="data">
      <caption class="sr-only">${say('compare.caption')}</caption>
      <thead><tr><th scope="col">${say('compare.measure')}</th>${columns.map((column) => html`<th scope="col" class="num">${column.head}</th>`)}</tr></thead>
      <tbody>${rows.map(([id, value]) => html`<tr><th scope="row">${say(id)}</th>${columns.map((column) => html`<td class="num">${value(column.measures)}</td>`)}</tr>`)}</tbody>
    </table></div>
    <div class="row">${saved.map((_scenario, index) => html`${button({ label: say('compare.remove', { n: index + 1 }), kind: 'quiet', data: { action: 'remove-scenario', index: index } })}`)}</div>
  </section>`
}

export const renderForecast = (state) => {
  const text = textOf(state)
  const { say, plain, n, pct, money } = text
  const f = forecast(state.scenario)
  const max = Math.max(f.demand, f.seats, f.high)
  const pending = (id) => state.proposals.some((p) => p.interventionId === id && p.status === 'pending')
  const segment = (id) => SEGMENTS.find((entry) => entry.id === id)
  const cur = forecast({ aidPct: FORECAST_BASE.aidPct, outreach: 1, sections: 0 }), changed = !isCurrent(f.scenario)
  const now = scenarioWords(state, f.scenario), base = scenarioWords(state, { aidPct: FORECAST_BASE.aidPct, outreach: 1, sections: 0 })
  const saved = state.forecastSaved ?? []
  const reading = say(f.unmet > 0 ? 'reading.short' : 'reading.fit', { enrolled: n(f.expected), low: n(f.low), high: n(f.high), yield: pct(f.yieldPct, 1), admits: n(FORECAST_BASE.admits), full: pct(f.utilizationPct), unmet: n(f.unmet), tuition: money(f.netRevenueM) })
  return html`<div class="stack">
    <header class="page-head"><div><h1>${say('page.title')}</h1>
      <p class="muted">${say('page.purpose')}</p></div></header>
    ${renderProvostHome(state, { forecast: f.expected })}
    ${renderPolicyChange(state, state.policyChange ?? {})}
    ${pausedNote(state)}
    ${suggestion(state, text)}
    <section class="card" aria-labelledby="scen-title">
      <h2 id="scen-title">${say('scenario.title')}</h2>
      <div class="fields">
        ${slider('sc-aid', plain('scenario.aid'), 'aidPct', f.scenario.aidPct, SCENARIO_LIMITS.aidPct, { scenario: now.aidPct, line: plain('scenario.values', { scenario: now.aidPct, current: base.aidPct }) })}
        ${slider('sc-outreach', plain('scenario.outreach'), 'outreach', f.scenario.outreach, SCENARIO_LIMITS.outreach, { scenario: now.outreach, line: plain('scenario.values', { scenario: now.outreach, current: base.outreach }) }, say('scenario.outreachScale', { levels: plainOf(text.formats.list(OUTREACH_LEVELS.map((_name, index) => plain(`level.${index}`)), { style: 'short', type: 'unit' })) }))}
        ${slider('sc-sections', plain('scenario.sections'), 'sections', f.scenario.sections, SCENARIO_LIMITS.sections, { scenario: now.sections, line: plain('scenario.values', { scenario: now.sections, current: base.sections }) })}
      </div>
      <div class="row">
        ${button({ label: say('scenario.reset'), data: { action: 'reset-scenario' }, disabled: isCurrent(f.scenario) })}
        ${button({ label: say('scenario.save'), data: { action: 'save-scenario' }, disabled: saved.length >= SAVED_LIMIT, attributes: saved.length >= SAVED_LIMIT ? { 'aria-describedby': 'sc-save-note' } : {} })}
      </div>
      ${saved.length >= SAVED_LIMIT ? html`<p id="sc-save-note" class="muted">${say('scenario.saveFull')}</p>` : ''}
    </section>
    <section class="card" aria-labelledby="out-title" aria-live="polite">
      <h2 id="out-title">${say('forecast.title')}</h2>
      ${basisLine(state, 'modeled')}
      <p data-forecast-reading><strong>${say('reading.title')}</strong> ${reading}</p>
      <dl class="stats">
        <div class="stat"><dt>${say('stat.enrolled')}</dt><dd>${n(f.expected)}</dd><small>${say('stat.range', { low: n(f.low), high: n(f.high) })}</small>${changed ? html`<small data-current>${say('stat.current', { value: n(cur.expected) })}</small>` : ''}</div>
        <div class="stat"><dt>${say('stat.yield')}</dt><dd>${pct(f.yieldPct, 1)}</dd><small>${say('stat.yieldOf', { admits: n(FORECAST_BASE.admits) })}</small>${changed ? html`<small data-current>${say('stat.current', { value: pct(cur.yieldPct, 1) })}</small>` : ''}</div>
        <div class="stat ${f.utilizationPct >= 100 ? 'stat--warn' : ''}"><dt>${say('stat.seats')}</dt><dd>${say('stat.full', { pct: pct(f.utilizationPct) })}</dd><small>${say('stat.available', { count: n(f.seats) })}</small></div>
        <div class="stat"><dt>${say('stat.tuition')}</dt><dd>${money(f.netRevenueM)}</dd><small>${say('stat.afterAid')}</small>${changed ? html`<small data-current>${say('stat.current', { value: money(cur.netRevenueM) })}</small>` : ''}</div>
      </dl>
      ${changed ? html`<p class="muted" data-forecast-drivers>${say('stat.drivers', { aid: n(f.aidPoints, { signDisplay: 'exceptZero' }), outreach: n(f.outreachPoints, { signDisplay: 'exceptZero' }) })}</p>` : ''}
      <h3>${say('bars.title')}</h3>
      ${basisLine(state, 'modeled')}
      <p class="muted">${say('bars.explain')}</p>
      <ul class="bars">
        <li class="bar-row"><span>${say('bars.seats')}</span>${bar(f.seats, max, 'bar-fill--prior')}<span class="num">${n(f.seats)}</span></li>
        <li class="bar-row"><span>${say('bars.demand')}</span>${bar(f.demand, max, f.unmet > 0 ? 'bar-fill--warn' : '')}<span class="num">${n(f.demand)}</span></li>
        <li class="bar-row"><span>${say('bars.enrolled')}</span>${bar(f.expected, max, 'bar-fill--ok')}<span class="num">${n(f.expected)}</span></li>
      </ul>
      ${f.unmet > 0 ? html`<p class="notice notice--warn">${say('note.unmet', { unmet: n(f.unmet), sections: f.sectionsNeeded })}</p>` : ''}
      ${f.expected / f.seats < 0.9 ? html`<p class="notice notice--warn">${say('note.low', { pct: pct(Math.round((f.expected / f.seats) * 100)) })}</p>` : ''}
    </section>
    ${compare(state, text)}
    <section class="card" aria-labelledby="fun-title">
      <h2 id="fun-title">${say('funnel.title')}</h2>
      ${basisLine(state, 'observed')}
      <div class="table-wrap" role="group" aria-label="${plain('funnel.caption')}" tabindex="0"><table class="data">
        <caption class="sr-only">${say('funnel.caption')}</caption>
        <thead><tr><th scope="col">${say('funnel.stage')}</th><th scope="col" class="num">${say('funnel.this')}</th><th scope="col" class="num">${say('funnel.last')}</th><th scope="col" class="num">${say('funnel.change')}</th></tr></thead>
        <tbody>${FUNNEL.map((row) => html`<tr><td>${say(`funnel.${row.stage}`)}</td><td class="num">${n(row.value)}</td><td class="num">${n(row.prior)}</td><td class="num">${plainOf(text.formats.number((row.value - row.prior) / row.prior, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' }))}</td></tr>`)}</tbody>
      </table></div>
    </section>
    <section class="card" aria-labelledby="seg-title">
      <h2 id="seg-title">${say('risk.title')}</h2>
      ${basisLine(state, 'modeled')}
      <div class="table-wrap" role="group" aria-label="${plain('risk.caption')}" tabindex="0"><table class="data">
        <caption class="sr-only">${say('risk.caption')}</caption>
        <thead><tr><th scope="col">${say('risk.group')}</th><th scope="col" class="num">${say('risk.admits')}</th><th scope="col">${say('risk.risk')}</th><th scope="col">${say('risk.cause')}</th></tr></thead>
        <tbody>${SEGMENTS.map((row) => html`<tr><td>${say(`seg.${row.id}.name`)}</td><td class="num">${n(row.size)}</td><td>${say(`seg.${row.id}.risk`)}</td><td>${say(`seg.${row.id}.cause`)}</td></tr>`)}</tbody>
      </table></div>
    </section>
    <section class="card" aria-labelledby="rec-title">
      <h2 id="rec-title">${say('rec.title')}</h2>
      ${basisLine(state, 'modeled')}
      <p class="muted">${say('rec.note')}</p>
      <ul class="plain">${INTERVENTIONS.map((item) => html`<li class="reco" data-intervention="${item.id}">
        <div><strong>${say(`rec.${item.id}.title`)}</strong><p class="muted">${say(`rec.${item.id}.effect`)} · ${say(`rec.${item.id}.revenue`)}</p>
          <p class="muted">${say('rec.for', { segment: plain(`seg.${item.segment}.name`) })}</p>
          <p class="muted" data-assumption>${say('rec.assumption', { text: plain(`rec.${item.id}.assumption`) })}</p>
          <p class="muted" data-counts>${say('rec.counts', { text: plain(`rec.${item.id}.counts`, { segment: segment(item.segment)?.size ?? 0 }) })}</p></div>
        ${pending(item.id) ? statusPill({ label: plain('rec.pending'), tone: 'warn' }) : html`${button({ label: say('rec.send'), kind: 'primary', data: { action: 'propose-intervention', id: item.id } })}`}
      </li>`)}</ul>
    </section>
  </div>`
}
