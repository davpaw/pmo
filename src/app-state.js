import { applyAidDecisionToStudentRecord } from './integrations/system-email-client.js'
import { sampleUsers, sampleUser, studentDomainModel } from './portal-data.js'
import {
  STORAGE_KEYS,
  STUDENT_PORTAL_LANGUAGE_OPTIONS,
  STUDENT_PORTAL_CHANNEL_OPTIONS,
  STUDENT_PORTAL_TIME_CONTEXT_OPTIONS,
  STUDENT_PORTAL_CALENDAR_PHASE_OPTIONS,
  STUDENT_PORTAL_SUPPORT_CONTEXT_OPTIONS,
  replaceTemplateTokens,
  getLocalizedStudentActionCopy,
  getLocalizedCommonQuestionAction,
  getStudentPortalLanguageCopy,
} from './app-constants.js'
import { detectAcademicCalendarPhase, buildStudentSuccessRiskModel } from './student-portal-model.js'
import { getUserById } from './schedule-catalog-state.js'
import { formatIntentLabel } from './recruiting-editors.js'

export const SCHEDULING_MODULE_IDS = new Set(['registration', 'academics', 'programs'])
export const STUDENT_FACING_MODULE_IDS = new Set([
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
export const DOMAIN_CATALOG_GROUPS = {
  student: ['Student Lifecycle', 'Academic Delivery', 'Campus Life'],
  institution: ['Academic Delivery', 'Campus Life', 'Institutional Operations'],
}
export const STUDENT_DOMAIN_GROUPS = [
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
export const INSTITUTION_DOMAIN_GROUPS = [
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

export let activeScenarioId = window.localStorage.getItem(STORAGE_KEYS.scenario) || sampleUser.id
// An ES module binding is read-only for importers, so other modules change
// shared state through these setters.
export const setActiveScenarioId = (value) => {
  activeScenarioId = value
}

export const readSchedulePreferenceOverrides = () => {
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

export let schedulePreferenceOverrides = readSchedulePreferenceOverrides()
export const setSchedulePreferenceOverrides = (value) => {
  schedulePreferenceOverrides = value
}

export const readScheduleEditOverrides = () => {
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

export let scheduleEditOverrides = readScheduleEditOverrides()
export const setScheduleEditOverrides = (value) => {
  scheduleEditOverrides = value
}

export const readRecruitingWorkbenchOverrides = () => {
  const stored = window.localStorage.getItem(STORAGE_KEYS.recruitingWorkbench)

  if (!stored) {
    return {}
  }

  try {
    return JSON.parse(stored)
  } catch {
    return {}
  }
}

export let recruitingWorkbenchOverrides = readRecruitingWorkbenchOverrides()
export const setRecruitingWorkbenchOverrides = (value) => {
  recruitingWorkbenchOverrides = value
}

export const readLifecycleSimulationOverrides = () => {
  const stored = window.localStorage.getItem(STORAGE_KEYS.lifecycleSimulations)

  if (!stored) {
    return {}
  }

  try {
    return JSON.parse(stored)
  } catch {
    return {}
  }
}

export let lifecycleSimulationOverrides = readLifecycleSimulationOverrides()
export const setLifecycleSimulationOverrides = (value) => {
  lifecycleSimulationOverrides = value
}

export const readGradebookOverrides = () => {
  const stored = window.localStorage.getItem(STORAGE_KEYS.grades)

  if (!stored) {
    return {}
  }

  try {
    return JSON.parse(stored)
  } catch {
    return {}
  }
}

export let gradebookOverrides = readGradebookOverrides()
export const setGradebookOverrides = (value) => {
  gradebookOverrides = value
}

export const writeSchedulePreferenceOverrides = () => {
  window.localStorage.setItem(STORAGE_KEYS.schedulePreferences, JSON.stringify(schedulePreferenceOverrides))
}

export const writeScheduleEditOverrides = () => {
  window.localStorage.setItem(STORAGE_KEYS.scheduleEdits, JSON.stringify(scheduleEditOverrides))
}

export const writeRecruitingWorkbenchOverrides = () => {
  window.localStorage.setItem(STORAGE_KEYS.recruitingWorkbench, JSON.stringify(recruitingWorkbenchOverrides))
}

export const writeLifecycleSimulationOverrides = () => {
  window.localStorage.setItem(STORAGE_KEYS.lifecycleSimulations, JSON.stringify(lifecycleSimulationOverrides))
}

export const writeGradebookOverrides = () => {
  window.localStorage.setItem(STORAGE_KEYS.grades, JSON.stringify(gradebookOverrides))
}

export const readStudentPortalOverrides = () => {
  const stored = window.localStorage.getItem(STORAGE_KEYS.studentPortal)

  if (!stored) {
    return {}
  }

  try {
    return JSON.parse(stored)
  } catch {
    return {}
  }
}

export let studentPortalOverrides = readStudentPortalOverrides()

export const writeStudentPortalOverrides = () => {
  window.localStorage.setItem(STORAGE_KEYS.studentPortal, JSON.stringify(studentPortalOverrides))
}

export const normalizeStudentPortalState = (state = {}) => {
  const language = String(state.language || 'en')
  const channel = String(state.channel || 'in_app')
  const timeContext = String(state.timeContext || 'class_transition')
  const calendarPhase = String(state.calendarPhase || 'add_drop')
  const autoCalendarPhase = state.autoCalendarPhase !== false
  const supportContexts = Array.isArray(state.supportContexts)
    ? state.supportContexts.map((value) => String(value)).filter((value) => STUDENT_PORTAL_SUPPORT_CONTEXT_OPTIONS.some((option) => option.value === value))
    : []
  const inboxMessages = Array.isArray(state.inboxMessages)
    ? state.inboxMessages.map((message) => ({
        id: String(message.id || `msg-${Math.random().toString(36).slice(2, 8)}`),
        source: String(message.source || 'Financial aid'),
        subject: String(message.subject || 'Portal message'),
        preview: String(message.preview || ''),
        sentAt: String(message.sentAt || new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })),
        unread: Number(message.unread || 0),
        channel: String(message.channel || 'financial-aid'),
      })).slice(0, 8)
    : []

  return {
    language: STUDENT_PORTAL_LANGUAGE_OPTIONS.some((option) => option.value === language) ? language : 'en',
    channel: STUDENT_PORTAL_CHANNEL_OPTIONS.some((option) => option.value === channel) ? channel : 'in_app',
    timeContext: STUDENT_PORTAL_TIME_CONTEXT_OPTIONS.some((option) => option.value === timeContext) ? timeContext : 'class_transition',
    calendarPhase: STUDENT_PORTAL_CALENDAR_PHASE_OPTIONS.some((option) => option.value === calendarPhase) ? calendarPhase : detectAcademicCalendarPhase(),
    autoCalendarPhase,
    activeQuestion: String(state.activeQuestion || '').trim() || 'What should I do next to stay on track this week?',
    supportContexts,
    memories: Array.isArray(state.memories) ? state.memories.map((entry) => String(entry || '').trim()).filter(Boolean).slice(0, 6) : [],
    memoryDraft: String(state.memoryDraft || '').trim(),
    lastSummary: String(state.lastSummary || '').trim(),
    escalationStatus: String(state.escalationStatus || '').trim(),
    escalationQueuedAt: String(state.escalationQueuedAt || '').trim(),
    escalationChannel: String(state.escalationChannel || '').trim(),
    inboxMessages,
    lastUpdatedAt: String(state.lastUpdatedAt || '').trim(),
  }
}

export const getStudentPortalState = (userId) => normalizeStudentPortalState(studentPortalOverrides[userId])

export const saveStudentPortalState = (userId, nextState) => {
  studentPortalOverrides = {
    ...studentPortalOverrides,
    [userId]: normalizeStudentPortalState(nextState),
  }
  writeStudentPortalOverrides()
}

export const readSystemEmailInbox = () => {
  const stored = window.localStorage.getItem(STORAGE_KEYS.systemEmailInbox)
  if (!stored) {
    return []
  }

  try {
    const parsed = JSON.parse(stored)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export const writeSystemEmailInbox = (items = []) => {
  window.localStorage.setItem(STORAGE_KEYS.systemEmailInbox, JSON.stringify(Array.isArray(items) ? items : []))
}

export const processIncomingAidDecisionEmail = ({ studentId, email }) => {
  const user = getUserById(studentId)
  const result = applyAidDecisionToStudentRecord({ student: user, inboundEmail: email })

  if (!result.applied) {
    return { ...result, updated: false }
  }

  const currentStudentState = getStudentPortalState(studentId)
  const inboxMessages = Array.isArray(currentStudentState.inboxMessages) ? currentStudentState.inboxMessages : []
  inboxMessages.unshift(result.portalMessage)
  saveStudentPortalState(studentId, {
    ...currentStudentState,
    inboxMessages: inboxMessages.slice(0, 8),
    lastUpdatedAt: new Date().toISOString(),
  })

  const userIndex = sampleUsers.findIndex((entry) => entry.id === studentId)
  if (userIndex >= 0) {
    sampleUsers[userIndex] = {
      ...sampleUsers[userIndex],
      status: {
        ...(sampleUsers[userIndex].status || {}),
        ...result.updatedStudent.status,
      },
    }
  }

  return {
    ...result,
    updated: true,
  }
}

export const buildStudentSuccessCopilotModel = (user, portalState) => {
  const languageCopy = getStudentPortalLanguageCopy(portalState.language)
  const actionCopy = getLocalizedStudentActionCopy(portalState.language)
  const effectiveCalendarPhase = portalState.autoCalendarPhase ? detectAcademicCalendarPhase() : portalState.calendarPhase
  const riskModel = buildStudentSuccessRiskModel(user, portalState)
  const statusActions = []

  if (Number(user.status.activeHolds || 0) > 0) {
    statusActions.push(replaceTemplateTokens(actionCopy.status_holds, {
      count: user.status.activeHolds,
      suffix: user.status.activeHolds === 1 ? '' : 's',
    }))
  }
  if (Number(user.status.waitlistOffers || 0) > 0) {
    const expiryHint = typeof user.status.waitlistExpiryHours === 'number'
      ? ` ${replaceTemplateTokens(actionCopy.status_waitlist_expiry, {
        hours: user.status.waitlistExpiryHours,
        suffix: user.status.waitlistExpiryHours === 1 ? '' : 's',
      })}`
      : ''
    statusActions.push(`${actionCopy.status_waitlist}${expiryHint}`)
  }
  if (Number(user.status.openTasks || 0) > 0) {
    statusActions.push(replaceTemplateTokens(actionCopy.status_tasks, {
      count: Math.min(Number(user.status.openTasks), 3),
      suffix: Number(user.status.openTasks) === 1 ? '' : 's',
    }))
  }

  const supportActions = portalState.supportContexts
    .map((context) => {
      if (context === 'working_student') return actionCopy.support_working_student
      if (context === 'international') return actionCopy.support_international
      if (context === 'caregiver') return actionCopy.support_caregiver
      if (context === 'commuter') return actionCopy.support_commuter
      if (context === 'first_gen') return actionCopy.support_first_gen
      return ''
    })
    .filter(Boolean)

  const matchedQuestion = studentDomainModel.commonQuestionCards.find((question) => {
    return portalState.activeQuestion.toLowerCase().includes(question.label.toLowerCase().slice(0, 12))
      || question.label.toLowerCase().includes(portalState.activeQuestion.toLowerCase().slice(0, 12))
  })

  const planActions = [
    matchedQuestion
      ? replaceTemplateTokens(actionCopy.matchedQuestion, {
        action: getLocalizedCommonQuestionAction(matchedQuestion, portalState.language),
        route: matchedQuestion.route,
      })
      : actionCopy.unmatchedQuestion,
    actionCopy[`phase_${effectiveCalendarPhase}`],
    actionCopy[`time_${portalState.timeContext}`],
    ...statusActions,
    ...supportActions,
  ].slice(0, 6)

  const localizedRiskLevel = languageCopy.riskLevels?.[riskModel.level] || formatIntentLabel(riskModel.level)

  const escalationStatusLabel = portalState.escalationStatus === 'queued'
    ? languageCopy.escalationQueued
    : languageCopy.escalationReady

  return {
    greeting: languageCopy.greeting,
    summaryLead: languageCopy.summaryLead,
    planActions,
    effectiveCalendarPhase,
    phaseDetectedLabel: languageCopy.phaseDetected,
    riskLabel: languageCopy.riskLabel,
    localizedRiskLevel,
    riskModel,
    shouldAutoEscalate: riskModel.level === 'high-risk',
    escalationStatusLabel,
    memoryLine: portalState.memories.length
      ? `${languageCopy.memoryPrefix}: ${portalState.memories.join(' | ')}`
      : languageCopy.noMemory,
    queueEscalationLabel: languageCopy.queueEscalation,
    clearEscalationLabel: languageCopy.clearEscalation,
    escalatedLabel: languageCopy.escalatedLabel,
    memoryPlaceholder: languageCopy.memoryPlaceholder,
  }
}
