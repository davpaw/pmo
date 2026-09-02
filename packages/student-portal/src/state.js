/**
 * Student Portal State Management
 * Centralized state and storage management
 */

import {
  STORAGE_KEY,
  WIDGET_STORAGE_KEY,
  THEME_STORAGE_KEY,
  ICON_ORDER_STORAGE_KEY,
  TOP_ROW_ORDER_STORAGE_KEY,
  CLASS_MESSAGE_STORAGE_KEY,
  CLASS_ATTACHMENT_STORAGE_KEY,
  SUPPORT_TICKET_STORAGE_KEY,
  SUPPORT_TICKET_RESULT_STORAGE_KEY,
  BRAND_SOURCE_STORAGE_KEY,
  REGISTRATION_PLAN_STORAGE_KEY,
  CATALOG_STATE_STORAGE_KEY,
  DEFAULT_WIDGETS
} from './constants.js'

import {
  parseStore as parseBrandStore,
  saveStore as saveBrandStore,
  parseBrandSourceStore,
  saveBrandSourceStore,
  readTheme,
  writeTheme,
  buildDefaultBrand
} from './branding.js'

/**
 * Parse widget store from localStorage
 */
export const parseWidgetStore = () => {
  const raw = window.localStorage.getItem(WIDGET_STORAGE_KEY)
  if (!raw) {
    return {}
  }
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * Save widget store to localStorage
 */
export const saveWidgetStore = (widgetProfiles) => {
  window.localStorage.setItem(WIDGET_STORAGE_KEY, JSON.stringify(widgetProfiles))
}

/**
 * Parse icon order store from localStorage
 */
export const parseIconOrderStore = () => {
  const raw = window.localStorage.getItem(ICON_ORDER_STORAGE_KEY)
  if (!raw) {
    return {}
  }
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * Save icon order store to localStorage
 */
export const saveIconOrderStore = (iconOrderProfiles) => {
  window.localStorage.setItem(ICON_ORDER_STORAGE_KEY, JSON.stringify(iconOrderProfiles))
}

/**
 * Parse top row order store from localStorage
 */
export const parseTopRowOrderStore = () => {
  const raw = window.localStorage.getItem(TOP_ROW_ORDER_STORAGE_KEY)
  if (!raw) {
    return {}
  }
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * Save top row order store to localStorage
 */
export const saveTopRowOrderStore = (topRowOrderProfiles) => {
  window.localStorage.setItem(TOP_ROW_ORDER_STORAGE_KEY, JSON.stringify(topRowOrderProfiles))
}

/**
 * Parse class message store from localStorage
 */
export const parseClassMessageStore = () => {
  const raw = window.localStorage.getItem(CLASS_MESSAGE_STORAGE_KEY)
  if (!raw) {
    return {}
  }
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * Save class message store to localStorage
 */
export const saveClassMessageStore = (classMessageProfiles) => {
  window.localStorage.setItem(CLASS_MESSAGE_STORAGE_KEY, JSON.stringify(classMessageProfiles))
}

/**
 * Parse class attachment store from localStorage
 */
export const parseClassAttachmentStore = () => {
  const raw = window.localStorage.getItem(CLASS_ATTACHMENT_STORAGE_KEY)
  if (!raw) {
    return {}
  }
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * Save class attachment store to localStorage
 */
export const saveClassAttachmentStore = (classAttachmentProfiles) => {
  window.localStorage.setItem(CLASS_ATTACHMENT_STORAGE_KEY, JSON.stringify(classAttachmentProfiles))
}

/**
 * Parse support ticket store from localStorage
 */
export const parseSupportTicketStore = () => {
  const raw = window.localStorage.getItem(SUPPORT_TICKET_STORAGE_KEY)
  if (!raw) {
    return {}
  }
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * Save support ticket store to localStorage
 */
export const saveSupportTicketStore = (supportTicketProfiles) => {
  window.localStorage.setItem(SUPPORT_TICKET_STORAGE_KEY, JSON.stringify(supportTicketProfiles))
}

/**
 * Parse support ticket result store from localStorage
 */
export const parseSupportTicketResultStore = () => {
  const raw = window.localStorage.getItem(SUPPORT_TICKET_RESULT_STORAGE_KEY)
  if (!raw) {
    return {}
  }
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * Save support ticket result store to localStorage
 */
export const saveSupportTicketResultStore = (supportTicketResultProfiles) => {
  window.localStorage.setItem(SUPPORT_TICKET_RESULT_STORAGE_KEY, JSON.stringify(supportTicketResultProfiles))
}

/**
 * Parse registration plan store from localStorage
 */
export const parseRegistrationPlanStore = () => {
  const raw = window.localStorage.getItem(REGISTRATION_PLAN_STORAGE_KEY)
  if (!raw) {
    return {}
  }
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * Save registration plan store to localStorage
 */
export const saveRegistrationPlanStore = (registrationPlanProfiles) => {
  window.localStorage.setItem(REGISTRATION_PLAN_STORAGE_KEY, JSON.stringify(registrationPlanProfiles))
}

/**
 * Parse catalog state store from localStorage
 */
export const parseCatalogStateStore = () => {
  const raw = window.localStorage.getItem(CATALOG_STATE_STORAGE_KEY)
  if (!raw) {
    return {}
  }
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * Save catalog state store to localStorage
 */
export const saveCatalogStateStore = (catalogStateProfiles) => {
  window.localStorage.setItem(CATALOG_STATE_STORAGE_KEY, JSON.stringify(catalogStateProfiles))
}

/**
 * Initialize application state
 * @param {Object} portalBranding - Portal branding configuration
 * @param {Object} defaultStudent - Default student object
 * @returns {Object} Initial application state
 */
export const initState = (portalBranding = {}, defaultStudent = {}) => {
  return {
    studentId: defaultStudent.id,
    brandProfiles: parseBrandStore(),
    brandSourceProfiles: parseBrandSourceStore(),
    widgetProfiles: parseWidgetStore(),
    iconOrderProfiles: parseIconOrderStore(),
    topRowOrderProfiles: parseTopRowOrderStore(),
    classMessageProfiles: parseClassMessageStore(),
    classAttachmentProfiles: parseClassAttachmentStore(),
    supportTicketProfiles: parseSupportTicketStore(),
    supportTicketResultProfiles: parseSupportTicketResultStore(),
    registrationPlanProfiles: parseRegistrationPlanStore(),
    catalogStateProfiles: parseCatalogStateStore(),
    themeId: readTheme(portalBranding),
    phaseOverride: 'auto',
    aiQuestion: '',
    aiAnswer: '',
    portalAiAnswer: '',
    safetyNotice: '',
    activeWidgetId: null,
    widgetDialogOpen: false,
    widgetDialogPreviewId: null,
    widgetDialogScrollTop: 0,
    scheduleTab: 'weekly',
    brandCarouselOpen: false,
    brandCarouselDomain: '',
    brandCarouselOptions: [],
    catalogDetailPackageId: null,
    catalogCheckoutOpen: false,
    catalogCertificateOpen: false,
    lastWidgetDropAt: 0,
    lastTopCardDropAt: 0,
  }
}

/**
 * Get selected widgets for current student
 * @param {Object} state - Application state
 * @param {Object} student - Current student
 * @param {Function} getWidgetRegistryById - Function to get widget by ID
 * @returns {Array} Array of selected widget IDs
 */
export const getSelectedWidgets = (state = {}, student = {}, getWidgetRegistryById) => {
  const selected = state.widgetProfiles?.[student.id]
  if (!Array.isArray(selected) || !selected.length) {
    return DEFAULT_WIDGETS.slice()
  }
  const normalized = selected.filter((widgetId) => Boolean(getWidgetRegistryById?.(widgetId)))
  if (!normalized.includes('messages')) {
    normalized.push('messages')
  }
  return normalized
}

/**
 * Set selected widgets for current student
 * @param {Object} state - Application state
 * @param {Object} student - Current student
 * @param {Array} widgetIds - Array of widget IDs to select
 * @param {Function} getWidgetRegistryById - Function to get widget by ID
 */
export const setSelectedWidgets = (state = {}, student = {}, widgetIds = [], getWidgetRegistryById) => {
  const unique = [...new Set(widgetIds)].filter((widgetId) => Boolean(getWidgetRegistryById?.(widgetId)))
  state.widgetProfiles[student.id] = unique.length ? unique : DEFAULT_WIDGETS.slice()
  saveWidgetStore(state.widgetProfiles)
}

/**
 * Toggle widget selection
 * @param {Object} state - Application state
 * @param {Object} student - Current student
 * @param {string} widgetId - Widget ID to toggle
 * @param {Function} getWidgetRegistryById - Function to get widget by ID
 */
export const toggleWidgetSelection = (state = {}, student = {}, widgetId = '', getWidgetRegistryById) => {
  const selected = getSelectedWidgets(state, student, getWidgetRegistryById)
  if (selected.includes(widgetId)) {
    const reduced = selected.filter((id) => id !== widgetId)
    if (!reduced.length) {
      return
    }
    setSelectedWidgets(state, student, reduced, getWidgetRegistryById)
    return
  }

  setSelectedWidgets(state, student, [...selected, widgetId], getWidgetRegistryById)
}

/**
 * Get ordered selected widgets based on user preferences
 * @param {Object} state - Application state
 * @param {Object} student - Current student
 * @returns {Array} Ordered widget IDs
 */
export const getOrderedSelectedWidgets = (state = {}, student = {}) => {
  const selected = getSelectedWidgets(state, student)
  const order = state.iconOrderProfiles?.[student.id]
  if (!order || !Array.isArray(order)) {
    return selected
  }
  
  const ordered = []
  const remaining = []
  
  for (const widgetId of order) {
    if (selected.includes(widgetId)) {
      ordered.push(widgetId)
    }
  }
  
  for (const widgetId of selected) {
    if (!ordered.includes(widgetId)) {
      remaining.push(widgetId)
    }
  }
  
  return [...ordered, ...remaining]
}

/**
 * Move selected widget to end of order
 * @param {Object} state - Application state
 * @param {string} widgetId - Widget ID to move
 * @param {Object} student - Current student
 */
export const moveSelectedWidgetToEnd = (state = {}, widgetId = '', student = {}) => {
  const selected = getSelectedWidgets(state, student)
  if (!selected.includes(widgetId)) {
    return
  }
  
  const reordered = selected.filter((id) => id !== widgetId)
  reordered.push(widgetId)
  
  state.iconOrderProfiles[student.id] = reordered
  saveIconOrderStore(state.iconOrderProfiles)
}
