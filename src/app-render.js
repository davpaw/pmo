import { createStudentWorkspaceVisitObserver } from '@highered/student-shell'
import { GLOBAL_THEME_IDS, GLOBAL_THEME_STORAGE_KEY } from '@highered/shared-personalization'
import { html, raw, toHtml } from '@highered/shared-ui'
import { bindDemoControls, renderDemoControls } from './demo-controls.js'
import { landingViewFor } from '@highered/intent-experience'
import { portalThemes, roleProfiles } from './portal-data-core.js'
import { getVisibleProjectTree } from './portal-data-platform.js'
import { app, root, STORAGE_KEYS, escapeHtml } from './app-constants.js'
import { activeScenarioId, setActiveScenarioId } from './app-state.js'
import { getActiveUser } from './schedule-catalog-state.js'
import {
  getCustomThemeState,
  applyCustomThemePalette,
  resetCustomThemePalette,
  THEME_PRESET_GALLERY,
  THEME_PREVIEW_SECTIONS,
  themeOptions,
  scenarioOptions,
  getCurrentRoute,
  parseRoute,
  getSectionByRoute,
  getItemByRoute,
  getChildByRoute,
  renderFriendShareModal,
  defaultCustomTheme,
} from './render-helpers.js'
import { renderNavigation } from './app-navigation.js'
import { readScrollPositions, restoreScrollPositions, showModuleAtTop } from './scroll-panes.js'

// Frozen role studios (step 7.10.30). The wording follows the vocabulary in
// docs/EXPERIENCE-PACKAGE-DECISION.md; this is the only place the text is written.
// It is not rendered on the root marketing pages, which never load this module.
export const FROZEN_STUDIO_BANNER_TEXT =
  'Frozen studio. No new features and not shown to buyers. The suite (ui-suite) is the demo surface.'
const FROZEN_STUDIO_BANNER_STYLE =
  'margin: 0 0 var(--space-3); padding: var(--space-2) var(--space-4); background: var(--warn-soft); color: var(--warn-text); border: var(--border-width) solid var(--warn); border-radius: var(--radius-sm); font-weight: var(--weight-semibold); overflow-wrap: anywhere;'

const observeWorkspace = createStudentWorkspaceVisitObserver()

let routeModule = null
let routeLoad = null
let lastRenderedRoute = null

const loadRoutes = () => {
  if (!routeLoad) {
    routeLoad = import('./app-routes.js')
      .then((module) => {
        routeModule = module
        renderApp()
      })
      .catch((error) => {
        routeLoad = null
        console.error('Unable to load the portal pages.', error)
      })
  }
}

export const renderApp = () => {
  const user = getActiveUser()
  const visibleSections = getVisibleProjectTree(user)
  const currentRoute = getCurrentRoute()
  const { sectionId, itemId, childIndex } = parseRoute(currentRoute)
  const friendShareModalHtml = renderFriendShareModal()
  if (!routeModule) loadRoutes()
  const content = routeModule
    ? routeModule.renderRouteContent({ user, currentRoute, sectionId, itemId, childIndex })
    : '<section class="panel" aria-busy="true"><p class="eyebrow">Loading</p></section>'
  const roleList = user.roles
    .map((role) => html`<span class="role-pill role-${role}">${roleProfiles[role].label}</span>`)
  const savedScroll = readScrollPositions(app)
  const routeChanged = lastRenderedRoute !== null && lastRenderedRoute !== currentRoute

  // The sub-renderers (content, navigation, demo controls, share modal) still
  // return markup strings that escape their own values; raw() marks that
  // boundary explicitly. Everything written inline in this shell is escaped.
  app.innerHTML = toHtml(html`
    <div class="portal-shell">
      ${raw(renderDemoControls(escapeHtml))}
      <aside class="sidebar">
        <div class="brand-block">
<div class="brand-mark">P</div>
        <div>
            <p class="eyebrow">Opening portal</p>
            <h1>University of Pittsburgh</h1>
          </div>
        </div>

        <div data-private class="user-card">
          <div class="avatar">${user.name
            .split(' ')
            .map((part) => part[0])
            .slice(0, 2)
            .join('')}</div>
          <div>
            <strong>${user.name}</strong>
            <p>${user.persona}</p>
          </div>
        </div>

        <div class="role-strip">${roleList}</div>

        <section data-private class="scenario-card panel">
          <p class="eyebrow">Session scenario</p>
          <label class="scenario-switch" for="scenario-select">
            <span>Current user</span>
            <select id="scenario-select">${scenarioOptions}</select>
          </label>
          <dl class="scenario-summary">
            <div>
              <dt>Access domains</dt>
              <dd>${visibleSections.length}</dd>
            </div>
            <div>
              <dt>Study load</dt>
              <dd>${user.status.studyLoad}</dd>
            </div>
          </dl>
        </section>

        <section class="panel theme-editor-card">
          <p class="eyebrow">Theme editor</p>
          <label class="scenario-switch" for="theme-select">
            <span>Preset</span>
            <select id="theme-select">${themeOptions}</select>
          </label>
          <div class="theme-preset-gallery">
            ${THEME_PRESET_GALLERY.map((preset) => html`
              <button type="button" class="theme-preset-button ${root.getAttribute('data-theme') === preset.id ? 'is-selected' : ''}" data-theme-preset="${preset.id}" title="Apply ${preset.label} theme">
                <span class="theme-preset-label">${preset.label}</span>
                <span class="theme-preset-swatches" data-theme-preview="${preset.value}" aria-hidden="true">
                  <span></span><span></span><span></span><span></span>
                </span>
              </button>
            `)}
          </div>
          <div class="theme-editor-grid">
            <label class="theme-color-field">
              <span>Accent</span>
              <input id="theme-editor-accent" type="color" value="${getCustomThemeState().accent}" />
            </label>
            <label class="theme-color-field">
              <span>Bg</span>
              <input id="theme-editor-bg" type="color" value="${getCustomThemeState().bg}" />
            </label>
            <label class="theme-color-field">
              <span>Panel</span>
              <input id="theme-editor-panel" type="color" value="${getCustomThemeState().panel}" />
            </label>
            <label class="theme-color-field">
              <span>Text</span>
              <input id="theme-editor-text" type="color" value="${getCustomThemeState().text}" />
            </label>
          </div>
          <div class="theme-preview-grid">
            ${THEME_PREVIEW_SECTIONS.map((section) => html`
              <article class="theme-preview-card" data-theme-preview-section="${section.id}">
                <span class="theme-preview-card-label">${section.label}</span>
                <strong>${section.subtitle}</strong>
                <div class="theme-preview-card-body">
                  <span class="preview-pill"></span>
                  <span class="preview-pill muted"></span>
                </div>
              </article>
            `)}
          </div>
          <div class="workflow-template-row theme-editor-actions">
            <button type="button" class="secondary-button" data-theme-action="reset" aria-label="Reset portal theme">Reset</button>
          </div>
        </section>

        <nav class="portal-nav" aria-label="Main navigation">
          <section class="nav-group overview-group">
            <div class="group-header">
              <span class="group-label">Overview</span>
            </div>
            <button type="button" class="menu-button ${currentRoute === 'overview' ? 'active' : ''}" data-route="overview">
              <span>Opening portal</span>
              <span class="menu-arrow">→</span>
            </button>
            ${landingViewFor(user) === 'inbox' ? html`
              <button type="button" class="menu-button ${currentRoute === 'inbox' ? 'active' : ''}" data-route="inbox">
                <span>Inbox</span>
                <span class="menu-arrow">→</span>
              </button>
            ` : ''}
            <button type="button" class="menu-button ${currentRoute === 'floor' ? 'active' : ''}" data-route="floor">
              <span>Work Floor</span>
              <span class="menu-arrow">→</span>
            </button>
            <button type="button" class="menu-button ${currentRoute === 'work-portal' ? 'active' : ''}" data-route="work-portal">
              <span>Work portal</span>
              <span class="menu-arrow">→</span>
            </button>
            <button type="button" class="menu-button ${currentRoute === 'student-aid-finder' ? 'active' : ''}" data-route="student-aid-finder">
              <span>Funding finder</span>
              <span class="menu-arrow">→</span>
            </button>
            ${user.roles.includes('educator') || user.roles.includes('institution-admin') ? html`
              <button type="button" class="menu-button ${currentRoute === 'teacher-portal' ? 'active' : ''}" data-route="teacher-portal">
                <span>Teacher portal</span>
                <span class="menu-arrow">→</span>
              </button>
            ` : ''}
          </section>
          ${raw(renderNavigation(currentRoute))}
        </nav>
      </aside>

      <main data-private class="content-panel">
        <header class="topbar">
          <div>
            <p id="frozen-banner" class="frozen-banner" role="note" style="${FROZEN_STUDIO_BANNER_STYLE}">${FROZEN_STUDIO_BANNER_TEXT}</p>
            <p class="eyebrow">Role-aware access</p>
            <h2>Pitt academic access portal</h2>
          </div>
        </header>

        ${raw(content)}
        ${raw(friendShareModalHtml)}
      </main>
    </div>
  `)

  restoreScrollPositions(app, savedScroll, { routeChanged })
  lastRenderedRoute = currentRoute

  const themeSelect = document.querySelector('#theme-select')
  const customAccentInput = document.querySelector('#theme-editor-accent')
  const customBgInput = document.querySelector('#theme-editor-bg')
  const customPanelInput = document.querySelector('#theme-editor-panel')
  const customTextInput = document.querySelector('#theme-editor-text')
  const scenarioSelect = document.querySelector('#scenario-select')

  const applyTheme = (value) => {
    const nextTheme = value || 'midnight'
    root.setAttribute('data-theme', nextTheme)
    window.localStorage.setItem(STORAGE_KEYS.theme, nextTheme)

    // Keep presentation continuity when this flow opens one of the standalone
    // surfaces. Custom palettes belong to this shell, so they deliberately do
    // not leak as an incomplete token contract.
    if (GLOBAL_THEME_IDS.includes(nextTheme)) {
      window.localStorage.setItem(GLOBAL_THEME_STORAGE_KEY, nextTheme)
    } else {
      window.localStorage.removeItem(GLOBAL_THEME_STORAGE_KEY)
    }

    if (nextTheme === 'custom') {
      applyCustomThemePalette(getCustomThemeState())
    } else {
      resetCustomThemePalette()
    }
  }

  const currentTheme = root.getAttribute('data-theme') || window.localStorage.getItem(STORAGE_KEYS.theme) || 'midnight'
  if (themeSelect) {
    themeSelect.value = currentTheme
    themeSelect.addEventListener('change', (event) => applyTheme(event.target.value))
  }

  const syncCustomThemeInputs = () => {
    const customTheme = getCustomThemeState()
    if (customAccentInput) customAccentInput.value = customTheme.accent
    if (customBgInput) customBgInput.value = customTheme.bg
    if (customPanelInput) customPanelInput.value = customTheme.panel
    if (customTextInput) customTextInput.value = customTheme.text
  }

  syncCustomThemeInputs()

  const onCustomThemeInput = (field, value) => {
    const nextTheme = {
      ...getCustomThemeState(),
      [field]: value,
    }
    window.localStorage.setItem(STORAGE_KEYS.customTheme, JSON.stringify(nextTheme))
    applyCustomThemePalette(nextTheme)
    applyTheme('custom')
    if (themeSelect) {
      themeSelect.value = 'custom'
    }
  }

  if (customAccentInput) {
    customAccentInput.addEventListener('input', (event) => onCustomThemeInput('accent', event.target.value))
  }
  if (customBgInput) {
    customBgInput.addEventListener('input', (event) => onCustomThemeInput('bg', event.target.value))
  }
  if (customPanelInput) {
    customPanelInput.addEventListener('input', (event) => onCustomThemeInput('panel', event.target.value))
  }
  if (customTextInput) {
    customTextInput.addEventListener('input', (event) => onCustomThemeInput('text', event.target.value))
  }

  document.querySelectorAll('[data-theme-action="reset"]').forEach((button) => {
    button.addEventListener('click', () => {
      const fallbackTheme = portalThemes.find((theme) => theme.value === 'midnight') || portalThemes[0]
      const nextCustomTheme = { ...defaultCustomTheme }
      window.localStorage.setItem(STORAGE_KEYS.customTheme, JSON.stringify(nextCustomTheme))
      applyTheme(fallbackTheme.value)
      resetCustomThemePalette()
      syncCustomThemeInputs()
      if (themeSelect) {
        themeSelect.value = fallbackTheme.value
      }
    })
  })

  document.querySelectorAll('[data-theme-preset]').forEach((button) => {
    button.addEventListener('click', () => {
      const presetId = button.dataset.themePreset
      const presetTheme = portalThemes.find((theme) => theme.value === presetId)
      if (!presetTheme) {
        return
      }

      applyTheme(presetTheme.value)
      renderApp()
    })
  })

  if (scenarioSelect) {
    scenarioSelect.value = user.id
    scenarioSelect.addEventListener('change', (event) => {
      setActiveScenarioId(event.target.value)
      window.localStorage.setItem(STORAGE_KEYS.scenario, activeScenarioId)

      const nextUser = getActiveUser()
      const nextRoute = getCurrentRoute()

      if (
        window.location.hash
        && nextRoute !== 'overview'
        && !getSectionByRoute(nextUser, nextRoute)
      ) {
        window.location.hash = 'overview'
        return
      }

      if (
        window.location.hash
        && parseRoute(nextRoute).itemId
        && !getItemByRoute(nextUser, nextRoute)
      ) {
        window.location.hash = 'overview'
        return
      }

      if (
        window.location.hash
        && parseRoute(nextRoute).childIndex !== null
        && !getChildByRoute(nextUser, nextRoute)
      ) {
        window.location.hash = 'overview'
        return
      }

      renderApp()
    })
  }

  document.querySelectorAll('[data-route]').forEach((button) => {
    button.addEventListener('click', () => {
      const route = button.dataset.route
      if (route === getCurrentRoute()) {
        showModuleAtTop(app)
        return
      }
      window.location.hash = route
    })
  })

  bindDemoControls(renderApp)
  routeModule?.bindRoute(user)
  if (routeModule) observeWorkspace({
    route: currentRoute, actorId: user.id,
    accessible: Boolean(getItemByRoute(user, currentRoute)) && (childIndex === null || Boolean(getChildByRoute(user, currentRoute))),
  })
}
