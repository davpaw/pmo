import { createFormatters, html, raw } from '@highered/shared-ui'
import { bar } from '@highered/ui-kernel'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { messagesFor, plainOf } from './forecast-copy.js'
import { scenarioFromSentence } from './scenario-model.js'

/**
 * The connected Forecast scenario (8.16.4). The sliders run against the platform's own forecast read and the saved scenarios are
 * the executive's own records on the platform: every figure here is the server's, only formatted. What the executive has set on the
 * sliders is the view state (three numbers, no record). Saving files a self-service request as the signed-in session and runs it
 * with the executive's own confirmation; a refusal is shown in words and keeps the sliders. Sending a recommendation is not here: it
 * stays a request the registrar decides.
 */
const unit = (key) => GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.id === `highered.enrollment.${key}`)
export const SCENARIO_PATHS = Object.freeze({ forecast: unit('forecast').api.path, saved: unit('saved-scenarios').api.path, save: unit('forecast-scenario').api.path, sentence: unit('forecast-sentence').api.path })
const resource = (id, label, path) => Object.freeze({ id, label, path })
export const scenarioResources = Object.freeze({
  forecast: resource('executive-scenario', 'Enrollment forecast scenario', SCENARIO_PATHS.forecast),
  saved: resource('executive-saved-scenarios', 'My saved scenarios', SCENARIO_PATHS.saved),
})
export const isScenarioResource = (id) => id === scenarioResources.forecast.id || id === scenarioResources.saved.id

const FIELDS = ['aidPct', 'outreach', 'sections']
const bodyOf = (read) => read?.data?.data ?? read?.data ?? null
/** The handler's answer, whether the kernel passes the response body or the data inside it. */
const unwrap = (body) => (body && typeof body === 'object' && 'found' in body ? body : body?.data ?? null)
const view = (state) => state?.viewState?.scenario ?? null
const setView = (store, patch) => store.setViewState({ scenario: { ...view(store.getState()), ...patch } })

export const scenarioReadPath = (item, state) => {
  const chosen = view(state)?.settings
  if (item.id !== scenarioResources.forecast.id || !chosen) return item.path
  return `${item.path}?${new URLSearchParams(Object.fromEntries(FIELDS.filter((field) => Number.isFinite(chosen[field])).map((field) => [field, String(chosen[field])])))}`
}
export const scenarioAllows = (path, method = 'GET') => {
  const base = String(path).split('?')[0]
  if (method === 'GET') return base === SCENARIO_PATHS.forecast || base === SCENARIO_PATHS.saved || base === SCENARIO_PATHS.sentence
  return method === 'POST' && base === SCENARIO_PATHS.save
}

const textOf = (state) => {
  const messages = messagesFor(state.preferences), formats = createFormatters(state.preferences)
  const n = (value, options) => plainOf(formats.number(value, options))
  const pct = (value, digits = 0) => n(value / 100, { style: 'percent', maximumFractionDigits: digits })
  const money = (millions) => plainOf(formats.currency(millions * 1e6, 'USD', { notation: 'compact', maximumFractionDigits: 1 }))
  return { say: (id, values) => messages.message(id, values), plain: (id, values) => plainOf(messages.message(id, values)), n, pct, money, formats }
}
const sectionsText = (text, base, count) => text.plain('scenario.sectionsText', { count, seats: count * base.seatsPerSection })

const notice = (text, key) => html`<p role="status" class="notice">${text.say(key)}</p>`

/** The sentence box and its suggestion. The model reads on the server; the answer is only shown, and the executive applies it. */
const sentenceBlock = (text, state, data) => {
  const { say, plain, pct } = text, suggestion = view(state)?.suggestion
  const words = (settings) => plain('ai.scenarioSettings', { aid: pct(settings.aidPct), outreach: plain(`level.${settings.outreach}`), sections: sectionsText(text, data.base, settings.sections) })
  return html`<form class="card" data-form="scenario-sentence-live"><label for="cs-sentence">${say('sentence.label')}</label>
    <div class="row"><input id="cs-sentence" name="sentence" type="text" maxlength="280" autocomplete="off" /><button class="btn">${say('sentence.ask')}</button></div>
    ${suggestion === 'none' ? html`<p role="status" class="notice">${say('sentence.none')}</p>` : suggestion ? html`<div role="status" data-sentence-suggestion="${suggestion.source}">
      <p>${say('sentence.suggested', { settings: words(suggestion.settings) })} ${say(suggestion.source === 'model' ? 'sentence.sourceModel' : 'sentence.sourceRules')}</p>
      ${suggestion.clamped?.length ? html`<p class="notice notice--warn">${say('suggestion.clamped')}</p>` : ''}
      <div class="row"><button type="button" class="btn" data-action="scenario-apply-live">${say('sentence.apply')}</button><button type="button" class="btn btn--quiet" data-action="scenario-dismiss-live">${say('sentence.dismiss')}</button></div></div>` : ''}</form>`
}

/** The scenario card: sliders from the server's limits, the server's run, and the current figures to compare against. */
export const renderScenario = (body, state) => {
  const data = unwrap(body)
  const text = textOf(state), { say, plain, n, pct, money } = text
  if (!data?.found || !data.result || !data.limits || !data.scenario || !data.current || !data.base) return html`<p role="status">${say('connected.unavailable')}</p>`
  const { result: f, current, limits, base, scenario } = data
  const asOf = plainOf(text.formats.date(data.asOf)), changed = FIELDS.some((field) => scenario[field] !== current.settings[field])
  const max = Math.max(f.demand, f.seats, f.high)
  const slider = (id, field, label, display, currentDisplay) => html`<div class="field"><label for="${id}">${label}</label>
    <input id="${id}" type="range" min="${limits[field].min}" max="${limits[field].max}" step="1" value="${scenario[field]}" data-change="scenario-live" data-field="${field}" aria-valuetext="${display}" aria-describedby="${id}-values" />
    <p id="${id}-values" class="muted">${say('scenario.values', { scenario: display, current: currentDisplay })}</p></div>`
  const reading = say(f.unmet > 0 ? 'reading.short' : 'reading.fit', { enrolled: n(f.expected), low: n(f.low), high: n(f.high), yield: pct(f.yieldPct, 1), admits: n(base.admits), full: pct(f.utilizationPct), unmet: n(f.unmet), tuition: money(f.netRevenueM) })
  return html`<div class="stack" data-connected-scenario>
    <p class="muted" data-basis="${data.basis}"><span class="chip chip--warn">${plain(`basis.${data.basis}`, { date: asOf })}</span></p>
    ${data.clamped?.length ? html`<p class="notice notice--warn">${say('suggestion.clamped')}</p>` : ''}
    <div class="fields">
      ${slider('cs-aid', 'aidPct', plain('scenario.aid'), pct(scenario.aidPct), pct(current.settings.aidPct))}
      ${slider('cs-outreach', 'outreach', plain('scenario.outreach'), plain(`level.${scenario.outreach}`), plain(`level.${current.settings.outreach}`))}
      ${slider('cs-sections', 'sections', plain('scenario.sections'), sectionsText(text, base, scenario.sections), sectionsText(text, base, current.settings.sections))}
    </div>
    <div class="row"><button type="button" class="btn" data-action="scenario-reset-live" ${changed ? '' : raw('disabled')}>${say('scenario.reset')}</button>
      <button type="button" class="btn" data-action="scenario-save-live">${say('scenario.save')}</button></div>
    ${sentenceBlock(text, state, data)}
    <p data-forecast-reading><strong>${say('reading.title')}</strong> ${reading}</p>
    <dl class="stats">
      <div class="stat"><dt>${say('stat.enrolled')}</dt><dd>${n(f.expected)}</dd><small>${say('stat.range', { low: n(f.low), high: n(f.high) })}</small>${changed ? html`<small data-current>${say('stat.current', { value: n(current.expected) })}</small>` : ''}</div>
      <div class="stat"><dt>${say('stat.yield')}</dt><dd>${pct(f.yieldPct, 1)}</dd><small>${say('stat.yieldOf', { admits: n(base.admits) })}</small>${changed ? html`<small data-current>${say('stat.current', { value: pct(current.yieldPct, 1) })}</small>` : ''}</div>
      <div class="stat ${f.utilizationPct >= 100 ? 'stat--warn' : ''}"><dt>${say('stat.seats')}</dt><dd>${say('stat.full', { pct: pct(f.utilizationPct) })}</dd><small>${say('stat.available', { count: n(f.seats) })}</small></div>
      <div class="stat"><dt>${say('stat.tuition')}</dt><dd>${money(f.netRevenueM)}</dd><small>${say('stat.afterAid')}</small>${changed ? html`<small data-current>${say('stat.current', { value: money(current.netRevenueM) })}</small>` : ''}</div>
    </dl>
    <p class="muted">${say('bars.explain')}</p>
    <ul class="bars">
      <li class="bar-row"><span>${say('bars.seats')}</span>${bar(f.seats, max, 'bar-fill--prior')}<span class="num">${n(f.seats)}</span></li>
      <li class="bar-row"><span>${say('bars.demand')}</span>${bar(f.demand, max, f.unmet > 0 ? 'bar-fill--warn' : '')}<span class="num">${n(f.demand)}</span></li>
      <li class="bar-row"><span>${say('bars.enrolled')}</span>${bar(f.expected, max, 'bar-fill--ok')}<span class="num">${n(f.expected)}</span></li>
    </ul>
    ${f.unmet > 0 ? html`<p class="notice notice--warn">${say('note.unmet', { unmet: n(f.unmet), sections: f.sectionsNeeded })}</p>` : ''}
    ${view(state)?.ui?.notice ? notice(text, `connected.${view(state).ui.notice}`) : ''}
    ${view(state)?.ui?.error ? html`<p role="alert" class="notice notice--warn" data-scenario-error="${view(state).ui.error}">${say(`connected.error.${view(state).ui.error}`)}</p>` : ''}
  </div>`
}

/** The saved scenarios next to the sliders: the server's runs for each, with the sliders' run as the last column. */
export const renderSaved = (body, state) => {
  const data = unwrap(body)
  const text = textOf(state), { say, plain, n, pct, money } = text
  const forecast = bodyOf(state.resources?.[scenarioResources.forecast.id])
  if (!data?.found || !Array.isArray(data.scenarios)) return html`<p role="status">${say('connected.unavailable')}</p>`
  if (!data.scenarios.length) return html`<section data-forecast-compare><p>${say('compare.empty')}</p></section>`
  const columns = [...data.scenarios.map((item, index) => ({ head: `${plain('compare.saved', { n: index + 1 })}: ${item.label}`, run: item.result, id: item.id })), ...(forecast?.found ? [{ head: plain('compare.sliders'), run: forecast.result }] : [])]
  const base = forecast?.base ?? { seatsPerSection: 60 }
  const rows = [
    ['compare.aid', (run) => pct(run.settings.aidPct)], ['compare.outreach', (run) => plain(`level.${run.settings.outreach}`)], ['compare.sections', (run) => sectionsText(text, base, run.settings.sections)],
    ['compare.enrolled', (run) => n(run.expected)], ['compare.yield', (run) => pct(run.yieldPct, 1)], ['compare.full', (run) => pct(run.utilizationPct)], ['compare.tuition', (run) => money(run.netRevenueM)],
  ]
  return html`<section data-forecast-compare>
    <div class="table-wrap" role="group" aria-label="${plain('compare.caption')}" tabindex="0"><table class="data"><caption class="sr-only">${say('compare.caption')}</caption>
      <thead><tr><th scope="col">${say('compare.measure')}</th>${columns.map((column) => html`<th scope="col" class="num">${column.head}</th>`)}</tr></thead>
      <tbody>${rows.map(([id, value]) => html`<tr><th scope="row">${say(id)}</th>${columns.map((column) => html`<td class="num">${value(column.run)}</td>`)}</tr>`)}</tbody></table></div>
    <div class="row">${data.scenarios.map((item, index) => html`<button type="button" class="btn btn--quiet" data-action="scenario-remove-live" data-id="${item.id}">${say('compare.remove', { n: index + 1 })}</button>`)}</div>
  </section>`
}

const refusalOf = (response) => {
  const code = response?.body?.error?.code ?? response?.code
  return ['SCENARIO_LIMIT', 'SCENARIO_INPUT_INVALID', 'SCENARIO_NOT_FOUND', 'STEP_UP_REQUIRED', 'OFFLINE'].includes(code) ? code : 'other'
}

/**
 * File a self-service request for the signed-in executive and confirm it as the owner. The subject is the caller, named by the session
 * and never by the page. A failed step keeps the sliders as they are and says why.
 */
const fileAndRun = async (store, payload, goal) => {
  const actor = store.getState().actor
  if (!actor?.id) return { ok: false, code: 'NOT_FOUND' }
  const made = await store.change(SCENARIO_PATHS.save, { subject: actor.id, accessReason: 'Enrollment planning', goal, payload })
  if (made?.status !== 202 || !made.body?.proposal?.id) { setView(store, { ui: { error: refusalOf(made) } }); return made }
  const run = await store.change(`/v1/platform/proposals/${encodeURIComponent(made.body.proposal.id)}/execute`, { baseRevision: made.body.proposal.revision })
  if (!(run?.status >= 200 && run.status < 300)) { setView(store, { ui: { error: refusalOf(run) } }); return run }
  setView(store, { ui: { notice: 'saved' } })
  await store.load()
  return run
}

export const scenarioBindings = Object.freeze({
  change: {
    'scenario-live': async (store, el) => {
      const forecast = bodyOf(store.getState().resources?.[scenarioResources.forecast.id])
      const settings = { ...(forecast?.scenario ?? {}), ...view(store.getState())?.settings, [el.dataset.field]: Number(el.value) }
      if (!FIELDS.includes(el.dataset.field)) return { ok: false, code: 'UNKNOWN_FIELD' }
      setView(store, { settings, ui: {} })
      return store.load()
    },
  },
  submit: {
    'scenario-sentence-live': async (store, form) => {
      const sentence = String(form.elements.namedItem('sentence')?.value ?? '').trim().slice(0, 280)
      const state = store.getState(), forecast = bodyOf(state.resources?.[scenarioResources.forecast.id])
      if (!sentence || !forecast?.found) return { ok: false, code: 'NOT_READY' }
      const current = { ...forecast.scenario, ...view(state)?.settings }
      const query = new URLSearchParams({ sentence, ...Object.fromEntries(FIELDS.map((field) => [field, String(current[field])])) })
      await store.loadDetail(`${SCENARIO_PATHS.sentence}?${query}`)
      const answer = unwrap(bodyOf(store.getState().detail))
      if (answer?.found && answer.settings) { setView(store, { suggestion: { source: 'model', settings: answer.settings, clamped: answer.clamped ?? [] } }); return { ok: true } }
      // No model (unserved, offline, refused or unreadable): the screen's own plain rules read it, with the source said.
      const read = scenarioFromSentence(sentence, current)
      setView(store, { suggestion: read ? { source: 'rules', settings: read.settings, clamped: read.clamped ?? [] } : 'none' })
      return { ok: true }
    },
  },
  click: {
    'scenario-reset-live': async (store) => { setView(store, { settings: null, ui: {} }); return store.load() },
    'scenario-save-live': async (store) => {
      const state = store.getState(), forecast = bodyOf(state.resources?.[scenarioResources.forecast.id])
      if (!forecast?.found) return { ok: false, code: 'NOT_READY' }
      const saved = bodyOf(state.resources?.[scenarioResources.saved.id])
      const label = plainOf(messagesFor(state.preferences).message('compare.saved', { n: (saved?.scenarios?.length ?? 0) + 1 }))
      return fileAndRun(store, { label, settings: forecast.scenario }, 'Save my forecast scenario')
    },
    'scenario-apply-live': async (store) => {
      const suggestion = view(store.getState())?.suggestion
      if (!suggestion?.settings) return { ok: false, code: 'NOT_READY' }
      setView(store, { settings: suggestion.settings, suggestion: null, ui: {} })
      return store.load()
    },
    'scenario-dismiss-live': (store) => { setView(store, { suggestion: null }); return { ok: true } },
    'scenario-remove-live': (store, el) => fileAndRun(store, { remove: el.dataset.id }, 'Remove my saved forecast scenario'),
  },
})
