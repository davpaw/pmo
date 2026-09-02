/**
 * Student Portal Main Application
 * Modular entry point that composes all portal functionality
 */

// Import styles and configuration
import './style.css'
import portalBranding from './portal-branding.json'
import { studentPortalDefaults, studentPortalPackage } from './index.js'

// Import from workspace root using relative paths
import {
  financeModel,
  recordsWorkspaceModel,
  roleProfiles,
  sampleUsers,
  schedulingModel,
  studentDomainModel,
  supportWorkspaceModel,
} from '../../../src/portal-data.js'

import {
  buildStudentAidIntegrationResponse,
  resolveStudentAidStatus,
} from '../../../src/contracts/student-aid-integration.js'

import { buildLogMapChannelsViewModel } from '../../../src/integrations/logmap-client.js'
import { buildMockStudentScheduleOptions, buildSampleStudentAIRouterPayload, deriveAIRouterTaskForStudent } from '../../../src/integrations/ai-router-client.js'
import { buildJiraIssuePayload, getJiraRuntimeConfig } from '../../../src/integrations/jira-client.js'
import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

// Import local modules
import { buildPortalLifecycleStatus } from './lifecycle-status.js'
import { buildStudentApplicationStatus, studentPortalApplicationStatus } from './application-status.js'

// Import constants, utilities, branding, and state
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
  PHASE_LABELS,
  PHASE_ORDER,
  WEEKDAY_ORDER,
  REGISTRATION_MODALITY_OPTIONS,
  TOP_ROW_CARD_IDS,
  CLASS_LOCATION_ROTATION,
  BRANDING_SOURCE_PRESETS,
  THEME_REGISTRY,
  WIDGET_REGISTRY,
  DEFAULT_WIDGETS,
  STUDENT_MODULE_WIDGET_IDS
} from './constants.js'

import {
  toDisplayLabelFromId,
  getWidgetRegistryProfile,
  hashCode,
  escapeHtml,
  formatCurrency,
  toMonthDayNumber,
  detectAcademicPhase,
  normalizeDomain,
  buildBrandingFromDomain,
  inferBrandingDomainFromPrompt,
  extractBrandingDomainFromPrompt,
  getRandomLocation,
  getPhaseLabel
} from './utils.js'

import {
  buildDefaultBrand,
  buildBrandThemeFromSource,
  parseStore as parseBrandStore,
  saveStore as saveBrandStore,
  parseBrandSourceStore,
  saveBrandSourceStore,
  readTheme,
  writeTheme,
  getTheme,
  setBrandSourceDomain,
  applyBrandingSourceFromAI,
  buildBrandingCarouselOptions,
  setBrand,
  getBrand,
  getWidgetAccentColor
} from './branding.js'

import {
  initState,
  parseWidgetStore,
  saveWidgetStore,
  parseIconOrderStore,
  saveIconOrderStore,
  parseTopRowOrderStore,
  saveTopRowOrderStore,
  parseClassMessageStore,
  saveClassMessageStore,
  parseClassAttachmentStore,
  saveClassAttachmentStore,
  parseSupportTicketStore,
  saveSupportTicketStore,
  parseSupportTicketResultStore,
  saveSupportTicketResultStore,
  parseRegistrationPlanStore,
  saveRegistrationPlanStore,
  parseCatalogStateStore,
  saveCatalogStateStore,
  getSelectedWidgets,
  setSelectedWidgets,
  toggleWidgetSelection,
  getOrderedSelectedWidgets,
  moveSelectedWidgetToEnd
} from './state.js'

// DOM elements
const app = document.querySelector('#app')
const studentCandidates = sampleUsers.filter((user) => (user.roles || []).some((role) => ['student-full', 'student-part', 'enrollee'].includes(role)))
const defaultStudent = studentCandidates[0] || sampleUsers[0]

// Initialize state using the new state module
const state = initState(portalBranding, defaultStudent)

// Function to get current student
const getStudent = () => {
  return studentCandidates.find((student) => student.id === state.studentId) || defaultStudent
}

// Re-export for use by other modules
window.StudentPortal = {
  getStudent,
  getBrand: () => getBrand(getStudent(), state, portalBranding),
  getTheme: () => getTheme(state.themeId),
  state,
  constants: {
    PHASE_LABELS,
    WIDGET_REGISTRY,
    DEFAULT_WIDGETS,
    STUDENT_MODULE_WIDGET_IDS
  }
}

// Rest of the application logic will follow...
// This is a starting point for the modular refactoring.

console.log('Student Portal initialized with modular architecture')
console.log('Available widgets:', WIDGET_REGISTRY.length)
console.log('Default theme:', state.themeId)

// For now, render a simple message to show the modular structure works
app.innerHTML = `
  <div class="portal-shell">
    <h1>Student Portal - Modular Architecture</h1>
    <p>Portal is loading with ${WIDGET_REGISTRY.length} available widgets...</p>
    <p>Current student: ${getStudent().name || 'Unknown'}</p>
    <p>Theme: ${state.themeId}</p>
  </div>
`