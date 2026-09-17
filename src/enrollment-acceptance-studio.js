/**
 * Cohort-level acceptance planning for Enrollment.
 *
 * Forecast bands support capacity and aid planning; they never determine an
 * individual admission result or replace published aid eligibility rules.
 */

const STORAGE_KEY = 'highered-enrollment-acceptance-studio-v1'

export const ACCEPTANCE_STUDIO_VIEWS = Object.freeze([
  { id: 'plan', label: 'Class plan', description: 'Expected class size and the next planning decision.' },
  { id: 'simulation', label: 'Simulations', description: 'Compare aid and capacity scenarios before release.' },
  { id: 'rules', label: 'Rules & trace', description: 'Ordered decisions, workflow branches, and service contract.' },
])

export const ACCEPTANCE_SCENARIOS = Object.freeze([
  { id: 'standard', label: 'Standard published packages', projectedAcceptances: 618, aidSpend: '$4.12M', note: 'Uses current policy packages without a cohort reallocation.' },
  { id: 'need-aware', label: 'Need-aware, policy-safe mix', projectedAcceptances: 648, aidSpend: '$4.30M', note: 'Models eligible published aid bands, documented need, and accepted package timing.' },
  { id: 'conservative', label: 'Conservative response', projectedAcceptances: 584, aidSpend: '$4.12M', note: 'Stress test for lower response, longer decision cycles, and no late-cycle uplift.' },
])

export const ACCEPTANCE_YIELD_BANDS = Object.freeze([
  { label: 'Likely to accept outright', cohort: '46% of active offers', probability: '83% simulated acceptance', detail: 'Cohort signal based on explicit response, deposit intent, and permitted engagement—not a final decision.' },
  { label: 'Aid-sensitive, within policy', cohort: '21% of active offers', probability: '56% with an eligible package', detail: 'Model the timing and published aid band; eligibility rules and human review remain controlling.' },
  { label: 'Self-reported second choice', cohort: '12% of active offers', probability: '35% simulated acceptance', detail: 'Use only disclosed preference and recent response; offer clear information, never pressure.' },
  { label: 'Still evaluating', cohort: '21% of active offers', probability: '40% simulated acceptance', detail: 'Do not assume an outcome. Route meaningful questions and preserve uncertainty in the forecast.' },
])

export const ACCEPTANCE_RULES = Object.freeze([
  ['1. Release guardrail', 'Term window, offer status, and program/campus capacity must be active before an offer plan can run.'],
  ['2. Aid eligibility', 'Published need, residency, program, verification, and compliance rules determine eligible aid bands.'],
  ['3. Capacity forecast', 'Calculate cohort acceptance ranges against target, maximum seats, and program-level constraints.'],
  ['4. Human review route', 'Route incomplete, low-confidence, or policy-conflicting cases to aid or admissions staff with the trace.'],
  ['5. Execute and observe', 'Release only an approved plan; record response, deposit, matriculation, and forecast drift for the next run.'],
])

export const ACCEPTANCE_SERVICE_API = Object.freeze([
  'POST /v1/enrollment/acceptance/simulations · cohort assumptions → forecast, capacity range, rule trace',
  'GET /v1/enrollment/acceptance/forecast · authorized aggregate yield, aid, and capacity questions',
  'POST /v1/enrollment/acceptance/plans · approved plan only → scheduler task and audit receipt',
])

const DEFAULT_STATE = Object.freeze({ view: 'plan', target: 640, capacity: 675, scenario: 'need-aware', runCount: 0 })

const clampInteger = (value, min, max, fallback) => {
  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback
}

export const normalizeAcceptanceStudioState = (state = {}) => ({
  view: ACCEPTANCE_STUDIO_VIEWS.some((view) => view.id === state.view) ? state.view : DEFAULT_STATE.view,
  target: clampInteger(state.target, 100, 5000, DEFAULT_STATE.target),
  capacity: clampInteger(state.capacity, 100, 5000, DEFAULT_STATE.capacity),
  scenario: ACCEPTANCE_SCENARIOS.some((scenario) => scenario.id === state.scenario) ? state.scenario : DEFAULT_STATE.scenario,
  runCount: clampInteger(state.runCount, 0, 999, 0),
})

const readState = () => {
  try {
    return normalizeAcceptanceStudioState(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || '{}'))
  } catch {
    return { ...DEFAULT_STATE }
  }
}

const writeState = (state) => {
  try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(normalizeAcceptanceStudioState(state))) } catch { /* display-only demo state */ }
}

export const buildAcceptanceForecast = (state = {}) => {
  const normalized = normalizeAcceptanceStudioState(state)
  const scenario = ACCEPTANCE_SCENARIOS.find((item) => item.id === normalized.scenario) || ACCEPTANCE_SCENARIOS[0]
  const projected = scenario.projectedAcceptances
  const targetDelta = projected - normalized.target
  const capacityDelta = normalized.capacity - projected
  return {
    ...normalized,
    scenario,
    projected,
    targetDelta,
    capacityDelta,
    targetRate: Math.round((projected / normalized.target) * 100),
    status: capacityDelta < 0 ? 'Capacity review required' : targetDelta < 0 ? 'Below target' : 'Within planned range',
  }
}

export const renderAcceptanceStudio = ({ escapeHtml }) => {
  const forecast = buildAcceptanceForecast(readState())
  const plan = `
    <div class="acceptance-studio-metrics">
      <article><strong>${forecast.projected}</strong><span>expected acceptances</span><small>${escapeHtml(forecast.scenario.label)}</small></article>
      <article><strong>${forecast.target}</strong><span>planned entering class</span><small>${forecast.targetRate}% of target forecasted</small></article>
      <article><strong>${forecast.capacityDelta >= 0 ? `${forecast.capacityDelta} seats` : `${Math.abs(forecast.capacityDelta)} over`}</strong><span>capacity headroom</span><small>${forecast.capacity} maximum planned seats</small></article>
      <article><strong>${forecast.scenario.aidSpend}</strong><span>modeled aid investment</span><small>Aggregate planning assumption only</small></article>
    </div>
    <div class="acceptance-studio-next"><div><p class="eyebrow">Planning status · ${escapeHtml(forecast.status)}</p><h4>${forecast.targetDelta >= 0 ? 'Keep the capacity watch active; the simulated class reaches its planned size.' : `Close an expected ${Math.abs(forecast.targetDelta)}-student gap without changing individual eligibility.`}</h4><p>${escapeHtml(forecast.scenario.note)} A strong entering class means supported students in viable programs, not simply the largest headcount.</p></div><button type="button" class="secondary-button" data-acceptance-studio-view="simulation">Compare scenarios</button></div>
    <div class="acceptance-yield-bands">${ACCEPTANCE_YIELD_BANDS.map((band) => `<article><h4>${escapeHtml(band.label)}</h4><strong>${escapeHtml(band.cohort)}</strong><span>${escapeHtml(band.probability)}</span><p>${escapeHtml(band.detail)}</p></article>`).join('')}</div>
    <div class="acceptance-studio-promise"><strong>Forecast, not fate.</strong><span>Percentages are aggregate, scenario-based planning inputs. Protected traits, inferred financial vulnerability, and unconsented data are excluded; no band changes a person’s admission outcome or aid eligibility.</span></div>
  `
  const simulation = `
    <div class="acceptance-simulation-controls">
      <label>Planned entering class<input type="number" min="100" max="5000" value="${forecast.target}" data-acceptance-studio-target /></label>
      <label>Maximum capacity<input type="number" min="100" max="5000" value="${forecast.capacity}" data-acceptance-studio-capacity /></label>
      <label>Scenario<select data-acceptance-studio-scenario>${ACCEPTANCE_SCENARIOS.map((scenario) => `<option value="${scenario.id}" ${forecast.scenario.id === scenario.id ? 'selected' : ''}>${escapeHtml(scenario.label)}</option>`).join('')}</select></label>
      <button type="button" class="primary-button" data-acceptance-studio-run>Run cohort simulation</button>
    </div>
    <div class="acceptance-simulation-table">${ACCEPTANCE_SCENARIOS.map((scenario) => {
      const variant = buildAcceptanceForecast({ ...forecast, scenario: scenario.id })
      return `<article class="${scenario.id === forecast.scenario.id ? 'is-selected' : ''}"><strong>${escapeHtml(scenario.label)}</strong><span>${variant.projected} expected acceptances · ${variant.targetRate}% of target</span><small>${escapeHtml(scenario.aidSpend)} · ${variant.capacityDelta >= 0 ? `${variant.capacityDelta} seats of headroom` : `${Math.abs(variant.capacityDelta)} seats over capacity`}</small></article>`
    }).join('')}</div>
    <div class="acceptance-simulation-logic"><strong>Simulation inputs</strong><span>Active offers, response timing, accepted deposits, published aid eligibility bands, self-reported preference where provided, target, and program/campus capacity. Each run is a cohort estimate; variance and assumption changes remain visible.</span>${forecast.runCount ? `<em>${forecast.runCount} simulation run${forecast.runCount === 1 ? '' : 's'} recorded in this browser.</em>` : ''}</div>
  `
  const rules = `
    <div class="acceptance-rules-list">${ACCEPTANCE_RULES.map(([title, detail]) => `<article><strong>${escapeHtml(title)}</strong><span>${escapeHtml(detail)}</span></article>`).join('')}</div>
    <div class="acceptance-workflow"><div><p class="eyebrow">Scheduler decision tree</p><h4>Offer released → response window → accepted → deposit or waiver → readiness → matriculated</h4><p>No response triggers a consented reminder and a queue—not a silent conclusion. Policy conflicts, capacity changes, and incomplete verification branch to an owned exception.</p></div><span>Trace required</span></div>
    <div class="acceptance-api-list">${ACCEPTANCE_SERVICE_API.map((entry) => `<code>${escapeHtml(entry)}</code>`).join('')}</div>
    <div class="acceptance-studio-promise"><strong>API and conversational access:</strong><span>Any authorized interface can ask aggregate quality and forecast questions through the GW MCP bridge. A record-changing offer plan requires the service scope, approval, and audit receipt before Scheduler runs it.</span></div>
  `
  const content = forecast.view === 'simulation' ? simulation : forecast.view === 'rules' ? rules : plan
  return `
    <section class="panel acceptance-studio" data-acceptance-studio>
      <div class="section-heading"><div><p class="eyebrow">Acceptance planning</p><h3>Plan the entering class before the deadline does</h3><p>Start with a credible cohort forecast, then drill into simulations and the policy-controlled decision path behind it.</p></div></div>
      <div class="acceptance-studio-tabs" role="tablist" aria-label="Enrollment acceptance planning views">${ACCEPTANCE_STUDIO_VIEWS.map((item) => `<button type="button" role="tab" class="${forecast.view === item.id ? 'is-active' : ''}" aria-selected="${forecast.view === item.id}" data-acceptance-studio-view="${item.id}"><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.description)}</small></button>`).join('')}</div>
      <div class="acceptance-studio-window" role="tabpanel">${content}</div>
    </section>
  `
}

export const bindAcceptanceStudio = (renderApp) => {
  document.querySelectorAll('[data-acceptance-studio-view]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), view: button.dataset.acceptanceStudioView })
    renderApp()
  }))
  document.querySelectorAll('[data-acceptance-studio-target], [data-acceptance-studio-capacity], [data-acceptance-studio-scenario]').forEach((control) => control.addEventListener('change', () => {
    writeState({
      ...readState(),
      target: document.querySelector('[data-acceptance-studio-target]')?.value,
      capacity: document.querySelector('[data-acceptance-studio-capacity]')?.value,
      scenario: document.querySelector('[data-acceptance-studio-scenario]')?.value,
    })
    renderApp()
  }))
  document.querySelectorAll('[data-acceptance-studio-run]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), runCount: readState().runCount + 1 })
    renderApp()
  }))
}
