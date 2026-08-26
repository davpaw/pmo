import './style.css'
import {
  buildMockCalendarIcsDownload,
  buildMockCalendarSyncOutcome,
  buildMockScheduleSubmissionTrace,
  buildMockScheduleDecision,
  buildMockStudentScheduleOptions,
  buildSampleStudentAIRouterPayload,
  buildSampleStudentAIRouterResponse,
} from './integrations/ai-router-client.js'
import {
  academicsWorkspaceModel,
  aiInteractionModel,
  admissionsWorkspaceModel,
  awardTypes,
  courseCatalogModel,
  coreObjectModels,
  dormWorkspaceModel,
  educatorSupportModel,
  enrollmentWorkspaceModel,
  financeModel,
  financeWorkspaceModel,
  foodPlanWorkspaceModel,
  globalPlatformModel,
  integrationModel,
  institutionDomainModel,
  institutionalStrategyModel,
  operationsWorkspaceModel,
  organizationTopology,
  parkingWorkspaceModel,
  peopleWorkspaceModel,
  pointOfViewCatalog,
  platformModuleCatalog,
  portalThemes,
  privacyComplianceModel,
  programsWorkspaceModel,
  projectRoadmap,
  registrationWorkspaceModel,
  rulesEngineModel,
  roleProfiles,
  recordsWorkspaceModel,
  safetyWorkspaceModel,
  sampleUsers,
  sampleUser,
  schedulingModel,
  serviceModel,
  sharedUiConcepts,
  advisingModel,
  securityPolicies,
  studentDomainModel,
  studentHealthWorkspaceModel,
  studentIdWorkspaceModel,
  supportWorkspaceModel,
  getVisibleProjectTree,
} from './portal-data.js'
import { normalizeAIRouterResponse } from './contracts/ai-router.js'

const app = document.querySelector('#app')
const root = document.documentElement
const STORAGE_KEYS = {
  theme: 'highered-theme',
  scenario: 'highered-scenario',
  schedulePreferences: 'highered-schedule-preferences',
  scheduleEdits: 'highered-schedule-edits',
}
const TIME_WINDOW_OPTIONS = ['8:00 AM', '9:00 AM', '9:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '12:00 PM', '1:30 PM', '5:30 PM', '6:00 PM', '6:30 PM', '8:00 PM']

const SCHEDULING_MODULE_IDS = new Set(['registration', 'academics', 'programs'])
const STUDENT_FACING_MODULE_IDS = new Set([
  'admissions',
  'enrollment',
  'registration',
  'academics',
  'finances',
  'support',
  'records',
  'student-health',
  'dorms',
  'food-plans',
  'student-id',
  'parking',
])
const DOMAIN_CATALOG_GROUPS = {
  student: ['Student Lifecycle', 'Academic Delivery', 'Campus Life'],
  institution: ['Academic Delivery', 'Campus Life', 'Institutional Operations'],
}
const STUDENT_DOMAIN_GROUPS = [
  {
    title: 'Lifecycle and learning',
    ids: ['admissions', 'enrollment', 'registration', 'academics', 'records'],
  },
  {
    title: 'Money and support',
    ids: ['finances', 'support', 'student-health'],
  },
  {
    title: 'Campus life and access',
    ids: ['dorms', 'food-plans', 'student-id', 'parking'],
  },
]
const INSTITUTION_DOMAIN_GROUPS = [
  {
    title: 'Identity and academic governance',
    ids: ['identity', 'programs'],
  },
  {
    title: 'Operational control',
    ids: ['operations', 'safety'],
  },
  {
    title: 'Assurance and insight',
    ids: ['compliance', 'reports'],
  },
]

let activeScenarioId = window.localStorage.getItem(STORAGE_KEYS.scenario) || sampleUser.id

const readSchedulePreferenceOverrides = () => {
  const stored = window.localStorage.getItem(STORAGE_KEYS.schedulePreferences)

  if (!stored) {
    return {}
  }

  try {
    return JSON.parse(stored)
  } catch {
    return {}
  }
}

let schedulePreferenceOverrides = readSchedulePreferenceOverrides()

const readScheduleEditOverrides = () => {
  const stored = window.localStorage.getItem(STORAGE_KEYS.scheduleEdits)

  if (!stored) {
    return {}
  }

  try {
    return JSON.parse(stored)
  } catch {
    return {}
  }
}

let scheduleEditOverrides = readScheduleEditOverrides()

const writeSchedulePreferenceOverrides = () => {
  window.localStorage.setItem(STORAGE_KEYS.schedulePreferences, JSON.stringify(schedulePreferenceOverrides))
}

const writeScheduleEditOverrides = () => {
  window.localStorage.setItem(STORAGE_KEYS.scheduleEdits, JSON.stringify(scheduleEditOverrides))
}

const getUserById = (userId) => {
  return sampleUsers.find((user) => user.id === userId) || sampleUser
}

const mergeUserSchedulePreferences = (user) => {
  const override = schedulePreferenceOverrides[user.id]

  if (!override) {
    return user
  }

  return {
    ...user,
    schedulePreferences: {
      ...(user.schedulePreferences || {}),
      ...override,
    },
  }
}

const mergeUserScheduleEdits = (user) => {
  const override = scheduleEditOverrides[user.id]

  if (!override) {
    return user
  }

  return {
    ...user,
    scheduleEdits: {
      ...(user.scheduleEdits || {}),
      ...override,
    },
  }
}

const getBaseSchedulePreferences = (userId) => {
  return getUserById(userId).schedulePreferences || {}
}

const getTimeOptionIndex = (value) => {
  const index = TIME_WINDOW_OPTIONS.indexOf(value)
  return index === -1 ? 0 : index
}

const normalizeSchedulePreferences = (schedulePreferences = {}) => {
  const earliestClassTime = schedulePreferences.earliestClassTime || '10:00 AM'
  const latestClassTime = schedulePreferences.latestClassTime || '6:00 PM'
  const earliestIndex = getTimeOptionIndex(earliestClassTime)
  const latestIndex = getTimeOptionIndex(latestClassTime)
  const normalizedStart = earliestIndex <= latestIndex ? earliestClassTime : latestClassTime
  const normalizedEnd = latestIndex >= earliestIndex ? latestClassTime : earliestClassTime

  return {
    ...schedulePreferences,
    earliestClassTime: normalizedStart,
    latestClassTime: normalizedEnd,
  }
}

const saveSchedulePreferenceOverride = (userId, nextSchedulePreferences) => {
  schedulePreferenceOverrides = {
    ...schedulePreferenceOverrides,
    [userId]: normalizeSchedulePreferences(nextSchedulePreferences),
  }
  writeSchedulePreferenceOverrides()
}

const resetSchedulePreferenceOverride = (userId) => {
  schedulePreferenceOverrides = Object.fromEntries(
    Object.entries(schedulePreferenceOverrides).filter(([key]) => key !== userId),
  )
  writeSchedulePreferenceOverrides()
}

const saveScheduleEditOverride = (userId, nextScheduleEdits) => {
  scheduleEditOverrides = {
    ...scheduleEditOverrides,
    [userId]: nextScheduleEdits,
  }
  writeScheduleEditOverrides()
}

const resetScheduleEditOverride = (userId) => {
  scheduleEditOverrides = Object.fromEntries(
    Object.entries(scheduleEditOverrides).filter(([key]) => key !== userId),
  )
  writeScheduleEditOverrides()
}

const getActiveUser = () => {
  return mergeUserScheduleEdits(mergeUserSchedulePreferences(getUserById(activeScenarioId)))
}

const themeOptions = portalThemes
  .map((theme) => `<option value="${theme.value}">${theme.label}</option>`)
  .join('')

const scenarioOptions = sampleUsers
  .map((user) => `<option value="${user.id}">${user.persona}</option>`)
  .join('')

const getCurrentRoute = () => {
  const hash = window.location.hash.replace('#', '').trim()
  return hash || 'overview'
}

const parseRoute = (route) => {
  const [sectionId, itemId, childIndex] = route.split('/')

  return {
    route,
    sectionId: route === 'overview' ? null : sectionId,
    itemId: itemId || null,
    childIndex: childIndex === undefined ? null : Number(childIndex),
  }
}

const getSectionByRoute = (user, route) => {
  const visibleSections = getVisibleProjectTree(user)
  const { sectionId } = parseRoute(route)

  return visibleSections.find((section) => section.id === sectionId) || null
}

const getItemByRoute = (user, route) => {
  const section = getSectionByRoute(user, route)
  const { itemId } = parseRoute(route)

  if (!section || !itemId) {
    return null
  }

  return section.items.find((item) => item.id === itemId) || null
}

const getChildByRoute = (user, route) => {
  const item = getItemByRoute(user, route)
  const { childIndex } = parseRoute(route)

  if (!item || childIndex === null || Number.isNaN(childIndex)) {
    return null
  }

  return item.children[childIndex] || null
}

const renderObjectBadges = (objectKeys = []) => {
  return objectKeys
    .map((key) => `<span class="object-badge">${coreObjectModels[key].label}</span>`)
    .join('')
}

const renderObjectCards = (objectKeys = []) => {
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

const renderTopologyTree = (nodes = []) => {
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

const renderRelationshipModes = () => {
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

const renderServiceModel = () => {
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

const renderFundingCards = () => {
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

const renderClassTypeCards = () => {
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

const renderPointOfViewCards = (keys = []) => {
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

const renderAiCapabilityCards = () => {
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

const renderSimpleCards = (items, className) => {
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

const renderModuleCatalog = () => {
  return renderCatalogCards(platformModuleCatalog)
}

const renderCatalogCards = (groups = []) => {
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

const renderMetricCards = (entries, cardClass, labelClass) => {
  return entries
    .map(
      (entry) => `
        <article class="${cardClass}">
          <span class="${labelClass}">${entry.label}</span>
          <strong>${entry.value}</strong>
          <p>${entry.note}</p>
        </article>
      `,
    )
    .join('')
}

const renderPillRow = (items = []) => {
  return `<div class="award-pill-row">${items.map((item) => `<span class="payment-pill">${item}</span>`).join('')}</div>`
}

const renderTimeOptionList = (selectedValue) => {
  return TIME_WINDOW_OPTIONS
    .map((value) => `<option value="${value}" ${selectedValue === value ? 'selected' : ''}>${value}</option>`)
    .join('')
}

const renderSchedulePreferenceEditor = (user) => {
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

const renderScheduleBEditEditor = (user) => {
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

const buildAIRouterExampleViewModel = (user) => {
  const requestBody = buildSampleStudentAIRouterPayload(user)
  const responseBody = buildSampleStudentAIRouterResponse(requestBody, user)
  const response = normalizeAIRouterResponse(responseBody)
  const scheduleOptions = buildMockStudentScheduleOptions(user, requestBody)
  const scheduleDecision = buildMockScheduleDecision(scheduleOptions)
  const scheduleSubmissionTrace = buildMockScheduleSubmissionTrace(user, requestBody, scheduleOptions)
  const calendarSyncOutcome = buildMockCalendarSyncOutcome(user, requestBody, scheduleOptions, scheduleSubmissionTrace)
  const calendarIcsDownload = buildMockCalendarIcsDownload(user, scheduleOptions, scheduleSubmissionTrace)
  const { context = {} } = requestBody
  const liveStatus = context.liveStatus || {}
  const schedulePreferences = context.schedulePreferences || {}
  const draftScheduleEdits = context.draftScheduleEdits || {}
  const summaryContext = [
    `${context.persona} persona`,
    `${context.visibleModules?.length || 0} visible student modules`,
    `${liveStatus.activeHolds || 0} active hold${liveStatus.activeHolds === 1 ? '' : 's'}`,
    `${liveStatus.waitlistOffers || 0} waitlist offer${liveStatus.waitlistOffers === 1 ? '' : 's'}`,
    schedulePreferences.earliestClassTime ? `No class before ${schedulePreferences.earliestClassTime}` : null,
    schedulePreferences.latestClassTime ? `No class after ${schedulePreferences.latestClassTime}` : null,
    schedulePreferences.excludedDays?.length ? `No classes on ${schedulePreferences.excludedDays.join(', ')}` : null,
    schedulePreferences.workBlocks?.length ? `Work blocks: ${schedulePreferences.workBlocks.join(', ')}` : null,
    draftScheduleEdits.scheduleB?.bioTime ? `Draft Schedule B BIO-220: ${draftScheduleEdits.scheduleB.bioTime}` : null,
    draftScheduleEdits.scheduleB?.statsMode === 'friday_live' ? 'Draft Schedule B STAT-210: Friday live' : null,
    draftScheduleEdits.scheduleB?.addEveningLab ? 'Draft Schedule B includes evening lab' : null,
    `Allowed next actions: ${(context.allowedActions || []).join(', ')}`,
  ]
    .filter(Boolean)

  if (liveStatus.todaySchedule) {
    summaryContext.splice(4, 0, `Today: ${liveStatus.todaySchedule}`)
  }

  return {
    requestBody,
    responseBody,
    response,
    scheduleOptions,
    scheduleDecision,
    scheduleSubmissionTrace,
    calendarSyncOutcome,
    calendarIcsDownload,
    payload: {
      question: requestBody.history[0]?.content || aiInteractionModel.aiRouterExamplePayload.question,
      task: requestBody.task,
      clientProfile: requestBody.clientProfile,
      preferredModel: requestBody.preferredModel,
      context: summaryContext,
    },
  }
}

const formatIntentLabel = (value = '') => {
  return value
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

const escapeHtml = (value = '') => {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const renderListItems = (items = []) => {
  return items.map((item) => `<li>${item}</li>`).join('')
}

const getActiveRolesLabel = (user) => {
  return user.roles
    .map((role) => roleProfiles[role].label)
    .join(', ')
}

const renderSummaryList = ({ activeRoles, surface, primaryPovs }) => {
  return `
    <dl class="summary-list">
      <div>
        <dt>Active roles</dt>
        <dd>${activeRoles}</dd>
      </div>
      <div>
        <dt>Workspace pattern</dt>
        <dd>${surface}</dd>
      </div>
      <div>
        <dt>Primary POVs</dt>
        <dd>${primaryPovs}</dd>
      </div>
    </dl>
  `
}

const renderWorkspaceSection = ({ sectionClass, eyebrow, title, contentHtml }) => {
  return `
    <section class="panel ${sectionClass}">
      <div class="section-heading">
        <div>
          <p class="eyebrow">${eyebrow}</p>
          <h3>${title}</h3>
        </div>
      </div>
      ${contentHtml}
    </section>
  `
}

const renderPointOfViewSection = ({ sectionClass, title, pointOfViews }) => {
  return renderWorkspaceSection({
    sectionClass,
    eyebrow: 'Points of view',
    title,
    contentHtml: `
      <div class="pov-grid compact-pov-grid">
        ${renderPointOfViewCards(pointOfViews)}
      </div>
    `,
  })
}

const renderRulesEngineSection = ({ sectionClass, blockClass, moduleKey, title, context }) => {
  const outcomeHtml = renderListItems(rulesEngineModel.domainOutcomes[moduleKey] || [])
  const corePatternHtml = renderListItems(rulesEngineModel.corePatterns)
  const authoringControlHtml = renderListItems(rulesEngineModel.authoringControls)
  const feedbackLoopHtml = renderListItems(rulesEngineModel.feedbackLoop)
  const operatorHtml = renderPillRow(rulesEngineModel.operators)

  return renderWorkspaceSection({
    sectionClass,
    eyebrow: 'Shared rules engine',
    title,
    contentHtml: `
      <div class="info-grid module-grid">
        <div class="panel ${blockClass}">
          <h3>Engine pattern</h3>
          <p>${context}</p>
          <p>${rulesEngineModel.summary}</p>
          ${operatorHtml}
          <ul class="policy-list compact-policy-list">${corePatternHtml}</ul>
        </div>
        <div class="panel ${blockClass}">
          <h3>Module outcomes</h3>
          <ul class="policy-list compact-policy-list">${outcomeHtml}</ul>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel ${blockClass}">
          <h3>Authoring controls</h3>
          <ul class="policy-list compact-policy-list">${authoringControlHtml}</ul>
        </div>
        <div class="panel ${blockClass}">
          <h3>Learning loop</h3>
          <ul class="policy-list compact-policy-list">${feedbackLoopHtml}</ul>
        </div>
      </div>
    `,
  })
}

const getSupportProjectsForModules = (moduleIds = []) => {
  return integrationModel.supportProjects.filter(
    (project) => project.moduleIds?.includes('*') || moduleIds.some((moduleId) => project.moduleIds?.includes(moduleId)),
  )
}

const getSupportProjectsForModule = (moduleId) => {
  return getSupportProjectsForModules([moduleId])
}

const renderSupportProjectCards = (moduleId) => {
  return getSupportProjectsForModule(moduleId)
    .map(
      (project) => `
        <article class="catalog-card">
          <h4>${project.name}</h4>
          <p><strong>${project.role}</strong></p>
          <p>${project.summary}</p>
          ${renderPillRow(project.modules)}
        </article>
      `,
    )
    .join('')
}

const renderModuleProjectSection = ({ sectionClass, moduleId, eyebrow = 'Implementation support', title = 'Projects that can power this workspace' }) => {
  const projectCards = renderSupportProjectCards(moduleId)

  if (!projectCards) {
    return ''
  }

  return renderWorkspaceSection({
    sectionClass,
    eyebrow,
    title,
    contentHtml: `
      <div class="catalog-grid compact-catalog-grid">
        ${projectCards}
      </div>
    `,
  })
}

const renderStudentDomain = (section, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(studentDomainModel.journeySummary, 'student-domain-summary-card', 'student-domain-summary-label')
  const interactionModeHtml = renderPillRow(studentDomainModel.interactionModes)
  const dailySignalHtml = renderPillRow(studentDomainModel.dailySignals)
  const questionSummaryHtml = renderMetricCards(studentDomainModel.questionSummary, 'student-domain-summary-card', 'student-domain-summary-label')
  const questionCategoryHtml = renderPillRow(studentDomainModel.questionCategories)
  const liveStatusSignalHtml = renderPillRow(studentDomainModel.liveStatusSignals)
  const aiRouterHandoffSummaryHtml = renderMetricCards(aiInteractionModel.aiRouterHandoffSummary, 'student-domain-summary-card', 'student-domain-summary-label')
  const aiRouterRequestFieldHtml = renderPillRow(aiInteractionModel.aiRouterRequestFields)
  const aiRouterContextFieldHtml = renderListItems(aiInteractionModel.aiRouterContextFields)
  const aiRouterIntentOutcomeHtml = renderListItems(aiInteractionModel.aiRouterIntentOutcomes)
  const aiRouterBoundaryRuleHtml = renderListItems(aiInteractionModel.aiRouterBoundaryRules)
  const aiRouterRequestSchemaHtml = aiInteractionModel.aiRouterRequestSchema
    .map(
      (field) => `
        <article class="catalog-card">
          <h4>${field.field}</h4>
          <p><strong>${field.type}</strong> · ${field.required}</p>
          <p>${field.description}</p>
        </article>
      `,
    )
    .join('')
  const aiRouterResponseSchemaHtml = aiInteractionModel.aiRouterResponseSchema
    .map(
      (field) => `
        <article class="catalog-card">
          <h4>${field.field}</h4>
          <p><strong>${field.type}</strong> · ${field.required}</p>
          <p>${field.description}</p>
        </article>
      `,
    )
    .join('')
  const aiRouterExample = buildAIRouterExampleViewModel(user)
  const urgencyRankingRuleHtml = renderListItems(studentDomainModel.urgencyRankingRules)
  const homeRoutingBehaviorHtml = renderListItems(studentDomainModel.homeRoutingBehaviors)
  const studentPromiseHtml = renderListItems(studentDomainModel.studentPromises)
  const visibleModules = section.items.length
  const personaQuickActions = studentDomainModel.personaQuickActions[user.id] || []
  const statusQuickActions = studentDomainModel.statusTriggeredQuickActions.filter((item) => {
    const statusValue = user.status[item.key]

    if (item.match === 'positive') {
      return Number(statusValue || 0) > 0
    }

    if (item.match === 'multiple') {
      return Number(statusValue || 0) > 1
    }

    if (item.match === 'present') {
      return Boolean(statusValue)
    }

    return statusValue === item.match
  }).map((item) => {
    let dynamicPriority = item.priority || 0

    if (item.key === 'waitlistOffers' && typeof user.status.waitlistExpiryHours === 'number') {
      dynamicPriority += Math.max(0, 24 - user.status.waitlistExpiryHours)
    }

    if (item.key === 'activeHolds') {
      const severityBoost = {
        high: 20,
        medium: 10,
        low: 5,
        none: 0,
      }
      dynamicPriority += severityBoost[user.status.holdSeverity] || 0
    }

    if (item.key === 'todaySchedule' && typeof user.status.nextEventMinutes === 'number') {
      dynamicPriority += Math.max(0, 90 - user.status.nextEventMinutes)
    }

    if (item.key === 'openTasks') {
      dynamicPriority += Math.min(Number(user.status.openTasks || 0) * 3, 18)
    }

    let reason = 'Shown now because it is one of the most important current student actions.'

    if (item.key === 'waitlistOffers') {
      if (typeof user.status.waitlistExpiryHours === 'number') {
        reason = `Shown first because your waitlist offer expires in ${user.status.waitlistExpiryHours} hour${user.status.waitlistExpiryHours === 1 ? '' : 's'}.`
      } else {
        reason = 'Shown first because a waitlist offer may expire quickly.'
      }
    }

    if (item.key === 'activeHolds') {
      const holdCount = Number(user.status.activeHolds || 0)
      reason = `Shown early because ${holdCount} hold${holdCount === 1 ? '' : 's'} ${holdCount === 1 ? 'is' : 'are'} blocking downstream actions, with ${user.status.holdSeverity || 'unknown'} severity.`
    }

    if (item.key === 'financialAid') {
      reason = 'Shown now because your aid is still pending and may need follow-up before other money questions are resolved.'
    }

    if (item.key === 'openTasks') {
      const taskCount = Number(user.status.openTasks || 0)
      reason = `Shown now because you have ${taskCount} open task${taskCount === 1 ? '' : 's'} that may affect today’s progress.`
    }

    if (item.key === 'todaySchedule') {
      if (typeof user.status.nextEventMinutes === 'number') {
        reason = `Shown now because your next scheduled event is in ${user.status.nextEventMinutes} minute${user.status.nextEventMinutes === 1 ? '' : 's'}.`
      } else {
        reason = 'Shown now because there is a current day-specific event or obligation to review.'
      }
    }

    return {
      ...item,
      dynamicPriority,
      reason,
    }
  }).sort((left, right) => right.dynamicPriority - left.dynamicPriority)
  const studentProjectHtml = getSupportProjectsForModules(section.items.map((item) => item.id))
    .map(
      (project) => `
        <article class="catalog-card">
          <h4>${project.name}</h4>
          <p><strong>${project.role}</strong></p>
          <p>${project.summary}</p>
          ${renderPillRow(project.modules)}
        </article>
      `,
    )
    .join('')

  const groupedModuleHtml = STUDENT_DOMAIN_GROUPS.map((group) => {
    const items = section.items.filter((item) => group.ids.includes(item.id))

    return `
      <article class="catalog-card">
        <h4>${group.title}</h4>
        <ul class="catalog-list">
          ${items.map((item) => `<li><strong>${item.label}</strong>: ${item.experience.intent}</li>`).join('')}
        </ul>
      </article>
    `
  }).join('')
  const moduleQuestionAlignmentHtml = section.items
    .map((item) => {
      const mapping = studentDomainModel.moduleQuestionMappings[item.id]

      if (!mapping) {
        return ''
      }

      return `
        <article class="catalog-card">
          <h4>${item.label}</h4>
          <p><strong>Shared questions</strong></p>
          ${renderPillRow(mapping.sharedQuestions)}
          <p><strong>Top actions</strong></p>
          ${renderPillRow(mapping.topActions)}
          <p>${mapping.note}</p>
        </article>
      `
    })
    .join('')
  const commonQuestionCardHtml = studentDomainModel.commonQuestionCards
    .map(
      (question) => `
        <article class="catalog-card">
          <h4>${question.label}</h4>
          <p><strong>${question.route}</strong></p>
          <p><strong>Next action</strong> ${question.action}</p>
          <p>${question.note}</p>
        </article>
      `,
    )
    .join('')
  const personaQuickActionHtml = personaQuickActions
    .map(
      (item) => `
        <article class="catalog-card">
          <h4>${item.label}</h4>
          <p><strong>${item.route}</strong></p>
          <p><strong>Quick action</strong> ${item.action}</p>
        </article>
      `,
    )
    .join('')
  const aiRouterExamplePayloadHtml = `
    <article class="catalog-card">
      <h4>${aiRouterExample.payload.question}</h4>
      <p><strong>Scenario</strong> ${user.persona}</p>
      <p><strong>Task</strong> ${aiRouterExample.payload.task}</p>
      <p><strong>Client profile</strong> ${aiRouterExample.payload.clientProfile}</p>
      <p><strong>Preferred model</strong> ${aiRouterExample.payload.preferredModel}</p>
      <p><strong>Context</strong></p>
      ${renderPillRow(aiRouterExample.payload.context)}
    </article>
  `
  const aiRouterExampleResponseHtml = `
    <article class="catalog-card">
      <h4>Mock AIRouter answer</h4>
      <p>${aiRouterExample.response.text}</p>
      <p><strong>Provider</strong> ${aiRouterExample.response.provider}</p>
      <p><strong>Selected route</strong> ${aiRouterExample.response.selectedProvider}</p>
      <p><strong>Reason</strong> ${aiRouterExample.response.route.reason || 'No reason supplied.'}</p>
      <p><strong>Intent</strong></p>
      ${renderPillRow([
        formatIntentLabel(aiRouterExample.response.intent.type),
        aiRouterExample.response.intent.action ? formatIntentLabel(aiRouterExample.response.intent.action) : 'No workflow action',
        aiRouterExample.response.intent.confidence ? `${formatIntentLabel(aiRouterExample.response.intent.confidence)} confidence` : 'Confidence not supplied',
        aiRouterExample.response.fallbackUsed ? 'Fallback used' : 'Preferred route used',
      ])}
    </article>
  `
  const schedulePreferenceEditorHtml = user.schedulePreferences
    ? `
      <div class="panel student-domain-panel-block">
        <h3>Try restriction edits</h3>
        <p>Change schedule boundaries and recalculate A, B, and C instantly.</p>
        ${renderSchedulePreferenceEditor(user)}
      </div>
    `
    : ''
  const scheduleEditEditorHtml = aiRouterExample.scheduleOptions.length
    ? `
      <div class="panel student-domain-panel-block">
        <h3>Edit Schedule B and re-check</h3>
        <p>Stage a student edit, run the rules again, and watch the fallback target change.</p>
        ${renderScheduleBEditEditor(user)}
      </div>
    `
    : ''
  const aiRouterScheduleOptionHtml = aiRouterExample.scheduleOptions
    .map(
      (schedule) => `
        <article class="schedule-card">
          <h4>${schedule.label}</h4>
          <p><strong>${schedule.fit}</strong> · ${schedule.risk}</p>
          <p><strong>Status</strong> ${schedule.status}</p>
          <p><strong>Fallback order</strong> ${schedule.fallbackOrder}</p>
          <p><strong>Restriction outcome</strong> ${schedule.restrictionOutcome}</p>
          ${schedule.editSummary?.length ? `<p><strong>Student edits</strong></p>${renderPillRow(schedule.editSummary)}` : ''}
          <p><strong>Classes</strong></p>
          ${renderPillRow(schedule.classes)}
          <p><strong>Notes</strong></p>
          <ul class="policy-list compact-policy-list">${renderListItems(schedule.notes)}</ul>
          <p><strong>Next step</strong> ${schedule.downstreamAction}</p>
        </article>
      `,
    )
    .join('')
  const aiRouterScheduleDecisionHtml = aiRouterExample.scheduleDecision
    ? `
      <div class="panel student-domain-panel-block">
        <h3>Governed fallback decision</h3>
        <p><strong>Preferred option</strong> ${aiRouterExample.scheduleDecision.preferredLabel}</p>
        <p><strong>Submission target</strong> ${aiRouterExample.scheduleDecision.submittedLabel}</p>
        <p><strong>Fallback state</strong> ${aiRouterExample.scheduleDecision.fallbackTriggered ? 'Triggered' : 'Not triggered'}</p>
        <ul class="policy-list compact-policy-list">${renderListItems(aiRouterExample.scheduleDecision.explanation)}</ul>
      </div>
    `
    : ''
  const aiRouterSubmissionTraceHtml = aiRouterExample.scheduleSubmissionTrace
    ? aiRouterExample.scheduleSubmissionTrace.timeline
      .map(
        (entry) => `
          <article class="catalog-card">
            <h4>${entry.step}</h4>
            <p><strong>Status</strong> ${entry.status}</p>
            <p><strong>Channel</strong> ${entry.channel}</p>
            <p>${entry.detail}</p>
          </article>
        `,
      )
      .join('')
    : ''
  const aiRouterSmsTraceHtml = aiRouterExample.scheduleSubmissionTrace
    ? aiRouterExample.scheduleSubmissionTrace.smsTimeline
      .map(
        (entry, index) => `
          <article class="catalog-card">
            <h4>SMS ${index + 1}</h4>
            <p><strong>Status</strong> ${entry.status}</p>
            <p><strong>Audience</strong> ${entry.audience}</p>
            <p>${entry.message}</p>
          </article>
        `,
      )
      .join('')
    : ''
  const aiRouterCalendarDestinationHtml = aiRouterExample.calendarSyncOutcome?.destinations
    ?.map(
      (destination) => `
        <article class="catalog-card">
          <h4>${destination.destination}</h4>
          <p><strong>Status</strong> ${destination.status}</p>
          <p>${destination.detail}</p>
        </article>
      `,
    )
    .join('') || ''
  const aiRouterCalendarPayloadHtml = aiRouterExample.calendarSyncOutcome?.eventPayload
    ?.map(
      (entry) => `
        <article class="catalog-card">
          <h4>${entry.label}</h4>
          <p><strong>${entry.eventType}</strong></p>
          <p>${entry.detail}</p>
        </article>
      `,
    )
    .join('') || ''
  const aiRouterCalendarSummaryHtml = aiRouterExample.calendarSyncOutcome
    ? `
      <div class="panel student-domain-panel-block">
        <h3>Calendar follow-through</h3>
        <p><strong>Overall status</strong> ${aiRouterExample.calendarSyncOutcome.overallStatus}</p>
        <p><strong>${aiRouterExample.calendarSyncOutcome.exportSummary.format}</strong> ${aiRouterExample.calendarSyncOutcome.exportSummary.status}</p>
        <p>${aiRouterExample.calendarSyncOutcome.exportSummary.note}</p>
        <div class="calendar-action-row">
          <button
            type="button"
            class="secondary-button"
            data-download-ics="${aiRouterExample.calendarIcsDownload ? 'ready' : 'blocked'}"
            ${aiRouterExample.calendarIcsDownload ? '' : 'disabled'}
          >
            Download ICS file
          </button>
          ${aiRouterExample.calendarIcsDownload ? `<span>${aiRouterExample.calendarIcsDownload.eventCount} recurring event${aiRouterExample.calendarIcsDownload.eventCount === 1 ? '' : 's'} from ${aiRouterExample.calendarIcsDownload.sourceSchedule}</span>` : '<span>Available after one schedule completes governed submission.</span>'}
        </div>
      </div>
    `
    : ''
  const aiRouterCalendarPreviewHtml = aiRouterExample.calendarIcsDownload
    ? `
      <div class="panel student-domain-panel-block">
        <h3>ICS preview</h3>
        <p>Preview the generated calendar file before downloading it.</p>
        <p><strong>File</strong> ${aiRouterExample.calendarIcsDownload.fileName}</p>
        <pre>${escapeHtml(aiRouterExample.calendarIcsDownload.preview)}</pre>
      </div>
    `
    : ''
  const aiRouterExampleRequestJson = JSON.stringify(aiRouterExample.requestBody, null, 2)
  const aiRouterExampleResponseJson = JSON.stringify(aiRouterExample.responseBody, null, 2)
  const statusQuickActionHtml = statusQuickActions
    .map(
      (item) => `
        <article class="catalog-card">
          <h4>${item.label}</h4>
          <p><strong>${item.route}</strong></p>
          <p><strong>Urgency</strong> ${item.urgencyLabel} · score ${item.dynamicPriority}</p>
          <p><strong>Priority action</strong> ${item.action}</p>
          <p><strong>Why now</strong> ${item.reason}</p>
          <p>${item.note}</p>
        </article>
      `,
    )
    .join('')

  return `
    <section class="domain-hero student-domain-hero">
      <p class="eyebrow accent">${section.label} portal</p>
      <h3>UI-forward student system</h3>
      <p>${section.summary}</p>
    </section>

    <section class="student-domain-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel student-domain-panel-block">
        <h3>Interaction modes</h3>
        <p>${aiInteractionModel.studentExperience.summary}</p>
        ${interactionModeHtml}
        ${dailySignalHtml}
      </div>
      <div class="panel student-domain-panel-block">
        <h3>Current student context</h3>
        <dl class="summary-list">
          <div>
            <dt>Active roles</dt>
            <dd>${activeRoles}</dd>
          </div>
          <div>
            <dt>Visible modules</dt>
            <dd>${visibleModules}</dd>
          </div>
          <div>
            <dt>Study load</dt>
            <dd>${user.status.studyLoad}</dd>
          </div>
          <div>
            <dt>Financial aid</dt>
            <dd>${user.status.financialAid}</dd>
          </div>
          <div>
            <dt>Active holds</dt>
            <dd>${user.status.activeHolds ?? 0}</dd>
          </div>
          <div>
            <dt>Waitlist offers</dt>
            <dd>${user.status.waitlistOffers ?? 0}</dd>
          </div>
          <div>
            <dt>Open tasks</dt>
            <dd>${user.status.openTasks ?? 0}</dd>
          </div>
          <div>
            <dt>Today context</dt>
            <dd>${user.status.todaySchedule || 'No immediate event'}</dd>
          </div>
          <div>
            <dt>Hold severity</dt>
            <dd>${user.status.holdSeverity || 'none'}</dd>
          </div>
          <div>
            <dt>Waitlist expiry</dt>
            <dd>${typeof user.status.waitlistExpiryHours === 'number' ? `${user.status.waitlistExpiryHours} hours` : 'None'}</dd>
          </div>
          <div>
            <dt>Next event</dt>
            <dd>${typeof user.status.nextEventMinutes === 'number' ? `${user.status.nextEventMinutes} minutes` : 'No timed event'}</dd>
          </div>
        </dl>
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Student home</p>
          <h3>Start from the questions students ask most</h3>
        </div>
      </div>
      <section class="student-domain-summary-grid">
        ${questionSummaryHtml}
      </section>
      <div class="info-grid module-grid">
        <div class="panel student-domain-panel-block">
          <h3>Question categories</h3>
          ${questionCategoryHtml}
        </div>
        <div class="panel student-domain-panel-block">
          <h3>Routing behavior</h3>
          ${liveStatusSignalHtml}
          <ul class="policy-list compact-policy-list">${homeRoutingBehaviorHtml}</ul>
        </div>
      </div>
      <div class="panel student-domain-panel-block">
        <h3>Urgency ranking rules</h3>
        <ul class="policy-list compact-policy-list">${urgencyRankingRuleHtml}</ul>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${commonQuestionCardHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Live priorities</p>
          <h3>Status-aware actions for ${user.persona}</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${statusQuickActionHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Quick actions</p>
          <h3>Prioritized for ${user.persona}</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${personaQuickActionHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Journey map</p>
          <h3>Student modules grouped by need</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${groupedModuleHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Question alignment</p>
          <h3>Every student module should answer the same question catalog consistently</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${moduleQuestionAlignmentHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Student promise</p>
          <h3>Self-service first, guided when needed</h3>
        </div>
      </div>
      <div class="panel student-domain-panel-block">
        <ul class="policy-list compact-policy-list">${studentPromiseHtml}</ul>
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Support stack</p>
          <h3>Projects that can power the student system</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${studentProjectHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Conversational handoff</p>
          <h3>Hand student questions to AIRouter with governed context</h3>
        </div>
      </div>
      <section class="student-domain-summary-grid">
        ${aiRouterHandoffSummaryHtml}
      </section>
      <div class="info-grid module-grid">
        <div class="panel student-domain-panel-block">
          <h3>Request contract</h3>
          ${aiRouterRequestFieldHtml}
        </div>
        <div class="panel student-domain-panel-block">
          <h3>HigherEd context payload</h3>
          <ul class="policy-list compact-policy-list">${aiRouterContextFieldHtml}</ul>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel student-domain-panel-block">
          <h3>Expected AI outcomes</h3>
          <ul class="policy-list compact-policy-list">${aiRouterIntentOutcomeHtml}</ul>
        </div>
        <div class="panel student-domain-panel-block">
          <h3>Boundary rules</h3>
          <ul class="policy-list compact-policy-list">${aiRouterBoundaryRuleHtml}</ul>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${aiRouterRequestSchemaHtml}
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${aiRouterResponseSchemaHtml}
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${aiRouterExamplePayloadHtml}
        ${aiRouterExampleResponseHtml}
      </div>
      ${schedulePreferenceEditorHtml ? `<div class="info-grid module-grid">${schedulePreferenceEditorHtml}</div>` : ''}
      ${scheduleEditEditorHtml ? `<div class="info-grid module-grid">${scheduleEditEditorHtml}</div>` : ''}
      ${aiRouterScheduleDecisionHtml ? `<div class="info-grid module-grid">${aiRouterScheduleDecisionHtml}</div>` : ''}
      ${aiRouterScheduleOptionHtml ? `<div class="catalog-grid compact-catalog-grid">${aiRouterScheduleOptionHtml}</div>` : ''}
      ${aiRouterSubmissionTraceHtml ? `
        <div class="panel student-domain-panel-block">
          <h3>Submission trace</h3>
          <p>Simulate final rules checks, fallback movement, and governed handoff.</p>
          <div class="catalog-grid compact-catalog-grid">${aiRouterSubmissionTraceHtml}</div>
        </div>
      ` : ''}
      ${aiRouterSmsTraceHtml ? `
        <div class="panel student-domain-panel-block">
          <h3>SMS progress loop</h3>
          <p>Keep the student updated as validation, fallback, and submission states change.</p>
          <div class="catalog-grid compact-catalog-grid">${aiRouterSmsTraceHtml}</div>
        </div>
      ` : ''}
      ${aiRouterCalendarSummaryHtml ? `<div class="info-grid module-grid">${aiRouterCalendarSummaryHtml}</div>` : ''}
      ${aiRouterCalendarDestinationHtml ? `
        <div class="panel student-domain-panel-block">
          <h3>Calendar destinations</h3>
          <p>Offer school, Microsoft, Google, or one-time export paths without publishing draft schedules.</p>
          <div class="catalog-grid compact-catalog-grid">${aiRouterCalendarDestinationHtml}</div>
        </div>
      ` : ''}
      ${aiRouterCalendarPreviewHtml ? `<div class="info-grid module-grid">${aiRouterCalendarPreviewHtml}</div>` : ''}
      ${aiRouterCalendarPayloadHtml ? `
        <div class="panel student-domain-panel-block">
          <h3>Calendar payload</h3>
          <p>Build recurring class events only from the confirmed schedule and preserve sync traceability.</p>
          <div class="catalog-grid compact-catalog-grid">${aiRouterCalendarPayloadHtml}</div>
        </div>
      ` : ''}
      <div class="info-grid module-grid">
        <div class="panel student-domain-panel-block">
          <h3>Example request body</h3>
          <pre>${aiRouterExampleRequestJson}</pre>
        </div>
        <div class="panel student-domain-panel-block">
          <h3>Example response body</h3>
          <pre>${aiRouterExampleResponseJson}</pre>
        </div>
      </div>
    </section>

    ${renderPointOfViewSection({
      sectionClass: 'student-domain-panel',
      title: 'Student questions across the lifecycle',
      pointOfViews: ['applicant', 'new-student', 'returning-student'],
    })}

    <section class="domain-guards panel">
      <h3>Access guardrails</h3>
      <ul class="policy-list">
        <li>Role and status scoping automatically determine which student modules and actions are visible.</li>
        <li>Protected academic, health, and financial workflows preserve domain-specific privacy boundaries.</li>
        <li>Students can move between self-service, AI guidance, and staffed help without losing context.</li>
      </ul>
    </section>
  `
}

const renderInstitutionDomain = (section, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(institutionDomainModel.operationsSummary, 'institution-domain-summary-card', 'institution-domain-summary-label')
  const operatingModeHtml = renderPillRow(institutionDomainModel.operatingModes)
  const leadershipSignalHtml = renderPillRow(institutionDomainModel.leadershipSignals)
  const operatorPromiseHtml = renderListItems(institutionDomainModel.operatorPromises)
  const revenueGoalHtml = renderSimpleCards(institutionalStrategyModel.revenueGoals, 'strategy-card')
  const instructionalGoalHtml = renderSimpleCards(institutionalStrategyModel.instructionalGoals, 'strategy-card')
  const opsDomainHtml = renderSimpleCards(institutionalStrategyModel.operationsDomains, 'strategy-card')
  const institutionProjectHtml = getSupportProjectsForModules(section.items.map((item) => item.id))
    .map(
      (project) => `
        <article class="catalog-card">
          <h4>${project.name}</h4>
          <p><strong>${project.role}</strong></p>
          <p>${project.summary}</p>
          ${renderPillRow(project.modules)}
        </article>
      `,
    )
    .join('')
  const groupedModuleHtml = INSTITUTION_DOMAIN_GROUPS.map((group) => {
    const items = section.items.filter((item) => group.ids.includes(item.id))

    return `
      <article class="catalog-card">
        <h4>${group.title}</h4>
        <ul class="catalog-list">
          ${items.map((item) => `<li><strong>${item.label}</strong>: ${item.experience.intent}</li>`).join('')}
        </ul>
      </article>
    `
  }).join('')

  return `
    <section class="domain-hero institution-domain-hero">
      <p class="eyebrow accent">${section.label} portal</p>
      <h3>Operator and governance system</h3>
      <p>${section.summary}</p>
    </section>

    <section class="institution-domain-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel institution-domain-panel-block">
        <h3>Operating modes</h3>
        ${operatingModeHtml}
        ${leadershipSignalHtml}
      </div>
      <div class="panel institution-domain-panel-block">
        <h3>Current operator context</h3>
        <dl class="summary-list">
          <div>
            <dt>Active roles</dt>
            <dd>${activeRoles}</dd>
          </div>
          <div>
            <dt>Visible modules</dt>
            <dd>${section.items.length}</dd>
          </div>
          <div>
            <dt>Primary operating view</dt>
            <dd>Cross-functional institutional oversight</dd>
          </div>
          <div>
            <dt>Guardrail model</dt>
            <dd>Administrative and high-trust separation enforced</dd>
          </div>
        </dl>
      </div>
    </section>

    <section class="panel institution-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Operating map</p>
          <h3>Institution modules grouped by responsibility</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${groupedModuleHtml}
      </div>
    </section>

    <section class="panel institution-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Institutional objectives</p>
          <h3>Revenue, instruction, and service operations</h3>
        </div>
      </div>
      <div class="strategy-section">
        <strong>Enrollment and revenue</strong>
        <div class="strategy-grid">${revenueGoalHtml}</div>
      </div>
      <div class="strategy-section">
        <strong>Instruction and progress</strong>
        <div class="strategy-grid">${instructionalGoalHtml}</div>
      </div>
      <div class="strategy-section">
        <strong>Finance and operations</strong>
        <div class="strategy-grid">${opsDomainHtml}</div>
      </div>
    </section>

    <section class="panel topology-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Entity topology</p>
          <h3>Soft-coupled organization model</h3>
        </div>
      </div>
      <p class="topology-summary">${organizationTopology.summary}</p>
      <div class="topology-grid">
        <div class="topology-tree-wrap">
          <ul class="topology-tree">
            ${renderTopologyTree(organizationTopology.hierarchy)}
          </ul>
        </div>
        <div class="relationship-grid">
          ${renderRelationshipModes()}
        </div>
      </div>
    </section>

    <section class="panel institution-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Operator promise</p>
          <h3>Governance clarity without breaking flow</h3>
        </div>
      </div>
      <div class="panel institution-domain-panel-block">
        <ul class="policy-list compact-policy-list">${operatorPromiseHtml}</ul>
      </div>
    </section>

    <section class="panel institution-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Support stack</p>
          <h3>Projects that can power the institution system</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${institutionProjectHtml}
      </div>
    </section>

    ${renderPointOfViewSection({
      sectionClass: 'institution-domain-panel',
      title: 'Operator and executive questions',
      pointOfViews: ['provost', 'academic-advisor', 'registrar', 'school-nurse', 'resident-advisor'],
    })}

    <section class="domain-guards panel">
      <h3>Access guardrails</h3>
      <ul class="policy-list">
        <li>High-trust administrative workflows remain separated from student self-service by role and domain boundaries.</li>
        <li>Institution-wide actions preserve auditability, approval context, and controlled disclosure requirements.</li>
        <li>Operators can coordinate across modules without collapsing specialized systems into a single brittle interface.</li>
      </ul>
    </section>
  `
}

const renderAdmissionsWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)

  const pipelineHtml = renderMetricCards(
    admissionsWorkspaceModel.pipelineStages.map((stage) => ({
      label: stage.label,
      value: stage.count,
      note: stage.note,
    })),
    'admissions-stage-card',
    'admissions-stage-label',
  )

  const queueHtml = renderListItems(admissionsWorkspaceModel.actionQueues)
  const signalHtml = renderPillRow(admissionsWorkspaceModel.yieldSignals)
  const leverHtml = renderListItems(admissionsWorkspaceModel.offerLevers)
  const directAdmissionsSummaryHtml = renderMetricCards(
    admissionsWorkspaceModel.directAdmissionsSummary,
    'admissions-stage-card',
    'admissions-stage-label',
  )
  const decisionRulesHtml = renderMetricCards(
    admissionsWorkspaceModel.decisionRules,
    'admissions-stage-card',
    'admissions-stage-label',
  )
  const ruleBuilderSummaryHtml = renderMetricCards(
    admissionsWorkspaceModel.ruleBuilderSummary,
    'admissions-stage-card',
    'admissions-stage-label',
  )
  const criteriaHtml = renderListItems(admissionsWorkspaceModel.directAdmissionsCriteria)
  const directActionsHtml = renderListItems(admissionsWorkspaceModel.directAdmissionsActions)
  const rulesConsoleChecksHtml = renderListItems(admissionsWorkspaceModel.rulesConsoleChecks)
  const counselorWorkbenchesHtml = renderListItems(admissionsWorkspaceModel.counselorWorkbenches)
  const ruleTypeHtml = renderPillRow(admissionsWorkspaceModel.ruleTypes)
  const ruleFieldHtml = renderPillRow(admissionsWorkspaceModel.ruleBuilderFields)
  const ruleOperatorHtml = renderPillRow(admissionsWorkspaceModel.ruleBuilderOperators)
  const authoredRuleHtml = admissionsWorkspaceModel.authoredRules
    .map(
      (rule) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${rule.priority}. ${rule.name}</h4>
            <span>${rule.active ? 'Active' : 'Inactive'}</span>
          </div>
          <p><strong>${rule.type}</strong></p>
          <p>${rule.condition}</p>
          <p>${rule.outcome}</p>
        </article>
      `,
    )
    .join('')
  const decisionTraceHtml = renderListItems(admissionsWorkspaceModel.sampleDecisionTrace.explanation)
  const scholarshipRulesHtml = renderListItems(admissionsWorkspaceModel.scholarshipRules)
  const crmFlowsHtml = renderListItems(admissionsWorkspaceModel.crmIntegrationFlows)
  const partnerIntegrationHtml = admissionsWorkspaceModel.partnerIntegrations
    .map(
      (partner) => `
        <article class="catalog-card">
          <h4>${partner.name}</h4>
          <p><strong>${partner.role}</strong></p>
          <p>${partner.summary}</p>
          ${renderPillRow(partner.features)}
        </article>
      `,
    )
    .join('')
  const meltSignalsHtml = renderListItems(admissionsWorkspaceModel.meltPreventionSignals)
  const meltActionsHtml = renderListItems(admissionsWorkspaceModel.meltPreventionActions)
  const instantOfferJourneyHtml = renderMetricCards(
    admissionsWorkspaceModel.instantOfferJourney,
    'admissions-stage-card',
    'admissions-stage-label',
  )
  const studentNextStepsHtml = renderListItems(admissionsWorkspaceModel.studentNextSteps)

  return `
    <section class="domain-hero module-hero admissions-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="admissions-stage-grid">
      ${pipelineHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel admissions-panel-block">
        <h3>Yield and fit strategy</h3>
        <p>${item.strategyContext.emphasis}</p>
        ${renderSummaryList({
          activeRoles,
          surface: item.experience.surface,
          primaryPovs: 'Applicant',
        })}
      </div>
      <div class="panel admissions-panel-block">
        <h3>Current action queue</h3>
        <ul class="policy-list compact-policy-list">${queueHtml}</ul>
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Direct admissions',
      title: 'Profile-based admit engine',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${directAdmissionsSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Qualification rules</h3>
            <ul class="policy-list compact-policy-list">${criteriaHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Automated offer flow</h3>
            <ul class="policy-list compact-policy-list">${directActionsHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Operator console',
      title: 'Decision rules and counselor review',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${decisionRulesHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Rules console</h3>
            <ul class="policy-list compact-policy-list">${rulesConsoleChecksHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Counselor workbench</h3>
            <ul class="policy-list compact-policy-list">${counselorWorkbenchesHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderRulesEngineSection({
      sectionClass: 'admissions-panel',
      blockClass: 'admissions-panel-block',
      moduleKey: 'admissions',
      title: 'Reusable admissions decision engine',
      context: 'Use ordered active rules like the pricing-engine pattern: evaluate applicant context, apply guardrails, return a decision trace, and learn from yield outcomes.',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Rule builder',
      title: 'Author and preview admissions automation rules',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${ruleBuilderSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Rule builder controls</h3>
            <p>Modeled after the bidmatch pattern: define ordered active rules using field, operator, value, and outcome actions rather than hard-coded admissions logic.</p>
            <strong>Rule types</strong>
            ${ruleTypeHtml}
            <strong>Available fields</strong>
            ${ruleFieldHtml}
            <strong>Operators</strong>
            ${ruleOperatorHtml}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Decision trace preview</h3>
            <p><strong>Applicant</strong> ${admissionsWorkspaceModel.sampleDecisionTrace.applicant}</p>
            <p><strong>Matched rules</strong></p>
            ${renderPillRow(admissionsWorkspaceModel.sampleDecisionTrace.matchedRules)}
            <p><strong>Final outcome</strong> ${admissionsWorkspaceModel.sampleDecisionTrace.finalOutcome}</p>
            <ul class="policy-list compact-policy-list">${decisionTraceHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${authoredRuleHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Decision support',
      title: 'Offer optimization',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Yield signals</h3>
            ${signalHtml}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Offer levers</h3>
            <ul class="policy-list compact-policy-list">${leverHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Scholarship automation</h3>
            <ul class="policy-list compact-policy-list">${scholarshipRulesHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Integrations',
      title: 'CRM and inquiry sync',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Real-time lead movement</h3>
            <ul class="policy-list compact-policy-list">${crmFlowsHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Late-cycle melt signals</h3>
            <ul class="policy-list compact-policy-list">${meltSignalsHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>AI-guided outreach</h3>
            <ul class="policy-list compact-policy-list">${meltActionsHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${partnerIntegrationHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Student journey',
      title: 'Instant offer experience',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${instantOfferJourneyHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Student next steps</h3>
            <ul class="policy-list compact-policy-list">${studentNextStepsHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Experience model</h3>
            <p>Let students move from profile match to offer review, questions, and commitment without losing context across screen, SMS, or voice.</p>
            ${renderPillRow(['Instant decision', 'Scholarship visibility', 'Advisor escalation', 'Transcript-backed AI'])}
          </div>
        </div>
      `,
    })}

    ${renderPointOfViewSection({
      sectionClass: 'admissions-panel',
      title: 'Applicant and admissions questions',
      pointOfViews: item.pointOfViews,
    })}

    <section class="panel ai-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Conversational AI</p>
          <h3>Admissions interaction channels</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel ai-subpanel">
          <h3>Supported channels</h3>
          <div class="award-pill-row">${aiInteractionModel.channels.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')}</div>
        </div>
        <div class="panel ai-subpanel">
          <h3>AI behaviors</h3>
          <ul class="policy-list compact-policy-list">${aiInteractionModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')}</ul>
        </div>
      </div>
    </section>

    ${renderModuleProjectSection({
      sectionClass: 'admissions-panel',
      moduleId: item.id,
      title: 'Projects that can power recruitment and applicant support',
    })}
  `
}

const renderFinanceWorkspace = (section, item, user) => {
  const activeRoles = user.roles
    .map((role) => roleProfiles[role].label)
    .join(', ')

  const balanceHtml = financeWorkspaceModel.balanceSummary
    .map(
      (entry) => `
        <article class="finance-summary-card">
          <span class="finance-summary-label">${entry.label}</span>
          <strong>${entry.value}</strong>
          <p>${entry.note}</p>
        </article>
      `,
    )
    .join('')

  const queueHtml = financeWorkspaceModel.workQueues
    .map((entry) => `<li>${entry}</li>`)
    .join('')

  const signalHtml = financeWorkspaceModel.financeSignals
    .map((signal) => `<span class="payment-pill">${signal}</span>`)
    .join('')

  const functionHtml = financeWorkspaceModel.staffFunctions
    .map((fn) => `<li>${fn}</li>`)
    .join('')

  const fundingHtml = renderFundingCards()
  const paymentMethods = financeModel.paymentMethods
    .map((method) => `<span class="payment-pill">${method}</span>`)
    .join('')

  return `
    <section class="domain-hero module-hero finance-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="finance-summary-grid">
      ${balanceHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel finance-panel-block">
        <h3>Student funding model</h3>
        <p>${item.financeContext.fundingModel}</p>
        <div class="finance-grid compact-finance-grid">
          ${fundingHtml}
        </div>
      </div>
      <div class="panel finance-panel-block">
        <h3>Payment operations</h3>
        <p>${item.financeContext.paymentModel}</p>
        <div class="award-pill-row">${paymentMethods}</div>
      </div>
    </section>

    <section class="panel finance-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Case management</p>
          <h3>Risk, queue, and staff operations</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel finance-panel-block">
          <h3>Current work queue</h3>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
        <div class="panel finance-panel-block">
          <h3>Risk signals</h3>
          <div class="award-pill-row">${signalHtml}</div>
          <dl class="summary-list">
            <div>
              <dt>Active roles</dt>
              <dd>${activeRoles}</dd>
            </div>
            <div>
              <dt>Workspace pattern</dt>
              <dd>${item.experience.surface}</dd>
            </div>
            <div>
              <dt>Primary POVs</dt>
              <dd>Returning Student, Registrar</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>

    <section class="panel finance-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Institutional support</p>
          <h3>Finance office workflow</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel finance-panel-block">
          <h3>Operational context</h3>
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${functionHtml}</ul>
        </div>
        <div class="panel finance-panel-block">
          <h3>Advising and AI channels</h3>
          <div class="award-pill-row">${advisingModel.channels.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')}</div>
          <ul class="policy-list compact-policy-list">${aiInteractionModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')}</ul>
        </div>
      </div>
    </section>

    <section class="panel finance-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Points of view</p>
          <h3>Finance questions and self-service</h3>
        </div>
      </div>
      <div class="pov-grid compact-pov-grid">
        ${renderPointOfViewCards(item.pointOfViews)}
      </div>
    </section>

    ${renderModuleProjectSection({
      sectionClass: 'finance-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power finance outreach and authorization',
    })}
  `
}

const renderEnrollmentWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(enrollmentWorkspaceModel.matriculationSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const modeHtml = renderPillRow(enrollmentWorkspaceModel.matriculationModes)
  const signalHtml = renderPillRow(enrollmentWorkspaceModel.readinessSignals)
  const studentPromptHtml = renderListItems(enrollmentWorkspaceModel.studentPrompts)
  const queueHtml = renderListItems(enrollmentWorkspaceModel.requestQueues)
  const readinessOutcomeHtml = renderListItems(enrollmentWorkspaceModel.readinessOutcomes)
  const handoffMilestoneHtml = renderListItems(enrollmentWorkspaceModel.handoffMilestones)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Registrar',
  })

  return `
    <section class="domain-hero module-hero enrollment-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="enrollment-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel enrollment-panel-block">
        <h3>Matriculation modes</h3>
        <p>${item.matriculationContext.emphasis}</p>
        ${modeHtml}
      </div>
      <div class="panel enrollment-panel-block">
        <h3>Readiness and status signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Offer acceptance',
      title: 'Student decision and commitment prompts',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Student questions</h3>
            <ul class="policy-list compact-policy-list">${studentPromptHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Matriculation handoff</h3>
            <ul class="policy-list compact-policy-list">${handoffMilestoneHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Readiness decisioning',
      title: 'Checks before matriculation is confirmed',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Student and institution queue</h3>
            <ul class="policy-list compact-policy-list">${queueHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Typical outcomes</h3>
            <ul class="policy-list compact-policy-list">${readinessOutcomeHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'enrollment-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power offer acceptance, orchestration, and matriculation',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'enrollment-workspace-panel',
      title: 'Matriculation and verification questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderRegistrationWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(registrationWorkspaceModel.registrationSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const modeHtml = renderPillRow(registrationWorkspaceModel.registrationModes)
  const signalHtml = renderPillRow(registrationWorkspaceModel.registrationSignals)
  const aiFlowHtml = renderMetricCards(registrationWorkspaceModel.aiRegistrationFlow, 'enrollment-summary-card', 'enrollment-summary-label')
  const ruleBuilderSummaryHtml = renderMetricCards(registrationWorkspaceModel.ruleBuilderSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const overrideSummaryHtml = renderMetricCards(registrationWorkspaceModel.overrideSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const workflowSummaryHtml = renderMetricCards(registrationWorkspaceModel.workflowSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const workflowAuthoringSummaryHtml = renderMetricCards(registrationWorkspaceModel.workflowAuthoringSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const waitlistSummaryHtml = renderMetricCards(registrationWorkspaceModel.waitlistSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const comparisonSignalHtml = renderPillRow(registrationWorkspaceModel.comparisonSignals)
  const restrictionHtml = renderPillRow(registrationWorkspaceModel.studentRestrictions)
  const calendarSyncSummaryHtml = renderMetricCards(registrationWorkspaceModel.calendarSyncSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const calendarDestinationHtml = renderPillRow(registrationWorkspaceModel.calendarDestinations)
  const calendarAuthSignalHtml = renderPillRow(registrationWorkspaceModel.calendarAuthSignals)
  const overrideSignalHtml = renderPillRow(registrationWorkspaceModel.overrideSignals)
  const workflowTaskFieldHtml = renderPillRow(registrationWorkspaceModel.workflowTaskFields)
  const workflowExecutionTypeHtml = renderPillRow(registrationWorkspaceModel.workflowExecutionTypes)
  const waitlistSignalHtml = renderPillRow(registrationWorkspaceModel.waitlistSignals)
  const restrictionEditorHtml = registrationWorkspaceModel.restrictionEditorOptions
    .map(
      (option) => `
        <article class="catalog-card">
          <h4>${option.label}</h4>
          <p><strong>${option.value}</strong></p>
          <p>${option.note}</p>
        </article>
      `,
    )
    .join('')
  const restrictionHandlingHtml = renderListItems(registrationWorkspaceModel.restrictionHandling)
  const scheduleComparisonHtml = registrationWorkspaceModel.scheduleComparison
    .map(
      (schedule) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${schedule.label}</h4>
            <span>${schedule.status}</span>
          </div>
          <p><strong>${schedule.fit}</strong></p>
          <p>${schedule.risk}</p>
          <p><strong>Fallback order</strong> ${schedule.fallbackOrder}</p>
          <p><strong>Restriction outcome</strong> ${schedule.restrictionOutcome}</p>
          ${renderPillRow(schedule.classes)}
          <ul class="policy-list compact-policy-list">${renderListItems(schedule.notes)}</ul>
        </article>
      `,
    )
    .join('')
  const searchPromptHtml = renderListItems(registrationWorkspaceModel.searchPrompts)
  const queueHtml = renderListItems(registrationWorkspaceModel.requestQueues)
  const rulesOutcomeHtml = renderListItems(registrationWorkspaceModel.rulesOutcomes)
  const scheduleAutomationHtml = renderListItems(registrationWorkspaceModel.scheduleAutomationModes)
  const inventoryBehaviorHtml = renderListItems(registrationWorkspaceModel.inventoryBehavior)
  const overrideQueueHtml = renderListItems(registrationWorkspaceModel.overrideQueues)
  const overrideWorkflowHtml = renderListItems(registrationWorkspaceModel.overrideWorkflows)
  const workflowPrincipleHtml = renderListItems(registrationWorkspaceModel.workflowPrinciples)
  const workflowBranchHtml = renderListItems(registrationWorkspaceModel.workflowBranches)
  const workflowAuthoringPromptHtml = renderListItems(registrationWorkspaceModel.workflowAuthoringPrompts)
  const workflowAiInferenceHtml = renderListItems(registrationWorkspaceModel.workflowAiInferences)
  const workflowRefinementModeHtml = renderListItems(registrationWorkspaceModel.workflowRefinementModes)
  const waitlistAuthoringPromptHtml = renderListItems(registrationWorkspaceModel.waitlistAuthoringPrompts)
  const waitlistAiInferenceHtml = renderListItems(registrationWorkspaceModel.waitlistAiInferences)
  const waitlistBranchHtml = renderListItems(registrationWorkspaceModel.waitlistBranches)
  const waitlistTimerHtml = renderListItems(registrationWorkspaceModel.waitlistTimers)
  const approvalGuardrailHtml = renderListItems(registrationWorkspaceModel.approvalGuardrails)
  const calendarDeliveryModeHtml = renderListItems(registrationWorkspaceModel.calendarDeliveryModes)
  const calendarDeliveryFlowHtml = renderListItems(registrationWorkspaceModel.calendarDeliveryFlow)
  const calendarSyncStateHtml = renderListItems(registrationWorkspaceModel.calendarSyncStates)
  const calendarPayloadSummaryHtml = renderMetricCards(registrationWorkspaceModel.calendarPayloadSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const calendarPayloadFieldHtml = renderPillRow(registrationWorkspaceModel.calendarPayloadFields)
  const calendarRecurringPatternHtml = renderListItems(registrationWorkspaceModel.calendarRecurringPatterns)
  const calendarResyncRuleHtml = renderListItems(registrationWorkspaceModel.calendarResyncRules)
  const calendarProviderStateHtml = registrationWorkspaceModel.calendarProviderStates
    .map(
      (provider) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${provider.provider}</h4>
            <span>${provider.status}</span>
          </div>
          <p><strong>${provider.accountType}</strong></p>
          <p><strong>Next action</strong> ${provider.action}</p>
          <p>${provider.note}</p>
        </article>
      `,
    )
    .join('')
  const calendarExceptionScenarioHtml = registrationWorkspaceModel.calendarExceptionScenarios
    .map(
      (scenario) => `
        <article class="catalog-card">
          <h4>${scenario.label}</h4>
          <p><strong>Trigger</strong> ${scenario.trigger}</p>
          <p>${scenario.calendarAction}</p>
        </article>
      `,
    )
    .join('')
  const sampleCalendarPayloadHtml = registrationWorkspaceModel.sampleCalendarPayloads
    .map(
      (payload) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${payload.label}</h4>
            <span>${payload.status}</span>
          </div>
          <p><strong>${payload.pattern}</strong></p>
          ${renderPillRow(payload.details)}
        </article>
      `,
    )
    .join('')
  const ruleTypeHtml = renderPillRow(registrationWorkspaceModel.ruleTypes)
  const ruleFieldHtml = renderPillRow(registrationWorkspaceModel.ruleBuilderFields)
  const ruleOperatorHtml = renderPillRow(registrationWorkspaceModel.ruleBuilderOperators)
  const authoredRuleHtml = registrationWorkspaceModel.authoredRules
    .map(
      (rule) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${rule.priority}. ${rule.name}</h4>
            <span>${rule.active ? 'Active' : 'Inactive'}</span>
          </div>
          <p><strong>${rule.type}</strong></p>
          <p>${rule.condition}</p>
          <p>${rule.outcome}</p>
        </article>
      `,
    )
    .join('')
  const decisionTraceHtml = renderListItems(registrationWorkspaceModel.sampleDecisionTrace.explanation)
  const overrideScenarioHtml = registrationWorkspaceModel.overrideScenarios
    .map(
      (scenario) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${scenario.label}</h4>
            <span>${scenario.status}</span>
          </div>
          <p><strong>${scenario.owner}</strong></p>
          <p>${scenario.note}</p>
          <p><strong>Calendar impact</strong> ${scenario.calendarImpact}</p>
        </article>
      `,
    )
    .join('')
  const overrideTraceHtml = renderListItems(registrationWorkspaceModel.sampleOverrideTrace.explanation)
  const workflowStepHtml = registrationWorkspaceModel.workflowFlowSteps
    .map(
      (step) => `
        <article class="catalog-card">
          <h4>${step.label}</h4>
          <p><strong>${step.type}</strong></p>
          <p>${step.note}</p>
        </article>
      `,
    )
    .join('')
  const workflowHistoryHtml = registrationWorkspaceModel.workflowExecutionHistory
    .map(
      (entry) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${entry.step}</h4>
            <span>${entry.status}</span>
          </div>
          <p><strong>${entry.trigger}</strong></p>
          <p>${entry.detail}</p>
        </article>
      `,
    )
    .join('')
  const workflowDesignerOutputHtml = renderMetricCards(registrationWorkspaceModel.workflowDesignerOutputs, 'enrollment-summary-card', 'enrollment-summary-label')
  const waitlistStepHtml = registrationWorkspaceModel.waitlistFlowSteps
    .map(
      (step) => `
        <article class="catalog-card">
          <h4>${step.label}</h4>
          <p><strong>${step.type}</strong></p>
          <p>${step.note}</p>
        </article>
      `,
    )
    .join('')
  const waitlistScenarioHtml = registrationWorkspaceModel.waitlistScenarios
    .map(
      (scenario) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${scenario.label}</h4>
            <span>${scenario.status}</span>
          </div>
          <p>${scenario.note}</p>
        </article>
      `,
    )
    .join('')
  const waitlistHistoryHtml = registrationWorkspaceModel.waitlistExecutionHistory
    .map(
      (entry) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${entry.step}</h4>
            <span>${entry.status}</span>
          </div>
          <p><strong>${entry.trigger}</strong></p>
          <p>${entry.detail}</p>
        </article>
      `,
    )
    .join('')
  const searchFacetHtml = renderPillRow(courseCatalogModel.searchFacets)
  const sectionAttributeHtml = renderPillRow(courseCatalogModel.sectionAttributes)
  const scheduleViewHtml = renderListItems(courseCatalogModel.scheduleViews)
  const rulesEngineHtml = renderListItems(courseCatalogModel.rulesEngineChecks)
  const classTypeHtml = renderClassTypeCards()
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Returning Student, Registrar',
  })

  return `
    <section class="domain-hero module-hero enrollment-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="enrollment-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel enrollment-panel-block">
        <h3>Registration modes</h3>
        <p>${item.schedulingContext.emphasis}</p>
        ${modeHtml}
      </div>
      <div class="panel enrollment-panel-block">
        <h3>Search and status signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'AI-first registration',
      title: 'Schedule builder, student edits, and guided prompts',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${aiFlowHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Search facets</h3>
            ${searchFacetHtml}
            ${sectionAttributeHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Common student prompts</h3>
            <ul class="policy-list compact-policy-list">${searchPromptHtml}</ul>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Student restrictions</h3>
            ${restrictionHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Constraint handling</h3>
            <ul class="policy-list compact-policy-list">${restrictionHandlingHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${restrictionEditorHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Student comparison',
      title: 'Compare schedules A, B, and C before submission',
      contentHtml: `
        <div class="panel enrollment-panel-block">
          <h3>Comparison signals</h3>
          ${comparisonSignalHtml}
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${scheduleComparisonHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Task orchestration',
      title: 'Construct registration as explicit tasks and branching flows',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${workflowSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Task fields</h3>
            ${workflowTaskFieldHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Execution types</h3>
            ${workflowExecutionTypeHtml}
          </div>
        </div>
        <section class="enrollment-summary-grid">
          ${workflowAuthoringSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Author in plain English</h3>
            <ul class="policy-list compact-policy-list">${workflowAuthoringPromptHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>What AI should infer</h3>
            <ul class="policy-list compact-policy-list">${workflowAiInferenceHtml}</ul>
          </div>
        </div>
        <section class="enrollment-summary-grid">
          ${workflowDesignerOutputHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Flow principles</h3>
            <ul class="policy-list compact-policy-list">${workflowPrincipleHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Branch logic</h3>
            <ul class="policy-list compact-policy-list">${workflowBranchHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${workflowStepHtml}
        </div>
        <div class="panel enrollment-panel-block">
          <h3>Refine in the flow designer</h3>
          <ul class="policy-list compact-policy-list">${workflowRefinementModeHtml}</ul>
        </div>
        <div class="panel enrollment-panel-block">
          <h3>Execution history preview</h3>
          <div class="catalog-grid compact-catalog-grid">
            ${workflowHistoryHtml}
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Waitlist orchestration',
      title: 'Author AI-driven waitlist offers, timers, and acceptance flows',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${waitlistSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Waitlist signals</h3>
            ${waitlistSignalHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Author in plain English</h3>
            <ul class="policy-list compact-policy-list">${waitlistAuthoringPromptHtml}</ul>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>What AI should infer</h3>
            <ul class="policy-list compact-policy-list">${waitlistAiInferenceHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Branch and expiry logic</h3>
            <ul class="policy-list compact-policy-list">${waitlistBranchHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${waitlistStepHtml}
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Timer behavior</h3>
            <ul class="policy-list compact-policy-list">${waitlistTimerHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Execution history preview</h3>
            <div class="catalog-grid compact-catalog-grid">
              ${waitlistHistoryHtml}
            </div>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${waitlistScenarioHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Overrides and approvals',
      title: 'Guide advisor and registrar decisions when schedules need exceptions',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${overrideSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Approval signals</h3>
            ${overrideSignalHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Override workflows</h3>
            <ul class="policy-list compact-policy-list">${overrideWorkflowHtml}</ul>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Review queues</h3>
            <ul class="policy-list compact-policy-list">${overrideQueueHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Approval guardrails</h3>
            <ul class="policy-list compact-policy-list">${approvalGuardrailHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${overrideScenarioHtml}
        </div>
        <div class="panel enrollment-panel-block">
          <h3>Override trace preview</h3>
          <p><strong>Student</strong> ${registrationWorkspaceModel.sampleOverrideTrace.student}</p>
          <p><strong>Requested by</strong> ${registrationWorkspaceModel.sampleOverrideTrace.requestedBy}</p>
          <p><strong>Approver chain</strong></p>
          ${renderPillRow(registrationWorkspaceModel.sampleOverrideTrace.approvers)}
          <p><strong>Final outcome</strong> ${registrationWorkspaceModel.sampleOverrideTrace.finalOutcome}</p>
          <ul class="policy-list compact-policy-list">${overrideTraceHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Final delivery',
      title: 'Download or sync the confirmed schedule to personal or school calendars',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${calendarSyncSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Calendar destinations</h3>
            ${calendarDestinationHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Delivery flow</h3>
            <ul class="policy-list compact-policy-list">${calendarDeliveryFlowHtml}</ul>
          </div>
        </div>
        <div class="panel enrollment-panel-block">
          <h3>Supported handoff modes</h3>
          <ul class="policy-list compact-policy-list">${calendarDeliveryModeHtml}</ul>
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Auth and policy signals</h3>
            ${calendarAuthSignalHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Sync-state handling</h3>
            <ul class="policy-list compact-policy-list">${calendarSyncStateHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${calendarProviderStateHtml}
        </div>
        <section class="enrollment-summary-grid">
          ${calendarPayloadSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Payload fields</h3>
            ${calendarPayloadFieldHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Recurring pattern handling</h3>
            <ul class="policy-list compact-policy-list">${calendarRecurringPatternHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${calendarExceptionScenarioHtml}
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Cancel and resync rules</h3>
            <ul class="policy-list compact-policy-list">${calendarResyncRuleHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Sample published events</h3>
            <div class="catalog-grid compact-catalog-grid">
              ${sampleCalendarPayloadHtml}
            </div>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Rules and fallback',
      title: 'Validate schedules before automated submission',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Rules checks</h3>
            <ul class="policy-list compact-policy-list">${rulesEngineHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Typical outcomes</h3>
            <ul class="policy-list compact-policy-list">${rulesOutcomeHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderRulesEngineSection({
      sectionClass: 'enrollment-workspace-panel',
      blockClass: 'enrollment-panel-block',
      moduleKey: 'registration',
      title: 'Reusable registration rules engine',
      context: 'Apply deterministic schedule-validation rules against live instructional supply so option A, B, and C can be checked, submitted, and explained consistently.',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Rule builder',
      title: 'Author and preview registration automation rules',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${ruleBuilderSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Rule builder controls</h3>
            <p>Define ordered rules for eligibility, conflicts, fallback order, inventory handling, and SMS notifications so the AI can submit schedules safely on the student’s behalf.</p>
            <strong>Rule types</strong>
            ${ruleTypeHtml}
            <strong>Available fields</strong>
            ${ruleFieldHtml}
            <strong>Operators</strong>
            ${ruleOperatorHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Decision trace preview</h3>
            <p><strong>Student</strong> ${registrationWorkspaceModel.sampleDecisionTrace.applicant}</p>
            <p><strong>Matched rules</strong></p>
            ${renderPillRow(registrationWorkspaceModel.sampleDecisionTrace.matchedRules)}
            <p><strong>Final outcome</strong> ${registrationWorkspaceModel.sampleDecisionTrace.finalOutcome}</p>
            <ul class="policy-list compact-policy-list">${decisionTraceHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${authoredRuleHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Automation and inventory',
      title: 'Fallback submission, notifications, and downstream demand impact',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Request queue</h3>
            <ul class="policy-list compact-policy-list">${queueHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Schedule views</h3>
            <ul class="policy-list compact-policy-list">${scheduleViewHtml}</ul>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Schedule automation</h3>
            <ul class="policy-list compact-policy-list">${scheduleAutomationHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Supported class structures</h3>
            <div class="schedule-grid compact-schedule-grid">
              ${classTypeHtml}
            </div>
          </div>
        </div>
        <div class="panel enrollment-panel-block">
          <h3>Inventory behavior</h3>
          <ul class="policy-list compact-policy-list">${inventoryBehaviorHtml}</ul>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'enrollment-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power AI schedule building, orchestration, and student notifications',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'enrollment-workspace-panel',
      title: 'Schedule-building and submission questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderRecordsWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(recordsWorkspaceModel.recordSummary, 'records-summary-card', 'records-summary-label')
  const viewHtml = renderPillRow(recordsWorkspaceModel.recordViews)
  const signalHtml = renderPillRow(recordsWorkspaceModel.disclosureSignals)
  const queueHtml = renderListItems(recordsWorkspaceModel.recordQueues)
  const auditHtml = renderListItems(recordsWorkspaceModel.auditControls)
  const frameworkHtml = renderPillRow(privacyComplianceModel.frameworks.map((framework) => framework.label))
  const privacyCapabilityHtml = renderListItems(privacyComplianceModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Returning Student, Registrar',
  })

  return `
    <section class="domain-hero module-hero records-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="records-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel records-panel-block">
        <h3>Protected record views</h3>
        ${viewHtml}
      </div>
      <div class="panel records-panel-block">
        <h3>Disclosure and access signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'records-workspace-panel',
      eyebrow: 'Protected operations',
      title: 'Transcript, attendance, and grade-review queue',
      contentHtml: `
        <div class="panel records-panel-block">
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'records-workspace-panel',
      eyebrow: 'Disclosure discipline',
      title: 'FERPA-aware release and audit controls',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel records-panel-block">
            <h3>Applicable frameworks</h3>
            ${frameworkHtml}
            <p>${privacyComplianceModel.summary}</p>
          </div>
          <div class="panel records-panel-block">
            <h3>Control capabilities</h3>
            <ul class="policy-list compact-policy-list">${privacyCapabilityHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'records-workspace-panel',
      eyebrow: 'Audit posture',
      title: 'Traceability without breaking protected-record boundaries',
      contentHtml: `
        <div class="panel records-panel-block">
          <ul class="policy-list compact-policy-list">${auditHtml}</ul>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'records-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power records access, knowledge, and disclosure workflows',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'records-workspace-panel',
      title: 'Records and disclosure questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderAcademicsWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const progressHtml = renderMetricCards(academicsWorkspaceModel.progressSummary, 'academics-summary-card', 'academics-summary-label')
  const decisionHtml = renderListItems(academicsWorkspaceModel.decisionQuestions)
  const advisingQueueHtml = renderListItems(academicsWorkspaceModel.advisingQueues)
  const planningSignalHtml = renderPillRow(academicsWorkspaceModel.planningSignals)
  const advisingWorkflowSummaryHtml = renderMetricCards(academicsWorkspaceModel.advisingWorkflowSummary, 'academics-summary-card', 'academics-summary-label')
  const completionModelHtml = academicsWorkspaceModel.completionModels
    .map(
      (model) => `
        <article class="catalog-card">
          <h4>${model.label}</h4>
          <p>${model.description}</p>
        </article>
      `,
    )
    .join('')
  const learnerProgressViewHtml = renderListItems(academicsWorkspaceModel.learnerProgressViews)
  const planningPolicyHtml = renderListItems(academicsWorkspaceModel.planningPolicies)
  const educatorToolHtml = renderListItems(academicsWorkspaceModel.educatorTools)
  const catalogSignalHtml = renderListItems(academicsWorkspaceModel.catalogSignals)
  const catalogFacetHtml = renderPillRow(courseCatalogModel.searchFacets)
  const catalogAttributeHtml = renderPillRow(courseCatalogModel.sectionAttributes)
  const versioningHtml = renderListItems(courseCatalogModel.versioningPrinciples)
  const rulesEngineHtml = renderListItems(courseCatalogModel.rulesEngineChecks)
  const scheduleViewHtml = renderListItems(courseCatalogModel.scheduleViews)
  const classTypeHtml = renderClassTypeCards()
  const aiChannels = renderPillRow(aiInteractionModel.channels)
  const advisingModes = renderPillRow(advisingModel.modes)
  const advisingChannels = renderPillRow(advisingModel.channels)
  const advisingWorkflowSignalHtml = renderPillRow(academicsWorkspaceModel.advisingWorkflowSignals)
  const advisingAuthoringPromptHtml = renderListItems(academicsWorkspaceModel.advisingAuthoringPrompts)
  const advisingAiInferenceHtml = renderListItems(academicsWorkspaceModel.advisingAiInferences)
  const advisingBranchHtml = renderListItems(academicsWorkspaceModel.advisingBranches)
  const advisingSessionArtifactHtml = renderListItems(academicsWorkspaceModel.advisingSessionArtifacts)
  const advisingFollowupTimerHtml = renderListItems(academicsWorkspaceModel.advisingFollowupTimers)
  const advisingWorkflowStepHtml = academicsWorkspaceModel.advisingFlowSteps
    .map(
      (step) => `
        <article class="catalog-card">
          <h4>${step.label}</h4>
          <p><strong>${step.type}</strong></p>
          <p>${step.note}</p>
        </article>
      `,
    )
    .join('')
  const advisingWorkflowScenarioHtml = academicsWorkspaceModel.advisingWorkflowScenarios
    .map(
      (scenario) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${scenario.label}</h4>
            <span>${scenario.status}</span>
          </div>
          <p>${scenario.note}</p>
        </article>
      `,
    )
    .join('')
  const advisingExecutionHistoryHtml = academicsWorkspaceModel.advisingExecutionHistory
    .map(
      (entry) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${entry.step}</h4>
            <span>${entry.status}</span>
          </div>
          <p><strong>${entry.trigger}</strong></p>
          <p>${entry.detail}</p>
        </article>
      `,
    )
    .join('')
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Returning Student',
  })

  return `
    <section class="domain-hero module-hero academics-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="academics-summary-grid">
      ${progressHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel academics-panel-block">
        <h3>Student decision support</h3>
        <ul class="policy-list compact-policy-list">${decisionHtml}</ul>
      </div>
      <div class="panel academics-panel-block">
        <h3>Planning signals</h3>
        ${planningSignalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'academics-workspace-panel',
      eyebrow: 'Completion design',
      title: 'Configurable planning and progress models',
      contentHtml: `
        <div class="catalog-grid compact-catalog-grid">
          ${completionModelHtml}
        </div>
        <div class="info-grid module-grid">
          <div class="panel academics-panel-block">
            <h3>Progress behavior</h3>
            <ul class="policy-list compact-policy-list">${learnerProgressViewHtml}</ul>
          </div>
          <div class="panel academics-panel-block">
            <h3>Planning rules</h3>
            <ul class="policy-list compact-policy-list">${planningPolicyHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderRulesEngineSection({
      sectionClass: 'academics-workspace-panel',
      blockClass: 'academics-panel-block',
      moduleKey: 'academics',
      title: 'Reusable progress-resolution engine',
      context: 'Resolve student progress using the same ordered-rule approach, but aim it at requirement satisfaction, eligibility, and intervention triggers instead of pricing.',
    })}

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Catalog architecture</p>
          <h3>Searchable, expandable, and version-safe course supply</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Search and section facets</h3>
          ${catalogFacetHtml}
          ${catalogAttributeHtml}
        </div>
        <div class="panel academics-panel-block">
          <h3>Versioning principles</h3>
          <ul class="policy-list compact-policy-list">${versioningHtml}</ul>
        </div>
      </div>
      <div class="panel academics-panel-block">
        <h3>Catalog behavior signals</h3>
        <ul class="policy-list compact-policy-list">${catalogSignalHtml}</ul>
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Advising model</p>
          <h3>Advisor-led and self-service planning</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Advising channels</h3>
          <p>${item.advisingContext.emphasis}</p>
          ${advisingModes}
          ${advisingChannels}
        </div>
        <div class="panel academics-panel-block">
          <h3>Advising queue</h3>
          <ul class="policy-list compact-policy-list">${advisingQueueHtml}</ul>
        </div>
      </div>
      <section class="academics-summary-grid">
        ${advisingWorkflowSummaryHtml}
      </section>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Advising workflow signals</h3>
          ${advisingWorkflowSignalHtml}
        </div>
        <div class="panel academics-panel-block">
          <h3>Author in plain English</h3>
          <ul class="policy-list compact-policy-list">${advisingAuthoringPromptHtml}</ul>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>What AI should infer</h3>
          <ul class="policy-list compact-policy-list">${advisingAiInferenceHtml}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>Branch logic</h3>
          <ul class="policy-list compact-policy-list">${advisingBranchHtml}</ul>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${advisingWorkflowStepHtml}
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Session artifacts</h3>
          <ul class="policy-list compact-policy-list">${advisingSessionArtifactHtml}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>Follow-up timing</h3>
          <ul class="policy-list compact-policy-list">${advisingFollowupTimerHtml}</ul>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Execution history preview</h3>
          <div class="catalog-grid compact-catalog-grid">
            ${advisingExecutionHistoryHtml}
          </div>
        </div>
        <div class="panel academics-panel-block">
          <h3>Common workflow outcomes</h3>
          <div class="catalog-grid compact-catalog-grid">
            ${advisingWorkflowScenarioHtml}
          </div>
        </div>
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Instructional supply</p>
          <h3>Dynamic schedules, rooms, and section fit</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <p>${item.schedulingContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${scheduleViewHtml}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>Rules engine before seat assignment</h3>
          <ul class="policy-list compact-policy-list">${rulesEngineHtml}</ul>
        </div>
      </div>
      <div class="panel academics-panel-block">
        <h3>Supported class structures</h3>
        <div class="schedule-grid compact-schedule-grid">
          ${classTypeHtml}
        </div>
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Educator support</p>
          <h3>Teaching and student communication tools</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Faculty assistance</h3>
          <p>${item.educatorContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${educatorToolHtml}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>AI and self-service</h3>
          ${aiChannels}
          <ul class="policy-list compact-policy-list">${aiInteractionModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')}</ul>
        </div>
      </div>
    </section>

    ${renderModuleProjectSection({
      sectionClass: 'academics-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power the catalog, advising, and classroom experience',
    })}

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Points of view</p>
          <h3>Planning and advising questions</h3>
        </div>
      </div>
      <div class="pov-grid compact-pov-grid">
        ${renderPointOfViewCards(item.pointOfViews)}
      </div>
    </section>
  `
}

const renderProgramsWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(programsWorkspaceModel.portfolioSummary, 'programs-summary-card', 'programs-summary-label')
  const templateSummaryHtml = renderMetricCards(programsWorkspaceModel.templateSummary, 'programs-summary-card', 'programs-summary-label')
  const governanceModeHtml = renderPillRow(programsWorkspaceModel.governanceModes)
  const portfolioSignalHtml = renderPillRow(programsWorkspaceModel.portfolioSignals)
  const completionFrameworkHtml = renderPillRow(programsWorkspaceModel.completionFrameworks)
  const queueHtml = renderListItems(programsWorkspaceModel.governanceQueues)
  const completionGovernanceHtml = renderListItems(programsWorkspaceModel.completionGovernance)
  const templateBuildingBlockHtml = programsWorkspaceModel.templateBuildingBlocks
    .map(
      (block) => `
        <article class="catalog-card">
          <h4>${block.label}</h4>
          <p>${block.description}</p>
        </article>
      `,
    )
    .join('')
  const templateRuleSetHtml = renderListItems(programsWorkspaceModel.templateRuleSets)
  const requirementExampleHtml = renderListItems(programsWorkspaceModel.requirementGroupExamples)
  const accreditationHtml = renderListItems(programsWorkspaceModel.accreditationControls)
  const classTypeHtml = renderClassTypeCards()
  const scheduleConstraintHtml = renderListItems(schedulingModel.schedulingConstraints)
  const scheduleViewHtml = renderListItems(courseCatalogModel.scheduleViews)
  const versioningHtml = renderListItems(courseCatalogModel.versioningPrinciples)
  const educatorCapabilityHtml = renderListItems(educatorSupportModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Provost, Academic Advisor',
  })

  return `
    <section class="domain-hero module-hero programs-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="programs-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel programs-panel-block">
        <h3>Program governance modes</h3>
        <p>${item.educatorContext.emphasis}</p>
        ${governanceModeHtml}
      </div>
      <div class="panel programs-panel-block">
        <h3>Portfolio and quality signals</h3>
        ${portfolioSignalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'programs-workspace-panel',
      eyebrow: 'Portfolio governance',
      title: 'Curriculum, accreditation, and intervention queue',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel programs-panel-block">
            <h3>Governance queue</h3>
            <ul class="policy-list compact-policy-list">${queueHtml}</ul>
          </div>
          <div class="panel programs-panel-block">
            <h3>Completion frameworks</h3>
            ${completionFrameworkHtml}
            <ul class="policy-list compact-policy-list">${completionGovernanceHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'programs-workspace-panel',
      eyebrow: 'Program templates',
      title: 'Configure requirement groups, evidence, and completion rules',
      contentHtml: `
        <section class="programs-summary-grid">
          ${templateSummaryHtml}
        </section>
        <div class="catalog-grid compact-catalog-grid">
          ${templateBuildingBlockHtml}
        </div>
        <div class="info-grid module-grid">
          <div class="panel programs-panel-block">
            <h3>Rule behavior</h3>
            <ul class="policy-list compact-policy-list">${templateRuleSetHtml}</ul>
          </div>
          <div class="panel programs-panel-block">
            <h3>Requirement examples</h3>
            <ul class="policy-list compact-policy-list">${requirementExampleHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderRulesEngineSection({
      sectionClass: 'programs-workspace-panel',
      blockClass: 'programs-panel-block',
      moduleKey: 'programs',
      title: 'Reusable template rule engine',
      context: 'Program templates should compile into executable rule sets so records, advising, and registration all resolve the same completion logic from one source.',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'programs-workspace-panel',
      eyebrow: 'Academic structure',
      title: 'Sequencing, scheduling fit, and catalog discipline',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel programs-panel-block">
            <h3>Scheduling constraints</h3>
            <p>${item.schedulingContext.emphasis}</p>
            <ul class="policy-list compact-policy-list">${scheduleConstraintHtml}</ul>
          </div>
          <div class="panel programs-panel-block">
            <h3>Version-safe publishing</h3>
            <ul class="policy-list compact-policy-list">${versioningHtml}</ul>
          </div>
        </div>
        <div class="panel programs-panel-block">
          <h3>Supported class structures</h3>
          <div class="schedule-grid compact-schedule-grid">
            ${classTypeHtml}
          </div>
          <ul class="policy-list compact-policy-list">${scheduleViewHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'programs-workspace-panel',
      eyebrow: 'Quality and evidence',
      title: 'Accreditation, pedagogy, and learning outcomes',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel programs-panel-block">
            <h3>Accreditation controls</h3>
            <ul class="policy-list compact-policy-list">${accreditationHtml}</ul>
          </div>
          <div class="panel programs-panel-block">
            <h3>Educator support</h3>
            <ul class="policy-list compact-policy-list">${educatorCapabilityHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'programs-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power curriculum, evidence, and program governance',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'programs-workspace-panel',
      title: 'Program owner and advisor questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderPeopleWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(peopleWorkspaceModel.peopleSummary, 'people-summary-card', 'people-summary-label')
  const adminModeHtml = renderPillRow(peopleWorkspaceModel.adminModes)
  const assignmentSignalHtml = renderPillRow(peopleWorkspaceModel.assignmentSignals)
  const queueHtml = renderListItems(peopleWorkspaceModel.workQueues)
  const controlHtml = renderListItems(peopleWorkspaceModel.controlPoints)
  const roleListHtml = Object.entries(roleProfiles)
    .map(([role, profile]) => `<span class="role-pill role-${role}">${profile.label}</span>`)
    .join('')
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Academic Advisor, Registrar, Provost',
  })

  return `
    <section class="domain-hero module-hero people-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="people-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel people-panel-block">
        <h3>Administrative modes</h3>
        ${adminModeHtml}
      </div>
      <div class="panel people-panel-block">
        <h3>Assignment and governance signals</h3>
        ${assignmentSignalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'people-workspace-panel',
      eyebrow: 'Role model',
      title: 'Roles, affiliations, and visible identity contexts',
      contentHtml: `
        <div class="panel people-panel-block">
          <div class="award-pill-row">${roleListHtml}</div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'people-workspace-panel',
      eyebrow: 'Organization topology',
      title: 'Person-to-organization relationships and inheritance',
      contentHtml: `
        <p class="topology-summary">${organizationTopology.summary}</p>
        <div class="topology-grid">
          <div class="topology-tree-wrap">
            <ul class="topology-tree">
              ${renderTopologyTree(organizationTopology.hierarchy)}
            </ul>
          </div>
          <div class="relationship-grid compact-relationship-grid">
            ${renderRelationshipModes()}
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'people-workspace-panel',
      eyebrow: 'Administrative queue',
      title: 'Assignments, conflicts, and access reviews',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel people-panel-block">
            <h3>Current work queue</h3>
            <ul class="policy-list compact-policy-list">${queueHtml}</ul>
          </div>
          <div class="panel people-panel-block">
            <h3>Control points</h3>
            <ul class="policy-list compact-policy-list">${controlHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'people-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power role assignment and identity governance',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'people-workspace-panel',
      title: 'Identity and role-governance questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderOperationsWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(operationsWorkspaceModel.operationsSummary, 'operations-summary-card', 'operations-summary-label')
  const operatingModeHtml = renderPillRow(operationsWorkspaceModel.operatingModes)
  const constraintSignalHtml = renderPillRow(operationsWorkspaceModel.constraintSignals)
  const queueHtml = renderListItems(operationsWorkspaceModel.workQueues)
  const controlHtml = renderListItems(operationsWorkspaceModel.serviceControls)
  const scheduleConstraintHtml = renderListItems(schedulingModel.schedulingConstraints)
  const scheduleLocationHtml = renderPillRow(schedulingModel.locationTypes)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Registrar, Resident Advisor',
  })

  return `
    <section class="domain-hero module-hero operations-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="operations-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel operations-panel-block">
        <h3>Operating modes</h3>
        <p>${item.operationsContext.emphasis}</p>
        ${operatingModeHtml}
      </div>
      <div class="panel operations-panel-block">
        <h3>Constraint and service signals</h3>
        ${constraintSignalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'operations-workspace-panel',
      eyebrow: 'Work management',
      title: 'Scheduling, facilities, and service queue',
      contentHtml: `
        <div class="panel operations-panel-block">
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'operations-workspace-panel',
      eyebrow: 'Scheduling and space',
      title: 'Space, calendar, and delivery constraints',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel operations-panel-block">
            <h3>Scheduling constraints</h3>
            <ul class="policy-list compact-policy-list">${scheduleConstraintHtml}</ul>
          </div>
          <div class="panel operations-panel-block">
            <h3>Operational footprint</h3>
            ${scheduleLocationHtml}
            <ul class="policy-list compact-policy-list">${schedulingModel.calendarDimensions.map((dimension) => `<li>${dimension}</li>`).join('')}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'operations-workspace-panel',
      eyebrow: 'Execution controls',
      title: 'Ownership, escalation, and budget-aware service delivery',
      contentHtml: `
        <div class="panel operations-panel-block">
          <ul class="policy-list compact-policy-list">${controlHtml}</ul>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'operations-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power scheduling, facilities, and operational coordination',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'operations-workspace-panel',
      title: 'Operations and service questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderSupportWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(supportWorkspaceModel.intakeSummary, 'support-summary-card', 'support-summary-label')
  const modeHtml = renderPillRow(supportWorkspaceModel.intakeModes)
  const signalHtml = renderPillRow(supportWorkspaceModel.routingSignals)
  const queueHtml = renderListItems(supportWorkspaceModel.supportQueues)
  const continuityHtml = renderListItems(supportWorkspaceModel.continuityControls)
  const channelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Returning Student, School Nurse, Resident Advisor',
  })

  return `
    <section class="domain-hero module-hero support-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="support-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel support-panel-block">
        <h3>Intake and handoff modes</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${modeHtml}
      </div>
      <div class="panel support-panel-block">
        <h3>Routing and continuity signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'support-workspace-panel',
      eyebrow: 'Case flow',
      title: 'Triage, specialist routing, and follow-up queue',
      contentHtml: `
        <div class="panel support-panel-block">
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'support-workspace-panel',
      eyebrow: 'Conversation stack',
      title: 'Channel coverage, memory, and guided help',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel support-panel-block">
            <h3>Supported channels</h3>
            ${channelHtml}
          </div>
          <div class="panel support-panel-block">
            <h3>AI behaviors</h3>
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'support-workspace-panel',
      eyebrow: 'Knowledge and continuity',
      title: 'Institutional memory across sessions and teams',
      contentHtml: `
        <div class="panel support-panel-block">
          <ul class="policy-list compact-policy-list">${continuityHtml}</ul>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'support-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power support intake, knowledge, and orchestration',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'support-workspace-panel',
      title: 'Student and care-team questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderStudentHealthWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const careSummaryHtml = renderMetricCards(studentHealthWorkspaceModel.careSummary, 'health-summary-card', 'health-summary-label')
  const queueHtml = renderListItems(studentHealthWorkspaceModel.careQueues)
  const signalHtml = renderPillRow(studentHealthWorkspaceModel.careSignals)
  const modeHtml = renderPillRow(studentHealthWorkspaceModel.visitModes)
  const privacyHtml = renderListItems(studentHealthWorkspaceModel.privacyControls)
  const frameworkHtml = renderPillRow(privacyComplianceModel.frameworks.map((framework) => framework.label))
  const advisingChannelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Returning Student, School Nurse',
  })

  return `
    <section class="domain-hero module-hero health-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="health-summary-grid">
      ${careSummaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel health-panel-block">
        <h3>Care delivery modes</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${modeHtml}
      </div>
      <div class="panel health-panel-block">
        <h3>Risk and continuity signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'health-workspace-panel',
      eyebrow: 'Clinical operations',
      title: 'Triage and follow-up queue',
      contentHtml: `
        <div class="panel health-panel-block">
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'health-workspace-panel',
      eyebrow: 'Protected records',
      title: 'HIPAA, FERPA, and privacy handling',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel health-panel-block">
            <h3>Applicable frameworks</h3>
            ${frameworkHtml}
            <p>${privacyComplianceModel.summary}</p>
          </div>
          <div class="panel health-panel-block">
            <h3>Privacy controls</h3>
            <ul class="policy-list compact-policy-list">${privacyHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'health-workspace-panel',
      eyebrow: 'AI and outreach',
      title: 'Guided support without overexposure',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel health-panel-block">
            <h3>Allowed channels</h3>
            ${advisingChannelHtml}
          </div>
          <div class="panel health-panel-block">
            <h3>AI behaviors</h3>
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'health-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power protected outreach and care coordination',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'health-workspace-panel',
      title: 'Student and clinical questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderSafetyWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(safetyWorkspaceModel.responseSummary, 'safety-summary-card', 'safety-summary-label')
  const queueHtml = renderListItems(safetyWorkspaceModel.incidentQueues)
  const modeHtml = renderPillRow(safetyWorkspaceModel.responseModes)
  const signalHtml = renderPillRow(safetyWorkspaceModel.safetySignals)
  const privacyHtml = renderListItems(safetyWorkspaceModel.privacyControls)
  const frameworkHtml = renderPillRow(privacyComplianceModel.frameworks.map((framework) => framework.label))
  const integrationHtml = renderPillRow(['Badge systems', 'Door access', 'Residence systems', 'Student Health', 'Facilities', 'Mass notifications'])
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'School Nurse, Resident Advisor, Registrar',
  })

  return `
    <section class="domain-hero module-hero safety-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="safety-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel safety-panel-block">
        <h3>Response modes</h3>
        <p>${item.operationsContext.emphasis}</p>
        ${modeHtml}
      </div>
      <div class="panel safety-panel-block">
        <h3>Response signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'safety-workspace-panel',
      eyebrow: 'Incident response',
      title: 'Dispatch and follow-up queue',
      contentHtml: `
        <div class="panel safety-panel-block">
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'safety-workspace-panel',
      eyebrow: 'Controlled information sharing',
      title: 'Privacy and disclosure discipline',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel safety-panel-block">
            <h3>Applicable privacy posture</h3>
            <p>${privacyComplianceModel.summary}</p>
            ${frameworkHtml}
          </div>
          <div class="panel safety-panel-block">
            <h3>Control points</h3>
            <ul class="policy-list compact-policy-list">${privacyHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'safety-workspace-panel',
      eyebrow: 'Platform integrations',
      title: 'Access, facilities, and student support links',
      contentHtml: `
        ${integrationHtml}
        <p class="platform-summary">${integrationModel.summary}</p>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'safety-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power external safety and response coordination',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'safety-workspace-panel',
      title: 'Safety and response questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderDormWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(dormWorkspaceModel.housingSummary, 'dorm-summary-card', 'dorm-summary-label')
  const queueHtml = renderListItems(dormWorkspaceModel.housingQueues)
  const signalHtml = renderPillRow(dormWorkspaceModel.housingSignals)
  const modeHtml = renderPillRow(dormWorkspaceModel.housingModes)
  const serviceHtml = renderPillRow(dormWorkspaceModel.connectedServices)
  const advisingChannelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Returning Student, Resident Advisor',
  })

  return `
    <section class="domain-hero module-hero dorm-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="dorm-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel dorm-panel-block">
        <h3>Housing modes</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${modeHtml}
      </div>
      <div class="panel dorm-panel-block">
        <h3>Occupancy and support signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'dorm-workspace-panel',
      eyebrow: 'Housing operations',
      title: 'Assignments and resident queue',
      contentHtml: `
        <div class="panel dorm-panel-block">
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'dorm-workspace-panel',
      eyebrow: 'Connected campus services',
      title: 'Residence life integration points',
      contentHtml: `
        ${serviceHtml}
        <p class="platform-summary">${integrationModel.summary}</p>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'dorm-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power room, map, and resident support workflows',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'dorm-workspace-panel',
      eyebrow: 'Student and resident support',
      title: 'Self-service and guided follow-up',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel dorm-panel-block">
            <h3>Interaction channels</h3>
            ${advisingChannelHtml}
          </div>
          <div class="panel dorm-panel-block">
            <h3>AI behaviors</h3>
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderPointOfViewSection({
      sectionClass: 'dorm-workspace-panel',
      title: 'Housing and residence questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderFoodPlanWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(foodPlanWorkspaceModel.mealSummary, 'food-summary-card', 'food-summary-label')
  const planHtml = renderPillRow(foodPlanWorkspaceModel.planTypes)
  const signalHtml = renderPillRow(foodPlanWorkspaceModel.serviceSignals)
  const queueHtml = renderListItems(foodPlanWorkspaceModel.serviceQueues)
  const serviceHtml = renderPillRow(foodPlanWorkspaceModel.connectedServices)
  const advisingChannelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Returning Student, Resident Advisor',
  })

  return `
    <section class="domain-hero module-hero food-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="food-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel food-panel-block">
        <h3>Meal-plan choices</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${planHtml}
      </div>
      <div class="panel food-panel-block">
        <h3>Usage and service signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'food-workspace-panel',
      eyebrow: 'Dining operations',
      title: 'Plan and exception queue',
      contentHtml: `
        <div class="panel food-panel-block">
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'food-workspace-panel',
      eyebrow: 'Connected campus services',
      title: 'Dining integration points',
      contentHtml: `
        ${serviceHtml}
        <p class="platform-summary">${integrationModel.summary}</p>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'food-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power dining support and campus integrations',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'food-workspace-panel',
      eyebrow: 'Student support',
      title: 'Self-service and guided follow-up',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel food-panel-block">
            <h3>Interaction channels</h3>
            ${advisingChannelHtml}
          </div>
          <div class="panel food-panel-block">
            <h3>AI behaviors</h3>
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderPointOfViewSection({
      sectionClass: 'food-workspace-panel',
      title: 'Dining and meal-plan questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderStudentIdWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(studentIdWorkspaceModel.identitySummary, 'id-summary-card', 'id-summary-label')
  const credentialHtml = renderPillRow(studentIdWorkspaceModel.credentialTypes)
  const signalHtml = renderPillRow(studentIdWorkspaceModel.entitlementSignals)
  const queueHtml = renderListItems(studentIdWorkspaceModel.supportQueues)
  const serviceHtml = renderPillRow(studentIdWorkspaceModel.connectedServices)
  const frameworkHtml = renderPillRow(privacyComplianceModel.frameworks.map((framework) => framework.label))
  const advisingChannelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Returning Student, Resident Advisor',
  })

  return `
    <section class="domain-hero module-hero id-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="id-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel id-panel-block">
        <h3>Credential types</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${credentialHtml}
      </div>
      <div class="panel id-panel-block">
        <h3>Entitlement signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'id-workspace-panel',
      eyebrow: 'Identity operations',
      title: 'Provisioning and replacement queue',
      contentHtml: `
        <div class="panel id-panel-block">
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'id-workspace-panel',
      eyebrow: 'Connected campus services',
      title: 'Identity integration points',
      contentHtml: `
        ${serviceHtml}
        <p class="platform-summary">${integrationModel.summary}</p>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'id-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power identity and external system coordination',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'id-workspace-panel',
      eyebrow: 'Protected access',
      title: 'Identity, disclosure, and audit discipline',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel id-panel-block">
            <h3>Privacy posture</h3>
            <p>${privacyComplianceModel.summary}</p>
            ${frameworkHtml}
          </div>
          <div class="panel id-panel-block">
            <h3>AI and support channels</h3>
            ${advisingChannelHtml}
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderPointOfViewSection({
      sectionClass: 'id-workspace-panel',
      title: 'Identity and access questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderParkingWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(parkingWorkspaceModel.parkingSummary, 'parking-summary-card', 'parking-summary-label')
  const permitHtml = renderPillRow(parkingWorkspaceModel.permitTypes)
  const signalHtml = renderPillRow(parkingWorkspaceModel.parkingSignals)
  const queueHtml = renderListItems(parkingWorkspaceModel.parkingQueues)
  const serviceHtml = renderPillRow(parkingWorkspaceModel.connectedServices)
  const frameworkHtml = renderPillRow(privacyComplianceModel.frameworks.map((framework) => framework.label))
  const advisingChannelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Returning Student, Resident Advisor',
  })

  return `
    <section class="domain-hero module-hero parking-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="parking-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel parking-panel-block">
        <h3>Permit types</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${permitHtml}
      </div>
      <div class="panel parking-panel-block">
        <h3>Capacity and access signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'parking-workspace-panel',
      eyebrow: 'Parking operations',
      title: 'Permit and citation queue',
      contentHtml: `
        <div class="panel parking-panel-block">
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'parking-workspace-panel',
      eyebrow: 'Connected campus services',
      title: 'Parking integration points',
      contentHtml: `
        ${serviceHtml}
        <p class="platform-summary">${integrationModel.summary}</p>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'parking-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power transport, parking, and mobile access',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'parking-workspace-panel',
      eyebrow: 'Protected handling',
      title: 'Identity, billing, and enforcement discipline',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel parking-panel-block">
            <h3>Privacy posture</h3>
            <p>${privacyComplianceModel.summary}</p>
            ${frameworkHtml}
          </div>
          <div class="panel parking-panel-block">
            <h3>AI and support channels</h3>
            ${advisingChannelHtml}
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderPointOfViewSection({
      sectionClass: 'parking-workspace-panel',
      title: 'Parking and access questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const WORKSPACE_RENDERERS = {
  admissions: renderAdmissionsWorkspace,
  enrollment: renderEnrollmentWorkspace,
  registration: renderRegistrationWorkspace,
  finances: renderFinanceWorkspace,
  academics: renderAcademicsWorkspace,
  people: renderPeopleWorkspace,
  programs: renderProgramsWorkspace,
  operations: renderOperationsWorkspace,
  records: renderRecordsWorkspace,
  support: renderSupportWorkspace,
  'student-health': renderStudentHealthWorkspace,
  safety: renderSafetyWorkspace,
  dorms: renderDormWorkspace,
  'food-plans': renderFoodPlanWorkspace,
  'student-id': renderStudentIdWorkspace,
  parking: renderParkingWorkspace,
}

const renderOverview = () => {
  const user = getActiveUser()
  const roadmapHtml = projectRoadmap
    .map(
      (item) => `
        <article class="roadmap-card">
          <div class="roadmap-meta">${item.status}</div>
          <h3>${item.title}</h3>
          <p>${item.summary}</p>
        </article>
      `,
    )
    .join('')

  const policyHtml = securityPolicies
    .map((policy) => `<li>${policy}</li>`)
    .join('')

  const conceptHtml = sharedUiConcepts
    .map(
      (concept) => `
        <article class="concept-card">
          <h4>${concept.title}</h4>
          <p>${concept.summary}</p>
        </article>
      `,
    )
    .join('')

  const objectHtml = renderObjectCards(['person', 'organization'])
  const serviceHtml = renderServiceModel()
  const awardsHtml = awardTypes.map((award) => `<span class="award-pill">${award}</span>`).join('')
  const fundingHtml = renderFundingCards()
  const paymentMethodHtml = financeModel.paymentMethods
    .map((method) => `<span class="payment-pill">${method}</span>`)
    .join('')
  const classTypeHtml = renderClassTypeCards()
  const constraintHtml = schedulingModel.schedulingConstraints
    .map((constraint) => `<li>${constraint}</li>`)
    .join('')
  const locationHtml = schedulingModel.locationTypes
    .map((location) => `<span class="payment-pill">${location}</span>`)
    .join('')
  const studentPointOfViewHtml = renderPointOfViewCards(['applicant', 'new-student', 'returning-student'])
  const staffPointOfViewHtml = renderPointOfViewCards([
    'academic-advisor',
    'provost',
    'school-nurse',
    'registrar',
    'resident-advisor',
  ])
  const aiCapabilityHtml = renderAiCapabilityCards()
  const aiChannelHtml = aiInteractionModel.channels
    .map((channel) => `<span class="payment-pill">${channel}</span>`)
    .join('')
  const aiPatternHtml = aiInteractionModel.patterns.map((pattern) => `<li>${pattern}</li>`).join('')
  const revenueGoalHtml = renderSimpleCards(institutionalStrategyModel.revenueGoals, 'strategy-card')
  const instructionalGoalHtml = renderSimpleCards(institutionalStrategyModel.instructionalGoals, 'strategy-card')
  const opsDomainHtml = renderSimpleCards(institutionalStrategyModel.operationsDomains, 'strategy-card')
  const advisingChannelHtml = advisingModel.channels.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')
  const advisingModeHtml = advisingModel.modes.map((mode) => `<span class="payment-pill">${mode}</span>`).join('')
  const advisingCapabilityHtml = advisingModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')
  const educatorCapabilityHtml = educatorSupportModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')
  const moduleCatalogHtml = renderModuleCatalog()
  const integrationTypeHtml = integrationModel.integrationTypes.map((type) => `<span class="payment-pill">${type}</span>`).join('')
  const integrationPrincipleHtml = integrationModel.principles.map((principle) => `<li>${principle}</li>`).join('')
  const integrationProjectHtml = integrationModel.supportProjects
    .map(
      (project) => `
        <article class="catalog-card">
          <h4>${project.name}</h4>
          <p><strong>${project.role}</strong></p>
          <p>${project.summary}</p>
          <div class="award-pill-row">${project.modules.map((module) => `<span class="payment-pill">${module}</span>`).join('')}</div>
        </article>
      `,
    )
    .join('')
  const globalCapabilityHtml = renderSimpleCards(globalPlatformModel.capabilities, 'strategy-card')
  const globalDimensionHtml = globalPlatformModel.localizationDimensions.map((dimension) => `<span class="payment-pill">${dimension}</span>`).join('')
  const globalScenarioHtml = globalPlatformModel.operatingScenarios.map((scenario) => `<li>${scenario}</li>`).join('')
  const privacyFrameworkHtml = privacyComplianceModel.frameworks
    .map(
      (framework) => `
        <article class="catalog-card">
          <h4>${framework.label}</h4>
          <p>${framework.focus}</p>
        </article>
      `,
    )
    .join('')
  const privacyCapabilityHtml = privacyComplianceModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')
  const privacyRiskHtml = privacyComplianceModel.highRiskAreas.map((area) => `<span class="payment-pill">${area}</span>`).join('')

  return `
    <section class="hero-panel">
      <div class="hero-copy">
        <p class="eyebrow accent">Student + Institution</p>
        <h3>One shell, many identities</h3>
        <p>
          The opening portal adapts to guest, recruit, enrollee, student, staff, and educator contexts while preserving role boundaries and operational safety.
        </p>
      </div>
      <div class="hero-stat-grid">
        <div class="stat-box">
          <span>Active roles</span>
          <strong>${user.roles.length}</strong>
        </div>
        <div class="stat-box">
          <span>Status</span>
          <strong>${user.status.studyLoad}</strong>
        </div>
        <div class="stat-box">
          <span>Work-study</span>
          <strong>${user.status.workStudy ? 'Yes' : 'No'}</strong>
        </div>
      </div>
    </section>

    <section class="info-grid">
      <div class="panel">
        <h3>Security posture</h3>
        <ul class="policy-list">
          ${policyHtml}
        </ul>
      </div>
      <div class="panel">
        <h3>Current access summary</h3>
        <dl class="summary-list">
          <div>
            <dt>Financial aid</dt>
            <dd>${user.status.financialAid}</dd>
          </div>
          <div>
            <dt>Role overlap</dt>
            <dd>${user.roles.includes('staff') && user.roles.includes('student-part') ? 'Staff + Part-time student' : 'Single primary role'}</dd>
          </div>
          <div>
            <dt>Segregation check</dt>
            <dd>Self-grade override blocked</dd>
          </div>
        </dl>
      </div>
    </section>

    <section class="roadmap">
      <div class="section-heading">
        <p class="eyebrow">Roadmap</p>
        <h3>Subproject scaffolding</h3>
      </div>
      <div class="roadmap-grid">
        ${roadmapHtml}
      </div>
    </section>

    <section class="workspace-principles">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Experience model</p>
          <h3>Shared concepts, local workspaces</h3>
        </div>
      </div>
      <div class="concept-grid">
        ${conceptHtml}
      </div>
      <div class="object-grid">
        ${objectHtml}
      </div>
    </section>

    <section class="panel value-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Service model</p>
          <h3>Provider, customer, employee, outcome</h3>
        </div>
      </div>
      <div class="service-grid">
        ${serviceHtml}
      </div>
      <div class="award-strip">
        <strong>Rule-based outcomes</strong>
        <div class="award-pill-row">${awardsHtml}</div>
      </div>
    </section>

    <section class="panel finance-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Funding model</p>
          <h3>How students pay</h3>
        </div>
      </div>
      <div class="finance-grid">
        ${fundingHtml}
      </div>
      <div class="award-strip">
        <strong>Payment methods</strong>
        <div class="award-pill-row">${paymentMethodHtml}</div>
      </div>
    </section>

    <section class="panel schedule-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Scheduling model</p>
          <h3>How institutions offer classes</h3>
        </div>
      </div>
      <div class="schedule-grid">
        ${classTypeHtml}
      </div>
      <div class="info-grid module-grid">
        <div class="panel schedule-subpanel">
          <h3>Scheduling constraints</h3>
          <ul class="policy-list compact-policy-list">${constraintHtml}</ul>
        </div>
        <div class="panel schedule-subpanel">
          <h3>Locations and calendar</h3>
          <div class="award-pill-row">${locationHtml}</div>
          <ul class="policy-list compact-policy-list">
            ${schedulingModel.calendarDimensions.map((dimension) => `<li>${dimension}</li>`).join('')}
          </ul>
        </div>
      </div>
    </section>

    <section class="panel pov-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Points of view</p>
          <h3>Questions differ by audience</h3>
        </div>
      </div>
      <div class="pov-section">
        <strong>Student and applicant perspectives</strong>
        <div class="pov-grid">${studentPointOfViewHtml}</div>
      </div>
      <div class="pov-section">
        <strong>Employee and operator perspectives</strong>
        <div class="pov-grid">${staffPointOfViewHtml}</div>
      </div>
    </section>

    <section class="panel ai-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">AI interaction model</p>
          <h3>UI-forward, conversational by default</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel ai-subpanel">
          <h3>${aiInteractionModel.studentExperience.label}</h3>
          <p>${aiInteractionModel.studentExperience.summary}</p>
          <div class="award-pill-row">${aiChannelHtml}</div>
        </div>
        <div class="panel ai-subpanel">
          <h3>Interaction patterns</h3>
          <ul class="policy-list compact-policy-list">${aiPatternHtml}</ul>
        </div>
      </div>
      <div class="ai-grid">
        ${aiCapabilityHtml}
      </div>
    </section>

    <section class="panel strategy-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Institutional objectives</p>
          <h3>Revenue, quality, and service operations</h3>
        </div>
      </div>
      <div class="strategy-section">
        <strong>Enrollment and revenue</strong>
        <div class="strategy-grid">${revenueGoalHtml}</div>
      </div>
      <div class="strategy-section">
        <strong>Instruction and progress</strong>
        <div class="strategy-grid">${instructionalGoalHtml}</div>
      </div>
      <div class="strategy-section">
        <strong>Finance and operations</strong>
        <div class="strategy-grid">${opsDomainHtml}</div>
      </div>
    </section>

    <section class="panel strategy-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Advising model</p>
          <h3>Advisor-led and self-service support</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel strategy-subpanel">
          <h3>Modes and channels</h3>
          <div class="award-pill-row">${advisingModeHtml}</div>
          <div class="award-pill-row">${advisingChannelHtml}</div>
        </div>
        <div class="panel strategy-subpanel">
          <h3>Session continuity</h3>
          <ul class="policy-list compact-policy-list">${advisingCapabilityHtml}</ul>
        </div>
      </div>
      <div class="panel strategy-subpanel">
        <h3>Educator assistance</h3>
        <ul class="policy-list compact-policy-list">${educatorCapabilityHtml}</ul>
      </div>
    </section>

    <section class="panel platform-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Platform scope</p>
          <h3>Roughly thirty institutional modules</h3>
        </div>
      </div>
      <div class="catalog-grid">
        ${moduleCatalogHtml}
      </div>
    </section>

    <section class="panel platform-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Integration fabric</p>
          <h3>Bespoke application integration is critical</h3>
        </div>
      </div>
      <p class="platform-summary">${integrationModel.summary}</p>
      <div class="award-pill-row">${integrationTypeHtml}</div>
      <ul class="policy-list">${integrationPrincipleHtml}</ul>
      <div class="catalog-grid compact-catalog-grid">
        ${integrationProjectHtml}
      </div>
    </section>

    <section class="panel platform-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Global readiness</p>
          <h3>Worldwide use by design</h3>
        </div>
      </div>
      <p class="platform-summary">${globalPlatformModel.summary}</p>
      <div class="strategy-grid">
        ${globalCapabilityHtml}
      </div>
      <div class="award-pill-row">${globalDimensionHtml}</div>
      <ul class="policy-list">${globalScenarioHtml}</ul>
    </section>

    <section class="panel platform-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Privacy and compliance</p>
          <h3>FERPA, HIPAA, and DPR-ready student systems</h3>
        </div>
      </div>
      <p class="platform-summary">${privacyComplianceModel.summary}</p>
      <div class="catalog-grid compact-catalog-grid">
        ${privacyFrameworkHtml}
      </div>
      <ul class="policy-list">${privacyCapabilityHtml}</ul>
      <div class="award-pill-row">${privacyRiskHtml}</div>
    </section>
  `
}

const renderDomain = (sectionId) => {
  const user = getActiveUser()
  const visibleSections = getVisibleProjectTree(user)
  const section = visibleSections.find((item) => item.id === sectionId)

  if (!section) {
    return renderOverview()
  }

  if (section.id === 'student') {
    return renderStudentDomain(section, user)
  }

  if (section.id === 'institution') {
    return renderInstitutionDomain(section, user)
  }

  const itemCards = section.items
    .map(
      (item) => `
        <article class="domain-card">
          <div class="domain-card-top">
            <h4>${item.label}</h4>
            <span>Portal module</span>
          </div>
          <ul class="domain-children">
            ${item.children
              .map(
                (child) => `
                  <li>${child}</li>
                `,
              )
              .join('')}
          </ul>
        </article>
      `,
    )
    .join('')

  return `
    <section class="domain-hero">
      <p class="eyebrow accent">${section.label} portal</p>
      <h3>${section.label}</h3>
      <p>${section.summary}</p>
    </section>

    <section class="domain-grid">
      ${itemCards}
    </section>

    <section class="domain-guards panel">
      <h3>Access guardrails</h3>
      <ul class="policy-list">
        <li>Role and status scoping automatically determine which project modules are visible.</li>
        <li>Institution operations remain isolated from student self-service grade actions.</li>
        <li>Subprojects can be added beneath this domain without changing the outer shell.</li>
      </ul>
    </section>
  `
}

const renderModule = (route) => {
  const user = getActiveUser()
  const section = getSectionByRoute(user, route)
  const item = getItemByRoute(user, route)

  if (!section || !item) {
    return renderOverview()
  }

  const customRenderer = item.workspaceVariant ? WORKSPACE_RENDERERS[item.workspaceVariant] : null
  if (customRenderer) {
    return customRenderer(section, item, user)
  }

  const childList = item.children
    .map(
      (child, index) => `
        <article class="module-step">
          <div class="module-step-top">
            <h4>${child}</h4>
            <button type="button" class="inline-link" data-route="${section.id}/${item.id}/${index}">Open</button>
          </div>
          <p>${item.label} workflow surface ready for future subproject implementation.</p>
        </article>
      `,
    )
    .join('')

  const activeRoles = user.roles
    .map((role) => roleProfiles[role].label)
    .join(', ')

  const objectCards = renderObjectCards(item.objects)
  const orgModes = item.objects.includes('organization') ? renderRelationshipModes() : ''
  const awardSummary = awardTypes.slice(0, 4).join(', ')
  const isFinanceModule = item.id === 'finances'
  const isSchedulingModule = SCHEDULING_MODULE_IDS.has(item.id)
  const financeCapabilities = isFinanceModule
    ? financeModel.financeCapabilities.map((capability) => `<li>${capability}</li>`).join('')
    : ''
  const financeFunding = isFinanceModule
    ? renderFundingCards()
    : ''
  const financePayments = isFinanceModule
    ? financeModel.paymentMethods.map((method) => `<span class="payment-pill">${method}</span>`).join('')
    : ''
  const scheduleCards = isSchedulingModule ? renderClassTypeCards() : ''
  const scheduleConstraints = isSchedulingModule
    ? schedulingModel.schedulingConstraints.map((constraint) => `<li>${constraint}</li>`).join('')
    : ''
  const scheduleLocations = isSchedulingModule
    ? renderPillRow(schedulingModel.locationTypes)
    : ''
  const scheduleFacets = isSchedulingModule
    ? renderPillRow(courseCatalogModel.searchFacets)
    : ''
  const scheduleAttributes = isSchedulingModule
    ? renderPillRow(courseCatalogModel.sectionAttributes)
    : ''
  const scheduleRules = isSchedulingModule
    ? courseCatalogModel.rulesEngineChecks.map((check) => `<li>${check}</li>`).join('')
    : ''
  const scheduleDynamics = isSchedulingModule
    ? courseCatalogModel.dynamicEntities.map((entity) => `<li>${entity}</li>`).join('')
    : ''
  const pointOfViewCards = item.pointOfViews?.length ? renderPointOfViewCards(item.pointOfViews) : ''
  const isStudentFacingModule = STUDENT_FACING_MODULE_IDS.has(item.id)
  const aiChannels = isStudentFacingModule
    ? aiInteractionModel.channels.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')
    : ''
  const aiCapabilities = isStudentFacingModule
    ? aiInteractionModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')
    : ''
  const hasStrategyContext = Boolean(item.strategyContext || item.operationsContext || item.educatorContext || item.advisingContext)
  const advisingChannels = item.advisingContext
    ? advisingModel.channels.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')
    : ''
  const advisingModes = item.advisingContext
    ? advisingModel.modes.map((mode) => `<span class="payment-pill">${mode}</span>`).join('')
    : ''
  const educatorCapabilities = item.educatorContext
    ? educatorSupportModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')
    : ''
  const visibleCatalogGroups = DOMAIN_CATALOG_GROUPS[section.id] || []
  const domainCatalog = platformModuleCatalog.filter((group) => visibleCatalogGroups.includes(group.group))
  const domainCatalogHtml = renderCatalogCards(domainCatalog)
  const globalDimensions = globalPlatformModel.localizationDimensions
    .map((dimension) => `<span class="payment-pill">${dimension}</span>`)
    .join('')
  const privacyAreas = privacyComplianceModel.highRiskAreas
    .map((area) => `<span class="payment-pill">${area}</span>`)
    .join('')

  return `
    <section class="domain-hero module-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${section.summary}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="info-grid module-grid">
      <div class="panel">
        <h3>Module scope</h3>
        <dl class="summary-list">
          <div>
            <dt>Domain</dt>
            <dd>${section.label}</dd>
          </div>
          <div>
            <dt>Active roles</dt>
            <dd>${activeRoles}</dd>
          </div>
          <div>
            <dt>Subproject count</dt>
            <dd>${item.children.length}</dd>
          </div>
          <div>
            <dt>Workspace pattern</dt>
            <dd>${item.experience.surface}</dd>
          </div>
        </dl>
      </div>
      <div class="panel">
        <h3>Experience blueprint</h3>
        <ul class="policy-list">
          <li>${item.experience.intent}</li>
          <li>${item.experience.interactionModel}</li>
          <li>This module can diverge visually from others while preserving shared shell behavior.</li>
          <li>Institution services ultimately resolve toward rule-based outcomes such as ${awardSummary}.</li>
        </ul>
      </div>
    </section>

    <section class="panel module-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Object model</p>
          <h3>${item.label} key entities</h3>
        </div>
      </div>
      <div class="object-grid compact-object-grid">
        ${objectCards}
      </div>
    </section>

    ${item.objects.includes('organization')
      ? `
        <section class="panel module-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Relationship modes</p>
              <h3>${item.label} organization behaviors</h3>
            </div>
          </div>
          <div class="relationship-grid compact-relationship-grid">
            ${orgModes}
          </div>
        </section>
      `
      : ''}

    ${isFinanceModule
      ? `
        <section class="panel finance-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Student finance</p>
              <h3>Funding and payment rails</h3>
            </div>
          </div>
          <div class="info-grid module-grid">
            <div class="panel finance-subpanel">
              <h3>Funding sources</h3>
              <p>${item.financeContext.fundingModel}</p>
              <div class="finance-grid compact-finance-grid">
                ${financeFunding}
              </div>
            </div>
            <div class="panel finance-subpanel">
              <h3>Payment operations</h3>
              <p>${item.financeContext.paymentModel}</p>
              <div class="award-pill-row">${financePayments}</div>
              <ul class="policy-list compact-policy-list">
                ${financeCapabilities}
              </ul>
            </div>
          </div>
        </section>
      `
      : ''}

    ${isSchedulingModule
      ? `
        <section class="panel schedule-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Instructional supply</p>
              <h3>${item.label} scheduling model</h3>
            </div>
          </div>
          <div class="info-grid module-grid">
            <div class="panel schedule-subpanel">
              <h3>Scheduling lens</h3>
              <p>${item.schedulingContext.emphasis}</p>
              <ul class="policy-list compact-policy-list">
                ${scheduleConstraints}
              </ul>
            </div>
            <div class="panel schedule-subpanel">
              <h3>Delivery footprint</h3>
              ${scheduleLocations}
              <ul class="policy-list compact-policy-list">
                ${schedulingModel.calendarDimensions.map((dimension) => `<li>${dimension}</li>`).join('')}
              </ul>
            </div>
            <div class="panel schedule-subpanel">
              <h3>Catalog search and section metadata</h3>
              ${scheduleFacets}
              ${scheduleAttributes}
            </div>
            <div class="panel schedule-subpanel">
              <h3>Dynamic entities and seat rules</h3>
              <ul class="policy-list compact-policy-list">
                ${scheduleDynamics}
                ${scheduleRules}
              </ul>
            </div>
          </div>
          <div class="schedule-grid compact-schedule-grid">
            ${scheduleCards}
          </div>
        </section>
      `
      : ''}

    ${renderModuleProjectSection({
      sectionClass: 'module-panel',
      moduleId: item.id,
      title: `Projects that can support ${item.label}`,
    })}

    ${item.pointOfViews?.length
      ? `
        <section class="panel pov-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Points of view</p>
              <h3>${item.label} user questions</h3>
            </div>
          </div>
          <div class="pov-grid compact-pov-grid">
            ${pointOfViewCards}
          </div>
        </section>
      `
      : ''}

    ${isStudentFacingModule
      ? `
        <section class="panel ai-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Conversational AI</p>
              <h3>${item.label} interaction channels</h3>
            </div>
          </div>
          <div class="info-grid module-grid">
            <div class="panel ai-subpanel">
              <h3>Supported channels</h3>
              <div class="award-pill-row">${aiChannels}</div>
            </div>
            <div class="panel ai-subpanel">
              <h3>AI behaviors</h3>
              <ul class="policy-list compact-policy-list">${aiCapabilities}</ul>
            </div>
          </div>
        </section>
      `
      : ''}

    ${hasStrategyContext
      ? `
        <section class="panel strategy-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Institutional strategy</p>
              <h3>${item.label} operating model</h3>
            </div>
          </div>
          <div class="info-grid module-grid">
            ${item.strategyContext
              ? `<div class="panel strategy-subpanel">
                  <h3>Revenue and yield</h3>
                  <p>${item.strategyContext.emphasis}</p>
                  <ul class="policy-list compact-policy-list">${institutionalStrategyModel.revenueGoals.map((goal) => `<li>${goal}</li>`).join('')}</ul>
                </div>`
              : ''}
            ${item.operationsContext
              ? `<div class="panel strategy-subpanel">
                  <h3>Operational support</h3>
                  <p>${item.operationsContext.emphasis}</p>
                  <ul class="policy-list compact-policy-list">${institutionalStrategyModel.operationsDomains.map((domain) => `<li>${domain}</li>`).join('')}</ul>
                </div>`
              : ''}
            ${item.educatorContext
              ? `<div class="panel strategy-subpanel">
                  <h3>Educator support</h3>
                  <p>${item.educatorContext.emphasis}</p>
                  <ul class="policy-list compact-policy-list">${educatorCapabilities}</ul>
                </div>`
              : ''}
            ${item.advisingContext
              ? `<div class="panel strategy-subpanel">
                  <h3>Advising experience</h3>
                  <p>${item.advisingContext.emphasis}</p>
                  <div class="award-pill-row">${advisingModes}</div>
                  <div class="award-pill-row">${advisingChannels}</div>
                  <ul class="policy-list compact-policy-list">${advisingModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')}</ul>
                </div>`
              : ''}
          </div>
        </section>
      `
      : ''}

    <section class="panel platform-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Module ecosystem</p>
          <h3>${item.label} related platform modules</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${domainCatalogHtml}
      </div>
      <div class="panel strategy-subpanel">
        <h3>Integration expectation</h3>
        <p>${integrationModel.summary}</p>
        <div class="award-pill-row">${integrationModel.integrationTypes.map((type) => `<span class="payment-pill">${type}</span>`).join('')}</div>
      </div>
      <div class="panel strategy-subpanel">
        <h3>Global deployment expectation</h3>
        <p>${globalPlatformModel.summary}</p>
        <div class="award-pill-row">${globalDimensions}</div>
      </div>
      <div class="panel strategy-subpanel">
        <h3>Protected-data expectation</h3>
        <p>${privacyComplianceModel.summary}</p>
        <div class="award-pill-row">${privacyAreas}</div>
      </div>
    </section>

    <section class="panel module-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Guardrails</p>
          <h3>${item.label} workspace map</h3>
        </div>
      </div>
      <ul class="policy-list">
        <li>Module visibility is derived from the current scenario’s effective role set.</li>
        <li>Future actions in this area inherit the portal’s separation-of-duties controls.</li>
        <li>Nested work can be implemented beneath this module without changing shell routing.</li>
      </ul>
      <div class="module-step-grid">
        ${childList}
      </div>
    </section>
  `
}

const renderSubproject = (route) => {
  const user = getActiveUser()
  const section = getSectionByRoute(user, route)
  const item = getItemByRoute(user, route)
  const child = getChildByRoute(user, route)
  const { childIndex } = parseRoute(route)

  if (!section || !item || !child) {
    return renderOverview()
  }

  const previousChild = childIndex > 0 ? item.children[childIndex - 1] : null
  const nextChild = childIndex < item.children.length - 1 ? item.children[childIndex + 1] : null

  return `
    <section class="domain-hero module-hero">
      <p class="eyebrow accent">${item.label} subproject</p>
      <h3>${child}</h3>
      <p>${section.label} / ${item.label}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="info-grid module-grid">
      <div class="panel">
        <h3>Subproject profile</h3>
        <dl class="summary-list">
          <div>
            <dt>Domain</dt>
            <dd>${section.label}</dd>
          </div>
          <div>
            <dt>Module</dt>
            <dd>${item.label}</dd>
          </div>
          <div>
            <dt>Sequence</dt>
            <dd>${childIndex + 1} of ${item.children.length}</dd>
          </div>
          <div>
            <dt>Workspace pattern</dt>
            <dd>${item.experience.surface}</dd>
          </div>
        </dl>
      </div>
      <div class="panel">
        <h3>Implementation notes</h3>
        <ul class="policy-list">
          <li>This placeholder is ready for a dedicated page, service, or nested frontend flow.</li>
          <li>Access stays inherited from the parent module and current scenario permissions.</li>
          <li>${item.experience.interactionModel}</li>
          <li>Completion logic can culminate in a degree, certification, grade, or other rules-based award type.</li>
        </ul>
      </div>
    </section>

    <section class="panel module-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Object model</p>
          <h3>${child} entity context</h3>
        </div>
      </div>
      <div class="object-grid compact-object-grid">
        ${renderObjectCards(item.objects)}
      </div>
    </section>

    <section class="panel subproject-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Next steps</p>
          <h3>${child} launch pad</h3>
        </div>
      </div>
      <div class="subproject-actions">
        <button type="button" class="action-card" data-route="${section.id}/${item.id}">
          <span class="action-label">Back to module</span>
          <strong>${item.label}</strong>
        </button>
        ${previousChild
          ? `<button type="button" class="action-card" data-route="${section.id}/${item.id}/${childIndex - 1}">
              <span class="action-label">Previous subproject</span>
              <strong>${previousChild}</strong>
            </button>`
          : ''}
        ${nextChild
          ? `<button type="button" class="action-card" data-route="${section.id}/${item.id}/${childIndex + 1}">
              <span class="action-label">Next subproject</span>
              <strong>${nextChild}</strong>
            </button>`
          : ''}
      </div>
    </section>
  `
}

const renderNavigation = (currentRoute) => {
  const user = getActiveUser()
  const visibleSections = getVisibleProjectTree(user)

  return visibleSections
    .map(
      (section) => `
        <section class="nav-group">
          <div class="group-header">
            <span class="group-label">${section.label}</span>
            <small>${section.summary}</small>
          </div>
          <ul class="menu-list">
            <li class="menu-item">
              <button type="button" class="menu-button ${currentRoute === section.id ? 'active' : ''}" data-route="${section.id}">
                <span>${section.label} overview</span>
                <span class="menu-arrow">→</span>
              </button>
            </li>
            ${section.items
              .map(
                (item) => `
                  <li class="menu-item">
                    <button type="button" class="menu-button ${currentRoute === `${section.id}/${item.id}` ? 'active' : ''}" data-route="${section.id}/${item.id}">
                      <span>${item.label}</span>
                      <span class="menu-arrow">→</span>
                    </button>
                    <ul class="nested-menu">
                      ${item.children
                        .map(
                          (child, index) => `
                            <li>
                              <button type="button" class="nested-link ${currentRoute === `${section.id}/${item.id}/${index}` ? 'active' : ''}" data-route="${section.id}/${item.id}/${index}">${child}</button>
                            </li>
                          `,
                        )
                        .join('')}
                    </ul>
                  </li>
                `,
              )
              .join('')}
          </ul>
        </section>
      `,
    )
    .join('')
}

const renderApp = () => {
  const user = getActiveUser()
  const visibleSections = getVisibleProjectTree(user)
  const currentRoute = getCurrentRoute()
  const { sectionId, itemId, childIndex } = parseRoute(currentRoute)
  const content = currentRoute === 'overview'
    ? renderOverview()
    : childIndex !== null
      ? renderSubproject(currentRoute)
      : itemId
      ? renderModule(currentRoute)
      : renderDomain(sectionId)
  const roleList = user.roles
    .map((role) => `<span class="role-pill role-${role}">${roleProfiles[role].label}</span>`)
    .join('')

  app.innerHTML = `
    <div class="portal-shell">
      <aside class="sidebar">
        <div class="brand-block">
          <div class="brand-mark">H</div>
          <div>
            <p class="eyebrow">Opening portal</p>
            <h1>HigherEd</h1>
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

        <nav class="portal-nav" aria-label="Main navigation">
          <section class="nav-group overview-group">
            <div class="group-header">
              <span class="group-label">Overview</span>
            </div>
            <button type="button" class="menu-button ${currentRoute === 'overview' ? 'active' : ''}" data-route="overview">
              <span>Opening portal</span>
              <span class="menu-arrow">→</span>
            </button>
          </section>
          ${renderNavigation(currentRoute)}
        </nav>
      </aside>

      <main class="content-panel">
        <header class="topbar">
          <div>
            <p class="eyebrow">Role-aware access</p>
            <h2>Academic access portal</h2>
          </div>
          <label class="theme-switch">
            <span>Theme</span>
            <select id="theme-select">${themeOptions}</select>
          </label>
        </header>

        ${content}
      </main>
    </div>
  `

  const themeSelect = document.querySelector('#theme-select')
  const scenarioSelect = document.querySelector('#scenario-select')

  const applyTheme = (value) => {
    root.setAttribute('data-theme', value)
    window.localStorage.setItem(STORAGE_KEYS.theme, value)
  }

  const currentTheme = root.getAttribute('data-theme') || window.localStorage.getItem(STORAGE_KEYS.theme) || 'midnight'
  if (themeSelect) {
    themeSelect.value = currentTheme
    themeSelect.addEventListener('change', (event) => applyTheme(event.target.value))
  }

  if (scenarioSelect) {
    scenarioSelect.value = user.id
    scenarioSelect.addEventListener('change', (event) => {
      activeScenarioId = event.target.value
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

  document.querySelectorAll('[data-route]').forEach((button) => {
    button.addEventListener('click', () => {
      const route = button.dataset.route
      window.location.hash = route
    })
  })
}

root.setAttribute('data-theme', window.localStorage.getItem(STORAGE_KEYS.theme) || 'midnight')
window.addEventListener('hashchange', renderApp)
renderApp()
