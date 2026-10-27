import { GLOBAL_THEME_IDS, GLOBAL_THEME_STORAGE_KEY } from '@highered/shared-personalization'
import { respondToWaitlistOffer, selectRegistrationPlan } from '@highered/demo-state'
import { html, raw, toHtml } from '@highered/shared-ui'
import { bindDemoControls, renderDemoControls } from './demo-controls.js'
import { landingViewFor } from '@highered/intent-experience'
import { bindIntentInbox, renderIntentInbox } from './intent-inbox-view.js'
import { bindModuleScreenMockups } from './module-screen-mockups.js'
import { bindFinanceStudio } from './finance-studio.js'
import { bindRecruitmentFunnel } from './recruitment-funnel.js'
import { bindAcceptanceStudio } from './enrollment-acceptance-studio.js'
import { bindRecruitmentGeoStudio } from './recruitment-geo-studio.js'
import { bindApplicationStatusCohorts } from './application-status-cohorts.js'
import { bindHousingMatchStudio } from './housing-match-studio.js'
import { bindHousingArrivalStudio } from './housing-arrival-studio.js'
import { bindHousingNotificationDesigner } from './housing-notification-designer.js'
import { bindDiningPlanStudio } from './dining-plan-studio.js'
import { bindDiningOperationsStudio } from './dining-operations-studio.js'
import {
  appendGradebookAuditEntry as appendGradebookAuditEntryController,
  getGradebookFinalizeValidation as getGradebookFinalizeValidationController,
  hasGradebookEditAccess as hasGradebookEditAccessController,
  mergeGradebookRows as mergeGradebookRowsController,
  parseDelimitedGradeRows as parseDelimitedGradeRowsController,
  parseOcrGradeRows as parseOcrGradeRowsController,
  readFileAsText as readFileAsTextController,
  runOcrForFile as runOcrForFileController,
  serializeGradebookCsv as serializeGradebookCsvExport,
} from './gradebook-controller.js'
import {
  applyDefaultGradeWithExceptions,
  buildCurvePreview,
  buildDemoGradeSourceRows,
  normalizeGradebookSourceName,
  parseVoiceGradeResponses,
} from './gradebook-demo.js'
import { resumeIMBaselineInterview } from './integrations/im-interview-script.js'
import {
  friendCourseSharingChannelModel,
  portalThemes,
  recruitingWorkspaceModel,
  roleProfiles,
  getVisibleProjectTree,
} from './portal-data.js'
import {
  app,
  root,
  STORAGE_KEYS,
  GRADEBOOK_GRADE_OPTIONS,
} from './app-constants.js'
import {
  detectAcademicCalendarPhase,
  getFriendShareState,
  saveFriendShareState,
  saveFriendAiState,
  logFriendShareStatus,
  getFriendCourseAnswer,
} from './student-portal-model.js'
import {
  SIMULATION_RUN_FORMATTER,
  CAMPUS_SCHOOL_PRESETS,
  buildCampusIncidentJiraMetadata,
  CAMPUS_VISUALIZER_MODEL,
  CAMPUS_MAP_DEFAULTS,
  campusMapState,
  saveCampusMapState,
} from './campus-map-model.js'
import {
  activeScenarioId,
  setActiveScenarioId,
  getStudentPortalState,
  saveStudentPortalState,
  readSystemEmailInbox,
  writeSystemEmailInbox,
  processIncomingAidDecisionEmail,
} from './app-state.js'
import {
  getGradebookState,
  saveGradebookState,
  downloadTextFile,
  sendGradebookCompletionToStudentPortal,
} from './root-gradebook.js'
import {
  getRecruitingWorkbenchState,
  saveRecruitingWorkbenchOverride,
  resetRecruitingWorkbenchOverride,
  getLifecycleSimulationState,
  saveLifecycleSimulationState,
  resetLifecycleSimulationState,
  RECRUITING_WORKFLOW_TEMPLATES,
  RECRUITING_COMMAND_TEMPLATES,
  RECRUITING_CAMPAIGN_WIZARD_STEPS,
  buildRecruitingCampaignPlanModel,
  buildRecruitingCampaignWizardDefaults,
  buildRecruitingWorkflowExportModel,
} from './recruiting-workbench.js'
import {
  getBaseSchedulePreferences,
  saveSchedulePreferenceOverride,
  resetSchedulePreferenceOverride,
  saveScheduleEditOverride,
  resetScheduleEditOverride,
  getActiveUser,
  getCatalogWorkbenchState,
  saveCatalogWorkbenchOverride,
  resetCatalogWorkbenchOverride,
  runCatalogQuery,
} from './schedule-catalog-state.js'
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
import { buildAIRouterExampleViewModel, escapeHtml } from './recruiting-editors.js'
import { registrationDecisionStudiosModule } from './registration-workspace.js'
import { renderTeacherPortalPage } from './records-teacher-workspace.js'
import {
  getFinancialAidWorkPortalState,
  saveFinancialAidWorkPortalState,
  defaultStudentAidDiscoveryProfile,
  getStudentAidDiscoveryState,
  saveStudentAidDiscoveryState,
  renderStudentAidDiscoveryPage,
  renderFinancialAidWorkPortal,
} from './financial-aid-portal.js'
import {
  renderOverview,
  renderDomain,
  renderModule,
  renderSubproject,
  renderNavigation,
} from './overview-module-pages.js'

export const renderApp = () => {
  const user = getActiveUser()
  const visibleSections = getVisibleProjectTree(user)
  const currentRoute = getCurrentRoute()
  const { sectionId, itemId, childIndex } = parseRoute(currentRoute)
  const friendShareModalHtml = renderFriendShareModal()
  const isWorkPortal = currentRoute === 'work-portal'
  const isStudentAidFinder = currentRoute === 'student-aid-finder'
  const isTeacherPortal = currentRoute === 'teacher-portal'
  const content = currentRoute === 'inbox'
    ? renderIntentInbox({ user, rerender: renderApp })
    : isWorkPortal
    ? renderFinancialAidWorkPortal()
    : isStudentAidFinder
      ? renderStudentAidDiscoveryPage()
      : isTeacherPortal
        ? renderTeacherPortalPage(user)
        : currentRoute === 'overview'
          ? renderOverview()
          : childIndex !== null
            ? renderSubproject(currentRoute)
            : itemId
              ? renderModule(currentRoute)
              : renderDomain(sectionId)
  const roleList = user.roles
    .map((role) => html`<span class="role-pill role-${role}">${roleProfiles[role].label}</span>`)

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

        <div class="user-card">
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

        <section class="scenario-card panel">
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

      <main class="content-panel">
        <header class="topbar">
          <div>
            <p class="eyebrow">Role-aware access</p>
            <h2>Pitt academic access portal</h2>
          </div>
        </header>

        ${raw(content)}
        ${raw(friendShareModalHtml)}
      </main>
    </div>
  `)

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

  document.querySelectorAll('[data-friend-share-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextState = {
        ...getFriendShareState(),
        isOpen: true,
        target: button.dataset.friendShareTarget,
        name: button.dataset.friendShareName || 'friend group',
        phone: '+1 (412) 555-0142',
        code: '483921',
        status: 'queued',
      }
      logFriendShareStatus('queued', {
        target: button.dataset.friendShareTarget || 'friend group',
        name: button.dataset.friendShareName || 'friend group',
        channel: friendCourseSharingChannelModel.channel,
      })
      saveFriendShareState(nextState)
      renderApp()
    })
  })

  const closeFriendShareModal = () => {
    const state = getFriendShareState()
    if (state.isOpen && state.status !== 'verified') {
      logFriendShareStatus('revoked', {
        target: state.target || state.name || 'friend group',
        name: state.name || 'friend group',
        reason: 'cancelled_by_user',
      })
    }
    saveFriendShareState({})
    renderApp()
  }

  document.querySelectorAll('[data-close-friend-share]').forEach((button) => {
    button.addEventListener('click', closeFriendShareModal)
  })

  document.querySelectorAll('[data-friend-confirm]').forEach((button) => {
    button.addEventListener('click', () => {
      const input = document.querySelector('[data-friend-code-input]')
      const state = getFriendShareState()
      const enteredCode = (input?.value || '').trim()

      if (!enteredCode || enteredCode !== (state.code || '483921')) {
        return
      }

      saveFriendAiState({
        question: 'Which classes are my friends taking?',
        answer: `Confirmed by SMS. Your study circle is now visible: Ava Chen and Riya Patel overlap in NUR-301, while Elena Cruz and Noah Kim share BIO-220 and STAT-200. Those are the best peers to coordinate with before registration.`,
      })
      const nextState = {
        ...getFriendShareState(),
        status: 'verified',
        isOpen: false,
      }
      logFriendShareStatus('verified', {
        target: nextState.target || nextState.name || 'friend group',
        name: nextState.name || 'friend group',
        channel: friendCourseSharingChannelModel.channel,
        codeValidated: true,
      })
      saveFriendShareState(nextState)
      renderApp()
    })
  })

  document.querySelectorAll('[data-friend-ai-submit]').forEach((button) => {
    button.addEventListener('click', () => {
      const input = document.querySelector('[data-friend-ai-question]')
      const question = (input?.value || 'Which classes are my friends taking?').trim() || 'Which classes are my friends taking?'
      const answer = getFriendCourseAnswer({ academicProfile: user.academicProfile })

      saveFriendAiState({ question, answer })
      renderApp()
    })
  })

  document.querySelectorAll('[data-student-portal-control]').forEach((control) => {
    const updateStudentPortalState = (nextValue) => {
      const controlKey = control.dataset.studentPortalControl
      const currentState = getStudentPortalState(user.id)
      const normalizedValue = controlKey === 'autoCalendarPhase' ? Boolean(nextValue) : nextValue
      const nextState = {
        ...currentState,
        [controlKey]: normalizedValue,
        lastUpdatedAt: new Date().toISOString(),
      }

      if (controlKey === 'autoCalendarPhase' && normalizedValue) {
        nextState.calendarPhase = detectAcademicCalendarPhase()
      }

      saveStudentPortalState(user.id, {
        ...nextState,
      })
      renderApp()
    }

    if (control.tagName === 'TEXTAREA' || (control.tagName === 'INPUT' && control.type !== 'checkbox')) {
      control.addEventListener('input', (event) => updateStudentPortalState(event.target.value))
    }

    control.addEventListener('change', (event) => {
      if (event.target.type === 'checkbox') {
        updateStudentPortalState(event.target.checked)
        return
      }

      updateStudentPortalState(event.target.value)
    })
  })

  document.querySelectorAll('[data-student-portal-support]').forEach((checkbox) => {
    checkbox.addEventListener('change', () => {
      const selectedContexts = [...document.querySelectorAll('[data-student-portal-support]:checked')]
        .map((input) => input.value)
      const currentState = getStudentPortalState(user.id)
      saveStudentPortalState(user.id, {
        ...currentState,
        supportContexts: selectedContexts,
        lastUpdatedAt: new Date().toISOString(),
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-student-portal-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.studentPortalAction
      const currentState = getStudentPortalState(user.id)

      if (action === 'seed-question') {
        saveStudentPortalState(user.id, {
          ...currentState,
          activeQuestion: button.dataset.seedQuestion || currentState.activeQuestion,
          lastUpdatedAt: new Date().toISOString(),
        })
        renderApp()
        return
      }

      if (action === 'add-memory') {
        const note = String(currentState.memoryDraft || '').trim()
        if (!note) {
          return
        }

        saveStudentPortalState(user.id, {
          ...currentState,
          memories: [...currentState.memories, note].slice(-6),
          memoryDraft: '',
          lastUpdatedAt: new Date().toISOString(),
        })
        renderApp()
        return
      }

      if (action === 'remove-memory') {
        const index = Number.parseInt(button.dataset.memoryIndex || '', 10)
        if (Number.isNaN(index)) {
          return
        }

        saveStudentPortalState(user.id, {
          ...currentState,
          memories: currentState.memories.filter((_, memoryIndex) => memoryIndex !== index),
          lastUpdatedAt: new Date().toISOString(),
        })
        renderApp()
        return
      }

      if (action === 'clear-memory') {
        saveStudentPortalState(user.id, {
          ...currentState,
          memories: [],
          memoryDraft: '',
          lastUpdatedAt: new Date().toISOString(),
        })
        renderApp()
        return
      }

      if (action === 'queue-escalation') {
        saveStudentPortalState(user.id, {
          ...currentState,
          escalationStatus: 'queued',
          escalationQueuedAt: new Date().toISOString(),
          escalationChannel: currentState.channel || 'in_app',
          lastUpdatedAt: new Date().toISOString(),
        })
        renderApp()
        return
      }

      if (action === 'clear-escalation') {
        saveStudentPortalState(user.id, {
          ...currentState,
          escalationStatus: '',
          escalationQueuedAt: '',
          escalationChannel: '',
          lastUpdatedAt: new Date().toISOString(),
        })
        renderApp()
      }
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

  document.querySelectorAll('[data-registration-studio-view], [data-registration-studio-plan], [data-registration-studio-action], [data-registration-match-consent], [data-registration-schedule-display]').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.disabled) {
        return
      }
      const baseSchedulePreferences = getBaseSchedulePreferences(user.id)
      const nextSchedulePreferences = {
        ...baseSchedulePreferences,
        ...(user.schedulePreferences || {}),
      }
      if (button.dataset.registrationStudioView) {
        nextSchedulePreferences.registrationStudioView = button.dataset.registrationStudioView
      }
      if (button.dataset.registrationStudioPlan) {
        nextSchedulePreferences.primaryPlanId = button.dataset.registrationStudioPlan
      }
      if (button.dataset.registrationStudioAction) {
        nextSchedulePreferences.registrationStudioExploreAction = button.dataset.registrationStudioAction
      }
      if (button.dataset.registrationMatchConsent) {
        nextSchedulePreferences.registrationMatchConsent = button.dataset.registrationMatchConsent === 'on'
      }
      if (button.dataset.registrationScheduleDisplay) {
        nextSchedulePreferences.registrationScheduleDisplay = button.dataset.registrationScheduleDisplay
      }
      saveSchedulePreferenceOverride(user.id, nextSchedulePreferences)
      renderApp()
    })
  })

  document.querySelectorAll('[data-registration-request-view], [data-registration-course-select]').forEach((button) => {
    button.addEventListener('click', () => {
      const baseSchedulePreferences = getBaseSchedulePreferences(user.id)
      const nextSchedulePreferences = {
        ...baseSchedulePreferences,
        ...(user.schedulePreferences || {}),
      }
      if (button.dataset.registrationRequestView) {
        nextSchedulePreferences.registrationRequestView = button.dataset.registrationRequestView
      }
      if (button.dataset.registrationCourseSelect) {
        nextSchedulePreferences.registrationSelectedCourse = button.dataset.registrationCourseSelect
        nextSchedulePreferences.registrationRequestView = 'request'
      }
      saveSchedulePreferenceOverride(user.id, nextSchedulePreferences)
      renderApp()
    })
  })

  document.querySelectorAll('[data-registration-course-query]').forEach((control) => {
    control.addEventListener('input', (event) => {
      const baseSchedulePreferences = getBaseSchedulePreferences(user.id)
      saveSchedulePreferenceOverride(user.id, {
        ...baseSchedulePreferences,
        ...(user.schedulePreferences || {}),
        registrationCourseQuery: event.target.value,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-registration-seat-request]').forEach((button) => {
    button.addEventListener('click', () => {
      selectRegistrationPlan(user.id, user.schedulePreferences?.primaryPlanId || 'plan-a', { name: user.name })
      const baseSchedulePreferences = getBaseSchedulePreferences(user.id)
      saveSchedulePreferenceOverride(user.id, {
        ...baseSchedulePreferences,
        ...(user.schedulePreferences || {}),
        registrationSelectedCourse: button.dataset.registrationSeatRequest,
        registrationSeatRequestCourse: button.dataset.registrationSeatRequest,
        registrationRequestView: 'request',
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-registration-waitlist-response]').forEach((button) => {
    button.addEventListener('click', () => {
      respondToWaitlistOffer(user.id, button.dataset.registrationWaitlistResponse, { name: user.name })
      renderApp()
    })
  })

  document.querySelectorAll('[data-schedule-pref]').forEach((control) => {
    control.addEventListener('change', (event) => {
      const key = event.target.dataset.schedulePref
      const baseSchedulePreferences = getBaseSchedulePreferences(user.id)
      const currentSchedulePreferences = {
        ...baseSchedulePreferences,
        ...(user.schedulePreferences || {}),
      }

      const nextSchedulePreferences = {
        ...currentSchedulePreferences,
      }

      if (key === 'earliestClassTime' || key === 'latestClassTime') {
        nextSchedulePreferences[key] = event.target.value
      }

      if (key === 'noFridayClasses') {
        const excludedDays = new Set(nextSchedulePreferences.excludedDays || [])

        if (event.target.checked) {
          excludedDays.add('Friday')
        } else {
          excludedDays.delete('Friday')
        }

        nextSchedulePreferences.excludedDays = [...excludedDays]
      }

      if (key === 'protectWorkBlocks') {
        nextSchedulePreferences.workBlocks = event.target.checked
          ? [...(baseSchedulePreferences.workBlocks || [])]
          : []
      }

      if (key === 'preferOnline') {
        nextSchedulePreferences.preferredModalities = event.target.checked
          ? ['Online', 'Hybrid']
          : ['In person']
      }

      saveSchedulePreferenceOverride(user.id, nextSchedulePreferences)
      renderApp()
    })
  })

  document.querySelectorAll('[data-schedule-edit]').forEach((control) => {
    control.addEventListener('change', (event) => {
      const key = event.target.dataset.scheduleEdit
      const nextScheduleBEdits = {
        ...(user.scheduleEdits?.scheduleB || {}),
      }

      if (key === 'bioTime' || key === 'statsMode') {
        nextScheduleBEdits[key] = event.target.value
      }

      if (key === 'addEveningLab') {
        nextScheduleBEdits.addEveningLab = event.target.checked
      }

      saveScheduleEditOverride(user.id, {
        ...(user.scheduleEdits || {}),
        scheduleB: nextScheduleBEdits,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-reset-schedule-preferences]').forEach((button) => {
    button.addEventListener('click', () => {
      resetSchedulePreferenceOverride(button.dataset.resetSchedulePreferences)
      renderApp()
    })
  })

  document.querySelectorAll('[data-reset-schedule-edits]').forEach((button) => {
    button.addEventListener('click', () => {
      resetScheduleEditOverride(button.dataset.resetScheduleEdits)
      renderApp()
    })
  })

  document.querySelectorAll('[data-catalog-rag-role]').forEach((select) => {
    select.addEventListener('change', (event) => {
      saveCatalogWorkbenchOverride(user.id, {
        ...getCatalogWorkbenchState(user.id, user),
        roleKey: event.target.value,
      }, user)
      renderApp()
    })
  })

  document.querySelectorAll('[data-catalog-rag-query]').forEach((control) => {
    control.addEventListener('input', (event) => {
      saveCatalogWorkbenchOverride(user.id, {
        ...getCatalogWorkbenchState(user.id, user),
        queryText: event.target.value,
      }, user)
      renderApp()
    })
  })

  document.querySelectorAll('[data-catalog-rag-prompt]').forEach((button) => {
    button.addEventListener('click', () => {
      saveCatalogWorkbenchOverride(user.id, {
        ...getCatalogWorkbenchState(user.id, user),
        queryText: button.dataset.catalogRagPrompt || '',
      }, user)
      renderApp()
    })
  })

  document.querySelectorAll('[data-submit-catalog-query]').forEach((button) => {
    button.addEventListener('click', () => { runCatalogQuery(user) })
  })

  document.querySelectorAll('[data-reset-catalog-rag]').forEach((button) => {
    button.addEventListener('click', () => {
      resetCatalogWorkbenchOverride(button.dataset.resetCatalogRag)
      renderApp()
    })
  })

  document.querySelectorAll('[data-catalog-marketplace-view]').forEach((button) => {
    button.addEventListener('click', () => {
      saveCatalogWorkbenchOverride(user.id, {
        ...getCatalogWorkbenchState(user.id, user),
        catalogView: button.dataset.catalogMarketplaceView,
      }, user)
      renderApp()
    })
  })

  document.querySelectorAll('[data-catalog-interest]').forEach((button) => {
    button.addEventListener('click', () => {
      const current = getCatalogWorkbenchState(user.id, user)
      const interest = button.dataset.catalogInterest
      const interests = current.interests.includes(interest)
        ? current.interests.filter((value) => value !== interest)
        : [...current.interests, interest]
      saveCatalogWorkbenchOverride(user.id, { ...current, interests }, user)
      renderApp()
    })
  })

  document.querySelectorAll('[data-catalog-marketplace-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.catalogMarketplaceAction
      const queryText = action === 'scenario'
        ? 'Which additional sections have validated demand, staffing, room, and margin evidence?'
        : action === 'brief'
          ? 'What evidence and approvals are required before publishing a new curriculum?'
          : `Why is ${button.dataset.catalogCourse || 'this option'} in or out of my virtual catalog?`
      saveCatalogWorkbenchOverride(user.id, {
        ...getCatalogWorkbenchState(user.id, user),
        queryText,
      }, user)
      renderApp()
    })
  })

  const saveGradebookStatus = (nextState, message) => {
    saveGradebookState(user.id, {
      ...nextState,
      importStatus: message,
    })
  }

  const gradebookMutatingActions = new Set([
    'save-metadata',
    'load-roster',
    'reset-gradebook',
    'previous-student',
    'save-next',
    'import-sheet',
    'parse-ocr-text',
    'run-ocr-file',
    'start-voice',
    'parse-voice',
    'apply-default',
    'apply-curve',
    'finalize-gradebook',
  ])

  const canEditGradebook = hasGradebookEditAccessController(user)

  document.querySelectorAll('[data-grades-assignment], [data-grades-section], [data-grades-student-search]').forEach((control) => {
    control.addEventListener('input', (event) => {
      const currentState = getGradebookState(user.id)
      if (!canEditGradebook || currentState.finalized) {
        return
      }
      const nextState = {
        ...currentState,
        assignment: control.dataset.gradesAssignment ? event.target.value : currentState.assignment,
        section: control.dataset.gradesSection ? event.target.value : currentState.section,
        studentSearch: control.dataset.gradesStudentSearch ? event.target.value : currentState.studentSearch,
      }
      saveGradebookState(user.id, nextState)
    })
    control.addEventListener('change', (event) => {
      const currentState = getGradebookState(user.id)
      const nextState = {
        ...currentState,
        assignment: control.dataset.gradesAssignment ? event.target.value : currentState.assignment,
        section: control.dataset.gradesSection ? event.target.value : currentState.section,
        studentSearch: control.dataset.gradesStudentSearch ? event.target.value : currentState.studentSearch,
      }
      saveGradebookState(user.id, nextState)
      renderApp()
    })
  })

  document.querySelectorAll('[data-grades-roster]').forEach((textarea) => {
    textarea.addEventListener('input', (event) => {
      const currentState = getGradebookState(user.id)
      if (!canEditGradebook || currentState.finalized) {
        return
      }
      saveGradebookState(user.id, {
        ...currentState,
        rosterText: event.target.value,
      })
    })
  })

  document.querySelectorAll('[data-grades-ocr-text]').forEach((textarea) => {
    textarea.addEventListener('input', (event) => {
      const currentState = getGradebookState(user.id)
      if (!canEditGradebook || currentState.finalized) {
        return
      }
      saveGradebookState(user.id, {
        ...currentState,
        ocrText: event.target.value,
      })
    })
  })

  document.querySelectorAll('[data-grades-voice-text], [data-grades-default-grade], [data-grades-default-comment], [data-grades-default-exceptions], [data-grades-curve-adjustment]').forEach((control) => {
    const persist = (event, shouldRender = false) => {
      const currentState = getGradebookState(user.id)
      if (!canEditGradebook || currentState.finalized) return
      const nextState = {
        ...currentState,
        voiceText: control.dataset.gradesVoiceText ? event.target.value : currentState.voiceText,
        defaultGrade: control.dataset.gradesDefaultGrade ? event.target.value : currentState.defaultGrade,
        defaultComment: control.dataset.gradesDefaultComment ? event.target.value : currentState.defaultComment,
        defaultExceptionsText: control.dataset.gradesDefaultExceptions ? event.target.value : currentState.defaultExceptionsText,
        curveAdjustment: control.dataset.gradesCurveAdjustment ? Number.parseFloat(event.target.value) : currentState.curveAdjustment,
      }
      saveGradebookState(user.id, nextState)
      if (shouldRender) renderApp()
    }
    control.addEventListener('input', (event) => persist(event, false))
    control.addEventListener('change', (event) => persist(event, true))
  })

  document.querySelectorAll('[data-grades-demo-source]').forEach((button) => {
    button.addEventListener('click', () => {
      const currentState = getGradebookState(user.id)
      const sourceId = button.dataset.gradesDemoSource
      const seededRows = buildDemoGradeSourceRows(sourceId)

      saveGradebookStatus(
        {
          ...currentState,
          teacherName: String(document.querySelector('[data-grades-teacher]')?.value || currentState.teacherName || '').trim(),
          className: String(document.querySelector('[data-grades-class]')?.value || currentState.className || '').trim(),
          students: seededRows.map((row, index) => ({
            id: row.id || `student-${index + 1}`,
            name: row.name,
            grade: row.grade,
            comment: row.comment,
            source: row.source,
          })),
          activeIndex: 0,
        },
        `Loaded demo grades from ${normalizeGradebookSourceName(sourceId)}.`,
      )
      renderApp()
    })
  })

  document.querySelectorAll('[data-grades-action]').forEach((button) => {
    button.addEventListener('click', async () => {
      const action = button.dataset.gradesAction
      const currentState = getGradebookState(user.id)
      const teacherInput = document.querySelector('[data-grades-teacher]')
      const classInput = document.querySelector('[data-grades-class]')
      const rosterInput = document.querySelector('[data-grades-roster]')
      const ocrTextarea = document.querySelector('[data-grades-ocr-text]')

      if (action === 'export-csv') {
        const csvContent = serializeGradebookCsvExport(currentState)
        const classSlug = (currentState.className || 'class').toLowerCase().replace(/[^a-z0-9]+/g, '-')
        const fileName = `${classSlug || 'class'}-grades.csv`
        downloadTextFile({
          content: csvContent,
          fileName,
          mimeType: 'text/csv;charset=utf-8',
        })
        saveGradebookStatus(currentState, `Exported ${currentState.students.length} grade rows to CSV.`)
        renderApp()
        return
      }

      if (action === 'unlock-gradebook') {
        if (!canEditGradebook) {
          saveGradebookStatus(currentState, 'Read-only mode: only teacher or registrar personas can unlock grades.')
          renderApp()
          return
        }

        saveGradebookStatus(
          appendGradebookAuditEntryController({
            ...currentState,
            finalized: false,
            finalizedAt: '',
            finalizedBy: '',
          }, {
            action: 'unlock',
            actor: user.name,
            timestamp: new Date().toISOString(),
            note: 'Gradebook reopened for editing.',
          }),
          'Gradebook unlocked for edits.',
        )
        renderApp()
        return
      }

      if (gradebookMutatingActions.has(action) && !canEditGradebook) {
        saveGradebookStatus(currentState, 'Read-only mode: only teacher or registrar personas can edit grades.')
        renderApp()
        return
      }

      if (gradebookMutatingActions.has(action) && currentState.finalized) {
        saveGradebookStatus(currentState, 'Gradebook is finalized. Unlock it before making changes.')
        renderApp()
        return
      }

      if (action === 'start-voice') {
        const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
        if (!Recognition) {
          saveGradebookStatus(currentState, 'Microphone capture is unavailable in this browser. Paste a reviewed call-and-response transcript instead.')
          renderApp()
          return
        }
        const recognition = new Recognition()
        recognition.lang = 'en-US'
        recognition.interimResults = false
        recognition.maxAlternatives = 1
        recognition.onresult = (event) => {
          const transcript = Array.from(event.results).map((result) => result[0]?.transcript || '').join('\n').trim()
          const latest = getGradebookState(user.id)
          saveGradebookStatus({ ...latest, voiceText: latest.voiceText ? `${latest.voiceText}\n${transcript}` : transcript }, 'Voice captured. Review the transcript before loading grades.')
          renderApp()
        }
        recognition.onerror = () => {
          saveGradebookStatus(getGradebookState(user.id), 'Voice capture did not complete. You can paste or edit the transcript manually.')
          renderApp()
        }
        recognition.start()
        saveGradebookStatus(currentState, 'Listening for one grade-entry response…')
        return
      }

      if (action === 'parse-voice') {
        const voiceTextarea = document.querySelector('[data-grades-voice-text]')
        const voiceText = String(voiceTextarea?.value || currentState.voiceText || '').trim()
        const rows = parseVoiceGradeResponses(voiceText)
        if (!rows.length) {
          saveGradebookStatus(currentState, 'No valid voice transcript rows found. Use: Student Name | Grade | optional comment.')
        } else {
        saveGradebookStatus({ ...currentState, voiceText, students: mergeGradebookRowsController(currentState.students, rows), activeIndex: 0 }, `Loaded ${rows.length} reviewed voice response${rows.length === 1 ? '' : 's'}.`)
        }
        renderApp()
        return
      }

      if (action === 'apply-default') {
        const defaultGrade = document.querySelector('[data-grades-default-grade]')?.value || currentState.defaultGrade
        const defaultComment = document.querySelector('[data-grades-default-comment]')?.value || currentState.defaultComment
        const exceptionsText = document.querySelector('[data-grades-default-exceptions]')?.value || currentState.defaultExceptionsText
        const result = applyDefaultGradeWithExceptions({ students: currentState.students, defaultGrade, defaultComment, exceptionsText })
        if (!currentState.students.length) {
          saveGradebookStatus(currentState, 'Load a roster before applying a default grade.')
        } else if (result.error) {
          saveGradebookStatus(currentState, result.error)
        } else {
          saveGradebookStatus({ ...currentState, defaultGrade, defaultComment, defaultExceptionsText: exceptionsText, students: result.students }, `Applied ${defaultGrade} to ${result.applied} students with ${result.exceptions.length} named exception${result.exceptions.length === 1 ? '' : 's'}.`)
        }
        renderApp()
        return
      }

      if (action === 'apply-curve') {
        const adjustment = Number.parseFloat(document.querySelector('[data-grades-curve-adjustment]')?.value || currentState.curveAdjustment)
        const preview = buildCurvePreview({ students: currentState.students, adjustment })
        const updates = new Map(preview.changes.map((change) => [change.id, change]))
        const students = currentState.students.map((student) => {
          const change = updates.get(student.id)
          return change ? { ...student, grade: change.to, source: 'curve_reviewed' } : student
        })
        saveGradebookStatus({ ...currentState, curveAdjustment: adjustment, students }, `Applied reviewed ${adjustment >= 0 ? '+' : ''}${adjustment.toFixed(1)} curve adjustment to ${preview.changes.length} grade${preview.changes.length === 1 ? '' : 's'}.`)
        renderApp()
        return
      }

      if (action === 'finalize-gradebook') {
        const finalizeValidation = getGradebookFinalizeValidationController(currentState)
        if (!finalizeValidation.canFinalize) {
          if (!currentState.students.length) {
            saveGradebookStatus(currentState, 'Load at least one student before finalizing.')
          } else {
            const missingPreview = finalizeValidation.missingNames.join(', ')
            saveGradebookStatus(
              currentState,
              `Finalize blocked: ${finalizeValidation.missingCount} student(s) missing grades (${missingPreview}${finalizeValidation.hasMoreMissing ? ', ...' : ''}).`,
            )
          }
          renderApp()
          return
        }

        const finalizedBy = String(teacherInput?.value || currentState.teacherName || user.name || '').trim() || user.name
        const finalizedState = appendGradebookAuditEntryController({
          ...currentState,
          finalized: true,
          finalizedAt: new Date().toISOString(),
          finalizedBy,
        }, {
          action: 'finalize',
          actor: finalizedBy,
          timestamp: new Date().toISOString(),
          note: `Finalized ${currentState.students.length} student records.`,
        })
        saveGradebookStatus(finalizedState, 'Gradebook finalized. Export CSV or unlock to continue edits.')
        finalizedState.students.forEach((student) => {
          if (student.name && student.grade) {
            sendGradebookCompletionToStudentPortal({
              studentName: student.name,
              teacherName: finalizedBy,
              className: finalizedState.className || currentState.className || 'Course',
              grade: student.grade,
              source: student.source || 'teacher_prompt',
              comment: student.comment,
            })
          }
        })
        renderApp()
        return
      }

      if (action === 'save-metadata') {
        saveGradebookStatus(
          {
            ...currentState,
            teacherName: String(teacherInput?.value || '').trim(),
            className: String(classInput?.value || '').trim(),
          },
          'Saved teacher and class details.',
        )
        renderApp()
        return
      }

      if (action === 'load-roster') {
        const rosterText = String(rosterInput?.value || currentState.rosterText || '')
        const names = rosterText
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
        const existingByName = new Map(currentState.students.map((student) => [student.name.toLowerCase(), student]))
        const students = names.map((name, index) => {
          const existing = existingByName.get(name.toLowerCase())
          return {
            id: existing?.id || `student-${index + 1}`,
            name,
            grade: existing?.grade || '',
            comment: existing?.comment || '',
            source: existing?.source || 'manual',
          }
        })
        saveGradebookStatus(
          {
            ...currentState,
            teacherName: String(teacherInput?.value || currentState.teacherName || '').trim(),
            className: String(classInput?.value || currentState.className || '').trim(),
            rosterText,
            students,
            activeIndex: 0,
          },
          students.length ? `Loaded ${students.length} student roster entries.` : 'No roster rows found.',
        )
        renderApp()
        return
      }

      if (action === 'reset-gradebook') {
        saveGradebookState(user.id, {
          teacherName: String(teacherInput?.value || '').trim(),
          className: String(classInput?.value || '').trim(),
          rosterText: '',
          ocrText: '',
          voiceText: '',
          defaultGrade: 'B',
          defaultComment: '',
          defaultExceptionsText: '',
          curveAdjustment: 0.3,
          finalized: false,
          finalizedAt: '',
          finalizedBy: '',
          lockHistory: [],
          students: [],
          activeIndex: 0,
          importStatus: 'Gradebook reset.',
        })
        renderApp()
        return
      }

      if (action === 'previous-student') {
        saveGradebookStatus(
          {
            ...currentState,
            activeIndex: Math.max(0, currentState.activeIndex - 1),
          },
          'Moved to previous student.',
        )
        renderApp()
        return
      }

      if (action === 'save-next') {
        const gradeInput = document.querySelector('[data-grades-grade]')
        const commentInput = document.querySelector('[data-grades-comment]')
        const index = Number.parseInt(button.dataset.gradesStudentIndex || '', 10)
        const activeIndex = Number.isNaN(index) ? currentState.activeIndex : index

        if (!currentState.students[activeIndex]) {
          saveGradebookStatus(currentState, 'No active student selected for grading.')
          renderApp()
          return
        }

        const grade = String(gradeInput?.value || '').trim().toUpperCase()
        const comment = String(commentInput?.value || '').trim()
        const students = currentState.students.map((student, studentIndex) => {
          if (studentIndex !== activeIndex) {
            return student
          }
          return {
            ...student,
            grade: GRADEBOOK_GRADE_OPTIONS.includes(grade) ? grade : '',
            comment,
            source: student.source || 'teacher_prompt',
          }
        })

        const nextPendingIndex = students.findIndex((student, studentIndex) => studentIndex > activeIndex && !student.grade)
        const nextIndex = nextPendingIndex >= 0
          ? nextPendingIndex
          : Math.min(activeIndex + 1, Math.max(0, students.length - 1))

        const savedStudent = students[activeIndex]
        saveGradebookStatus(
          {
            ...currentState,
            teacherName: String(teacherInput?.value || currentState.teacherName || '').trim(),
            className: String(classInput?.value || currentState.className || '').trim(),
            students,
            activeIndex: nextIndex,
          },
          `Saved grade for ${savedStudent.name}.`,
        )
        if (savedStudent?.name && savedStudent?.grade) {
          sendGradebookCompletionToStudentPortal({
            studentName: savedStudent.name,
            teacherName: String(teacherInput?.value || currentState.teacherName || user.name || '').trim(),
            className: String(classInput?.value || currentState.className || '').trim(),
            grade: savedStudent.grade,
            source: savedStudent.source || 'teacher_prompt',
            comment: savedStudent.comment,
          })
        }
        renderApp()
        return
      }

      if (action === 'import-sheet') {
        const fileInput = document.querySelector('[data-grades-sheet-file]')
        const file = fileInput?.files?.[0]

        if (!file) {
          saveGradebookStatus(currentState, 'Choose a spreadsheet file first.')
          renderApp()
          return
        }

        try {
        const text = await readFileAsTextController(file)
        const rows = parseDelimitedGradeRowsController(text, 'spreadsheet')
          saveGradebookStatus(
            {
              ...currentState,
              teacherName: String(teacherInput?.value || currentState.teacherName || '').trim(),
              className: String(classInput?.value || currentState.className || '').trim(),
              students: rows.map((row, index) => ({
                id: `student-${index + 1}`,
                name: row.name,
                grade: row.grade,
                comment: row.comment,
                source: row.source,
              })),
              activeIndex: 0,
            },
            rows.length ? `Imported ${rows.length} spreadsheet rows.` : 'No grade rows found in spreadsheet.',
          )
        } catch (error) {
          saveGradebookStatus(currentState, error instanceof Error ? error.message : 'Spreadsheet import failed.')
        }

        renderApp()
        return
      }

      if (action === 'parse-ocr-text') {
        const ocrText = String(ocrTextarea?.value || currentState.ocrText || '').trim()
        if (!ocrText) {
          saveGradebookStatus(currentState, 'Paste OCR text before parsing.')
          renderApp()
          return
        }

        const parsed = parseOcrGradeRowsController(ocrText)
        saveGradebookStatus(
          {
            ...currentState,
            teacherName: parsed.teacherName || String(teacherInput?.value || currentState.teacherName || '').trim(),
            className: parsed.className || String(classInput?.value || currentState.className || '').trim(),
            ocrText,
            students: parsed.rows.map((row, index) => ({
              id: `student-${index + 1}`,
              name: row.name,
              grade: row.grade,
              comment: row.comment,
              source: row.source,
            })),
            activeIndex: 0,
          },
          parsed.rows.length ? `Parsed ${parsed.rows.length} OCR grade rows.` : 'No grade rows found in OCR text.',
        )
        renderApp()
        return
      }

      if (action === 'run-ocr-file') {
        const fileInput = document.querySelector('[data-grades-ocr-file]')
        const file = fileInput?.files?.[0]

        if (!file) {
          saveGradebookStatus(currentState, 'Choose an OCR file first.')
          renderApp()
          return
        }

        try {
          saveGradebookStatus(currentState, 'Running OCR import...')
          const ocrText = await runOcrForFileController(file)
          const parsed = parseOcrGradeRowsController(ocrText)
          saveGradebookStatus(
            {
              ...currentState,
              teacherName: parsed.teacherName || String(teacherInput?.value || currentState.teacherName || '').trim(),
              className: parsed.className || String(classInput?.value || currentState.className || '').trim(),
              ocrText,
              students: parsed.rows.map((row, index) => ({
                id: `student-${index + 1}`,
                name: row.name,
                grade: row.grade,
                comment: row.comment,
                source: row.source,
              })),
              activeIndex: 0,
            },
            parsed.rows.length ? `OCR loaded ${parsed.rows.length} students.` : 'OCR completed but found no grade rows.',
          )
        } catch (error) {
          saveGradebookStatus(currentState, error instanceof Error ? error.message : 'OCR import failed.')
        }
        renderApp()
      }
    })
  })

  const updateRecruitingWorkbench = (event) => {
    const key = event.target.dataset.recruitingControl

    if (!key) {
      return
    }

    const currentRecruitingWorkbench = getRecruitingWorkbenchState(user.id)
    const nextValue = event.target.type === 'range'
      ? Number.parseInt(event.target.value, 10)
      : event.target.type === 'checkbox'
      ? event.target.checked
      : event.target.value

    saveRecruitingWorkbenchOverride(user.id, {
      ...currentRecruitingWorkbench,
      [key]: nextValue,
    })
    renderApp()
  }

  document.querySelectorAll('[data-recruiting-control]').forEach((control) => {
    control.addEventListener('change', updateRecruitingWorkbench)

    if (control.type === 'range' || control.tagName === 'TEXTAREA') {
      control.addEventListener('input', updateRecruitingWorkbench)
    }
  })

  document.querySelectorAll('[data-recruiting-template]').forEach((button) => {
    button.addEventListener('click', () => {
      const templateId = button.dataset.recruitingTemplate
      const workflowPrompt = RECRUITING_WORKFLOW_TEMPLATES[templateId]

      if (!workflowPrompt) {
        return
      }

      saveRecruitingWorkbenchOverride(user.id, {
        ...getRecruitingWorkbenchState(user.id),
        workflowPrompt,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-recruiting-map-prompt]').forEach((button) => {
    button.addEventListener('click', () => {
      const promptIndex = Number.parseInt(button.dataset.recruitingMapPrompt || '', 10)
      const nextPrompt = recruitingWorkspaceModel.cohortMapPrompts[promptIndex]

      if (!nextPrompt) {
        return
      }

      saveRecruitingWorkbenchOverride(user.id, {
        ...getRecruitingWorkbenchState(user.id),
        mapQuery: nextPrompt,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-map-school]').forEach((select) => {
    select.addEventListener('change', (event) => {
      const nextCampusKey = event.target.value
      const nextCampusConfig = CAMPUS_SCHOOL_PRESETS[nextCampusKey] || CAMPUS_SCHOOL_PRESETS.pitt

      saveCampusMapState({
        ...campusMapState,
        campusKey: nextCampusKey,
        queryText: nextCampusConfig.defaultQuery || CAMPUS_MAP_DEFAULTS.queryText,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-incident-id]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextIncidentId = button.dataset.campusIncidentId

      if (!nextIncidentId) {
        return
      }

      saveCampusMapState({
        ...campusMapState,
        selectedIncidentId: nextIncidentId,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-incident-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextSeverity = button.dataset.campusIncidentFilter || 'all'

      saveCampusMapState({
        ...campusMapState,
        incidentSeverity: nextSeverity,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-jira-sync]').forEach((button) => {
    button.addEventListener('click', () => {
      const incidentId = button.dataset.campusJiraSync

      if (!incidentId) {
        return
      }

      const nextSyncMap = {
        ...(campusMapState.lastJiraSyncByIncident || {}),
        [incidentId]: new Date().toISOString(),
      }

      saveCampusMapState({
        ...campusMapState,
        lastJiraSyncByIncident: nextSyncMap,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-jira-open]').forEach((button) => {
    button.addEventListener('click', () => {
      const incidentId = button.dataset.campusJiraOpen
      const matchingIncident = (CAMPUS_VISUALIZER_MODEL.incidents || []).find((incident) => incident.id === incidentId)

      if (!matchingIncident) {
        return
      }

      const metadata = buildCampusIncidentJiraMetadata(matchingIncident)
      window.alert(`${metadata.issueKey} • ${metadata.project} • ${metadata.status}`)
    })
  })

  document.querySelectorAll('[data-campus-view]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextView = button.dataset.campusView

      if (!nextView) {
        return
      }

      saveCampusMapState({
        ...campusMapState,
        viewMode: nextView,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-query-mode]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextMode = button.dataset.campusQueryMode

      if (!nextMode) {
        return
      }

      saveCampusMapState({
        ...campusMapState,
        queryMode: nextMode,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-map-cohort]').forEach((select) => {
    select.addEventListener('change', (event) => {
      saveCampusMapState({
        ...campusMapState,
        cohort: event.target.value,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-map-query]').forEach((textarea) => {
    textarea.addEventListener('input', (event) => {
      saveCampusMapState({
        ...campusMapState,
        queryText: event.target.value,
      })
    })
  })

  document.querySelectorAll('[data-campus-map-preset]').forEach((button) => {
    button.addEventListener('click', () => {
      saveCampusMapState({
        ...campusMapState,
        queryText: button.dataset.campusMapPreset,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-map-run]').forEach((button) => {
    button.addEventListener('click', () => {
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-voice-button]').forEach((button) => {
    button.addEventListener('click', () => {
      const SpeechRecognitionConstructor = window.SpeechRecognition || window.webkitSpeechRecognition

      if (!SpeechRecognitionConstructor) {
        saveCampusMapState({
          ...campusMapState,
          queryText: 'Show me all prospects who have offers that haven\'t accepted',
          queryMode: 'voice',
        })
        renderApp()
        return
      }

      const recognition = new SpeechRecognitionConstructor()
      recognition.lang = 'en-US'
      recognition.interimResults = false
      recognition.maxAlternatives = 1
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || 'Show me where Joe Smith is on campus'
        saveCampusMapState({
          ...campusMapState,
          queryText: transcript,
          queryMode: 'voice',
        })
        renderApp()
      }
      recognition.start()
    })
  })

  document.querySelectorAll('[data-recruiting-map-tile]').forEach((button) => {
    button.addEventListener('click', () => {
      const selectedMapRegion = button.dataset.recruitingMapTile

      if (!selectedMapRegion) {
        return
      }

      saveRecruitingWorkbenchOverride(user.id, {
        ...getRecruitingWorkbenchState(user.id),
        selectedMapRegion,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-recruiting-command-template]').forEach((button) => {
    button.addEventListener('click', () => {
      const templateId = button.dataset.recruitingCommandTemplate
      const campaignCommand = RECRUITING_COMMAND_TEMPLATES[templateId]

      if (!campaignCommand) {
        return
      }

      saveRecruitingWorkbenchOverride(user.id, {
        ...getRecruitingWorkbenchState(user.id),
        campaignCommand,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-recruiting-wizard-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.recruitingWizardAction
      const currentState = getRecruitingWorkbenchState(user.id)

      if (action === 'start') {
        saveRecruitingWorkbenchOverride(user.id, {
          ...currentState,
          campaignWizardActive: true,
          campaignWizardStep: 0,
          campaignDashboardRequested: false,
        })
        renderApp()
        return
      }

      if (action === 'fill_from_command') {
        const campaignPlan = buildRecruitingCampaignPlanModel(user)
        saveRecruitingWorkbenchOverride(user.id, {
          ...currentState,
          ...buildRecruitingCampaignWizardDefaults(campaignPlan),
        })
        renderApp()
        return
      }

      if (action === 'back') {
        saveRecruitingWorkbenchOverride(user.id, {
          ...currentState,
          campaignWizardActive: true,
          campaignWizardStep: Math.max(0, currentState.campaignWizardStep - 1),
        })
        renderApp()
        return
      }

      if (action === 'next') {
        saveRecruitingWorkbenchOverride(user.id, {
          ...currentState,
          campaignWizardActive: true,
          campaignWizardStep: Math.min(RECRUITING_CAMPAIGN_WIZARD_STEPS.length - 1, currentState.campaignWizardStep + 1),
        })
        renderApp()
        return
      }

      if (action === 'request_dashboard') {
        saveRecruitingWorkbenchOverride(user.id, {
          ...currentState,
          campaignDashboardRequested: true,
          campaignWizardActive: true,
          campaignWizardStep: RECRUITING_CAMPAIGN_WIZARD_STEPS.length - 1,
        })
        renderApp()
        return
      }

      if (action === 'reset') {
        saveRecruitingWorkbenchOverride(user.id, {
          ...currentState,
          ...buildRecruitingCampaignWizardDefaults(buildRecruitingCampaignPlanModel(user)),
          campaignWizardActive: false,
          campaignDashboardRequested: false,
          campaignWizardStep: 0,
        })
        renderApp()
      }
    })
  })

  document.querySelectorAll('[data-reset-recruiting-workbench]').forEach((button) => {
    button.addEventListener('click', () => {
      resetRecruitingWorkbenchOverride(button.dataset.resetRecruitingWorkbench)
      renderApp()
    })
  })

  document.querySelectorAll('[data-download-recruiting-workflow="ready"]').forEach((button) => {
    button.addEventListener('click', () => {
      const exportModel = buildRecruitingWorkflowExportModel(getActiveUser())
      const blob = new Blob([exportModel.preview], { type: 'application/json;charset=utf-8' })
      const downloadUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = downloadUrl
      link.download = exportModel.fileName
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0)
    })
  })

  document.querySelectorAll('[data-download-ics="ready"]').forEach((button) => {
    button.addEventListener('click', () => {
      const activeCalendarDownload = buildAIRouterExampleViewModel(getActiveUser()).calendarIcsDownload

      if (!activeCalendarDownload) {
        return
      }

      const blob = new Blob([activeCalendarDownload.content], { type: 'text/calendar;charset=utf-8' })
      const downloadUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = downloadUrl
      link.download = activeCalendarDownload.fileName
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0)
    })
  })

  document.querySelectorAll('[data-lifecycle-simulation-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.lifecycleSimulationAction
      const journeyKey = button.dataset.lifecycleJourney

      if (!journeyKey) {
        return
      }

      const currentState = getLifecycleSimulationState(user.id, journeyKey)

      if (action === 'run') {
        saveLifecycleSimulationState(user.id, journeyKey, {
          hasSimulated: true,
          promoted: false,
          runCount: currentState.runCount + 1,
          lastRunLabel: SIMULATION_RUN_FORMATTER.format(new Date()),
        })
        renderApp()
        return
      }

      if (action === 'toggle_filter') {
        saveLifecycleSimulationState(user.id, journeyKey, {
          filterMode: currentState.filterMode === 'unresolved' ? 'all' : 'unresolved',
        })
        renderApp()
        return
      }

      if (action === 'promote') {
        saveLifecycleSimulationState(user.id, journeyKey, {
          hasSimulated: true,
          promoted: true,
        })
        renderApp()
        return
      }

      if (action === 'reset') {
        resetLifecycleSimulationState(user.id, journeyKey)
        renderApp()
      }
    })
  })

  document.querySelectorAll('[data-route]').forEach((button) => {
    button.addEventListener('click', () => {
      const route = button.dataset.route
      window.location.hash = route
    })
  })

  document.querySelectorAll('[data-fa-work-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.faWorkAction
      const interview = resumeIMBaselineInterview(getFinancialAidWorkPortalState())

      if (action === 'back') {
        interview.goBack(1)
        saveFinancialAidWorkPortalState(interview.saveState())
      }

      if (action === 'skip') {
        interview.skipCurrentStep('Student chose to skip for now.')
        saveFinancialAidWorkPortalState(interview.saveState())
      }

      if (action === 'save') {
        saveFinancialAidWorkPortalState(interview.saveState())
      }

      renderApp()
    })
  })

  document.querySelectorAll('[data-fa-email-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const user = getActiveUser()
      const inbox = readSystemEmailInbox()
      const seededEmail = [
        {
          from: 'aid-decisions@campus.example',
          subject: 'Aid award decision: accepted',
          body: `Student ID: ${user.id}\nAward amount: $12,500.\nCongratulations, your aid package was approved and your financial aid status has been updated.`,
          studentId: user.id,
        },
        {
          from: 'aid-decisions@campus.example',
          subject: 'Aid award decision: denied',
          body: `Student ID: ${user.id}\nWe are unable to award funding this cycle. Additional documentation is required before reconsideration.`,
          studentId: user.id,
        },
      ]
      const nextInbox = inbox.length ? inbox : seededEmail
      const processed = nextInbox
        .map((message) => processIncomingAidDecisionEmail({ studentId: user.id, email: message }))
        .filter((entry) => entry.updated)

      if (processed.length) {
        const latestMessage = processed[processed.length - 1].portalMessage
        const persistedInbox = [...nextInbox, latestMessage]
        writeSystemEmailInbox(persistedInbox)
      }

      renderApp()
    })
  })

  const aidForm = document.querySelector('#student-aid-discovery-form')
  if (aidForm) {
    aidForm.addEventListener('submit', (event) => {
      event.preventDefault()
      const formData = new FormData(aidForm)
      const nextState = getStudentAidDiscoveryState()
      nextState.profile = {
        ...nextState.profile,
        enrollment: formData.get('enrollment') || 'full_time',
        program: formData.get('program') || 'engineering',
        gpa: formData.get('gpa') || '3.7',
        residency: formData.get('residency') || 'in_state',
        incomeBand: formData.get('incomeBand') || 'low',
        campus: formData.get('campus') || 'on_campus',
        firstGen: formData.get('firstGen') === 'on',
      }
      saveStudentAidDiscoveryState(nextState)
      renderApp()
    })
  }

  const aidResetButton = document.querySelector('[data-aid-reset="true"]')
  if (aidResetButton) {
    aidResetButton.addEventListener('click', () => {
      saveStudentAidDiscoveryState({
        profile: defaultStudentAidDiscoveryProfile(),
        appliedIds: [],
      })
      renderApp()
    })
  }

  document.querySelectorAll('[data-aid-apply]').forEach((button) => {
    button.addEventListener('click', () => {
      const opportunityId = button.dataset.aidApply
      const nextState = getStudentAidDiscoveryState()
      const appliedIds = new Set(nextState.appliedIds)
      appliedIds.add(opportunityId)
      nextState.appliedIds = [...appliedIds]
      saveStudentAidDiscoveryState(nextState)
      renderApp()
    })
  })

  bindDemoControls(renderApp)
  bindIntentInbox(renderApp, { getUser: getActiveUser })
  bindModuleScreenMockups(renderApp)
  bindFinanceStudio(renderApp)
  bindRecruitmentFunnel(renderApp)
  bindAcceptanceStudio(renderApp)
  bindRecruitmentGeoStudio(renderApp)
  bindApplicationStatusCohorts(renderApp)
  bindHousingMatchStudio(renderApp)
  bindHousingArrivalStudio(renderApp)
  bindHousingNotificationDesigner(renderApp)
  bindDiningPlanStudio(renderApp)
  bindDiningOperationsStudio(renderApp)
  registrationDecisionStudiosModule?.bindRegistrationDecisionStudios(renderApp)
}
