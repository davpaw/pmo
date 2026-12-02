import { html } from '@highered/shared-ui'

const PAGE_SIZE = 20
const text = (value) => String(value ?? '').trim()

export const CATALOG_DOCUMENTS_PATH = '/v1/platform/catalog-knowledge/documents'
export const CATALOG_SEARCH_PATH = '/v1/platform/catalog-knowledge/search'

/** The platform address and the person's session, from the same hook the other platform calls use. No Query token is read. */
export const platformConnection = (env = import.meta.env || {}, hook = globalThis.HIGHERED_PLATFORM || {}) => {
  const baseUrl = text(hook.baseUrl || env.VITE_PLATFORM_API_URL).replace(/\/$/, '')
  return {
    baseUrl,
    configured: Boolean(baseUrl && env.VITE_CATALOG_RETRIEVAL_ENABLED === 'true'),
    getToken: typeof hook.getToken === 'function' ? hook.getToken : () => (env.DEV ? env.VITE_PLATFORM_DEV_TOKEN : null),
    fetchImpl: hook.fetchImpl || globalThis.fetch,
  }
}
const compact = (value, length = 280) => text(value).replace(/\s+/g, ' ').slice(0, length)
const apiBase = () => text(import.meta.env.VITE_CATALOG_API_URL || '/api/catalog').replace(/\/$/, '')
const request = async (path) => {
  const response = await fetch(`${apiBase()}${path}`)
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || `Catalog API returned HTTP ${response.status}.`)
  return payload
}
const asQuery = (values = {}) => {
  const params = new URLSearchParams()
  Object.entries(values).forEach(([key, value]) => { if (text(value)) params.set(key, value) })
  return params.toString() ? `?${params}` : ''
}
const snippet = (result) => text(result?.content || result?.text || result?.snippet || result?.answer || result?.document?.content)

const detail = (course) => course ? html`
  <article class="pitt-course-detail" aria-live="polite">
    <p class="eyebrow">${course.subject} · ${course.academicPeriod}</p>
    <h2>${course.code} · ${course.title}</h2>
    <div class="pitt-detail-facts"><span>${course.credits} credits</span><span>${course.level}</span><span>${course.format}</span><span>${course.status}</span></div>
    <p class="pitt-description">${course.notes || 'No description was supplied in this source record.'}</p>
    <section><h3>Program and requirement context</h3><p>${course.programEligibility?.length ? course.programEligibility.join(' · ') : 'No program eligibility mapping supplied.'}</p>${course.requiredFor?.length ? html`<p class="pitt-muted">Required for: ${course.requiredFor.join(' · ')}</p>` : ''}</section>
    <section><h3>Catalog status</h3><p>Catalog record only · ${course.schedule} · instructor: ${course.instructor}. Section inventory and registration eligibility are not represented by this source.</p></section>
    <footer>Source record: ${course.id} · ${course.version} · Pitt 2026–2027 Undergraduate Catalog</footer>
  </article>
` : html`<article class="pitt-course-detail"><p class="pitt-muted">Choose a course to inspect its server-loaded catalog record.</p></article>`

export const createPittCatalogPrototype = ({ onChange }) => {
  const state = {
    view: 'browse', filters: { q: '', subject: '', program: '', course: '', level: '', credits: '', format: '', campus: '', school: '' }, page: 0,
    metadata: null, results: [], total: 0, selectedCourseId: '', selectedCourse: null, unavailableFilters: [],
    loading: true, resultLoading: false, detailLoading: false, error: '', queryText: 'What calculus course is appropriate for a Computer Science student?',
    queryResults: [], queryLoading: false, queryStatus: 'ready', queryError: '', remoteResults: [], mappingApproved: false, duplicateResolutionApproved: false, releaseApproved: false,
  }
  const redraw = () => onChange()

  const loadDetail = async (id) => {
    if (!id) return
    state.selectedCourseId = id; state.detailLoading = true; state.error = ''; redraw()
    try { state.selectedCourse = await request(`/courses/${encodeURIComponent(id)}`) } catch (error) { state.error = error.message }
    state.detailLoading = false; redraw()
  }
  const loadBrowse = async () => {
    state.resultLoading = true; state.error = ''; redraw()
    try {
      const endpoint = state.filters.subject ? `/subjects/${encodeURIComponent(state.filters.subject)}` : '/courses'
      const filters = { ...state.filters, subject: state.filters.subject ? '' : state.filters.subject, offset: state.page * PAGE_SIZE, limit: PAGE_SIZE }
      const response = await request(`${endpoint}${asQuery(filters)}`)
      state.results = response.courses; state.total = response.total; state.unavailableFilters = response.unavailableFilters || []
      if (!state.selectedCourseId && response.courses[0]) loadDetail(response.courses[0].id)
    } catch (error) { state.error = error.message; state.results = []; state.total = 0 }
    state.resultLoading = false; redraw()
  }
  const initialize = async () => {
    state.loading = true; redraw()
    try { state.metadata = await request('/meta') } catch (error) { state.error = error.message }
    state.loading = false; redraw()
    await loadBrowse()
  }
  const loadLocalQuery = async () => {
    state.queryLoading = true; state.queryError = ''; redraw()
    try { state.queryResults = (await request(`/courses${asQuery({ q: state.queryText, limit: 6 })}`)).courses } catch (error) { state.queryError = error.message; state.queryResults = [] }
    state.queryLoading = false; redraw()
  }
  // Cited retrieval goes through the platform, which holds the Query token, applies the person's guidance consent and
  // the egress allowlist, and audits refusals. The page sends only the person's own platform session.
  const runQueryService = async () => {
    const platform = platformConnection()
    if (!platform.configured) { state.queryError = 'Cited retrieval needs the platform. Set VITE_PLATFORM_API_URL and VITE_CATALOG_RETRIEVAL_ENABLED=true.'; redraw(); return }
    state.queryStatus = 'loading'; state.queryError = ''; state.remoteResults = []; redraw()
    const session = platform.getToken()
    const headers = { accept: 'application/json', 'content-type': 'application/json', ...(session ? { authorization: `Bearer ${session}` } : {}) }
    const call = async (path, init = {}) => {
      const response = await platform.fetchImpl(`${platform.baseUrl}${path}`, { headers, ...init })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload?.error?.message || `Catalog retrieval returned HTTP ${response.status}.`)
      return payload
    }
    try {
      const { documents } = await call(CATALOG_DOCUMENTS_PATH)
      if (!Array.isArray(documents)) throw new Error('The platform did not return a catalog document list.')
      const documentIds = documents.map((document) => document.id)
      const payload = await call(CATALOG_SEARCH_PATH, { method: 'POST', body: JSON.stringify({ query: text(state.queryText), documentIds: documentIds.length ? documentIds : null, limit: 4 }) })
      if (!Array.isArray(payload?.results)) throw new Error('The platform did not return cited results.')
      state.remoteResults = payload.results; state.queryStatus = 'complete'
    } catch (error) { state.queryError = error.message || 'Catalog retrieval failed.'; state.queryStatus = 'error' }
    redraw()
  }

  const renderBrowse = () => {
    const facets = state.metadata?.facets || { subjects: [], programs: [], levels: [], credits: [], formats: [], campus: { available: false }, school: { available: false } }
    const pages = Math.max(1, Math.ceil(state.total / PAGE_SIZE))
    return html`<section class="pitt-browser-layout"><form class="pitt-filters" data-pitt-action="filters"><label>Search Pitt courses<input name="q" value="${state.filters.q}" placeholder="Code, title, topic, or program" /></label><label>Subject<select name="subject"><option value="">All ${facets.subjects.length} subjects</option>${facets.subjects.map((value) => html`<option value="${value}" ${state.filters.subject === value ? 'selected' : ''}>${value}</option>`)}</select></label><label>Major / program<select name="program"><option value="">All mapped programs</option>${facets.programs.map((value) => html`<option value="${value}" ${state.filters.program === value ? 'selected' : ''}>${value}</option>`)}</select></label><label>Class / course<input name="course" value="${state.filters.course}" placeholder="e.g. MATH 0220" /></label><label>Level<select name="level"><option value="">All levels</option>${facets.levels.map((value) => html`<option value="${value}" ${state.filters.level === value ? 'selected' : ''}>${value}</option>`)}</select></label><label>Credits<select name="credits"><option value="">Any credit value</option>${facets.credits.map((value) => html`<option value="${value}" ${state.filters.credits === value ? 'selected' : ''}>${value} credits</option>`)}</select></label><label>Format<select name="format"><option value="">All formats</option>${facets.formats.map((value) => html`<option value="${value}" ${state.filters.format === value ? 'selected' : ''}>${value}</option>`)}</select></label><label>Campus<select name="campus" ${facets.campus.available ? '' : 'disabled'}><option value="">${facets.campus.available ? 'All campuses' : 'Not in Pitt source'}</option>${(facets.campus.values || []).map((value) => html`<option value="${value}">${value}</option>`)}</select></label><label>School<select name="school" ${facets.school.available ? '' : 'disabled'}><option value="">${facets.school.available ? 'All schools' : 'Not in Pitt source'}</option>${(facets.school.values || []).map((value) => html`<option value="${value}">${value}</option>`)}</select></label><button type="submit">Apply filters</button><button type="button" class="quiet-button" data-pitt-action="clear-filters">Clear</button></form><div class="pitt-results-pane"><div class="pitt-result-count" aria-live="polite">${state.resultLoading ? 'Loading server results…' : `${state.total.toLocaleString()} course${state.total === 1 ? '' : 's'} found`}</div>${state.unavailableFilters.length ? html`<p class="pitt-muted">${state.unavailableFilters.join(' and ')} filter${state.unavailableFilters.length === 1 ? ' is' : 's are'} not present in this Pitt source and were not applied.</p>` : ''}<div class="pitt-course-list">${state.results.map((course) => html`<button type="button" class="pitt-course-row ${course.id === state.selectedCourseId ? 'is-selected' : ''}" data-pitt-action="select-course" data-course-id="${course.id}"><span class="pitt-course-code">${course.code}</span><strong>${course.title}</strong><span>${course.credits} credits · ${course.level || 'Undergraduate'} · ${course.format || 'Format not supplied'}</span></button>`)}</div><div class="pitt-pagination"><button type="button" class="quiet-button" data-pitt-action="previous-page" ${state.page ? '' : 'disabled'}>Previous</button><span>Page ${state.page + 1} of ${pages}</span><button type="button" class="quiet-button" data-pitt-action="next-page" ${state.page + 1 < pages ? '' : 'disabled'}>Next</button></div></div>${state.detailLoading ? html`<article class="pitt-course-detail"><p class="pitt-muted">Loading course detail…</p></article>` : detail(state.selectedCourse)}</section>`
  }
  const renderQuery = () => html`<section class="pitt-query-layout"><article class="pitt-query-card"><p class="eyebrow">Catalog query</p><h2>Find course evidence</h2><p class="pitt-muted">Natural-language terms are ranked by the server; the browser receives only matching records.</p><form data-pitt-action="local-query" class="pitt-query-form"><label>Question or search terms<textarea name="queryText">${state.queryText}</textarea></label><button type="submit" ${state.queryLoading ? 'disabled' : ''}>${state.queryLoading ? 'Searching…' : 'Search Pitt catalog'}</button></form>${state.queryResults.length ? html`<div class="pitt-query-results">${state.queryResults.map((course) => html`<button type="button" class="pitt-evidence" data-pitt-action="select-query-course" data-course-id="${course.id}"><strong>${course.code} · ${course.title}</strong><span>${course.credits} credits · ${course.subject} · ${course.level}</span><em>Local source: server-side Pitt catalog search · ${course.version}</em></button>`)}</div>` : html`<p class="pitt-muted">Run a server-side search to see matching course records.</p>`}</article><article class="pitt-query-card"><p class="eyebrow">Query service</p><h2>Cited retrieval (optional)</h2><form data-pitt-action="remote-query" class="pitt-query-form"><p class="pitt-muted">${platformConnection().configured ? 'Sent through the platform with your sign-in. Your question leaves only if you have turned on guidance in your AI settings.' : 'Not connected: cited retrieval runs through the platform once it is set up.'}</p><button type="submit" ${state.queryStatus === 'loading' ? 'disabled' : ''}>${state.queryStatus === 'loading' ? 'Retrieving…' : 'Retrieve cited passages'}</button></form>${state.queryError ? html`<p class="pitt-error" role="alert">${state.queryError}</p>` : ''}${state.remoteResults.length ? html`<div class="pitt-query-results">${state.remoteResults.map((result, index) => html`<article class="pitt-evidence"><strong>${result.title || result.documentTitle || `Catalog evidence ${index + 1}`}</strong><span>${compact(snippet(result)) || 'No excerpt returned.'}</span><em>${result.citation || result.source || result.documentId || 'Query catalog-domain result'}</em></article>`)}</div>` : html`<p class="pitt-muted">No service retrieval yet. Query REST remains optional.</p>`}</article></section>`
  const renderAdmin = () => {
    const metadata = state.metadata; const snapshot = metadata?.importStaging?.snapshot; const findings = metadata?.importStaging?.reviewRequired || []
    const ready = state.mappingApproved && state.duplicateResolutionApproved && state.releaseApproved && !snapshot?.reviewRequired && !snapshot?.invalidRows
    return html`<section class="pitt-admin-layout"><article class="pitt-admin-card pitt-admin-source"><p class="eyebrow">Catalog source</p><h2>${metadata?.source?.sourceCatalogName || 'Loading source metadata…'}</h2><dl><dt>Source ID</dt><dd>${metadata?.source?.sourceCatalogId || '—'}</dd><dt>Generated</dt><dd>${metadata?.source?.sourceGeneratedAt || '—'}</dd><dt>Source model</dt><dd>${metadata?.source?.reference || '—'}</dd><dt>API</dt><dd>${apiBase()}</dd></dl></article><article class="pitt-admin-card"><p class="eyebrow">Canonical staging</p><h2>Import review</h2><div class="pitt-admin-metrics"><span><strong>${snapshot?.suppliedRows?.toLocaleString() || '—'}</strong> supplied</span><span><strong>${snapshot?.acceptedRows?.toLocaleString() || '—'}</strong> accepted</span><span><strong>${snapshot?.deduplicatedRows ?? '—'}</strong> deduplicated</span><span><strong>${snapshot?.reviewRequired ?? '—'}</strong> conflicts</span></div><p class="pitt-muted">Fingerprint: ${snapshot?.fingerprint || 'Loading…'} · adapter: ${snapshot?.schemaVersion || '—'}</p>${findings.length ? html`<ul class="pitt-review-list">${findings.map((finding) => html`<li><strong>${finding.courseCode}</strong> · rows ${finding.rowNumbers.join(', ')} · ${finding.reason}</li>`)}</ul>` : html`<p class="pitt-success">No conflicting source definitions require review.</p>`}</article><article class="pitt-admin-card"><p class="eyebrow">Release controls</p><h2>Approval gates</h2><label class="pitt-check"><input type="checkbox" data-pitt-action="approval" data-approval="mappingApproved" ${state.mappingApproved ? 'checked' : ''} />Mapping reviewed</label><label class="pitt-check"><input type="checkbox" data-pitt-action="approval" data-approval="duplicateResolutionApproved" ${state.duplicateResolutionApproved ? 'checked' : ''} />Duplicate/conflict resolution reviewed</label><label class="pitt-check"><input type="checkbox" data-pitt-action="approval" data-approval="releaseApproved" ${state.releaseApproved ? 'checked' : ''} />Catalog release approved</label><button type="button" ${ready ? '' : 'disabled'}>Create reviewed draft release</button><p class="pitt-muted">${ready ? 'All review gates are complete.' : findings.length ? 'Resolve current source conflicts before a draft release can be created.' : 'All three explicit review gates are required.'}</p></article><article class="pitt-admin-card"><p class="eyebrow">Server-side facets</p><h2>Available source dimensions</h2><p>Subject, major/program, class/course, level, credits, format, tags, and academic period are filtered on the server. Campus and school are accepted API dimensions but disabled until the source or approved enrichment supplies them.</p><div class="pitt-admin-metrics"><span><strong>${metadata?.counts?.courses?.toLocaleString() || '—'}</strong> courses</span><span><strong>${metadata?.counts?.subjects || '—'}</strong> subjects</span><span><strong>${metadata?.counts?.programs || '—'}</strong> programs</span></div></article></section>`
  }
  const render = () => html`<section class="pitt-catalog-prototype"><header class="pitt-prototype-head"><div><p class="eyebrow">University of Pittsburgh · prototype</p><h2>Pitt catalog access</h2><p class="pitt-muted">${state.loading ? 'Loading server-side catalog metadata…' : `${state.metadata?.counts?.courses?.toLocaleString() || 0} courses · ${state.metadata?.counts?.subjects || 0} subjects · server-side pages and subject slices`}</p></div><span class="pitt-source-badge">${state.loading ? 'Loading source…' : 'Server-loaded catalog data'}</span></header><nav class="pitt-tabs" aria-label="Pitt catalog prototype views"><button type="button" class="tab ${state.view === 'browse' ? 'is-selected' : ''}" data-pitt-action="show-browse">Browse</button><button type="button" class="tab ${state.view === 'query' ? 'is-selected' : ''}" data-pitt-action="show-query">Query</button><button type="button" class="tab ${state.view === 'admin' ? 'is-selected' : ''}" data-pitt-action="show-admin">Admin</button></nav>${state.error ? html`<p class="pitt-error" role="alert">${state.error}</p>` : ''}${state.view === 'browse' ? renderBrowse() : state.view === 'query' ? renderQuery() : renderAdmin()}</section>`
  const bindEvents = () => {
    document.querySelector('[data-pitt-action="show-browse"]')?.addEventListener('click', () => { state.view = 'browse'; redraw() })
    document.querySelector('[data-pitt-action="show-query"]')?.addEventListener('click', () => { state.view = 'query'; redraw() })
    document.querySelector('[data-pitt-action="show-admin"]')?.addEventListener('click', () => { state.view = 'admin'; redraw() })
    document.querySelector('[data-pitt-action="filters"]')?.addEventListener('submit', (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); state.filters = Object.fromEntries(Object.keys(state.filters).map((key) => [key, text(form.get(key))])); state.page = 0; loadBrowse() })
    document.querySelector('[data-pitt-action="clear-filters"]')?.addEventListener('click', () => { state.filters = { q: '', subject: '', program: '', course: '', level: '', credits: '', format: '', campus: '', school: '' }; state.page = 0; loadBrowse() })
    document.querySelector('[data-pitt-action="previous-page"]')?.addEventListener('click', () => { state.page -= 1; loadBrowse() })
    document.querySelector('[data-pitt-action="next-page"]')?.addEventListener('click', () => { state.page += 1; loadBrowse() })
    document.querySelectorAll('[data-pitt-action="select-course"], [data-pitt-action="select-query-course"]').forEach((button) => button.addEventListener('click', () => { state.view = 'browse'; loadDetail(button.dataset.courseId) }))
    document.querySelector('[data-pitt-action="local-query"]')?.addEventListener('submit', (event) => { event.preventDefault(); state.queryText = text(new FormData(event.currentTarget).get('queryText')); loadLocalQuery() })
    document.querySelector('[data-pitt-action="remote-query"]')?.addEventListener('submit', (event) => { event.preventDefault(); runQueryService() })
    document.querySelectorAll('[data-pitt-action="approval"]').forEach((input) => input.addEventListener('change', () => { state[input.dataset.approval] = input.checked; redraw() }))
  }
  return { render, bindEvents, initialize }
}
