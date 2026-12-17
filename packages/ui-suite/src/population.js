import { definePart, html, raw } from '@highered/ui-kernel'
import { button } from '@highered/shared-ui'
import { adjustPopulationManifest, createPopulationManifest, filterPopulationManifest, populationVariance } from '@highered/synthetic-data'
import { createPopulationCohortService } from '@highered/recruiting'

export const POPULATION_VIEW_ID = 'population'
export const POPULATION_AUDIENCE = Object.freeze(['institution-admin'])

const number = (value) => new Intl.NumberFormat('en-US').format(value)
const roleLabels = Object.freeze({ all: 'All roles', student: 'Students', staff: 'Staff', professor: 'Professors', applicant: 'Applicants' })
const cohortLabels = Object.freeze({ all: 'All cohorts', workStudy: 'Work-study', continuingEducation: 'Continuing education', advancedDegree: 'Advanced degree', lgbtqPlusOrNonBinary: 'LGBTQ+ / non-binary' })

const populationPart = definePart({
  id: 'population-tool',
  state: (ctx) => {
    const manifest = createPopulationManifest()
    return { population: { manifest, baseline: manifest.targets, role: 'all', cohort: 'all', threshold: 10, preview: null, flash: null } }
  },
  actions: (ctx) => ({
    setPopulationFilter(role, cohort) {
      ctx.set({ population: { ...ctx.get().population, role: role || 'all', cohort: cohort || 'all', preview: null } })
      return { ok: true }
    },
    setPopulationThreshold(threshold) {
      ctx.set({ population: { ...ctx.get().population, threshold: Number.isInteger(threshold) ? threshold : 10, preview: null } })
      return { ok: true }
    },
    previewPopulation() {
      const current = ctx.get().population
      const recruiting = createPopulationCohortService(current.manifest)
      const preview = recruiting.preview({ role: current.role, cohort: current.cohort, threshold: current.threshold })
      ctx.set({ population: { ...ctx.get().population, preview, flash: preview.ok ? 'Cohort preview ready.' : preview.reason } })
      return preview
    },
    scalePopulation(category, direction) {
      if (!category) return { ok: false, code: 'CATEGORY_REQUIRED' }
      const current = ctx.get().population
      const value = current.manifest.targets[category]
      if (!Number.isInteger(value)) return { ok: false, code: 'INVALID_CATEGORY' }
      const delta = direction === 'down' ? -Math.max(1, Math.round(value * 0.1)) : Math.max(1, Math.round(value * 0.1))
      try {
        const manifest = adjustPopulationManifest(current.manifest, { [category]: delta })
        ctx.set({ population: { ...ctx.get().population, manifest, preview: null, flash: `${category} adjusted by ${delta > 0 ? '+' : ''}${delta}. Preview before applying.` } })
        return { ok: true }
      } catch (error) {
        ctx.set({ population: { ...ctx.get().population, flash: error.message } })
        return { ok: false, code: 'INVALID_ADJUSTMENT' }
      }
    },
    resetPopulation() {
      const manifest = createPopulationManifest()
      ctx.set({ population: { manifest, baseline: manifest.targets, role: 'all', cohort: 'all', threshold: 10, preview: null, flash: 'Synthetic population reset to the approved scenario preset.' } })
      return { ok: true }
    },
  }),
  bindings: {
    click: {
      'population-scale': (store, el) => {
        const category = el.dataset.category
        store.scalePopulation(category, el.dataset.direction)
      },
      'population-preview': (store) => store.previewPopulation(),
      'population-reset': (store) => store.resetPopulation(),
      'population-export': (store) => {
        const manifest = store.getState().population.manifest
        const blob = new Blob([JSON.stringify({ meta: { synthetic: true, disclaimer: manifest.disclaimer }, manifest }, null, 2)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `synthetic-population-${manifest.seed}.json`
        link.click()
        URL.revokeObjectURL(url)
      },
    },
    change: {
      'population-role': (store, el) => {
        const current = store.getState().population
        store.setPopulationFilter(el.value, current.cohort)
      },
      'population-cohort': (store, el) => {
        const current = store.getState().population
        store.setPopulationFilter(current.role, el.value)
      },
      'population-threshold': (store, el) => store.setPopulationThreshold(Number(el.value)),
    },
  },
})

export const populationView = (state) => {
  const population = state.population
  const manifest = population.manifest
  const filtered = filterPopulationManifest(manifest, { role: population.role, cohort: population.cohort, threshold: population.threshold })
  const variance = populationVariance(manifest, population.baseline)
  const cohortPreview = population.preview

  const cards = Object.entries(manifest.targets).map(([category, target]) => html`<article class="population-card">
    <h3>${cohortLabels[category] || roleLabels[category] || category}</h3>
    <p class="population-number">${number(target)}</p>
    <p class="muted">Target ${number(variance[category].baseline)} · change ${variance[category].delta >= 0 ? '+' : ''}${number(variance[category].delta)}</p>
    <div class="population-card-actions">
      ${button({ label: '−10%', kind: 'quiet', data: { action: 'population-scale', category: category, direction: 'down' }, attributes: { 'aria-label': `Decrease ${cohortLabels[category] || category}` } })}
      ${button({ label: '+10%', kind: 'quiet', data: { action: 'population-scale', category: category, direction: 'up' }, attributes: { 'aria-label': `Increase ${cohortLabels[category] || category}` } })}
    </div>
  </article>`)

  return html`<section class="population-tool" aria-labelledby="population-title">
    <p class="eyebrow">Synthetic institution</p>
    <h1 id="population-title">Population tool</h1>
    <p class="muted">Synthetic cohorts only. Requested category counts may overlap; primary-role totals and independent memberships are reported separately.</p>
    ${population.flash ? html`<p class="notice" role="status">${population.flash}</p>` : ''}
    <div class="population-summary">
      <article><strong>${number(manifest.counts.primaryPeople)}</strong><span>Primary people</span></article>
      <article><strong>${number(manifest.counts.uniqueCategoryTargets)}</strong><span>Category memberships target</span></article>
      <article><strong>${number(manifest.seed)}</strong><span>Deterministic seed</span></article>
    </div>
    <div class="population-controls">
      <label>Primary role<select data-change="population-role"><option value="all" ${population.role === 'all' ? raw('selected') : ''}>All roles</option>${Object.entries(roleLabels).filter(([id]) => id !== 'all').map(([id, label]) => html`<option value="${id}" ${population.role === id ? raw('selected') : ''}>${label}</option>`)}</select></label>
      <label>Cohort<select data-change="population-cohort"><option value="all" ${population.cohort === 'all' ? raw('selected') : ''}>All cohorts</option>${Object.entries(cohortLabels).filter(([id]) => id !== 'all').map(([id, label]) => html`<option value="${id}" ${population.cohort === id ? raw('selected') : ''}>${label}</option>`)}</select></label>
      <label>Protected-slice threshold<input type="number" min="0" max="1000" step="1" value="${population.threshold}" data-change="population-threshold" /></label>
      ${button({ label: 'Preview cohort', data: { action: 'population-preview' } })}
      ${button({ label: 'Reset preset', kind: 'quiet', data: { action: 'population-reset' } })}
      ${button({ label: 'Export manifest', kind: 'quiet', data: { action: 'population-export' } })}
    </div>
    ${cohortPreview ? html`<section class="population-preview" role="region" aria-label="Cohort preview"><h2>Cohort preview</h2>${cohortPreview.suppressed ? html`<p class="notice">The slice is suppressed below the threshold of ${population.threshold}.</p>` : html`<p><strong>${number(cohortPreview.count)}</strong> matching synthetic records</p><ul>${cohortPreview.sample.map((row) => html`<li><code>${row.id}</code> · ${row.primaryRole} · ${row.memberships.join(', ')}</li>`)}</ul>`}</section>` : ''}
    <div class="population-grid">${cards}</div>
    <section class="population-overlap"><h2>Overlap analysis</h2><p>${number(filtered.count)} matching rows${filtered.suppressed ? ' (suppressed)' : ''}.</p><p class="muted">Filters: ${roleLabels[population.role]} · ${cohortLabels[population.cohort]} · threshold ${population.threshold}.</p></section>
  </section>`
}

export const populationHostView = Object.freeze({
  id: POPULATION_VIEW_ID,
  label: 'Synthetic population tool',
  audience: POPULATION_AUDIENCE,
  part: populationPart,
  view: populationView,
})
