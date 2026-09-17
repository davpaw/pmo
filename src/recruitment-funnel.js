/**
 * Admissions intake, identity resolution, and quality operations.
 *
 * These figures are intentionally aggregate demo data. A production caller
 * reaches the same services through its authorized API or GW MCP envelope;
 * neither interface gets an unscoped prospect export.
 */

const STORAGE_KEY = 'highered-recruitment-funnel-view-v1'

export const RECRUITMENT_FUNNEL_VIEWS = Object.freeze([
  { id: 'overview', label: 'Funnel', description: 'Conversion and the one next operational decision.' },
  { id: 'quality', label: 'Data quality', description: 'Freshness, identity, address, and enrichment exceptions.' },
  { id: 'api', label: 'Service API', description: 'Queryable contract for any authorized interface.' },
])

export const RECRUITMENT_QUALITY_SERVICES = Object.freeze([
  {
    method: 'POST',
    path: '/v1/admissions/recruitment/intake',
    label: 'Ingest an observation',
    purpose: 'Accept a typed source observation, validate its schema, normalize an address, and retain raw-field lineage.',
    returns: 'receiptId, canonicalPersonRef, validation, provenance',
  },
  {
    method: 'GET',
    path: '/v1/admissions/recruitment/quality',
    label: 'Query quality',
    purpose: 'Return counts, freshness, required-field completeness, duplicate clusters, and normalization outcomes by source or period.',
    returns: 'counts, freshness, qualityChecks, exceptionQueue',
  },
  {
    method: 'GET',
    path: '/v1/admissions/recruitment/prospects',
    label: 'Query canonical prospects',
    purpose: 'Return a caller-scoped virtual view with source lineage and filters such as program interest, campus, and campaign.',
    returns: 'items, totalCount, filtersApplied, fieldProvenance',
  },
])

export const RECRUITMENT_FUNNEL_STAGES = Object.freeze([
  { label: 'Source observations', value: '12,480', note: 'Typed events received from six connected and staff-entered sources.' },
  { label: 'Canonical people', value: '10,903', note: 'Person and household resolution preserves every contributing source.' },
  { label: 'Ready for outreach', value: '9,876', note: 'Current consent, usable contact route, and normalized location.' },
  { label: 'Qualified prospects', value: '3,214', note: 'Campaign fit is reviewable; it is not an admission decision.' },
])

export const RECRUITMENT_SOURCE_HEALTH = Object.freeze([
  { source: 'Web inquiries', received: '4 min ago', health: 'Current', detail: '4,220 observations · 99.4% typed contact fields' },
  { source: 'Application and CRM', received: '9 min ago', health: 'Current', detail: '2,704 observations · canonical IDs reconciled' },
  { source: 'Counselor & event import', received: '47 min ago', health: 'Review', detail: '1,138 observations · 42 address corrections queued' },
  { source: 'Partner lead feed', received: '2 hr ago', health: 'Stale', detail: '1,992 observations · service owner notified' },
])

export const RECRUITMENT_EXCEPTION_QUEUE = Object.freeze([
  { title: 'Partner feed freshness breach', owner: 'Integration owner', action: 'Retry feed; retain the last verified receipt.', impact: '1 source · 2 hours old' },
  { title: 'Duplicate identity clusters', owner: 'Admissions data steward', action: 'Review shared identifiers before a merge is proposed.', impact: '86 clusters' },
  { title: 'Low-confidence addresses', owner: 'Recruiting operations', action: 'Confirm normalized address or use the source value.', impact: '42 records' },
])

const readView = () => {
  try {
    const view = globalThis.localStorage?.getItem(STORAGE_KEY)
    return RECRUITMENT_FUNNEL_VIEWS.some((item) => item.id === view) ? view : 'overview'
  } catch {
    return 'overview'
  }
}

const writeView = (view) => {
  try { globalThis.localStorage?.setItem(STORAGE_KEY, view) } catch { /* display preference only */ }
}

export const normalizeRecruitmentFunnelState = (value = {}) => ({
  view: RECRUITMENT_FUNNEL_VIEWS.some((item) => item.id === value.view) ? value.view : 'overview',
})

export const renderRecruitmentFunnel = ({ escapeHtml }) => {
  const view = readView()
  const overview = `
    <div class="recruitment-funnel-stages">${RECRUITMENT_FUNNEL_STAGES.map((stage) => `<article><strong>${stage.value}</strong><span>${escapeHtml(stage.label)}</span><small>${escapeHtml(stage.note)}</small></article>`).join('')}</div>
    <div class="recruitment-funnel-focus"><div><p class="eyebrow">One decision first</p><h4>Resolve the stale partner feed before its prospects enter an outreach queue.</h4><p>Existing, verified observations stay usable. The system does not invent freshness or overwrite a source record while it waits.</p></div><button type="button" class="secondary-button" data-recruitment-funnel-view="quality">Review exceptions</button></div>
    <div class="recruitment-funnel-promise"><strong>Origin survives cleanup.</strong><span>Every canonical person links to immutable source observations, received time, field-level provenance, normalization result, and any proposed—not silent—merge.</span></div>
  `
  const quality = `
    <div class="recruitment-source-health">${RECRUITMENT_SOURCE_HEALTH.map((source) => `<article><div><strong>${escapeHtml(source.source)}</strong><small>Last receipt ${escapeHtml(source.received)}</small></div><p>${escapeHtml(source.detail)}</p><em class="${source.health === 'Stale' ? 'is-warning' : ''}">${escapeHtml(source.health)}</em></article>`).join('')}</div>
    <div class="recruitment-exception-head"><div><p class="eyebrow">Exception queue</p><h4>Automate validation; route ambiguity with evidence.</h4></div><span>3 owner queues</span></div>
    <div class="recruitment-exception-list">${RECRUITMENT_EXCEPTION_QUEUE.map((item) => `<article><div><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.owner)}</small></div><p>${escapeHtml(item.action)}</p><em>${escapeHtml(item.impact)}</em></article>`).join('')}</div>
    <div class="recruitment-funnel-promise"><strong>Quality controls:</strong><span>Validate types and required fields at intake; resolve duplicates with evidence; normalize addresses without deleting originals; enrich only from approved sources; retain freshness and consent state for every observation.</span></div>
  `
  const api = `
    <div class="recruitment-api-intro"><p class="eyebrow">Interface-neutral services</p><h4>One contract for web, staff console, voice, text, and conversational tools.</h4><p>GW MCP can translate an authorized question into these services, but HigherEd validates authentication, role scope, consent, and query limits before any model receives context.</p></div>
    <div class="recruitment-api-list">${RECRUITMENT_QUALITY_SERVICES.map((service) => `<article><div class="recruitment-api-path"><span>${service.method}</span><code>${escapeHtml(service.path)}</code></div><strong>${escapeHtml(service.label)}</strong><p>${escapeHtml(service.purpose)}</p><small>Returns: ${escapeHtml(service.returns)}</small></article>`).join('')}</div>
    <div class="recruitment-api-query"><strong>Supported questions</strong><span>“How many current prospects came from each source?” · “Which feeds are stale?” · “What address normalization exceptions need review?”</span></div>
  `
  const content = view === 'quality' ? quality : view === 'api' ? api : overview

  return `
    <section class="panel recruitment-funnel" data-recruitment-funnel>
      <div class="section-heading"><div><p class="eyebrow">Recruitment intake</p><h3>A reliable funnel starts before outreach</h3><p>Bring many sources into one traceable prospect view, then let quality exceptions—not hidden records—drive the next work.</p></div></div>
      <div class="recruitment-funnel-tabs" role="tablist" aria-label="Recruitment funnel views">${RECRUITMENT_FUNNEL_VIEWS.map((item) => `<button type="button" role="tab" class="${view === item.id ? 'is-active' : ''}" aria-selected="${view === item.id}" data-recruitment-funnel-view="${item.id}"><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.description)}</small></button>`).join('')}</div>
      <div class="recruitment-funnel-window" role="tabpanel">${content}</div>
    </section>
  `
}

export const bindRecruitmentFunnel = (renderApp) => {
  document.querySelectorAll('[data-recruitment-funnel-view]').forEach((button) => button.addEventListener('click', () => {
    writeView(button.dataset.recruitmentFunnelView)
    renderApp()
  }))
}
