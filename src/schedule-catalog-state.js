import { applyStudentOverride } from '@highered/demo-state'
import { normalizeCatalogMarketplaceState } from './catalog-marketplace.js'
import { discoverCatalogKnowledge, getQueryCatalogRuntimeConfig, searchCatalogKnowledge } from './services/query-catalog-service.js'
import { buildMockScheduleDecision, buildMockStudentScheduleOptions } from './integrations/ai-router-client.js'
import {
  courseCatalogModel,
  pointOfViewCatalog,
  sampleUsers,
  sampleUser,
} from './portal-data.js'
import { STORAGE_KEYS, TIME_WINDOW_OPTIONS } from './app-constants.js'
import {
  activeScenarioId,
  schedulePreferenceOverrides,
  scheduleEditOverrides,
  setSchedulePreferenceOverrides,
  setScheduleEditOverrides,
  writeSchedulePreferenceOverrides,
  writeScheduleEditOverrides,
} from './app-state.js'
import { renderApp } from './app-render.js'

export const getUserById = (userId) => {
  return sampleUsers.find((user) => user.id === userId) || sampleUser
}

export const mergeUserSchedulePreferences = (user) => {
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

export const mergeUserScheduleEdits = (user) => {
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

export const getBaseSchedulePreferences = (userId) => {
  return getUserById(userId).schedulePreferences || {}
}

export const getTimeOptionIndex = (value) => {
  const index = TIME_WINDOW_OPTIONS.indexOf(value)
  return index === -1 ? 0 : index
}

export const normalizeSchedulePreferences = (schedulePreferences = {}) => {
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

export const saveSchedulePreferenceOverride = (userId, nextSchedulePreferences) => {
  setSchedulePreferenceOverrides({
    ...schedulePreferenceOverrides,
    [userId]: normalizeSchedulePreferences(nextSchedulePreferences),
  })
  writeSchedulePreferenceOverrides()
}

export const resetSchedulePreferenceOverride = (userId) => {
  setSchedulePreferenceOverrides(Object.fromEntries(
    Object.entries(schedulePreferenceOverrides).filter(([key]) => key !== userId),
  ))
  writeSchedulePreferenceOverrides()
}

export const saveScheduleEditOverride = (userId, nextScheduleEdits) => {
  setScheduleEditOverrides({
    ...scheduleEditOverrides,
    [userId]: nextScheduleEdits,
  })
  writeScheduleEditOverrides()
}

export const resetScheduleEditOverride = (userId) => {
  setScheduleEditOverrides(Object.fromEntries(
    Object.entries(scheduleEditOverrides).filter(([key]) => key !== userId),
  ))
  writeScheduleEditOverrides()
}

export const getActiveUser = () => {
  // applyStudentOverride merges @highered/demo-state last, so a stage advanced
  // on any surface is reflected here. The lifecycle stage is still derived by
  // the contract from these flags — nothing stores a stage.
  return applyStudentOverride(
    mergeUserScheduleEdits(mergeUserSchedulePreferences(getUserById(activeScenarioId)))
  )
}

export const readCatalogWorkbenchOverrides = () => {
  const stored = window.localStorage.getItem(STORAGE_KEYS.catalogWorkbench)

  if (!stored) {
    return {}
  }

  try {
    return JSON.parse(stored)
  } catch {
    return {}
  }
}

export let catalogWorkbenchOverrides = readCatalogWorkbenchOverrides()
export let catalogQueryStates = {}
export let catalogQueryRequestSequence = 0

export const writeCatalogWorkbenchOverrides = () => {
  window.localStorage.setItem(STORAGE_KEYS.catalogWorkbench, JSON.stringify(catalogWorkbenchOverrides))
}

export const getDefaultCatalogRole = (user = {}) => {
  if ((user.roles || []).some((role) => ['staff', 'academic-advisor', 'registrar', 'educator'].includes(role))) {
    return 'academic-advisor'
  }

  if ((user.roles || []).includes('enrollee')) {
    return 'new-student'
  }

  if ((user.roles || []).some((role) => ['student-full', 'student-part'].includes(role))) {
    return 'returning-student'
  }

  return 'applicant'
}

export const getCatalogWorkbenchDefaults = (user = {}) => {
  const roleKey = getDefaultCatalogRole(user)
  const roleProfile = pointOfViewCatalog[roleKey] || pointOfViewCatalog['returning-student']

  return {
    roleKey,
    queryText: roleProfile.prompts[0] || 'What classes fit my role and schedule?',
    ...normalizeCatalogMarketplaceState({}, user),
  }
}

export const normalizeCatalogWorkbenchState = (state = {}, user = {}) => {
  const defaults = getCatalogWorkbenchDefaults(user)
  const roleKey = pointOfViewCatalog[state.roleKey] ? state.roleKey : defaults.roleKey
  const fallbackQuery = pointOfViewCatalog[roleKey]?.prompts[0] || defaults.queryText
  const queryText = String(state.queryText || fallbackQuery).trim()

  return {
    roleKey,
    queryText: queryText || fallbackQuery,
    ...normalizeCatalogMarketplaceState(state, user),
  }
}

export const getCatalogWorkbenchState = (userId, user = getActiveUser()) => {
  return normalizeCatalogWorkbenchState(catalogWorkbenchOverrides[userId], user)
}

export const saveCatalogWorkbenchOverride = (userId, nextState, user = getActiveUser()) => {
  catalogWorkbenchOverrides = {
    ...catalogWorkbenchOverrides,
    [userId]: normalizeCatalogWorkbenchState(nextState, user),
  }
  writeCatalogWorkbenchOverrides()
}

export const resetCatalogWorkbenchOverride = (userId) => {
  catalogWorkbenchOverrides = Object.fromEntries(
    Object.entries(catalogWorkbenchOverrides).filter(([key]) => key !== userId),
  )
  writeCatalogWorkbenchOverrides()
}

export const getCatalogQueryState = (userId) => catalogQueryStates[userId] || {
  status: 'idle',
  results: [],
  documents: 0,
  error: null,
  query: '',
}

export const setCatalogQueryState = (userId, state) => {
  catalogQueryStates = { ...catalogQueryStates, [userId]: state }
}

export const runCatalogQuery = async (user) => {
  const query = getCatalogWorkbenchState(user.id, user).queryText
  const config = getQueryCatalogRuntimeConfig()
  const requestId = ++catalogQueryRequestSequence
  setCatalogQueryState(user.id, { ...getCatalogQueryState(user.id), status: 'loading', error: null, query })
  renderApp()
  try {
    const documents = await discoverCatalogKnowledge({ config })
    const results = await searchCatalogKnowledge(query, {
      config,
      documentIds: documents.map((document) => document.id),
    })
    if (requestId !== catalogQueryRequestSequence) return
    setCatalogQueryState(user.id, { status: 'success', results, documents: documents.length, error: null, query })
  } catch (error) {
    if (requestId !== catalogQueryRequestSequence) return
    setCatalogQueryState(user.id, {
      ...getCatalogQueryState(user.id), status: 'error', results: [], error: error.message || 'Catalog retrieval failed.', query,
    })
  }
  renderApp()
}

export const tokenizeCatalogText = (value = '') => {
  return String(value).toLowerCase().match(/[a-z0-9]+/g) || []
}

export const buildCatalogRagCorpus = (user = {}, roleKey = 'returning-student') => {
  const roleProfile = pointOfViewCatalog[roleKey] || pointOfViewCatalog['returning-student']
  const catalogCourses = ['academic-advisor', 'registrar'].includes(roleKey)
    ? courseCatalogModel.catalogCourses
    : courseCatalogModel.getCatalogCoursesForUser(user)

  return [
    {
      id: 'catalog-overview',
      kind: 'overview',
      title: `${roleProfile.label} catalog overview`,
      summary: `Search facets: ${courseCatalogModel.searchFacets.join(', ')}. Registration rules: ${courseCatalogModel.rulesEngineChecks.join('; ')}.`,
      detail: courseCatalogModel.versioningPrinciples.join(' '),
      text: [
        roleProfile.label,
        roleProfile.audience,
        roleProfile.prompts.join(' '),
        courseCatalogModel.searchFacets.join(' '),
        courseCatalogModel.sectionAttributes.join(' '),
        courseCatalogModel.rulesEngineChecks.join(' '),
        courseCatalogModel.scheduleViews.join(' '),
        courseCatalogModel.versioningPrinciples.join(' '),
      ].join(' '),
      tags: ['overview', 'registration-rules'],
      citation: 'courseCatalogModel',
      priority: 6,
      roleKeys: ['applicant', 'new-student', 'returning-student', 'academic-advisor', 'registrar'],
    },
    ...courseCatalogModel.academicPeriods.map((period) => ({
      id: `period-${period.id}`,
      kind: 'period',
      title: period.label,
      summary: `${period.status}. ${period.note}`,
      detail: `Version status: ${period.status}. Updated ${period.updatedBy || 'registrar office'}.`,
      text: [period.label, period.status, period.note, period.id].join(' '),
      tags: ['academic-period'],
      citation: period.id,
      priority: 2,
      roleKeys: ['academic-advisor', 'registrar', 'returning-student'],
    })),
    ...courseCatalogModel.coverageViews.map((view) => ({
      id: `coverage-${view.subject.toLowerCase()}`,
      kind: 'coverage',
      title: `${view.subject} capacity`,
      summary: `${view.coverage} with ${view.enrollment} enrollment.`,
      detail: view.note,
      text: [view.subject, view.coverage, view.enrollment, view.note].join(' '),
      tags: ['capacity', 'coverage'],
      citation: view.subject,
      priority: 1,
      roleKeys: ['academic-advisor', 'registrar'],
    })),
    ...catalogCourses.map((course) => ({
      id: course.id,
      kind: 'course',
      title: `${course.code} ${course.title}`,
      summary: `${course.subject} · ${course.schedule} · ${course.format}`,
      detail: course.notes,
      text: [
        course.code,
        course.title,
        course.subject,
        course.format,
        course.schedule,
        course.instructor,
        course.status,
        course.level,
        course.tags.join(' '),
        course.requiredFor.join(' '),
        course.programEligibility.join(' '),
        course.notes,
      ].join(' '),
      tags: course.tags,
      citation: course.version,
      course,
      priority: course.status === 'Open' ? 5 : 3,
      roleKeys: ['applicant', 'new-student', 'returning-student', 'academic-advisor', 'registrar'],
    })),
  ]
}

export const buildCatalogRagAnswer = (user = {}, state = getCatalogWorkbenchDefaults(user)) => {
  const roleProfile = pointOfViewCatalog[state.roleKey] || pointOfViewCatalog['returning-student']
  const corpus = buildCatalogRagCorpus(user, state.roleKey)
  const queryText = String(state.queryText || '').trim()
  const queryTokens = tokenizeCatalogText(queryText)

  const rankedDocs = corpus
    .map((doc) => {
      const docTokens = tokenizeCatalogText(doc.text)
      const overlap = queryTokens.reduce((count, token) => count + (docTokens.includes(token) ? 1 : 0), 0)
      const courseCodeMatch = doc.course?.code && queryText.toLowerCase().includes(doc.course.code.toLowerCase()) ? 10 : 0
      const titleMatch = doc.course?.title && queryText.toLowerCase().includes(doc.course.title.toLowerCase()) ? 6 : 0
      const roleBonus = doc.roleKeys?.includes(state.roleKey) ? 4 : 0
      const promptBonus = queryTokens.length && roleProfile.prompts.some((prompt) => prompt.toLowerCase().includes(queryText.toLowerCase())) ? 2 : 0

      return {
        ...doc,
        score: (doc.priority || 0) + overlap * 2 + courseCodeMatch + titleMatch + roleBonus + promptBonus,
      }
    })
    .sort((left, right) => right.score - left.score)

  const topDocs = (queryTokens.length ? rankedDocs : rankedDocs.filter((doc) => doc.kind === 'course').sort((left, right) => right.score - left.score))
    .slice(0, 4)

  const matchedCourses = topDocs.filter((doc) => doc.course).slice(0, 3)
  const answer = queryTokens.length
    ? `For the ${roleProfile.label} lens, I found ${topDocs.length} catalog matches for “${queryText}”.`
    : `Use the ${roleProfile.label} lens to ask for courses, rules, or schedule fit. Start with one of the suggested prompts below.`

  const recommendation = matchedCourses.length
    ? `Best course matches: ${matchedCourses.map((doc) => doc.course.code).join(', ')}. Compare schedule, seats, and registration rules before committing.`
    : 'Ask for a course code, subject, or rule topic to get a tighter answer.'

  const ruleMatches = courseCatalogModel.rulesEngineChecks.slice(0, 3)

  return {
    roleProfile,
    queryText,
    answer,
    recommendation,
    ruleMatches,
    topDocs,
    matchedCourses,
    suggestedPrompts: roleProfile.prompts.slice(0, 4),
  }
}

export const buildCatalogSchedulePlanner = (user = {}) => {
  const scheduleOptions = buildMockStudentScheduleOptions(user, {
    task: 'registration_guidance',
    context: {
      schedulePreferences: user.schedulePreferences || {},
      draftScheduleEdits: user.scheduleEdits || {},
    },
  })

  const scheduleDecision = buildMockScheduleDecision(scheduleOptions)

  return {
    scheduleOptions,
    scheduleDecision,
    registrationRules: courseCatalogModel.rulesEngineChecks,
    summary: scheduleOptions.length
      ? `${scheduleOptions.filter((option) => option.passed).length} of 3 attempts pass the current rules.`
      : 'No schedule attempts could be generated yet.',
  }
}
