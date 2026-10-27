import { html } from '@highered/shared-ui'
import { landingViewFor } from '@highered/intent-experience'
import {
  aiInteractionModel,
  coreObjectModels,
  financeModel,
  friendCourseSharingChannelModel,
  organizationTopology,
  pointOfViewCatalog,
  platformModuleCatalog,
  portalThemes,
  sampleUsers,
  schedulingModel,
  serviceModel,
  getVisibleProjectTree,
} from './portal-data.js'
import { root, STORAGE_KEYS, TIME_WINDOW_OPTIONS } from './app-constants.js'
import {
  getFriendShareState,
  getFriendAiState,
  getFriendCourseAnswer,
  buildFriendShareChannelPayload,
} from './student-portal-model.js'
import { getBaseSchedulePreferences, getActiveUser } from './schedule-catalog-state.js'
import { escapeHtml } from './recruiting-editors.js'

export const readToken = (name) => getComputedStyle(root).getPropertyValue(name).trim()

// These are read from tokens.css before the initial theme is applied. That
// keeps the custom editor's reset palette in the same contract as the presets.
export const defaultCustomTheme = {
  bg: readToken('--custom-default-bg'),
  bgElevated: readToken('--custom-default-bg-elevated'),
  bgMuted: readToken('--custom-default-bg-muted'),
  panel: readToken('--custom-default-panel'),
  border: readToken('--custom-default-border'),
  text: readToken('--custom-default-text'),
  textSoft: readToken('--custom-default-text-soft'),
  accent: readToken('--custom-default-accent'),
  accentStrong: readToken('--custom-default-accent-strong'),
}

export const getCustomThemeState = () => {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.customTheme) || '{}')
    return {
      ...defaultCustomTheme,
      ...parsed,
    }
  } catch (error) {
    return { ...defaultCustomTheme }
  }
}

export const applyCustomThemePalette = (customTheme = getCustomThemeState()) => {
  const palette = {
    bg: customTheme.bg || defaultCustomTheme.bg,
    bgElevated: customTheme.bgElevated || defaultCustomTheme.bgElevated,
    bgMuted: customTheme.bgMuted || defaultCustomTheme.bgMuted,
    panel: customTheme.panel || defaultCustomTheme.panel,
    border: customTheme.border || defaultCustomTheme.border,
    text: customTheme.text || defaultCustomTheme.text,
    textSoft: customTheme.textSoft || defaultCustomTheme.textSoft,
    accent: customTheme.accent || defaultCustomTheme.accent,
    accentStrong: customTheme.accentStrong || defaultCustomTheme.accentStrong,
  }

  root.style.setProperty('--bg', palette.bg)
  root.style.setProperty('--bg-elevated', palette.bgElevated)
  root.style.setProperty('--bg-muted', palette.bgMuted)
  root.style.setProperty('--panel', palette.panel)
  root.style.setProperty('--border', palette.border)
  root.style.setProperty('--text', palette.text)
  root.style.setProperty('--text-soft', palette.textSoft)
  root.style.setProperty('--accent', palette.accent)
  root.style.setProperty('--accent-strong', palette.accentStrong)
}

export const resetCustomThemePalette = () => {
  root.style.removeProperty('--bg')
  root.style.removeProperty('--bg-elevated')
  root.style.removeProperty('--bg-muted')
  root.style.removeProperty('--panel')
  root.style.removeProperty('--border')
  root.style.removeProperty('--text')
  root.style.removeProperty('--text-soft')
  root.style.removeProperty('--accent')
  root.style.removeProperty('--accent-strong')
  window.localStorage.setItem(STORAGE_KEYS.customTheme, JSON.stringify(defaultCustomTheme))
}

export const THEME_PRESET_GALLERY = portalThemes.filter((theme) => theme.value !== 'custom')

export const THEME_PREVIEW_SECTIONS = [
  { id: 'overview', label: 'Overview', subtitle: 'Opening portal' },
  { id: 'student', label: 'Student', subtitle: 'Academic services' },
  { id: 'teacher', label: 'Teacher', subtitle: 'Grading workflow' },
  { id: 'work', label: 'Work', subtitle: 'Operations portal' },
]

export const themeOptions = portalThemes
  .map((theme) => html`<option value="${theme.value}">${theme.label}</option>`)

export const scenarioOptions = sampleUsers
  .map((user) => html`<option value="${user.id}">${user.persona}</option>`)


export const getCurrentRoute = () => {
  const hash = window.location.hash.replace('#', '').trim()
  // Staff and administrators land on the approver inbox; everyone else on the overview.
  return hash || landingViewFor(getActiveUser())
}

export const parseRoute = (route) => {
  const [sectionId, itemId, childIndex] = route.split('/')

  return {
    route,
    sectionId: route === 'overview' ? null : sectionId,
    itemId: itemId || null,
    childIndex: childIndex === undefined ? null : Number(childIndex),
  }
}

export const getSectionByRoute = (user, route) => {
  const visibleSections = getVisibleProjectTree(user)
  const { sectionId } = parseRoute(route)

  return visibleSections.find((section) => section.id === sectionId) || null
}

export const getItemByRoute = (user, route) => {
  const section = getSectionByRoute(user, route)
  const { itemId } = parseRoute(route)

  if (!section || !itemId) {
    return null
  }

  return section.items.find((item) => item.id === itemId) || null
}

export const getChildByRoute = (user, route) => {
  const item = getItemByRoute(user, route)
  const { childIndex } = parseRoute(route)

  if (!item || childIndex === null || Number.isNaN(childIndex)) {
    return null
  }

  return item.children[childIndex] || null
}

export const renderObjectBadges = (objectKeys = []) => {
  return objectKeys
    .map((key) => `<span class="object-badge">${coreObjectModels[key].label}</span>`)
    .join('')
}

export const renderObjectCards = (objectKeys = []) => {
  return objectKeys
    .map((key) => {
      const model = coreObjectModels[key]

      return `
        <article class="object-card">
          <div class="object-card-top">
            <h4>${model.label}</h4>
            <span>Core object</span>
          </div>
          <p>${model.summary}</p>
          <div class="object-meta">
            <strong>Hierarchy</strong>
            <p>${model.hierarchy.join(' → ')}</p>
          </div>
          <div class="object-meta">
            <strong>Sub-types</strong>
            <p>${model.subtypes.join(', ')}</p>
          </div>
        </article>
      `
    })
    .join('')
}

export const renderTopologyTree = (nodes = []) => {
  return nodes
    .map(
      (node) => `
        <li>
          <div class="topology-node">
            <div>
              <strong>${node.name}</strong>
              <p>${node.type}</p>
            </div>
            ${node.attribute ? `<span class="topology-attribute">${node.attribute}</span>` : ''}
          </div>
          ${node.children?.length ? `<ul class="topology-branch">${renderTopologyTree(node.children)}</ul>` : ''}
        </li>
      `,
    )
    .join('')
}

export const renderRelationshipModes = () => {
  return organizationTopology.relationshipModes
    .map(
      (mode) => `
        <article class="relationship-card relationship-${mode.color}">
          <h4>${mode.label}</h4>
          <p>${mode.details}</p>
        </article>
      `,
    )
    .join('')
}

export const renderServiceModel = () => {
  return Object.values(serviceModel)
    .map(
      (actor) => `
        <article class="service-card">
          <h4>${actor.label}</h4>
          <span>${actor.role}</span>
          <p>${actor.responsibility}</p>
        </article>
      `,
    )
    .join('')
}

export const renderFundingCards = () => {
  return financeModel.fundingSources
    .map(
      (source) => `
        <article class="finance-card">
          <h4>${source.label}</h4>
          <p>${source.description}</p>
        </article>
      `,
    )
    .join('')
}

export const renderClassTypeCards = () => {
  return schedulingModel.classTypes
    .map(
      (classType) => `
        <article class="schedule-card">
          <h4>${classType.label}</h4>
          <p>${classType.description}</p>
        </article>
      `,
    )
    .join('')
}

export const renderPointOfViewCards = (keys = []) => {
  return keys
    .map((key) => pointOfViewCatalog[key])
    .filter(Boolean)
    .map(
      (pointOfView) => `
        <article class="pov-card">
          <div class="pov-card-top">
            <h4>${pointOfView.label}</h4>
            <span>${pointOfView.audience}</span>
          </div>
          <ul class="pov-list">
            ${pointOfView.prompts.map((prompt) => `<li>${prompt}</li>`).join('')}
          </ul>
        </article>
      `,
    )
    .join('')
}

export const renderAiCapabilityCards = () => {
  return aiInteractionModel.capabilities
    .map(
      (capability) => `
        <article class="ai-card">
          <h4>${capability}</h4>
          <p>${aiInteractionModel.studentExperience.summary}</p>
        </article>
      `,
    )
    .join('')
}

export const renderSimpleCards = (items, className) => {
  return items
    .map(
      (item) => `
        <article class="${className}">
          <p>${item}</p>
        </article>
      `,
    )
    .join('')
}

export const renderModuleCatalog = () => {
  return renderCatalogCards(platformModuleCatalog)
}

export const renderCatalogCards = (groups = []) => {
  return groups
    .map(
      (group) => `
        <article class="catalog-card">
          <h4>${group.group}</h4>
          <ul class="catalog-list">
            ${group.modules.map((moduleName) => `<li>${moduleName}</li>`).join('')}
          </ul>
        </article>
      `,
    )
    .join('')
}

export const renderMetricCards = (entries, cardClass, labelClass) => {
  return entries
    .map(
      (entry) => `
        <article class="${cardClass}">
          <span class="${labelClass}">${entry.label}</span>
          <strong>${entry.value}</strong>
          <p>${escapeHtml(entry.note)}</p>
        </article>
      `,
    )
    .join('')
}

export const renderPillRow = (items = []) => {
  return `<div class="award-pill-row">${items.map((item) => `<span class="payment-pill">${item}</span>`).join('')}</div>`
}

export const renderTimeOptionList = (selectedValue) => {
  return TIME_WINDOW_OPTIONS
    .map((value) => `<option value="${value}" ${selectedValue === value ? 'selected' : ''}>${value}</option>`)
    .join('')
}

export const renderSchedulePreferenceEditor = (user) => {
  const baseSchedulePreferences = getBaseSchedulePreferences(user.id)
  const schedulePreferences = user.schedulePreferences || {}
  const noFridayClasses = schedulePreferences.excludedDays?.includes('Friday')
  const protectWorkBlocks = Boolean(schedulePreferences.workBlocks?.length)
  const preferOnline = schedulePreferences.preferredModalities?.includes('Online')

  return `
    <div class="schedule-preference-editor">
      <label class="theme-switch">
        <span>No class before</span>
        <select data-schedule-pref="earliestClassTime">${renderTimeOptionList(schedulePreferences.earliestClassTime || '10:00 AM')}</select>
      </label>
      <label class="theme-switch">
        <span>No class after</span>
        <select data-schedule-pref="latestClassTime">${renderTimeOptionList(schedulePreferences.latestClassTime || '6:00 PM')}</select>
      </label>
      <label class="toggle-row">
        <input type="checkbox" data-schedule-pref="noFridayClasses" ${noFridayClasses ? 'checked' : ''} />
        <span>No classes on Friday</span>
      </label>
      ${baseSchedulePreferences.workBlocks?.length
        ? `<label class="toggle-row">
            <input type="checkbox" data-schedule-pref="protectWorkBlocks" ${protectWorkBlocks ? 'checked' : ''} />
            <span>Protect work blocks</span>
          </label>`
        : ''}
      <label class="toggle-row">
        <input type="checkbox" data-schedule-pref="preferOnline" ${preferOnline ? 'checked' : ''} />
        <span>Prefer online or hybrid when possible</span>
      </label>
      <button type="button" class="secondary-button" data-reset-schedule-preferences="${user.id}">Reset to scenario defaults</button>
    </div>
  `
}

export const renderScheduleBEditEditor = (user) => {
  const scheduleBEdits = user.scheduleEdits?.scheduleB || {}
  const defaultBioTime = user.roles.includes('student-part') ? '2:00 PM' : '11:00 AM'

  return `
    <div class="schedule-preference-editor">
      <label class="theme-switch">
        <span>Move BIO-220 to</span>
        <select data-schedule-edit="bioTime">
          ${['9:00 AM', '11:00 AM', '2:00 PM', '4:00 PM'].map((value) => `<option value="${value}" ${(scheduleBEdits.bioTime || defaultBioTime) === value ? 'selected' : ''}>${value}</option>`).join('')}
        </select>
      </label>
      <label class="theme-switch">
        <span>STAT-210 section</span>
        <select data-schedule-edit="statsMode">
          <option value="online_async" ${(!scheduleBEdits.statsMode || scheduleBEdits.statsMode === 'online_async') ? 'selected' : ''}>Online async</option>
          <option value="friday_live" ${scheduleBEdits.statsMode === 'friday_live' ? 'selected' : ''}>Friday 4:00 PM live</option>
        </select>
      </label>
      <label class="toggle-row">
        <input type="checkbox" data-schedule-edit="addEveningLab" ${scheduleBEdits.addEveningLab ? 'checked' : ''} />
        <span>Add evening lab at 7:00 PM</span>
      </label>
      <button type="button" class="secondary-button" data-reset-schedule-edits="${user.id}">Reset Schedule B draft</button>
    </div>
  `
}

export const renderFriendCourseAssistant = (user) => {
  const friendAiState = getFriendAiState()
  const question = friendAiState.question || 'Which classes are my friends taking?'
  const reply = friendAiState.answer || getFriendCourseAnswer(user)

  return `
    <div class="safety-assistant-chat">
      <div class="safety-assistant-message assistant">
        <span>AI assistant</span>
        <p>${reply}</p>
      </div>
      <div class="safety-assistant-message operator">
        <span>Student</span>
        <p>${question}</p>
      </div>
    </div>
    <div class="friend-assistant-input">
      <input type="text" data-friend-ai-question value="${question}" aria-label="Ask which friends are in the same classes" />
      <button type="button" class="secondary-button selected" data-friend-ai-submit>Ask assistant</button>
    </div>
  `
}

export const renderFriendShareModal = () => {
  const state = getFriendShareState()

  if (!state.isOpen) {
    return ''
  }

  const visibleStatus = ['queued', 'sent'].includes((state.status || 'queued').toLowerCase())
    ? (state.status || 'queued').toLowerCase()
    : 'queued'
  const channelPayload = buildFriendShareChannelPayload({
    targetName: state.name || 'friend group',
    phone: state.phone || '+1 (412) 555-0142',
    code: state.code || '483921',
    status: visibleStatus,
  })

  return `
    <div class="friend-share-modal" role="dialog" aria-modal="true" aria-label="SMS confirmation">
      <div class="friend-share-panel">
        <p class="eyebrow">${friendCourseSharingChannelModel.channelSystem} · ${friendCourseSharingChannelModel.channel}</p>
        <h3>Confirm course visibility for ${state.name || 'friend group'}</h3>
        <p>We’ll send a one-time code to ${state.phone || '+1 (412) 555-0142'} before sharing course overlap.</p>
        <div class="friend-share-code">${state.code || '483921'}</div>
        <div class="friend-share-channel-box">
          <strong>SMS consent payload</strong>
          <small>${channelPayload.eventType} · ${visibleStatus}</small>
          <span>${channelPayload.recipient}</span>
        </div>
        <label class="friend-code-input">
          <span>Enter SMS code</span>
          <input type="text" data-friend-code-input value="" placeholder="483921" />
        </label>
        <div class="course-catalog-actions">
          <button type="button" class="secondary-button selected" data-friend-confirm>Confirm</button>
          <button type="button" class="secondary-button" data-close-friend-share>Cancel</button>
        </div>
      </div>
    </div>
  `
}
