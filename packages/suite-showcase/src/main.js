import { createWorkflowStorage } from './workflow-storage.js'
import { createShowcaseWorkspaceVisitObserver } from './workspace-visits.js'
import '@highered/shared-personalization/tokens.css'
import './style.css'
import { applyGlobalTheme, GLOBAL_THEME_STORAGE_KEY } from '@highered/shared-personalization'
import { closeActiveAutoDemo, startAutoDemo } from './auto-demo.js'
import { buildRoleDecisionWorkflow, canCompleteDecisionStep } from './decision-workflow.js'
import { buildRoleApplicationView, buildRoleAutoDemo, ROLE_APPLICATIONS } from './showcase-model.js'
import { loadServiceCards, servicePackagesForRole } from './service-packages.js'

const app = document.querySelector('#app')
const observeWorkspaces = createShowcaseWorkspaceVisitObserver()

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

const selectedId = () => {
  const candidates = [window.location.hash.slice(1), new URLSearchParams(window.location.search).get('role')]
  return candidates.find((id) => ROLE_APPLICATIONS.some((application) => application.id === id)) || ROLE_APPLICATIONS[0].id
}

const workflowStorage = createWorkflowStorage()
const getWorkflowState = (roleId) => workflowStorage.read(roleId)
const saveWorkflowState = (roleId, state) => workflowStorage.save(roleId, state)

const serviceCards = new Map()
const servicePending = new Set()

const renderServiceCard = (card) => `<article class="service-card ${card.status === 'ready' ? '' : 'is-unavailable'}"><header><code>${escapeHtml(card.packageName)}</code><strong>${escapeHtml(card.label)}</strong></header><p class="service-answer">${escapeHtml(card.answer)}</p>${card.records.length ? `<ul>${card.records.map((record) => `<li>${escapeHtml(record)}</li>`).join('')}</ul>` : ''}<small>${escapeHtml(card.capability)}${card.dataset ? ` · ${escapeHtml(card.dataset)}` : ''}</small></article>`

const renderServicePackages = (roleId) => {
  const cards = serviceCards.get(roleId)
  if (cards) return cards.map(renderServiceCard).join('')
  return servicePackagesForRole(roleId).map((entry) => `<article class="service-card is-loading"><header><code>${escapeHtml(entry.packageName)}</code><strong>${escapeHtml(entry.label)}</strong></header><p class="service-answer">Calling the service package…</p></article>`).join('')
}

const hydrateServicePackages = async (roleId) => {
  if (serviceCards.has(roleId) || servicePending.has(roleId)) return
  servicePending.add(roleId)
  serviceCards.set(roleId, await loadServiceCards(roleId))
  servicePending.delete(roleId)
  if (selectedId() !== roleId) return
  // Only the card grid depends on the loaded cards. A full render would close a
  // guided tour started while the cards were loading and replace its focus target.
  const grid = document.querySelector('.service-grid')
  if (!grid) return render()
  grid.innerHTML = renderServicePackages(roleId)
  observeWorkspaces(roleId, serviceCards.get(roleId))
}

const getFocusSelector = (element) => {
  if (!(element instanceof HTMLElement)) return null
  if (element.id === 'app') return '#app'
  if (element.matches('.skip-link')) return '.skip-link'
  const href = element.getAttribute('href')
  if (href?.startsWith('#')) return `.role-switcher a[href="${CSS.escape(href)}"]`
  return null
}

const restoreFocus = (element) => {
  if (!(element instanceof HTMLElement)) return

  if (element.id === 'app' || element.tagName === 'MAIN') {
    app?.focus()
    return
  }
  if (element.matches('.skip-link')) {
    element.focus()
    return
  }
  if (element.matches('.role-switcher a')) {
    const href = element.getAttribute('href')
    const target = href ? document.querySelector(`.role-switcher a[href="${CSS.escape(href)}"]`) : null
    target?.focus()
    return
  }
  if (element.matches('[data-showcase-action="tour"]')) {
    const target = document.querySelector('[data-showcase-action="tour"]')
    target?.focus()
    return
  }
  if (element.matches('[data-showcase-decision], [data-showcase-complete], [data-showcase-reset]')) {
    app?.focus()
  }
}

const render = () => {
  const previousFocus = document.activeElement
  closeActiveAutoDemo({ silent: true })
  const role = buildRoleApplicationView(selectedId())
  const workflow = buildRoleDecisionWorkflow(role.id, getWorkflowState(role.id))
  const activeStep = workflow.activeStep
  app.innerHTML = `
    <div class="showcase-shell">
      <header class="showcase-topbar">
        <a class="wordmark" href="#student-success">HigherEd <span>Suite</span></a>
        <div><span class="showcase-status">Art-of-the-possible</span><span class="showcase-meta">Standalone role application</span></div>
      </header>

      <section class="showcase-hero" data-demo-anchor="outcome">
        <div>
          <p class="eyebrow">${escapeHtml(role.persona)}</p>
          <h1>${escapeHtml(role.title)}</h1>
          <p>${escapeHtml(role.summary)}</p>
          <p class="showcase-featured">Follow ${escapeHtml(role.featured.name)}${role.featured.title ? `, ${escapeHtml(role.featured.title)}` : ''}.</p>
          <div class="showcase-actions"><button type="button" class="primary-button" data-showcase-action="tour">Start a guided conversation</button><button type="button" class="secondary-button" data-showcase-action="architecture">See the service boundary</button></div>
        </div>
        <aside class="showcase-outcome"><p class="eyebrow">The outcome</p><strong>${escapeHtml(role.outcome)}</strong><span>${role.moduleCount} connected workspaces · ${role.decisionCount} decision moments</span></aside>
      </section>

      <nav class="role-switcher" aria-label="Role application examples">
        ${ROLE_APPLICATIONS.map((application) => `<a href="#${application.id}" class="${application.id === role.id ? 'is-active' : ''}"${application.id === role.id ? ' aria-current="page"' : ''}><strong>${escapeHtml(application.label)}</strong><small>${escapeHtml(application.persona)}</small></a>`).join('')}
      </nav>

      ${workflowStorage.isTemporary() ? '<p class="showcase-boundary" role="status">Browser storage is unavailable. Demo changes are kept on this page only and may be lost on reload.</p>' : ''}
      <section class="showcase-command">
        <div><p class="eyebrow">The experience promise</p><h2>${escapeHtml(role.promise)}</h2></div>
        <code>GW MCP · ${escapeHtml(role.api)}</code>
      </section>

      <section class="showcase-metrics" aria-label="Role application indicators">
        ${role.metrics.map(({ value, label }) => `<article><strong>${escapeHtml(value)}</strong><span>${escapeHtml(label)}</span><small>Demo signal, not production data</small></article>`).join('')}
      </section>

      <section class="showcase-main-grid">
        <article class="showcase-panel showcase-decisions" data-demo-anchor="decisions"><div class="section-title"><div><p class="eyebrow">Decision-first workflow</p><h2>The conversation begins with the next responsible action.</h2></div><span>${workflow.completeCount} / ${role.decisionCount} complete</span></div><ol>${workflow.steps.map((step) => `<li class="${step.completed ? 'is-complete' : ''} ${step.index === activeStep.index ? 'is-active' : ''}"><span>${step.completed ? '✓' : step.index + 1}</span><div><small>${escapeHtml(step.status)}</small><h3>${escapeHtml(step.title)}</h3><p>${escapeHtml(step.detail)}</p></div><button type="button" class="inline-button" data-showcase-decision="${step.index}">${step.index === activeStep.index ? 'Reviewing' : 'Open'}</button></li>`).join('')}</ol><section class="showcase-step-detail" aria-live="polite"><div><p class="eyebrow">${escapeHtml(activeStep.phase)} · Step ${activeStep.index + 1}</p><h3>${escapeHtml(activeStep.title)}</h3><p>${escapeHtml(activeStep.detail)}</p></div><dl><div><dt>Authorized input</dt><dd>${escapeHtml(activeStep.input)}</dd></div><div><dt>Service call</dt><dd><code>${escapeHtml(activeStep.service)}</code></dd></div><div><dt>Prepared output</dt><dd>${escapeHtml(activeStep.output)}</dd></div><div><dt>Human checkpoint</dt><dd>${escapeHtml(activeStep.human)}</dd></div></dl><div class="showcase-step-actions"><button type="button" class="${activeStep.completed ? 'secondary-button' : 'primary-button'}" data-showcase-complete="${activeStep.index}" ${activeStep.completed || !activeStep.available ? 'disabled' : ''}>${activeStep.completed ? 'Step recorded' : activeStep.available ? 'Record demo review' : 'Complete prior step first'}</button><button type="button" class="inline-button" data-showcase-reset ${workflow.completeCount ? '' : 'disabled'}>Reset role demo</button></div></section></article>
        <aside class="showcase-panel showcase-modules" data-demo-anchor="modules"><p class="eyebrow">Connected workspaces</p><h2>One suite, not a collection of tabs.</h2><ul>${role.modules.map((module) => `<li><span></span>${escapeHtml(module)}</li>`).join('')}</ul><p class="showcase-boundary"><strong>Authorization-aware by design.</strong> The response is shaped by role, purpose, consent, policy, data freshness, and audit requirements.</p></aside>
      </section>

      <section class="showcase-panel showcase-services" data-demo-anchor="services"><div class="section-title"><div><p class="eyebrow">Service packages</p><h2>Each workspace answers from its own package.</h2></div><span>${servicePackagesForRole(role.id).length} packages · synthetic data</span></div><div class="service-grid" aria-live="polite">${renderServicePackages(role.id)}</div><p class="showcase-boundary"><strong>Read-only.</strong> These packages call the synthetic dataset directly; no institutional record is read or changed.</p></section>

      <section class="showcase-proof" data-demo-anchor="proof"><div><p class="eyebrow">What a buyer can validate</p><h2>Use each role application as a focused sales story—or run it alone for a workshop.</h2></div><div><strong>Standalone launch</strong><code>npm run dev:suite-showcase</code><span>Use <code>#${escapeHtml(role.id)}</code> to open this role directly.</span></div></section>
      <div class="showcase-toast" role="status" aria-live="polite"></div>
    </div>`
  bind()
  observeWorkspaces(role.id, serviceCards.get(role.id))
  hydrateServicePackages(role.id)
  restoreFocus(previousFocus)
}

const setToast = (message) => {
  const toast = document.querySelector('.showcase-toast')
  if (toast) toast.textContent = message
}

const bind = () => {
  document.querySelectorAll('[data-showcase-decision]').forEach((button) => button.addEventListener('click', () => {
    button.focus()
    const role = buildRoleApplicationView(selectedId())
    const state = getWorkflowState(role.id)
    saveWorkflowState(role.id, { ...state, openIndex: Number(button.dataset.showcaseDecision) || 0 })
    render()
  }))
  document.querySelectorAll('[data-showcase-complete]').forEach((button) => button.addEventListener('click', () => {
    button.focus()
    const role = buildRoleApplicationView(selectedId())
    const state = getWorkflowState(role.id)
    const index = Number(button.dataset.showcaseComplete)
    if (!canCompleteDecisionStep(role.id, state, index)) return
    const workflow = buildRoleDecisionWorkflow(role.id, state)
    const completedIds = [...workflow.completedIds, workflow.steps[index].id]
    const saved = saveWorkflowState(role.id, { openIndex: Math.min(index + 1, workflow.steps.length - 1), completedIds })
    render()
    setToast(saved.persisted ? `${workflow.steps[index].title}: demo review recorded. No institutional record was changed.` : 'Demo review kept on this page only; it could not be saved. No institutional record was changed.')
  }))
  document.querySelector('[data-showcase-reset]')?.addEventListener('click', () => {
    const button = document.querySelector('[data-showcase-reset]')
    button?.focus()
    const role = buildRoleApplicationView(selectedId())
    const saved = saveWorkflowState(role.id, { openIndex: 0, completedIds: [] })
    render()
    setToast(saved.persisted ? 'Role workflow reset to the first decision.' : 'Role workflow reset on this page only; the reset could not be saved.')
  })
  document.querySelector('[data-showcase-action="tour"]')?.addEventListener('click', (event) => {
    const button = event.currentTarget
    button.focus()
    const role = buildRoleApplicationView(selectedId())
    startAutoDemo({ beats: buildRoleAutoDemo(role.id), onClose: () => setToast('Guided story closed. Open any decision to continue the conversation.') })
  })
  document.querySelectorAll('.role-switcher a').forEach((link) => {
    link.addEventListener('click', () => link.focus())
  })
  document.querySelector('[data-showcase-action="architecture"]')?.addEventListener('click', () => setToast('Service boundary: GW MCP connects approved APIs to text, voice, and UI while enforcing authorization before an answer is composed.'))
}

document.querySelector('.skip-link')?.addEventListener('click', (event) => {
  event.preventDefault()
  app.focus()
})

applyGlobalTheme()
window.addEventListener('storage', (event) => {
  if (event.key === GLOBAL_THEME_STORAGE_KEY) {
    applyGlobalTheme()
    render()
  }
})
window.addEventListener('hashchange', render)
render()
