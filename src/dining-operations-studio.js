/**
 * Dining catalog operations: validate provider feeds, stage a reviewed change,
 * and publish only a fresh, valid catalog snapshot. This is intentionally
 * separate from a student's plan, balance, or accommodation records.
 */

import {
  DINING_IMPORT_CONTRACT_VERSION,
  validateDiningImportEnvelope,
} from './contracts/dining-imports.js'

const STORAGE_KEY = 'highered-dining-operations-studio-v1'
const FRESHNESS_REFERENCE = Date.parse('2026-09-17T16:00:00Z')
const MAX_FEED_AGE_MS = 6 * 60 * 60 * 1000

export const DINING_OPERATIONS_VIEWS = Object.freeze([
  { id: 'intake', label: 'Import intake', description: 'Inspect a provider payload before it touches the dining catalog.' },
  { id: 'exceptions', label: 'Exceptions', description: 'Resolve stale, invalid, or unpublished operational data.' },
  { id: 'catalog', label: 'Staged catalog', description: 'Compare a bounded change before an authorized publish.' },
])

const source = (id, receivedAt) => ({ provider: 'Campus Dining Cloud', source_record_id: id, received_at: receivedAt, feed_version: '2026.09' })

export const DINING_IMPORT_SAMPLES = Object.freeze([
  {
    id: 'location-hours',
    label: 'Location and service update',
    kind: 'dining_location',
    summary: 'Oak Hall extends weekday service and refreshes occupancy plus delivery mode.',
    envelope: {
      contract_version: DINING_IMPORT_CONTRACT_VERSION,
      import_type: 'dining_location',
      submitted_at: '2026-09-17T15:30:00Z',
      records: [{
        location_id: 'oak-hall', name: 'Oak Dining Hall', campus_id: 'north', service_type: 'dining_hall', timezone: 'America/New_York', status: 'open',
        hours: [{ day_of_week: 1, opens_at: '07:00', closes_at: '22:00' }, { day_of_week: 2, opens_at: '07:00', closes_at: '22:00' }],
        occupancy: { percent: 48, capacity: 420, captured_at: '2026-09-17T15:25:00Z' },
        services: { dine_in: true, mobile_pickup: true, delivery: false }, payment_types: ['meal_swipe', 'flex_dollars', 'campus_card'],
        last_updated_at: '2026-09-17T15:25:00Z', source: source('locations-1038', '2026-09-17T15:30:00Z'),
      }],
    },
  },
  {
    id: 'dinner-menu',
    label: 'Tonight’s dinner menu',
    kind: 'dining_menu',
    summary: 'Publish a dated Oak Hall dinner menu with availability and provider-declared labels.',
    envelope: {
      contract_version: DINING_IMPORT_CONTRACT_VERSION,
      import_type: 'dining_menu',
      submitted_at: '2026-09-17T15:35:00Z',
      records: [{
        menu_id: 'oak-2026-09-17-dinner', location_id: 'oak-hall', service_date: '2026-09-17', meal_period: 'dinner', service_start: '2026-09-17T21:00:00Z', service_end: '2026-09-18T01:00:00Z',
        items: [
          { item_id: 'oak-dinner-1', name: 'Roasted vegetable bowl', status: 'available', dietary_tags: ['vegetarian'], allergens: ['sesame'], ingredients_url: 'https://dining.example.edu/items/oak-dinner-1' },
          { item_id: 'oak-dinner-2', name: 'Chicken rice bowl', status: 'limited', allergens: ['soy'] },
        ],
        last_updated_at: '2026-09-17T15:34:00Z', source: source('menus-742', '2026-09-17T15:35:00Z'),
      }],
    },
  },
  {
    id: 'stale-market-status',
    label: 'Stale market status',
    kind: 'dining_location',
    summary: 'A valid payload that is too old to publish; it must be refreshed at the provider.',
    envelope: {
      contract_version: DINING_IMPORT_CONTRACT_VERSION,
      import_type: 'dining_location',
      submitted_at: '2026-09-16T01:00:00Z',
      records: [{
        location_id: 'campus-market', name: 'Campus Market', campus_id: 'north', service_type: 'market', timezone: 'America/New_York', status: 'open',
        hours: [{ day_of_week: 3, opens_at: '08:00', closes_at: '23:00' }], payment_types: ['flex_dollars', 'campus_card', 'credit_card'],
        last_updated_at: '2026-09-16T00:55:00Z', source: source('locations-1002', '2026-09-16T01:00:00Z'),
      }],
    },
  },
])

const DEFAULT_STATE = Object.freeze({ view: 'intake', selectedId: 'location-hours', validatedIds: [], stagedIds: [], publishedIds: [] })
const knownSample = (id) => DINING_IMPORT_SAMPLES.some((sample) => sample.id === id)
const uniqueKnown = (value = []) => [...new Set(Array.isArray(value) ? value.filter(knownSample) : [])]

export const normalizeDiningOperationsState = (state = {}) => ({
  view: DINING_OPERATIONS_VIEWS.some((view) => view.id === state.view) ? state.view : DEFAULT_STATE.view,
  selectedId: knownSample(state.selectedId) ? state.selectedId : DEFAULT_STATE.selectedId,
  validatedIds: uniqueKnown(state.validatedIds),
  stagedIds: uniqueKnown(state.stagedIds),
  publishedIds: uniqueKnown(state.publishedIds),
})

const readState = () => {
  try { return normalizeDiningOperationsState(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || '{}')) } catch { return normalizeDiningOperationsState() }
}

const writeState = (state) => {
  try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(normalizeDiningOperationsState(state))) } catch { /* browser-local demo state */ }
}

const getFreshness = (envelope) => {
  const timestamps = envelope.records.map((record) => Date.parse(record.last_updated_at)).filter(Number.isFinite)
  const newest = Math.max(...timestamps)
  const ageMs = FRESHNESS_REFERENCE - newest
  return {
    newest,
    ageHours: Math.max(0, Math.round((ageMs / (60 * 60 * 1000)) * 10) / 10),
    fresh: ageMs <= MAX_FEED_AGE_MS,
  }
}

const changeSummary = (sample) => sample.kind === 'dining_location'
  ? sample.envelope.records.map((record) => `${record.name}: ${record.status}, ${record.hours.map((hours) => `${hours.opens_at}–${hours.closes_at}`).join(', ')}`).join(' · ')
  : sample.envelope.records.map((record) => `${record.meal_period} at ${record.location_id}: ${record.items.map((item) => `${item.name} (${item.status})`).join(', ')}`).join(' · ')

export const buildDiningOperationsReview = (state = {}) => {
  const normalized = normalizeDiningOperationsState(state)
  const selected = DINING_IMPORT_SAMPLES.find((sample) => sample.id === normalized.selectedId) || DINING_IMPORT_SAMPLES[0]
  const validation = validateDiningImportEnvelope(selected.envelope)
  const freshness = getFreshness(selected.envelope)
  const isValidated = normalized.validatedIds.includes(selected.id)
  const isStaged = normalized.stagedIds.includes(selected.id)
  const isPublished = normalized.publishedIds.includes(selected.id)
  const exceptions = DINING_IMPORT_SAMPLES.flatMap((sample) => {
    const result = validateDiningImportEnvelope(sample.envelope)
    const feedFreshness = getFreshness(sample.envelope)
    if (!result.valid) return [{ id: sample.id, label: sample.label, severity: 'Blocked', detail: result.errors[0] || 'The provider payload is invalid.' }]
    if (!feedFreshness.fresh) return [{ id: sample.id, label: sample.label, severity: 'Refresh needed', detail: `Last provider update was ${feedFreshness.ageHours} hours ago; publish is blocked after 6 hours.` }]
    if (!normalized.publishedIds.includes(sample.id)) return [{ id: sample.id, label: sample.label, severity: 'Review', detail: 'Fresh and valid, but still awaiting an authorized catalog publish.' }]
    return []
  })
  const staged = normalized.stagedIds.map((id) => {
    const sample = DINING_IMPORT_SAMPLES.find((candidate) => candidate.id === id)
    return sample && { ...sample, validation: validateDiningImportEnvelope(sample.envelope), freshness: getFreshness(sample.envelope), published: normalized.publishedIds.includes(id), change: changeSummary(sample) }
  }).filter(Boolean)
  return { ...normalized, selected, validation, freshness, isValidated, isStaged, isPublished, exceptions, staged, change: changeSummary(selected) }
}

export const renderDiningOperationsStudio = ({ escapeHtml }) => {
  const review = buildDiningOperationsReview(readState())
  const canStage = review.isValidated && review.validation.valid && review.freshness.fresh && !review.isStaged
  const canPublish = review.isStaged && review.validation.valid && review.freshness.fresh && !review.isPublished
  const intake = `
    <div class="dining-ops-importer"><div class="dining-ops-source-list">${DINING_IMPORT_SAMPLES.map((sample) => `<button type="button" class="${sample.id === review.selected.id ? 'is-selected' : ''}" data-dining-ops-source="${sample.id}"><strong>${escapeHtml(sample.label)}</strong><small>${escapeHtml(sample.kind.replace('dining_', '').replace('_', ' '))}</small><span>${escapeHtml(sample.summary)}</span></button>`).join('')}</div><div class="dining-ops-review"><p class="eyebrow">Provider payload · ${escapeHtml(review.selected.kind)}</p><h4>${escapeHtml(review.selected.label)}</h4><p>${escapeHtml(review.selected.summary)}</p><dl><div><dt>Provider</dt><dd>${escapeHtml(review.selected.envelope.records[0].source.provider)}</dd></div><div><dt>Source record</dt><dd>${escapeHtml(review.selected.envelope.records[0].source.source_record_id)}</dd></div><div><dt>Freshness</dt><dd>${review.freshness.fresh ? `${review.freshness.ageHours}h old · fresh` : `${review.freshness.ageHours}h old · refresh required`}</dd></div><div><dt>Validation</dt><dd>${review.validation.valid ? 'Schema valid' : `${review.validation.errors.length} errors`}</dd></div></dl><div class="dining-ops-payload"><code>${escapeHtml(JSON.stringify(review.selected.envelope, null, 2))}</code></div><div class="dining-ops-actions"><button type="button" class="${review.isValidated ? 'secondary-button selected' : 'primary-button'}" data-dining-ops-action="validate">${review.isValidated ? 'Payload validated' : 'Validate payload'}</button><button type="button" class="${review.isStaged ? 'secondary-button selected' : 'primary-button'}" data-dining-ops-action="stage" ${canStage ? '' : 'disabled'}>${review.isStaged ? 'Staged for review' : 'Stage valid change'}</button><button type="button" class="${review.isPublished ? 'secondary-button selected' : 'primary-button'}" data-dining-ops-action="publish" ${canPublish ? '' : 'disabled'}>${review.isPublished ? 'Published to catalog' : 'Publish approved change'}</button></div></div></div>
    <div class="dining-ops-boundary"><strong>Controlled publish boundary.</strong><span>Validation checks contract shape and provider lineage. Staging presents the change. Publishing is an authorized catalog operation with an audit event—not a feed pass-through. Student balance and accommodation data are never included.</span></div>
  `
  const exceptions = `
    <div class="dining-ops-metrics"><article><strong>${review.exceptions.length}</strong><span>open exceptions</span></article><article><strong>${DINING_IMPORT_SAMPLES.filter((sample) => getFreshness(sample.envelope).fresh).length}</strong><span>fresh source feeds</span></article><article><strong>${review.publishedIds.length}</strong><span>published snapshots</span></article></div>
    <div class="dining-ops-exception-list">${review.exceptions.length ? review.exceptions.map((exception) => `<article><div><p class="eyebrow">${escapeHtml(exception.severity)}</p><h4>${escapeHtml(exception.label)}</h4><p>${escapeHtml(exception.detail)}</p></div><button type="button" class="secondary-button" data-dining-ops-source="${exception.id}" data-dining-ops-view="intake">Inspect source</button></article>`).join('') : '<div class="dining-ops-clear">No open import exceptions. Continue monitoring source freshness.</div>'}</div>
    <div class="dining-ops-service"><code>GET /v1/dining/locations?freshness=true</code><span>Operations sees catalog freshness and provider status. Student balance and accommodation data are never included in this feed.</span></div>
  `
  const catalog = `
    <div class="dining-ops-catalog-head"><div><p class="eyebrow">Catalog review</p><h4>Only bounded, source-linked changes move from staging to published service data.</h4></div><span>${review.staged.length} staged · ${review.publishedIds.length} published</span></div>
    <div class="dining-ops-catalog-list">${review.staged.length ? review.staged.map((entry) => `<article><div><p class="eyebrow">${escapeHtml(entry.kind)} · ${entry.published ? 'Published' : 'Staged'}</p><h4>${escapeHtml(entry.label)}</h4><p>${escapeHtml(entry.change)}</p><small>${entry.freshness.fresh ? `Fresh (${entry.freshness.ageHours}h)` : `Stale (${entry.freshness.ageHours}h)`} · ${escapeHtml(entry.envelope.records[0].source.provider)} · ${escapeHtml(entry.envelope.records[0].source.source_record_id)}</small></div><button type="button" class="${entry.published ? 'secondary-button selected' : 'secondary-button'}" data-dining-ops-source="${entry.id}" data-dining-ops-view="intake">${entry.published ? 'Published snapshot' : 'Review to publish'}</button></article>`).join('') : '<div class="dining-ops-clear">No changes are staged. Validate a fresh provider payload to begin.</div>'}</div>
    <div class="dining-ops-service"><code>POST /v1/dining/imports/{import_id}/publish</code><span>Requires dining catalog publish scope, a valid and fresh staged import, and creates a catalog version plus audit receipt.</span></div>
  `
  const content = review.view === 'exceptions' ? exceptions : review.view === 'catalog' ? catalog : intake
  return `
    <section class="panel dining-operations-studio" data-dining-operations-studio><div class="section-heading"><div><p class="eyebrow">Dining catalog operations</p><h3>Keep the dining view accurate without turning every feed into a transaction</h3><p>Providers send mostly static locations and dated menus. Operations validates provenance and freshness, then publishes only reviewed catalog changes and works exceptions by priority.</p></div></div><div class="dining-ops-tabs" role="tablist" aria-label="Dining catalog operations">${DINING_OPERATIONS_VIEWS.map((view) => `<button type="button" role="tab" class="${review.view === view.id ? 'is-active' : ''}" aria-selected="${review.view === view.id}" data-dining-ops-view="${view.id}"><strong>${escapeHtml(view.label)}</strong><small>${escapeHtml(view.description)}</small></button>`).join('')}</div><div class="dining-ops-window" role="tabpanel">${content}</div><div class="dining-ops-mcp"><code>GW MCP · highered.dining.find_service · highered.dining.get_menu</code><span>Authorized web, voice, text, and accessibility interfaces can query the same published catalog; provider input and student records stay separate.</span></div></section>
  `
}

export const bindDiningOperationsStudio = (renderApp) => {
  document.querySelectorAll('[data-dining-ops-view]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), view: button.dataset.diningOpsView })
    renderApp()
  }))
  document.querySelectorAll('[data-dining-ops-source]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), selectedId: button.dataset.diningOpsSource, view: button.dataset.diningOpsView || readState().view })
    renderApp()
  }))
  document.querySelectorAll('[data-dining-ops-action]').forEach((button) => button.addEventListener('click', () => {
    const state = readState()
    const review = buildDiningOperationsReview(state)
    const action = button.dataset.diningOpsAction
    const selectedId = review.selected.id
    if (action === 'validate') writeState({ ...state, validatedIds: uniqueKnown([...state.validatedIds, selectedId]) })
    if (action === 'stage' && review.validation.valid && review.freshness.fresh && review.isValidated) writeState({ ...state, stagedIds: uniqueKnown([...state.stagedIds, selectedId]), view: 'catalog' })
    if (action === 'publish' && review.validation.valid && review.freshness.fresh && review.isStaged) writeState({ ...state, publishedIds: uniqueKnown([...state.publishedIds, selectedId]), view: 'catalog' })
    renderApp()
  }))
}
