/** Aggregate LogMap-like recruiting geography and consent-safe campaign handoff. */

const STORAGE_KEY = 'highered-recruitment-geo-studio-v1'

export const RECRUITMENT_GEO_VIEWS = Object.freeze([
  { id: 'map', label: 'World map', description: 'Where the active applicant cohort is distributed.' },
  { id: 'trends', label: 'Cohort trends', description: 'Volume, inquiry-to-apply movement, and consent over time.' },
  { id: 'campaign', label: 'Campaign handoff', description: 'Send only eligible, opted-in cohort members to MarketCircle.' },
])

export const RECRUITMENT_GEO_FILTERS = Object.freeze([
  { id: 'sex', label: 'Sex (self-described)', options: [['all', 'All'], ['female', 'Female'], ['male', 'Male'], ['nonbinary', 'Nonbinary / another identity']] },
  { id: 'firstGen', label: 'First-generation', options: [['all', 'All'], ['yes', 'First-gen'], ['no', 'Not first-gen'], ['unknown', 'Not supplied']] },
  { id: 'age', label: 'Age band', options: [['all', 'All ages'], ['under-18', 'Under 18'], ['18-24', '18–24'], ['25-plus', '25+']] },
  { id: 'pathway', label: 'Applicant pathway', options: [['all', 'All applicants'], ['transfer', 'Transfer'], ['graduate', 'Graduate'], ['undergraduate', 'Undergraduate']] },
  { id: 'program', label: 'School / major interest', options: [['all', 'All schools'], ['engineering', 'Engineering'], ['nursing', 'Nursing'], ['business', 'Business'], ['arts', 'Arts & sciences']] },
  { id: 'gpa', label: 'GPA band', options: [['all', 'All GPAs'], ['3.5', '3.5+'], ['3.0', '3.0+'], ['reported', 'Reported GPA']] },
  { id: 'test', label: 'Test score', options: [['all', 'Any / test optional'], ['strong', 'Strong reported score'], ['reported', 'Reported score']] },
  { id: 'essay', label: 'Essay review', options: [['all', 'All / not reviewed'], ['ready', 'Ready for review'], ['completed', 'Completed review']] },
])

const DEFAULT_FILTERS = Object.freeze({ sex: 'all', firstGen: 'all', age: 'all', pathway: 'all', program: 'all', gpa: 'all', test: 'all', essay: 'all' })
const DEFAULT_STATE = Object.freeze({ view: 'map', filters: DEFAULT_FILTERS, cohortName: '', createdCohort: '', handoffPrepared: false })

const WORLD_REGIONS = Object.freeze([
  { id: 'north-america', label: 'North America', base: 2917, position: 'north-america' },
  { id: 'latin-america', label: 'Latin America', base: 315, position: 'latin-america' },
  { id: 'europe', label: 'Europe', base: 422, position: 'europe' },
  { id: 'africa', label: 'Africa', base: 221, position: 'africa' },
  { id: 'south-asia', label: 'South Asia', base: 489, position: 'south-asia' },
  { id: 'east-asia', label: 'East Asia', base: 380, position: 'east-asia' },
  { id: 'oceania', label: 'Oceania', base: 94, position: 'oceania' },
])

const FILTER_EFFECTS = Object.freeze({
  sex: { all: 1, female: 0.5, male: 0.47, nonbinary: 0.04 },
  firstGen: { all: 1, yes: 0.31, no: 0.55, unknown: 0.14 },
  age: { all: 1, 'under-18': 0.43, '18-24': 0.46, '25-plus': 0.14 },
  pathway: { all: 1, transfer: 0.24, graduate: 0.18, undergraduate: 0.58 },
  program: { all: 1, engineering: 0.26, nursing: 0.19, business: 0.24, arts: 0.31 },
  gpa: { all: 1, '3.5': 0.38, '3.0': 0.65, reported: 0.82 },
  test: { all: 1, strong: 0.31, reported: 0.63 },
  essay: { all: 1, ready: 0.44, completed: 0.36 },
})

const clampText = (value, limit = 70) => String(value || '').trim().slice(0, limit)

export const normalizeRecruitmentGeoState = (state = {}) => {
  const filters = Object.fromEntries(RECRUITMENT_GEO_FILTERS.map((filter) => {
    const candidate = String(state.filters?.[filter.id] || '')
    return [filter.id, filter.options.some(([value]) => value === candidate) ? candidate : DEFAULT_FILTERS[filter.id]]
  }))
  return {
    view: RECRUITMENT_GEO_VIEWS.some((view) => view.id === state.view) ? state.view : DEFAULT_STATE.view,
    filters,
    cohortName: clampText(state.cohortName),
    createdCohort: clampText(state.createdCohort),
    handoffPrepared: Boolean(state.handoffPrepared),
  }
}

const readState = () => {
  try { return normalizeRecruitmentGeoState(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || '{}')) } catch { return normalizeRecruitmentGeoState() }
}

const writeState = (state) => {
  try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(normalizeRecruitmentGeoState(state))) } catch { /* browser-scoped demo preference */ }
}

const describeFilters = (filters) => RECRUITMENT_GEO_FILTERS
  .map((filter) => filter.options.find(([value]) => value === filters[filter.id])?.[1] || 'All')
  .filter((label) => !label.startsWith('All') && label !== 'Any / test optional')

export const buildRecruitmentGeoCohort = (state = {}) => {
  const normalized = normalizeRecruitmentGeoState(state)
  const multiplier = Object.entries(normalized.filters).reduce((result, [filter, value]) => result * (FILTER_EFFECTS[filter][value] || 1), 1)
  const regions = WORLD_REGIONS.map((region, index) => ({
    ...region,
    count: Math.max(3, Math.round(region.base * multiplier * (1 + ((index % 3) - 1) * 0.035))),
  }))
  const total = regions.reduce((sum, region) => sum + region.count, 0)
  const optedIn = Math.round(total * 0.79)
  const optedOut = Math.round(total * 0.13)
  const consentUnknown = total - optedIn - optedOut
  const filterLabels = describeFilters(normalized.filters)
  const defaultName = filterLabels.length ? `${filterLabels.slice(0, 2).join(' · ')} applicant cohort` : 'Global applicant cohort'
  return {
    ...normalized,
    regions,
    total,
    optedIn,
    optedOut,
    consentUnknown,
    cohortLabel: normalized.createdCohort || normalized.cohortName || defaultName,
    filterLabels,
    trends: [
      { month: 'May', count: Math.round(total * 0.68), applyRate: '18%', consentRate: '78%' },
      { month: 'Jun', count: Math.round(total * 0.76), applyRate: '21%', consentRate: '79%' },
      { month: 'Jul', count: Math.round(total * 0.87), applyRate: '23%', consentRate: '79%' },
      { month: 'Aug', count: total, applyRate: '26%', consentRate: '79%' },
    ],
  }
}

const filterControls = (cohort, escapeHtml) => RECRUITMENT_GEO_FILTERS.map((filter) => `
  <label>${escapeHtml(filter.label)}<select data-recruitment-geo-filter="${filter.id}">${filter.options.map(([value, label]) => `<option value="${value}" ${cohort.filters[filter.id] === value ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('')}</select></label>
`).join('')

export const renderRecruitmentGeoStudio = ({ escapeHtml }) => {
  const cohort = buildRecruitmentGeoCohort(readState())
  const map = `
    <div class="recruitment-geo-map" role="img" aria-label="World distribution of the active applicant cohort">${cohort.regions.map((region) => `<article class="recruitment-geo-region ${region.position}"><strong>${region.count.toLocaleString('en-US')}</strong><span>${escapeHtml(region.label)}</span></article>`).join('')}</div>
    <div class="recruitment-geo-map-summary"><strong>${cohort.total.toLocaleString('en-US')} applicants in the current governed view</strong><span>${cohort.filterLabels.length ? escapeHtml(cohort.filterLabels.join(' · ')) : 'No metadata restriction applied'} · locations are aggregated; no individual is plotted by default.</span></div>
  `
  const trends = `
    <div class="recruitment-geo-trends">${cohort.trends.map((trend) => `<article><strong>${escapeHtml(trend.month)}</strong><div><i style="--cohort-height:${Math.max(16, Math.round(trend.count / cohort.total * 100))}%"></i></div><span>${trend.count.toLocaleString('en-US')} applicants</span><small>${trend.applyRate} inquiry → apply · ${trend.consentRate} opted in</small></article>`).join('')}</div>
    <div class="recruitment-geo-note"><strong>Trend definition is versioned.</strong><span>Every saved cohort records filters, source freshness, consent predicate, and time window so month-to-month movement is comparable rather than silently rewritten.</span></div>
  `
  const campaign = `
    <div class="recruitment-consent-summary"><article><strong>${cohort.optedIn.toLocaleString('en-US')}</strong><span>eligible opted-in</span><small>May enter a campaign after channel-specific checks.</small></article><article><strong>${cohort.optedOut.toLocaleString('en-US')}</strong><span>opted out</span><small>Excluded from every outbound audience and suppression is retained.</small></article><article><strong>${cohort.consentUnknown.toLocaleString('en-US')}</strong><span>consent not supplied</span><small>Excluded until a valid preference is recorded.</small></article></div>
    <div class="recruitment-campaign-handoff"><div><p class="eyebrow">MarketCircle cohort handoff</p><h4>${escapeHtml(cohort.cohortLabel)}</h4><p>${cohort.handoffPrepared ? 'A campaign draft is prepared with this cohort version and its opted-in predicate. Review channel, timing, asset, and approval details in the MarketCircle command center before release.' : 'Create a governed cohort first, then prepare a MarketCircle draft. Opt-out and unknown-consent members never leave this workspace as an outreach audience.'}</p></div><button type="button" class="${cohort.handoffPrepared ? 'secondary-button selected' : 'primary-button'}" data-recruitment-geo-handoff ${cohort.handoffPrepared ? 'disabled' : ''}>${cohort.handoffPrepared ? 'Handoff draft prepared' : 'Prepare MarketCircle draft'}</button></div>
    <div class="recruitment-geo-api"><code>POST /v1/recruiting/cohorts/{cohortVersion}/marketcircle-handoff</code><span>Audience = opted-in only · source lineage + filters + suppression receipt required</span></div>
  `
  const content = cohort.view === 'trends' ? trends : cohort.view === 'campaign' ? campaign : map
  return `
    <section class="panel recruitment-geo-studio" data-recruitment-geo-studio>
      <div class="section-heading"><div><p class="eyebrow">Global applicant map</p><h3>Build a cohort, see its distribution, act only with consent</h3><p>LogMap-like geography is useful when the definition, data origin, and outreach permission travel with the cohort.</p></div></div>
      <div class="recruitment-geo-layout"><div class="recruitment-geo-filters"><div><strong>Applicant metadata</strong><small>Use these filters for authorized aggregate recruiting analysis. They must not decide admission, aid eligibility, or an individual’s access.</small></div>${filterControls(cohort, escapeHtml)}<label>Save cohort as<input value="${escapeHtml(cohort.cohortName)}" maxlength="70" placeholder="e.g. Global engineering transfers" data-recruitment-geo-name /></label><button type="button" class="secondary-button" data-recruitment-geo-create>Create governed cohort</button></div><div class="recruitment-geo-content"><div class="recruitment-geo-tabs" role="tablist" aria-label="Recruitment geography views">${RECRUITMENT_GEO_VIEWS.map((view) => `<button type="button" role="tab" class="${cohort.view === view.id ? 'is-active' : ''}" aria-selected="${cohort.view === view.id}" data-recruitment-geo-view="${view.id}"><strong>${escapeHtml(view.label)}</strong><small>${escapeHtml(view.description)}</small></button>`).join('')}</div>${content}</div></div>
      <div class="recruitment-geo-guardrail"><strong>Consent and fairness guardrail.</strong><span>Sex, age, first-generation status, and other sensitive metadata are restricted to approved aggregate analysis and cannot drive eligibility, admission, aid, or protected-trait targeting. Enrollment in a campaign requires a valid, channel-specific opt-in and a traceable opt-out path.</span></div>
    </section>
  `
}

export const bindRecruitmentGeoStudio = (renderApp) => {
  document.querySelectorAll('[data-recruitment-geo-view]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), view: button.dataset.recruitmentGeoView })
    renderApp()
  }))
  document.querySelectorAll('[data-recruitment-geo-filter]').forEach((select) => select.addEventListener('change', () => {
    writeState({ ...readState(), filters: { ...readState().filters, [select.dataset.recruitmentGeoFilter]: select.value }, createdCohort: '', handoffPrepared: false })
    renderApp()
  }))
  document.querySelectorAll('[data-recruitment-geo-name]').forEach((input) => input.addEventListener('input', () => {
    writeState({ ...readState(), cohortName: input.value, createdCohort: '', handoffPrepared: false })
  }))
  document.querySelectorAll('[data-recruitment-geo-create]').forEach((button) => button.addEventListener('click', () => {
    const state = readState()
    const fallback = buildRecruitmentGeoCohort(state).cohortLabel
    writeState({ ...state, createdCohort: state.cohortName || fallback, view: 'map', handoffPrepared: false })
    renderApp()
  }))
  document.querySelectorAll('[data-recruitment-geo-handoff]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), handoffPrepared: true })
    renderApp()
  }))
}
