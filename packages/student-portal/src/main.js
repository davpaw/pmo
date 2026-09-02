import './style.css'
import './mobile-styles.css'
import portalBranding from './portal-branding.json'
import { studentPortalDefaults, studentPortalPackage } from './index.js'
import { loadWidget, preloadWidget, preloadWidgets, getWidgetStatus, canLazyLoadWidget } from './widget-loader.js'
import { initializeA11y, runA11yAudit, WCAG_GUIDELINES, addA11yViolation, getA11yReport } from './a11y.js'
import { initializeI18n, translate, DEFAULT_LOCALE, SUPPORTED_LOCALES, setLocale, getCurrentLocale } from './i18n.js'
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
import { buildDormSelectionModel } from './dorm-selection.js'
import { buildMockStudentScheduleOptions, buildSampleStudentAIRouterPayload, deriveAIRouterTaskForStudent } from '../../../src/integrations/ai-router-client.js'
import { buildJiraIssuePayload, getJiraRuntimeConfig } from '../../../src/integrations/jira-client.js'
import { buildPortalLifecycleStatus } from './lifecycle-status.js'
import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

const STORAGE_KEY = 'highered-student-portal-branding-v1'
const WIDGET_STORAGE_KEY = 'highered-student-portal-widgets-v1'
const THEME_STORAGE_KEY = 'highered-student-portal-theme-v1'
const ICON_ORDER_STORAGE_KEY = 'highered-student-portal-icon-order-v1'
const TOP_ROW_ORDER_STORAGE_KEY = 'highered-student-portal-top-row-order-v1'
const CLASS_MESSAGE_STORAGE_KEY = 'highered-student-portal-class-messages-v1'
const CLASS_ATTACHMENT_STORAGE_KEY = 'highered-student-portal-class-attachments-v1'
const SUPPORT_TICKET_STORAGE_KEY = 'highered-student-portal-support-ticket-v1'
const SUPPORT_TICKET_RESULT_STORAGE_KEY = 'highered-student-portal-support-ticket-result-v1'
const BRAND_SOURCE_STORAGE_KEY = 'highered-student-portal-brand-source-v1'
const REGISTRATION_PLAN_STORAGE_KEY = 'highered-student-portal-registration-plan-v1'
const CATALOG_STATE_STORAGE_KEY = 'highered-student-portal-catalog-state-v1'
const app = document.querySelector('#app')
const studentCandidates = sampleUsers.filter((user) => (user.roles || []).some((role) => ['student-full', 'student-part', 'enrollee'].includes(role)))
const defaultStudent = studentCandidates[0] || sampleUsers[0]
const PHASE_LABELS = {
  add_drop: 'Start of semester',
  midterm: 'Midterm checkpoint',
  finals: 'End of semester / finals',
  break: 'Break and prep',
}
const PHASE_ORDER = ['add_drop', 'midterm', 'finals', 'break']
const WEEKDAY_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
const REGISTRATION_MODALITY_OPTIONS = ['onsite', 'online', 'hybrid']
const TOP_ROW_CARD_IDS = ['classes', 'schedule']
const CLASS_LOCATION_ROTATION = [
  'Cathedral of Learning · Floor 2',
  'Benedum Hall · Room 124',
  'Hillman Library · Seminar B',
  'Posvar Hall · Room 1510',
  'Chevron Science Center · Lab 4',
]
const BRANDING_SOURCE_PRESETS = {
  'steelers.com': {
    accent: '#ffb612',
    accentSoft: '#fff0b8',
    panelGlow: '#101820',
    motto: 'Black and gold focus mode',
    bgA: '#1a1a1a',
    bgB: '#43310a',
    bgC: '#120f08',
    brandingLogoUrl: 'https://static.clubs.nfl.com/image/upload/steelers/lh2l9pnrtc560pbbsydy',
    brandingBackgroundUrl: 'https://static.clubs.nfl.com/image/upload/t_landscape_tablet/f_auto/steelers/pedf9tc9qbedismlkd8b.jpg',
  },
  'geaerospace.com': {
    accent: '#0b5cab',
    accentSoft: '#dcecff',
    panelGlow: '#0e213d',
    motto: 'Future of flight mode',
    bgA: '#e9f3ff',
    bgB: '#c6def8',
    bgC: '#e2ebf5',
  },
}

const THEME_REGISTRY = [
  {
    id: 'white',
    label: 'White Canvas',
    cssThemeId: 'mist',
    vars: {
      bgA: '#f3f7fb',
      bgB: '#edf4ff',
      bgC: '#e6edf7',
      surface: 'rgba(255,255,255,0.82)',
      surfaceStrong: 'rgba(255,255,255,0.94)',
      text: '#1e2a3a',
      muted: '#51607a',
      stroke: 'rgba(148, 163, 184, 0.34)',
      accent: '#003594',
      accentSoft: '#eaf1ff',
    },
  },
  {
    id: 'black-grey',
    label: 'Black / Grey',
    cssThemeId: 'graphite',
    vars: {
      bgA: '#050505',
      bgB: '#111111',
      bgC: '#1f1f1f',
      surface: 'rgba(24,24,27,0.82)',
      surfaceStrong: 'rgba(39,39,42,0.94)',
      text: '#f5f5f5',
      muted: '#d4d4d8',
      stroke: 'rgba(255,255,255,0.10)',
      accent: '#a3a3a3',
      accentSoft: '#3f3f46',
    },
  },
]

const WIDGET_REGISTRY = [
  { id: 'classes', label: 'Classes', glyph: 'calendar', size: 'medium' },
  { id: 'admissions', label: 'Admissions', glyph: 'target', size: 'medium' },
  { id: 'enrollment', label: 'Enrollment', glyph: 'status', size: 'medium' },
  { id: 'registration', label: 'Registration', glyph: 'target', size: 'medium' },
  { id: 'academics', label: 'Academics', glyph: 'calendar', size: 'medium' },
  { id: 'records', label: 'Records', glyph: 'status', size: 'medium' },
  { id: 'finances', label: 'Finances', glyph: 'wallet', size: 'medium' },
  { id: 'support', label: 'Support Module', glyph: 'lifebuoy', size: 'medium' },
  { id: 'dorms', label: 'Dorms', glyph: 'person', size: 'medium' },
  { id: 'food-plans', label: 'Food Plans', glyph: 'spark', size: 'medium' },
  { id: 'student-id', label: 'Student ID', glyph: 'person', size: 'medium' },
  { id: 'parking', label: 'Parking', glyph: 'road', size: 'medium' },
  { id: 'student-health', label: 'Student Health', glyph: 'shield', size: 'medium' },
  { id: 'traffic', label: 'Traffic', glyph: 'road', size: 'small' },
  { id: 'transit', label: 'Transit', glyph: 'route', size: 'small' },
  { id: 'messages', label: 'Messages', glyph: 'chat', size: 'medium' },
  { id: 'catalog-browser', label: 'Continuing Ed', glyph: 'spark', size: 'medium' },
  { id: 'busmap', label: 'BusMap', glyph: 'map', size: 'small' },
  { id: 'priorities', label: 'Focus', glyph: 'target', size: 'large' },
  { id: 'schedule', label: 'Schedule', glyph: 'calendar', size: 'medium' },
  { id: 'finance-records', label: 'Money', glyph: 'wallet', size: 'medium' },
  { id: 'support-ai', label: 'Support', glyph: 'lifebuoy', size: 'medium' },
  { id: 'profile', label: 'Profile', glyph: 'person', size: 'small' },
]
const DEFAULT_WIDGETS = ['classes', 'registration', 'traffic', 'transit', 'messages', 'catalog-browser']

const STUDENT_MODULE_WIDGET_IDS = new Set([
  'admissions',
  'enrollment',
  'registration',
  'academics',
  'records',
  'finances',
  'support',
  'dorms',
  'food-plans',
  'student-id',
  'parking',
  'student-health',
])

const toDisplayLabelFromId = (value = '') => {
  return String(value)
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

const getWidgetRegistryProfile = (widgetId = '') => {
  if (widgetId === 'classes') {
    return {
      category: 'Student / Academics',
      author: 'Academic Experience Team',
      color: '#2563eb',
      description: 'Instructor messages, class notes, and attachment quick actions in one place.',
      sneakPeek: ['Teacher message thread', 'Read/clear toggle', 'Quick attachment upload'],
    }
  }

  if (widgetId === 'registration') {
    return {
      category: 'Student / Registration',
      author: 'Enrollment Systems Team',
      color: '#9333ea',
      description: 'Compare schedule options with constraints before final enrollment actions.',
      sneakPeek: ['A/B/C schedule options', 'Rule-aware constraints', 'Weekly lineup summary'],
    }
  }

  if (widgetId === 'messages') {
    return {
      category: 'Student / Communication',
      author: 'Student Communications Team',
      color: '#0f766e',
      description: 'Channel-style inbox for advisor, class, and support updates.',
      sneakPeek: ['Unread badges', 'Urgent channel highlight', 'Thread-style message cards'],
    }
  }

  if (widgetId === 'schedule') {
    return {
      category: 'Student / Planning',
      author: 'Planning and Advising Team',
      color: '#dc2626',
      description: 'Weekly calendar plus calendar alerts for add/drop and milestone windows.',
      sneakPeek: ['Week grid + async lane', 'Academic alerts tab', 'Enrollment reminder tab'],
    }
  }

  if (widgetId === 'dorms') {
    return {
      category: 'Student / Campus life',
      author: 'Housing and Residence Life',
      color: '#0f766e',
      description: 'Compare residence hall options on a campus map and rank preferred housing by route, bus access, and fit.',
      sneakPeek: ['Campus map view', 'Busline-aware ranking', 'Residence hall comparison'],
    }
  }

  if (widgetId === 'busmap') {
    return {
      category: 'Student / Campus mobility',
      author: 'Mobility and Transit Team',
      color: '#1d4ed8',
      description: 'Check routes, shuttle timing, and parking changes before class trips and evening campus travel.',
      sneakPeek: ['Route timing', 'Busline view', 'Campus access updates'],
    }
  }

  if (widgetId === 'support-ai' || widgetId === 'support') {
    return {
      category: 'Student / Support',
      author: 'Student Success Support Team',
      color: '#ea580c',
      description: 'Support intake with Jira scaffold and LogMap routing transparency.',
      sneakPeek: ['Ticket draft form', 'Payload preview', 'Queue and ETA route trace'],
    }
  }

  if (STUDENT_MODULE_WIDGET_IDS.has(widgetId)) {
    const label = toDisplayLabelFromId(widgetId)
    return {
      category: 'Student / Module shell',
      author: 'HigherEd Platform Team',
      color: '#1d4ed8',
      description: `${label} module widget with context-safe starter actions and AI-ready shell content.`,
      sneakPeek: ['Module context snapshot', 'Starter actions', 'Extensible shell scaffold'],
    }
  }

  return {
    category: 'Student / Utility',
    author: 'HigherEd Core Widgets Team',
    color: '#475569',
    description: 'Widget is available in the student launcher and can be enabled for quick access.',
    sneakPeek: ['Icon launcher shortcut', 'Home-screen placement', 'Extensible widget surface'],
  }
}

const hashCode = (value = '') => {
  return [...String(value)].reduce((result, char) => (result * 31 + char.charCodeAt(0)) % 360, 23)
}

const buildDefaultBrand = (student) => {
  const hue = hashCode(student.id || student.name)
  const schoolColors = portalBranding.schoolColors || {}
  const defaultFonts = portalBranding.defaultFonts || {}
  return {
    accent: schoolColors.primary || `hsl(${hue} 68% 44%)`,
    accentSoft: schoolColors.panel || `hsl(${(hue + 42) % 360} 82% 84%)`,
    panelGlow: schoolColors.secondary || `hsl(${(hue + 20) % 360} 72% 95%)`,
    motto: portalBranding.defaultMotto || `${student.name.split(' ')[0]}'s momentum dashboard`,
    bgA: '',
    bgB: '',
    bgC: '',
    headingFont: defaultFonts.heading || 'Space Grotesk',
    bodyFont: defaultFonts.body || 'IBM Plex Sans',
    brandingSourceDomain: '',
    brandingLogoUrl: '',
    brandingBackgroundUrl: '',
  }
}

const buildBrandThemeFromSource = (domain = '', student = defaultStudent) => {
  const preset = BRANDING_SOURCE_PRESETS[domain]
  if (preset) {
    return preset
  }

  const hue = hashCode(domain || student.id || student.name)
  return {
    accent: `hsl(${hue} 76% 42%)`,
    accentSoft: `hsl(${(hue + 22) % 360} 82% 86%)`,
    panelGlow: `hsl(${(hue + 180) % 360} 24% 16%)`,
    motto: `${domain.replace(/\.com$/i, '')} inspired portal`,
    bgA: `hsl(${hue} 56% 94%)`,
    bgB: `hsl(${(hue + 18) % 360} 58% 86%)`,
    bgC: `hsl(${(hue + 200) % 360} 38% 91%)`,
  }
}

const parseStore = () => {
  const raw = window.localStorage.getItem(STORAGE_KEY)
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

const saveStore = () => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.brandProfiles))
}

const parseWidgetStore = () => {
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

const saveWidgetStore = () => {
  window.localStorage.setItem(WIDGET_STORAGE_KEY, JSON.stringify(state.widgetProfiles))
}

const parseIconOrderStore = () => {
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

const saveIconOrderStore = () => {
  window.localStorage.setItem(ICON_ORDER_STORAGE_KEY, JSON.stringify(state.iconOrderProfiles))
}

const parseTopRowOrderStore = () => {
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

const saveTopRowOrderStore = () => {
  window.localStorage.setItem(TOP_ROW_ORDER_STORAGE_KEY, JSON.stringify(state.topRowOrderProfiles))
}

const parseClassMessageStore = () => {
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

const saveClassMessageStore = () => {
  window.localStorage.setItem(CLASS_MESSAGE_STORAGE_KEY, JSON.stringify(state.classMessageProfiles))
}

const parseClassAttachmentStore = () => {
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

const saveClassAttachmentStore = () => {
  window.localStorage.setItem(CLASS_ATTACHMENT_STORAGE_KEY, JSON.stringify(state.classAttachmentProfiles))
}

const parseSupportTicketStore = () => {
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

const saveSupportTicketStore = () => {
  window.localStorage.setItem(SUPPORT_TICKET_STORAGE_KEY, JSON.stringify(state.supportTicketProfiles))
}

const parseSupportTicketResultStore = () => {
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

const saveSupportTicketResultStore = () => {
  window.localStorage.setItem(SUPPORT_TICKET_RESULT_STORAGE_KEY, JSON.stringify(state.supportTicketResultProfiles))
}

const parseBrandSourceStore = () => {
  const raw = window.localStorage.getItem(BRAND_SOURCE_STORAGE_KEY)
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

const saveBrandSourceStore = () => {
  window.localStorage.setItem(BRAND_SOURCE_STORAGE_KEY, JSON.stringify(state.brandSourceProfiles))
}

const parseRegistrationPlanStore = () => {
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

const saveRegistrationPlanStore = () => {
  window.localStorage.setItem(REGISTRATION_PLAN_STORAGE_KEY, JSON.stringify(state.registrationPlanProfiles))
}

const parseCatalogStateStore = () => {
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

const saveCatalogStateStore = () => {
  window.localStorage.setItem(CATALOG_STATE_STORAGE_KEY, JSON.stringify(state.catalogStateProfiles))
}

const normalizeDomain = (value = '') => {
  const cleaned = String(value || '').trim().toLowerCase()
  if (!cleaned) {
    return ''
  }

  const withProtocol = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`
  try {
    const parsed = new URL(withProtocol)
    return parsed.hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

const buildBrandingFromDomain = (domain = '') => {
  if (!domain) {
    return {
      brandingSourceDomain: '',
      brandingLogoUrl: '',
      brandingBackgroundUrl: '',
    }
  }

  const preset = BRANDING_SOURCE_PRESETS[domain] || {}

  return {
    brandingSourceDomain: domain,
    brandingLogoUrl: preset.brandingLogoUrl || `https://logo.clearbit.com/${domain}`,
    brandingBackgroundUrl: preset.brandingBackgroundUrl || `https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=1600&q=80&sig=${encodeURIComponent(domain)}`,
  }
}

const setBrandSourceDomain = (domainValue = '') => {
  const student = getStudent()
  const normalized = normalizeDomain(domainValue)

  if (!normalized) {
    delete state.brandSourceProfiles[student.id]
    saveBrandSourceStore()
    return ''
  }

  state.brandSourceProfiles[student.id] = normalized
  saveBrandSourceStore()
  setBrand(buildBrandThemeFromSource(normalized, student))
  return normalized
}

const inferBrandingDomainFromPrompt = (question = '') => {
  const text = String(question || '').toLowerCase()
  const namedBrandMatch = text.match(/(?:use|set|switch to|change to|brand)\s+([a-z0-9 .&-]+?)\s*(?:for\s+branding|branding|theme|colors|look)?$/i)
  const fromBrandMatch = text.match(/(?:branding|theme|colors|look)(?:\s+from|\s+for)?\s+([a-z0-9 .&-]+)/i)
  const rawCandidate = namedBrandMatch?.[1] || fromBrandMatch?.[1] || ''
  if (!rawCandidate) {
    return ''
  }

  const slug = rawCandidate
    .replace(/[^a-z0-9 ]/gi, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .filter((token) => !['the', 'site', 'branding', 'brand', 'theme', 'colors', 'look'].includes(token))
    .join('')

  return slug ? normalizeDomain(`${slug}.com`) : ''
}

const extractBrandingDomainFromPrompt = (question = '') => {
  const text = String(question || '')
  const commandMatch = text.match(/(?:brand(?:ing)?\s+(?:site|source|content)|use\s+site|use\s+for\s+branding|set\s+branding\s+source)\s*[:=-]?\s*(https?:\/\/)?([a-z0-9.-]+\.[a-z]{2,})(?:\/[\w\-./?%&=]*)?/i)
  if (commandMatch) {
    return normalizeDomain(commandMatch[2])
  }

  const domainFallback = text.match(/\b([a-z0-9.-]+\.[a-z]{2,})\b/i)
  if (!domainFallback) {
    return inferBrandingDomainFromPrompt(text)
  }

  if (!/(brand|branding|theme|logo|background)/i.test(text)) {
    return inferBrandingDomainFromPrompt(text)
  }

  return normalizeDomain(domainFallback[1]) || inferBrandingDomainFromPrompt(text)
}

const applyBrandingSourceFromAI = (question = '') => {
  if (!/(brand|branding|theme|logo|background|site|source)/i.test(question)) {
    return ''
  }

  if (/(clear|reset)\s+(brand|branding)\s+(site|source)/i.test(question)) {
    setBrandSourceDomain('')
    state.brandCarouselOpen = false
    state.brandCarouselDomain = ''
    state.brandCarouselOptions = []
    return 'Branding source cleared. Reverted to Pitt default branding content.'
  }

  const domain = extractBrandingDomainFromPrompt(question)
  if (!domain) {
    return 'Branding request is unclear. Name a brand or site, for example: use steelers for branding.'
  }

  const appliedDomain = setBrandSourceDomain(domain)
  if (!appliedDomain) {
    return ''
  }

  state.brandCarouselDomain = appliedDomain
  state.brandCarouselOptions = buildBrandingCarouselOptions(appliedDomain)
  state.brandCarouselOpen = state.brandCarouselOptions.length > 0

  const currentBrand = getBrand()
  if (!currentBrand.brandingBackgroundUrl && state.brandCarouselOptions[0]?.url) {
    setBrand({ brandingBackgroundUrl: state.brandCarouselOptions[0].url })
  }

  return `Branding source set to ${appliedDomain}. Select a background from the image carousel.`
}

const readTheme = () => {
  const raw = window.localStorage.getItem(THEME_STORAGE_KEY)
  if (!raw) {
    return THEME_REGISTRY.some((theme) => theme.id === portalBranding.defaultTheme) ? portalBranding.defaultTheme : 'midnight'
  }
  return THEME_REGISTRY.some((theme) => theme.id === raw) ? raw : (THEME_REGISTRY.some((theme) => theme.id === portalBranding.defaultTheme) ? portalBranding.defaultTheme : 'midnight')
}

const writeTheme = () => {
  window.localStorage.setItem(THEME_STORAGE_KEY, state.themeId)
}

const state = {
  studentId: defaultStudent.id,
  brandProfiles: parseStore(),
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
  themeId: readTheme(),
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

const escapeHtml = (value = '') => {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

const formatCurrency = (value = 0) => {
  const numericValue = Number(value)
  if (!Number.isFinite(numericValue)) {
    return '$0.00'
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(numericValue)
}

const toMonthDayNumber = (dateValue = new Date()) => {
  const month = String(dateValue.getMonth() + 1).padStart(2, '0')
  const day = String(dateValue.getDate()).padStart(2, '0')
  return Number.parseInt(`${month}${day}`, 10)
}

const detectAcademicPhase = (dateValue = new Date()) => {
  const target = toMonthDayNumber(dateValue)
  const windows = studentDomainModel.academicCalendarWindows || []
  for (const window of windows) {
    const start = Number.parseInt(String(window.start || '').replace('-', ''), 10)
    const end = Number.parseInt(String(window.end || '').replace('-', ''), 10)
    if (target >= start && target <= end) {
      return window.phase
    }
  }
  return 'midterm'
}

const resolveAcademicPhase = () => {
  if (state.phaseOverride !== 'auto') {
    return state.phaseOverride
  }
  return detectAcademicPhase(new Date())
}

const buildPriorityCards = ({ student, phase }) => {
  const status = student.status || {}
  const cards = []

  if (phase === 'finals') {
    cards.push(
      {
        title: 'Finalize grades and exam plan',
        why: 'End-of-term outcomes depend on grade checks and final-exam timing.',
        actions: 'Open grades, confirm finals schedule, and resolve conflicts.',
      },
      {
        title: 'Reserve focused study time',
        why: 'Library and desk reservations fill quickly during finals windows.',
        actions: 'Check library hours and reserve a desk block for priority courses.',
      },
      {
        title: 'Register next-semester classes',
        why: 'Seat availability can drop before current term officially closes.',
        actions: 'Build schedule options and submit preferred registration plan.',
      },
    )
  } else if (phase === 'add_drop') {
    cards.push(
      {
        title: 'Lock today class logistics',
        why: 'Early-term reliability depends on clear class location and timing.',
        actions: 'Verify next class location, route, and class access links.',
      },
      {
        title: 'Coordinate peer access',
        why: 'Study groups and peer overlap are most useful at term launch.',
        actions: 'See who is in your sections and open your peer-access sharing controls.',
      },
      {
        title: 'Activate meal-plan flow',
        why: 'Dining usage and menu context matter most in week-one routines.',
        actions: 'Check meal balance, today menu, and dining locations near next class.',
      },
    )
  } else if (phase === 'midterm') {
    cards.push(
      {
        title: 'Progress checkpoint',
        why: 'Midterm period is the best intervention point for academic risk.',
        actions: 'Review current grade trend and queue support for courses below target.',
      },
      {
        title: 'Status-to-action triage',
        why: 'Holds and open tasks can block upcoming enrollment actions.',
        actions: 'Clear blockers now to protect registration and aid continuity.',
      },
    )
  } else {
    cards.push(
      {
        title: 'Prep next term foundations',
        why: 'Break periods are best for low-pressure planning and documentation.',
        actions: 'Draft next-term schedule and pre-complete aid and support checklists.',
      },
      {
        title: 'Close unresolved carryover',
        why: 'Open cases from prior terms create avoidable start-term friction.',
        actions: 'Resolve remaining support cases and pending records requests.',
      },
    )
  }

  if ((status.activeHolds || 0) > 0) {
    cards.unshift({
      title: 'Clear institutional holds',
      why: `${status.activeHolds} hold(s) currently block key student workflows.`,
      actions: 'Open hold detail, confirm owner, and resolve in priority order.',
    })
  }

  if ((status.waitlistOffers || 0) > 0) {
    cards.unshift({
      title: 'Respond to waitlist offers',
      why: `${status.waitlistOffers} active offer(s) may expire quickly.`,
      actions: 'Review seat timing, schedule fit, and accept/decline decision path.',
    })
  }

  return cards.slice(0, 5)
}

const buildPhaseQuestionSuggestions = (phase) => {
  if (phase === 'finals') {
    return [
      'What are my finals this week and where are they?',
      'How are my grades trending and what should I fix first?',
      'Can I reserve a library desk tonight?',
      'Can I register now for next semester classes?',
    ]
  }

  if (phase === 'add_drop') {
    return [
      'What is my next class and where is it?',
      'Who in my friend group is in my sections?',
      'Show me meal-plan menu options near my next class.',
      'Do I have any schedule conflicts this week?',
    ]
  }

  if (phase === 'midterm') {
    return [
      'Which course is my highest risk right now?',
      'What support options can I use this week?',
      'Are any holds or tasks blocking my progress?',
    ]
  }

  return [
    'What should I do during break to prepare next term?',
    'Which documents should I complete before classes resume?',
  ]
}

const answerQuestionWithContext = ({ question, student, phase, aiPayload }) => {
  const text = String(question || '').toLowerCase()
  const nextActions = aiPayload.context.allowedActions || []
  const hints = aiPayload.context.workflowHints || []
  const scheduleSignal = student.status?.todaySchedule || 'No live schedule signal currently available.'
  const registrationProfile = state.registrationPlanProfiles[student.id] || {}
  const selectedPlan = registrationProfile.selectedPlanId || 'no plan selected'
  const registrationStatus = registrationProfile.status ? String(registrationProfile.status).replaceAll('_', ' ') : 'draft in progress'

  const studentManagementScope = 'This assistant is limited to student-management support: status, registration, holds, billing, financial aid, records, and approved support workflows.'

  if (/grade|gpa|final/i.test(text) && phase === 'finals') {
    return `${studentManagementScope} Finals priority: review grade trend first, then confirm exam schedule windows. Next steps: open Records for grade checks, then Registration for next-term planning. Suggested actions: ${nextActions.join(', ')}.`
  }

  if (/library|desk|reservation|study/i.test(text) && phase === 'finals') {
    return 'Finals library support: check extended library hours first, then reserve a desk for your highest-impact course block. If reservations are full, queue support escalation for alternative study spaces.'
  }

  if (/register|next semester|next term|class(es)? next/i.test(text)) {
    return `Registration guidance: start with eligibility and hold checks, then generate schedule options A/B/C and submit your preferred plan. Current selection: ${selectedPlan}; status: ${registrationStatus}. Workflow hint: ${hints[0] || 'Use schedule-fit rules before submission.'}`
  }

  if (/next class|where|location|room|schedule/i.test(text) && phase === 'add_drop') {
    return `Start-term class logistics: your current signal is "${scheduleSignal}". Next actions: verify class location, route time, and any room updates before departure.`
  }

  if (/peer|friend|group|classmate/i.test(text) && phase === 'add_drop') {
    return 'Peer access guidance: open friend-sharing controls, confirm consented peers, and compare section overlap to coordinate labs and study blocks.'
  }

  if (/meal|menu|cafeteria|dining/i.test(text) && phase === 'add_drop') {
    return `Dining guidance: check meal balance first, then view menu options near your next class location. If balance appears low, route to finance and support for plan-change options.`
  }

  return `Contextual answer (${PHASE_LABELS[phase]}): prioritize blockers first (holds, waitlist, tasks), then execute the top student action. Suggested action lane: ${nextActions[0] || 'general guidance'}.`
}

const getStudent = () => {
  return studentCandidates.find((student) => student.id === state.studentId) || defaultStudent
}

const getBrand = () => {
  const student = getStudent()
  const defaults = buildDefaultBrand(student)
  const theme = getTheme()
  const themeBrand = {
    accent: theme.vars.accent || defaults.accent,
    accentSoft: theme.vars.accentSoft || defaults.accentSoft,
  }
  const sourceDomain = normalizeDomain(state.brandSourceProfiles[student.id] || '')
  const derivedSource = buildBrandingFromDomain(sourceDomain)
  return {
    ...defaults,
    ...themeBrand,
    ...derivedSource,
    ...(state.brandProfiles[student.id] || {}),
  }
}

const getWidgetAccentColor = (widgetId = '') => {
  if (widgetId === 'weather') {
    return '#ffb81c'
  }

  if (widgetId === 'portal-ai') {
    return getTheme().vars.accent || portalBranding.schoolColors.primary || '#003594'
  }

  return getWidgetRegistryProfile(widgetId).color || getTheme().vars.accent || '#003594'
}

const prioritizeScheduleOptions = (scheduleOptions = [], selectedPlanId = '') => {
  const options = Array.isArray(scheduleOptions) ? scheduleOptions.slice() : []
  if (!selectedPlanId) {
    return options
  }

  const selectedIndex = options.findIndex((option) => option.label === selectedPlanId)
  if (selectedIndex <= 0) {
    return options
  }

  const [selected] = options.splice(selectedIndex, 1)
  options.unshift(selected)
  return options
}

const buildBrandingCarouselOptions = (domain = '') => {
  if (!domain) {
    return []
  }

  const preset = BRANDING_SOURCE_PRESETS[domain] || {}
  const keyword = domain.replace(/\.[a-z]{2,}$/i, '').replace(/[^a-z0-9]/gi, ' ').trim() || 'brand'
  const seed = keyword.toLowerCase().replace(/\s+/g, '-')
  const options = []

  if (preset.brandingBackgroundUrl) {
    options.push({
      id: 'preset',
      label: 'Curated',
      url: preset.brandingBackgroundUrl,
    })
  }

  options.push(
    {
      id: 'brand-shot-1',
      label: `${keyword} spotlight`,
      url: `https://loremflickr.com/1600/900/${encodeURIComponent(keyword)}?lock=31`,
    },
    {
      id: 'brand-shot-2',
      label: `${keyword} city`,
      url: `https://loremflickr.com/1600/900/${encodeURIComponent(keyword)},city?lock=67`,
    },
    {
      id: 'brand-shot-3',
      label: `${keyword} team`,
      url: `https://loremflickr.com/1600/900/${encodeURIComponent(keyword)},team?lock=92`,
    },
    {
      id: 'seeded-1',
      label: 'Editorial 1',
      url: `https://picsum.photos/seed/${encodeURIComponent(`${seed}-1`)}/1600/900`,
    },
    {
      id: 'seeded-2',
      label: 'Editorial 2',
      url: `https://picsum.photos/seed/${encodeURIComponent(`${seed}-2`)}/1600/900`,
    },
  )

  return options
}

const setBrand = (partial) => {
  const student = getStudent()
  state.brandProfiles[student.id] = {
    ...getBrand(),
    ...partial,
  }
  saveStore()
}

const getWidgetRegistryById = (widgetId) => {
  if (widgetId === 'safety') {
    return {
      id: 'safety',
      label: 'Safety',
      glyph: 'shield',
      size: 'medium',
    }
  }
  return WIDGET_REGISTRY.find((widget) => widget.id === widgetId)
}

const getSelectedWidgets = () => {
  const student = getStudent()
  const selected = state.widgetProfiles[student.id]
  if (!Array.isArray(selected) || !selected.length) {
    return DEFAULT_WIDGETS.slice()
  }
  const normalized = selected.filter((widgetId) => Boolean(getWidgetRegistryById(widgetId)))
  if (!normalized.includes('messages')) {
    normalized.push('messages')
  }
  return normalized
}

const setSelectedWidgets = (widgetIds = []) => {
  const student = getStudent()
  const unique = [...new Set(widgetIds)].filter((widgetId) => Boolean(getWidgetRegistryById(widgetId)))
  state.widgetProfiles[student.id] = unique.length ? unique : DEFAULT_WIDGETS.slice()
  saveWidgetStore()
}

const toggleWidgetSelection = (widgetId) => {
  const selected = getSelectedWidgets()
  if (selected.includes(widgetId)) {
    const reduced = selected.filter((id) => id !== widgetId)
    if (!reduced.length) {
      return
    }
    setSelectedWidgets(reduced)
    return
  }

  setSelectedWidgets([...selected, widgetId])
  const nextOrder = getOrderedSelectedWidgets()
  setSelectedIconOrder([widgetId, ...nextOrder.filter((id) => id !== widgetId)])
}

const getTheme = () => {
  return THEME_REGISTRY.find((theme) => theme.id === state.themeId) || THEME_REGISTRY[0]
}

const applyTheme = () => {
  const theme = getTheme()
  const isWhiteTheme = theme.id === 'white'

  document.documentElement.setAttribute('data-theme', theme.cssThemeId || theme.id)
  document.documentElement.style.setProperty('--theme-bg-a', theme.vars.bgA)
  document.documentElement.style.setProperty('--theme-bg-b', theme.vars.bgB)
  document.documentElement.style.setProperty('--theme-bg-c', theme.vars.bgC)
  document.documentElement.style.setProperty('--surface', theme.vars.surface)
  document.documentElement.style.setProperty('--surface-strong', theme.vars.surfaceStrong)
  document.documentElement.style.setProperty('--ink', theme.vars.text)
  document.documentElement.style.setProperty('--muted', theme.vars.muted)
  document.documentElement.style.setProperty('--stroke', theme.vars.stroke)
  document.documentElement.style.setProperty('--brand-accent', theme.vars.accent || portalBranding.schoolColors.primary || '#003594')
  document.documentElement.style.setProperty('--brand-accent-soft', theme.vars.accentSoft || portalBranding.schoolColors.panel || '#eaf1ff')
  document.documentElement.style.setProperty('--portal-background-opacity', isWhiteTheme ? '0.54' : '0.24')
  document.documentElement.style.setProperty('--portal-background-scrim', isWhiteTheme ? 'rgba(15, 23, 42, 0.22)' : 'rgba(255, 255, 255, 0.06)')
}

const applyBackground = (brand) => {
  const backgroundUrl = brand?.brandingBackgroundUrl
    || portalBranding.backgroundImageUrl
    || (brand?.brandingSourceDomain ? `https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=1600&q=80&sig=${encodeURIComponent(brand.brandingSourceDomain)}` : '')
  const backgroundPosition = portalBranding.backgroundImagePosition || 'center center'
  const backgroundOpacity = Number.isFinite(portalBranding.backgroundImageOpacity)
    ? portalBranding.backgroundImageOpacity
    : 0.24

  document.documentElement.style.setProperty('--portal-background-image', backgroundUrl ? `url('${backgroundUrl}')` : 'none')
  document.documentElement.style.setProperty('--portal-background-position', backgroundPosition)
  document.documentElement.style.setProperty('--portal-background-opacity', String(backgroundOpacity))
}

const buildMessageChannels = ({ student, phase }) => {
  const waitlist = Number(student.status?.waitlistOffers || 0)
  const tasks = Number(student.status?.openTasks || 0)

  return [
    {
      id: 'advising',
      label: 'Advising',
      unread: waitlist > 0 ? 2 : 1,
      detail: 'Advisor check-in and enrollment planning updates.',
    },
    {
      id: 'school',
      label: 'School',
      unread: phase === 'finals' ? 2 : 1,
      detail: 'Registrar and academic calendar notices.',
    },
    {
      id: 'financial-aid',
      label: 'Financial aid',
      unread: String(student.status?.financialAid || '').toLowerCase() === 'pending' ? 2 : 0,
      detail: 'Aid milestones, document requests, and disbursement alerts.',
    },
    {
      id: 'athletics',
      label: 'Athletics',
      unread: phase === 'add_drop' ? 1 : 0,
      detail: 'Campus game-day logistics and activity updates.',
    },
    {
      id: 'clubs',
      label: 'Clubs',
      unread: tasks > 1 ? 2 : 1,
      detail: 'Club announcements, event reminders, and invites.',
    },
  ]
}

const buildMessageInboxRows = ({ student, phase }) => {
  const channels = buildMessageChannels({ student, phase })
  const timeLabels = ['8:10 AM', '9:45 AM', '11:20 AM', '1:05 PM', '3:40 PM']

  return channels
    .map((channel, index) => {
      const unread = Number(channel.unread || 0)
      const urgent = channel.id === 'advising'
        ? Number(student.status?.waitlistOffers || 0) > 0
        : channel.id === 'school'
          ? phase === 'finals'
          : channel.id === 'financial-aid'
            ? String(student.status?.financialAid || '').toLowerCase() === 'pending'
            : channel.id === 'athletics'
              ? phase === 'add_drop'
              : Number(student.status?.openTasks || 0) > 1

      const subject = {
        advising: 'Plan review and schedule check-in',
        school: 'Term reminder and academic notice',
        'financial-aid': 'Action required for aid status',
        athletics: 'Game day and campus activities',
        clubs: 'New event and membership update',
      }[channel.id] || channel.label

      const preview = channel.detail
      const sentAt = timeLabels[index % timeLabels.length]

      return {
        id: channel.id,
        source: channel.label,
        subject,
        preview,
        sentAt,
        unread,
        isNew: unread > 0,
        urgent,
        priority: (unread > 0 ? 3 : 0) + (urgent ? 2 : 0) + (channel.id === 'financial-aid' ? 1 : 0),
      }
    })
    .sort((left, right) => right.priority - left.priority || right.unread - left.unread || Number(right.urgent) - Number(left.urgent))
}

const buildClassesBadge = ({ student, phase }) => {
  const classMessage = state.classMessageProfiles[student.id]
  if (!classMessage) {
    return 0
  }

  const messageText = String(classMessage.message || '').trim()
  const hasUnreadMessage = messageText.length > 0 && !Boolean(classMessage.isRead)
  if (hasUnreadMessage) {
    return 1
  }

  return 0
}

const getDefaultSupportTicketDraft = ({ student, phase }) => {
  const status = student.status || {}
  const firstName = String(student.name || 'Student').split(' ')[0]
  const queueOptions = supportWorkspaceModel.supportQueues || []
  const queue = queueOptions[0] || 'General support triage'
  const priority = String(status.holdSeverity || '').toLowerCase() === 'high'
    ? 'High'
    : (phase === 'finals' ? 'High' : 'Medium')
  const contextLine = status.todaySchedule ? `Current context: ${status.todaySchedule}.` : ''

  return {
    projectKey: 'PITT',
    issueType: 'Task',
    queue,
    priority,
    summary: `${firstName} needs support follow-up`,
    description: `Student request submitted from portal.\\n${contextLine}\\nPlease confirm next steps and expected response time.`,
    labels: 'student-support, student-portal',
  }
}

const getSupportTicketDraft = ({ student, phase }) => {
  const defaults = getDefaultSupportTicketDraft({ student, phase })
  const existing = state.supportTicketProfiles[student.id] || {}
  return {
    ...defaults,
    ...existing,
  }
}

const setSupportTicketDraftField = ({ studentId, field, value }) => {
  const allowed = ['projectKey', 'issueType', 'queue', 'priority', 'summary', 'description', 'labels']
  if (!allowed.includes(field)) {
    return
  }

  const existing = state.supportTicketProfiles[studentId] || {}
  state.supportTicketProfiles[studentId] = {
    ...existing,
    [field]: String(value || ''),
  }
  saveSupportTicketStore()
}

const setRegistrationPlanField = ({ studentId, field, value }) => {
  const allowed = ['selectedPlanId', 'earliestClassTime', 'latestClassTime', 'excludedDays', 'preferredModalities', 'savedAt', 'submittedAt', 'status']
  if (!allowed.includes(field)) {
    return
  }

  const existing = state.registrationPlanProfiles[studentId] || {}
  state.registrationPlanProfiles[studentId] = {
    ...existing,
    [field]: value,
  }
  saveRegistrationPlanStore()
}

const createSupportTicketScaffold = ({ student, phase }) => {
  const draft = getSupportTicketDraft({ student, phase })
  const config = getJiraRuntimeConfig()
  const channelRoute = buildLogMapChannelsViewModel({
    student,
    phase,
    intent: 'support_ticket_create',
    question: `${draft.summary} ${draft.description}`.trim(),
  })
  const projectKey = String(draft.projectKey || 'PITT').trim().toUpperCase() || 'PITT'
  const labels = String(draft.labels || '')
    .split(',')
    .map((label) => label.trim().toLowerCase())
    .filter(Boolean)

  const request = buildJiraIssuePayload({
    incident: {
      title: draft.summary,
      summary: draft.description,
      status: 'Open',
      severity: draft.priority,
      location: student.status?.todaySchedule || 'Student portal context',
      dispatch: {
        owner: draft.queue || 'General support triage',
        eta: 'Pending',
      },
      jira: {
        projectKey,
      },
    },
    projectKey,
    issueType: draft.issueType || 'Task',
    summary: draft.summary,
    priority: draft.priority,
    description: draft.description,
    labels: [...labels, 'jira-scaffold'],
  })

  const issueSuffix = (Math.abs(hashCode(`${student.id}-${Date.now()}`)) % 9000) + 1000
  const issueKey = `${projectKey}-${issueSuffix}`
  const routeTrail = channelRoute.response.channelEvents.map((item) => item.channel).join(' -> ')
  const eta = channelRoute.response.routingSummary?.eta || 'Pending'

  const result = {
    issueKey,
    mode: config.mode,
    endpoint: config.endpoint,
    createdAt: new Date().toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }),
    status: config.mode === 'live'
      ? `Scaffold created via logmap-channels (${routeTrail}). Wire this payload to your Jira API endpoint to create the ticket.`
      : `Scaffold created in mock mode via logmap-channels (${routeTrail}). Set VITE_JIRA_ENABLED=true and API config vars to go live.`,
    routeEta: eta,
    logmapRoute: {
      mode: channelRoute.clientConfig.mode,
      request: channelRoute.request,
      response: channelRoute.response,
    },
    request,
  }

  state.supportTicketResultProfiles[student.id] = result
  saveSupportTicketResultStore()
  return result
}

const buildCatalogPackages = ({ student }) => {
  const isContinuingEd = String(student.studentType || student.status?.studyLoad || '').toLowerCase().includes('continuing')
    || Array.isArray(student.roles) && student.roles.includes('student-part')
  const isPayAsYouGo = String(student.status?.studyLoad || '').toLowerCase().includes('part-time') || String(student.studentType || '').toLowerCase().includes('online')

  return [
    {
      id: 'cpa-biannual-cert',
      track: 'Continuing ed',
      title: 'Bi-annual CPA Certification',
      summary: 'A structured credential sequence covering auditing, tax, and business law over two semesters.',
      price: '$4,800',
      schedule: 'Jan / Jul cohort',
      modules: ['Auditing Fundamentals', 'Tax Strategy', 'Business Law', 'Ethics & Practice'],
      intensity: 'Full cohort',
      badge: 'High-demand',
      eligible: isContinuingEd || true,
      completionWindow: '2 semesters',
    },
    {
      id: 'project-ops',
      track: 'Pay-as-you-go',
      title: 'Project Operations Bootcamp',
      summary: 'Modular coursework for working professionals who need a practical, month-to-month learning path.',
      price: '$1,450',
      schedule: 'Flexible start',
      modules: ['Lean Operations', 'Stakeholder Planning', 'Data dashboards', 'Portfolio health'],
      intensity: 'Self-paced',
      badge: 'Popular',
      eligible: isPayAsYouGo || true,
      completionWindow: '3 months',
    },
    {
      id: 'digital-marketing',
      track: 'Pay-as-you-go',
      title: 'Digital Marketing Essentials',
      summary: 'A stackable credential for professionals building campaign strategy, analytics, and customer journeys.',
      price: '$980',
      schedule: '3-month track',
      modules: ['SEO strategy', 'Paid media', 'Analytics insight', 'Content planning'],
      intensity: 'Weekend + online',
      badge: 'Stackable',
      eligible: isPayAsYouGo || true,
      completionWindow: '8 weeks',
    },
    {
      id: 'healthcare-admin',
      track: 'Continuing ed',
      title: 'Healthcare Administration Fundamentals',
      summary: 'Flexible, applied course sequence for healthcare professionals seeking operational and compliance skills.',
      price: '$2,300',
      schedule: 'Evening cohort',
      modules: ['Operations', 'Compliance', 'Quality improvement', 'Leadership'],
      intensity: 'Hybrid',
      badge: 'Career-ready',
      eligible: isContinuingEd || true,
      completionWindow: '1 semester',
    },
  ]
}

const getCatalogProfile = (student) => {
  const existing = state.catalogStateProfiles[student.id] || {}
  return {
    savedPackages: Array.isArray(existing.savedPackages) ? existing.savedPackages : [],
    selectedPackageId: existing.selectedPackageId || null,
    paymentStatus: existing.paymentStatus || 'not_started',
    isCompleted: Boolean(existing.isCompleted),
    certificateIssued: Boolean(existing.certificateIssued),
    receipt: existing.receipt || null,
    savedAt: existing.savedAt || null,
    paidAt: existing.paidAt || null,
    completedAt: existing.completedAt || null,
    checkoutSelection: existing.checkoutSelection || {},
  }
}

const saveCatalogProfile = (student, nextProfile) => {
  state.catalogStateProfiles[student.id] = nextProfile
  saveCatalogStateStore()
}

const getWidgetBadge = (widgetId, { student, priorityCards, phaseQuestions }) => {
  const status = student.status || {}
  const selectedPlanId = state.registrationPlanProfiles[student.id]?.selectedPlanId || ''
  const mobility = buildCampusMobilitySnapshot({
    student,
    phase: resolveAcademicPhase(),
    schedulePreferences: student.schedulePreferences || {},
    selectedPlanId,
  })
  const phase = resolveAcademicPhase()

  if (widgetId === 'catalog-browser') {
    return buildCatalogPackages({ student }).length
  }

  if (widgetId === 'classes') {
    return buildClassesBadge({ student, phase })
  }

  if (widgetId === 'registration') {
    const blockerCount = Math.max(0, Number(status.activeHolds || 0) + Number(status.waitlistOffers || 0))
    const registrationStatus = state.registrationPlanProfiles[student.id]?.status || ''
    if (registrationStatus === 'submitted_to_enrollment') {
      return 0
    }
    if (blockerCount > 0) {
      return blockerCount
    }
    return state.registrationPlanProfiles[student.id]?.selectedPlanId ? 1 : 0
  }

  if (widgetId === 'finances') {
    const aidStatus = String(status.financialAid || '').toLowerCase()
    const holdCount = Number(status.activeHolds || 0)
    if (holdCount > 0) {
      return holdCount
    }
    if (aidStatus === 'pending' || aidStatus === 'in review') {
      return 1
    }
    return 0
  }

  if (widgetId === 'status') {
    return 0
  }

  if (widgetId === 'traffic') {
    return mobility.trafficAlerts.length
  }

  if (widgetId === 'transit') {
    return mobility.transitIssues.length
  }

  if (widgetId === 'messages') {
    return buildMessageChannels({ student, phase }).reduce((sum, channel) => sum + Number(channel.unread || 0), 0)
  }

  if (widgetId === 'safety') {
    return 2
  }

  if (widgetId === 'busmap') {
    return mobility.busMapLinks.length
  }

  if (widgetId === 'priorities') {
    return priorityCards.length
  }

  if (widgetId === 'schedule') {
    return Number(status.nextEventMinutes || 0) <= 60 && Number(status.nextEventMinutes || 0) > 0 ? 1 : 0
  }

  if (widgetId === 'finance-records') {
    const aidStatus = String(status.financialAid || '').toLowerCase()
    const holdCount = Number(status.activeHolds || 0)
    if (holdCount > 0) {
      return holdCount
    }
    if (aidStatus === 'pending' || aidStatus === 'in review') {
      return 1
    }
    return 0
  }

  if (widgetId === 'support-ai') {
    return Number(status.openTasks || 0)
  }

  if (STUDENT_MODULE_WIDGET_IDS.has(widgetId)) {
    const baseCount = Number(status.openTasks || 0)
    return baseCount > 0 ? Math.min(baseCount, 9) : 0
  }

  if (widgetId === 'ask-ai') {
    return state.aiAnswer ? 1 : 0
  }

  return 0
}

const getWidget = (widgetId) => {
  if (widgetId === 'safety') {
    return {
      id: 'safety',
      label: 'Safety',
      glyph: 'shield',
      size: 'medium',
    }
  }
  return WIDGET_REGISTRY.find((widget) => widget.id === widgetId)
}

const getWidgetSurfaceBuckets = (widgets = [], getBadge = () => 0) => {
  return widgets.reduce((result, widget) => {
    if (!widget) {
      return result
    }

    const badge = getBadge(widget.id)
    if (badge > 0) {
      result.small.push(widget)
      return result
    }

    if (widget.size === 'large') {
      result.large.push(widget)
      return result
    }

    if (widget.size === 'medium') {
      result.medium.push(widget)
      return result
    }

    result.small.push(widget)
    return result
  }, {
    small: [],
    medium: [],
    large: [],
  })
}

const renderHomeWidgetCard = ({ widget, student, phase, task, aiPayload, visibleModules, quickActions, priorityCards, phaseQuestions }) => {
  const profile = getWidgetRegistryProfile(widget.id)
  const badge = getWidgetBadge(widget.id, { student, priorityCards, phaseQuestions })
  const topAction = (quickActions || [])[0] || 'Open widget details'

  return `
    <button
      type="button"
      class="home-widget-card widget-launch-card"
      data-action="open-widget"
      data-widget-id="${widget.id}"
      data-drag-widget-id="${widget.id}"
      draggable="true"
      style="--widget-edge-color: ${getWidgetAccentColor(widget.id)};"
    >
      <div class="home-widget-card-head">
        <span class="home-widget-card-icon icon-glyph">${iconSvg(widget.glyph)}</span>
        <div>
          <h3>${widget.label}</h3>
          <p>${profile.category}</p>
        </div>
        ${badge ? `<span class="home-widget-card-badge">${badge}</span>` : ''}
      </div>
      <p class="home-widget-card-copy">${profile.description}</p>
      <div class="home-widget-card-meta">
        <span>${profile.author}</span>
        <span>${topAction}</span>
      </div>
      <div class="home-widget-card-peek">
        ${profile.sneakPeek.slice(0, 2).map((item) => `<span>${item}</span>`).join('')}
      </div>
      <p class="home-widget-card-foot">AI route: ${escapeHtml(aiPayload?.task || task)} · Modules: ${escapeHtml((visibleModules || []).join(', ') || 'None')}</p>
    </button>
  `
}

const renderDialogLauncherCard = ({ widget }) => {
  const profile = getWidgetRegistryProfile(widget.id)

  return `
    <button
      type="button"
      class="dialog-launch-card"
      data-action="open-widget"
      data-widget-id="${widget.id}"
      style="--widget-edge-color: ${getWidgetAccentColor(widget.id)};"
    >
      <span class="dialog-launch-icon icon-glyph">${iconSvg(widget.glyph)}</span>
      <span class="dialog-launch-body">
        <strong>${widget.label}</strong>
        <small>${profile.description}</small>
      </span>
      <span class="dialog-launch-tag">Dialog</span>
    </button>
  `
}

const iconSvg = (glyph) => {
  if (glyph === 'microphone') {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3 3 0 0 0 3-3V7a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3z"/><path d="M6 11a6 6 0 0 0 12 0"/><path d="M12 17v4M9 21h6"/></svg>'
  }
  if (glyph === 'status') {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 8v4l3 2"/></svg>'
  }
  if (glyph === 'target') {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 4v2M12 18v2M4 12h2M18 12h2"/></svg>'
  }
  if (glyph === 'calendar') {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="16" height="14" rx="3"/><path d="M8 4v4M16 4v4M4 10h16"/></svg>'
  }
  if (glyph === 'wallet') {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="12" rx="3"/><path d="M15 11h6v4h-6z"/><circle cx="16.8" cy="13" r="0.7"/></svg>'
  }
  if (glyph === 'lifebuoy') {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M7 7l2.4 2.4M17 7l-2.4 2.4M7 17l2.4-2.4M17 17l-2.4-2.4"/></svg>'
  }
  if (glyph === 'chat') {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H11l-4 3v-3H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z"/></svg>'
  }
  if (glyph === 'spark') {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z"/><path d="M18 14l.9 2.1L21 17l-2.1.9L18 20l-.9-2.1L15 17l2.1-.9L18 14z"/></svg>'
  }
  if (glyph === 'road') {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20l4-16M19 20l-4-16M12 4v4M12 12v4"/></svg>'
  }
  if (glyph === 'route') {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7a3 3 0 1 1 0 6c-1.7 0-3 1.3-3 3v1h16v-1c0-1.7-1.3-3-3-3h-2"/><circle cx="7" cy="7" r="2"/><circle cx="17" cy="17" r="2"/></svg>'
  }
  if (glyph === 'shield') {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 4.6-3.1 8.9-7 10-3.9-1.1-7-5.4-7-10V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg>'
  }
  if (glyph === 'map') {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2z"/><path d="M9 4v14M15 6v14"/></svg>'
  }
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3"/><path d="M6.5 19a5.5 5.5 0 0 1 11 0"/></svg>'
}

const isMobileViewport = () => {
  return window.matchMedia('(max-width: 768px)').matches
}

const getBusMapLinks = () => {
  const mobile = isMobileViewport()
  return [
    {
      label: mobile ? 'BusMap-mobile' : 'Open BusMap',
      href: mobile ? 'https://busmap.pitt.edu/mobile' : 'https://busmap.pitt.edu',
      note: mobile ? 'Mobile transport access' : 'Campus transit and parking',
    },
  ]
}

const buildCampusMobilitySnapshot = ({ student, phase, schedulePreferences, selectedPlanId = '' }) => {
  const generatedOptions = buildMockStudentScheduleOptions(student, { task: 'registration_guidance' })
  const scheduleOptions = prioritizeScheduleOptions(generatedOptions, selectedPlanId)
  const classNotes = [
    student.status?.todaySchedule,
    schedulePreferences?.earliestClassTime ? `Earliest class window: ${schedulePreferences.earliestClassTime}` : null,
    schedulePreferences?.latestClassTime ? `Latest class window: ${schedulePreferences.latestClassTime}` : null,
    schedulePreferences?.excludedDays?.length ? `Avoid: ${schedulePreferences.excludedDays.join(', ')}` : null,
    schedulePreferences?.preferredModalities?.length ? `Preferred modes: ${schedulePreferences.preferredModalities.join(', ')}` : null,
  ].filter(Boolean)

  const trafficAlerts = [
    {
      title: 'Forbes Avenue lane pressure',
      severity: 'moderate',
      detail: 'Expect heavier car traffic 20-30 minutes before class changes around the Oakland corridor.',
      action: 'Leave a few minutes early and route around the busiest crosswalks.',
    },
    {
      title: 'Bigelow shuttle merge',
      severity: 'watch',
      detail: 'Shuttle and rideshare pickup near the core can slow during peak class transition windows.',
      action: 'Use BusMap before choosing the pickup side.',
    },
    {
      title: 'Event spillover',
      severity: phase === 'finals' ? 'high' : 'moderate',
      detail: 'Game days and events can create short detours near Petersen Event Center and Hillman.',
      action: 'Check BusMap for live reroutes before heading out.',
    },
  ]

  const transitIssues = [
    {
      title: 'Bus arrival variance',
      severity: 'moderate',
      detail: 'Arrival timing may drift during heavy pedestrian crossings near Oakland classrooms.',
    },
    {
      title: 'Shuttle stop crowding',
      severity: 'watch',
      detail: 'Stops near residence halls and student union routes can congest between morning classes.',
    },
    {
      title: 'Route check required',
      severity: schedulePreferences?.commutePolicy === 'single_campus_per_day' ? 'high' : 'watch',
      detail: 'Use BusMap-mobile to confirm route changes before leaving for class or support appointments.',
    },
  ]

  return {
    classNotes,
    scheduleOptions,
    trafficAlerts,
    transitIssues,
    busMapLinks: getBusMapLinks(),
  }
}

const parseScheduleLine = (line = '') => {
  const value = String(line).trim()
  if (!value) {
    return null
  }

  if (/online async/i.test(value)) {
    const course = value.replace(/\s+online\s+async/i, '').trim()
    return {
      course,
      days: ['Async'],
      time: 'Async',
      mode: 'online',
    }
  }

  const match = value.match(/^([A-Z]{2,6}-\d{2,4})\s+([A-Za-z\/]+)\s+(\d{1,2}:\d{2}\s(?:AM|PM))$/i)
  if (!match) {
    return {
      course: value,
      days: ['TBD'],
      time: 'TBD',
      mode: 'unknown',
    }
  }

  const [, course, dayText, time] = match
  const dayMap = {
    mon: 'Mon',
    tue: 'Tue',
    wed: 'Wed',
    thu: 'Thu',
    fri: 'Fri',
  }
  const days = dayText
    .split('/')
    .map((token) => token.slice(0, 3).toLowerCase())
    .map((token) => dayMap[token] || 'TBD')

  return {
    course,
    days,
    time,
    mode: 'onsite',
  }
}

const buildCalendarModel = (scheduleOptions = []) => {
  const primary = scheduleOptions[0] || { classes: [] }
  const parsed = (primary.classes || []).map(parseScheduleLine).filter(Boolean)
  const byDay = Object.fromEntries([...WEEKDAY_ORDER, 'Async'].map((day) => [day, []]))

  parsed.forEach((entry) => {
    entry.days.forEach((day) => {
      if (!byDay[day]) {
        byDay[day] = []
      }
      byDay[day].push(entry)
    })
  })

  return {
    parsed,
    byDay,
    primaryLabel: primary.label || 'Primary schedule',
    primaryFit: primary.fit || 'Balanced',
  }
}

const buildWeatherSnapshot = (phase) => {
  if (phase === 'finals') {
    return {
      location: 'Pittsburgh',
      temperature: '72°',
      condition: 'Bright and breezy',
      summary: 'Good travel window before afternoon exam traffic.',
      high: '77°',
      highAt: '3 PM',
      low: '64°',
      lowAt: '6 AM',
      wind: '7 mph',
      precipByTime: ['10 AM 8%', '2 PM 12%', '6 PM 18%'],
      forecast: ['Now 72°', '1 PM 75°', '4 PM 73°'],
    }
  }

  return {
    location: 'Pittsburgh',
    temperature: '68°',
    condition: 'Partly cloudy',
    summary: 'Comfortable walk between classes across Oakland.',
    high: '71°',
    highAt: '2 PM',
    low: '61°',
    lowAt: '6 AM',
    wind: '5 mph',
    precipByTime: ['10 AM 14%', '1 PM 18%', '5 PM 22%'],
    forecast: ['Now 68°', '1 PM 70°', '4 PM 67°'],
  }
}

const parseTimeToMinutes = (timeText = '') => {
  const match = String(timeText).match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
  if (!match) {
    return Number.POSITIVE_INFINITY
  }

  let [, hourText, minuteText, meridiem] = match
  let hour = Number.parseInt(hourText, 10)
  const minutes = Number.parseInt(minuteText, 10)
  const pm = String(meridiem).toUpperCase() === 'PM'
  if (hour === 12) {
    hour = pm ? 12 : 0
  } else if (pm) {
    hour += 12
  }
  return hour * 60 + minutes
}

const getClassLocation = (course = '') => {
  const key = String(course || 'default-course')
  return CLASS_LOCATION_ROTATION[hashCode(key) % CLASS_LOCATION_ROTATION.length]
}

const buildNextClassSnapshot = ({ student, phase, schedulePreferences }) => {
  const selectedPlanId = state.registrationPlanProfiles[student.id]?.selectedPlanId || ''
  const mobility = buildCampusMobilitySnapshot({ student, phase, schedulePreferences, selectedPlanId })
  const calendar = buildCalendarModel(mobility.scheduleOptions)
  const ranked = calendar.parsed
    .filter((entry) => entry.mode !== 'online')
    .map((entry) => {
      const day = entry.days.find((item) => WEEKDAY_ORDER.includes(item)) || 'TBD'
      const dayRank = WEEKDAY_ORDER.indexOf(day)
      return {
        ...entry,
        day,
        dayRank: dayRank === -1 ? 99 : dayRank,
        minuteRank: parseTimeToMinutes(entry.time),
      }
    })
    .sort((a, b) => (a.dayRank - b.dayRank) || (a.minuteRank - b.minuteRank))

  const next = ranked[0]
  if (!next) {
    return {
      name: student.status?.todaySchedule || 'Check class schedule',
      time: schedulePreferences.earliestClassTime || 'TBD',
      day: 'TBD',
      location: 'Location pending',
    }
  }

  return {
    name: next.course,
    time: next.time,
    day: next.day,
    location: getClassLocation(next.course),
  }
}

const buildCurrentWeekSnapshot = (calendar) => {
  const now = new Date()
  const dayIndex = now.getDay()
  const mondayOffset = dayIndex === 0 ? -6 : 1 - dayIndex
  const monday = new Date(now)
  monday.setDate(now.getDate() + mondayOffset)

  const days = WEEKDAY_ORDER.map((day, index) => {
    const date = new Date(monday)
    date.setDate(monday.getDate() + index)
    const dayEvents = (calendar.byDay[day] || [])
    const firstEvent = dayEvents[0] || null
    return {
      day,
      dateLabel: String(date.getDate()),
      isToday: date.toDateString() === now.toDateString(),
      hasEvents: dayEvents.length > 0,
      summary: firstEvent ? `${firstEvent.time} ${firstEvent.course}` : 'Open',
    }
  })

  return {
    title: `Week of ${monday.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
    days,
  }
}

const buildScheduleAlerts = ({ phase }) => {
  const academicAlerts = [
    {
      title: 'Last day to add/drop is Friday, next week',
      when: 'Next week',
      detail: 'Review your schedule now so you can make changes before the deadline window closes.',
    },
    {
      title: 'Advising check window opens Monday',
      when: 'Monday',
      detail: 'Plan a quick advisor check-in for workload balance and sequencing.',
    },
  ]

  const enrollmentAlerts = [
    {
      title: 'Enrollment cart review opens in 10 days',
      when: '10 days',
      detail: 'Verify prerequisites and waitlist alternatives before your enrollment slot.',
    },
    {
      title: phase === 'finals' ? 'Priority enrollment opens soon after finals' : 'Priority enrollment timing unchanged',
      when: phase === 'finals' ? 'Soon' : 'On track',
      detail: 'Keep holds clear to avoid registration blockers.',
    },
  ]

  return {
    academicAlerts,
    enrollmentAlerts,
  }
}

const getOrderedSelectedWidgets = () => {
  const student = getStudent()
  const selected = getSelectedWidgets()
  const order = Array.isArray(state.iconOrderProfiles[student.id])
    ? state.iconOrderProfiles[student.id].filter((widgetId) => Boolean(getWidget(widgetId)))
    : []

  const orderedSelection = order.filter((widgetId) => selected.includes(widgetId))
  const missing = selected.filter((widgetId) => !orderedSelection.includes(widgetId))
  const normalized = [...orderedSelection, ...missing]

  if (normalized.length !== order.length || normalized.some((id, index) => id !== order[index])) {
    state.iconOrderProfiles[student.id] = normalized
    saveIconOrderStore()
  }

  return normalized
}

const setSelectedIconOrder = (iconOrder) => {
  const student = getStudent()
  const selected = getSelectedWidgets()
  const normalized = iconOrder.filter((widgetId) => selected.includes(widgetId))
  const missing = selected.filter((widgetId) => !normalized.includes(widgetId))
  state.iconOrderProfiles[student.id] = [...normalized, ...missing]
  saveIconOrderStore()
}

const reorderSelectedWidget = (sourceWidgetId, targetWidgetId) => {
  if (!sourceWidgetId || !targetWidgetId || sourceWidgetId === targetWidgetId) {
    return
  }

  const ordered = getOrderedSelectedWidgets()
  const sourceIndex = ordered.indexOf(sourceWidgetId)
  const targetIndex = ordered.indexOf(targetWidgetId)
  if (sourceIndex === -1 || targetIndex === -1) {
    return
  }

  const next = ordered.slice()
  next.splice(sourceIndex, 1)
  next.splice(targetIndex, 0, sourceWidgetId)
  setSelectedIconOrder(next)
}

const moveSelectedWidgetToEnd = (sourceWidgetId) => {
  if (!sourceWidgetId) {
    return
  }

  const ordered = getOrderedSelectedWidgets()
  const sourceIndex = ordered.indexOf(sourceWidgetId)
  if (sourceIndex === -1 || sourceIndex === ordered.length - 1) {
    return
  }

  const next = ordered.slice()
  next.splice(sourceIndex, 1)
  next.push(sourceWidgetId)
  setSelectedIconOrder(next)
}

const getTopRowOrder = () => {
  const student = getStudent()
  const stored = Array.isArray(state.topRowOrderProfiles[student.id])
    ? state.topRowOrderProfiles[student.id].filter((id) => TOP_ROW_CARD_IDS.includes(id))
    : []
  const missing = TOP_ROW_CARD_IDS.filter((id) => !stored.includes(id))
  const normalized = [...stored, ...missing]

  if (normalized.length !== stored.length || normalized.some((id, index) => id !== stored[index])) {
    state.topRowOrderProfiles[student.id] = normalized
    saveTopRowOrderStore()
  }

  return normalized
}

const setTopRowOrder = (cardOrder = []) => {
  const student = getStudent()
  const normalized = cardOrder.filter((id) => TOP_ROW_CARD_IDS.includes(id))
  const missing = TOP_ROW_CARD_IDS.filter((id) => !normalized.includes(id))
  state.topRowOrderProfiles[student.id] = [...normalized, ...missing]
  saveTopRowOrderStore()
}

const reorderTopRowCard = (sourceCardId, targetCardId) => {
  if (!sourceCardId || !targetCardId || sourceCardId === targetCardId) {
    return
  }

  const ordered = getTopRowOrder()
  const sourceIndex = ordered.indexOf(sourceCardId)
  const targetIndex = ordered.indexOf(targetCardId)
  if (sourceIndex === -1 || targetIndex === -1) {
    return
  }

  const next = ordered.slice()
  next.splice(sourceIndex, 1)
  next.splice(targetIndex, 0, sourceCardId)
  setTopRowOrder(next)
}

const moveTopRowCardToEnd = (sourceCardId) => {
  if (!sourceCardId) {
    return
  }

  const ordered = getTopRowOrder()
  const sourceIndex = ordered.indexOf(sourceCardId)
  if (sourceIndex === -1 || sourceIndex === ordered.length - 1) {
    return
  }

  const next = ordered.slice()
  next.splice(sourceIndex, 1)
  next.push(sourceCardId)
  setTopRowOrder(next)
}

const iconBadge = (value) => {
  if (value === null || value === undefined || value === '' || value === 0) {
    return ''
  }
  const display = typeof value === 'number'
    ? (value > 99 ? '99+' : String(value))
    : String(value)
  return `<span class="icon-badge icon-badge-live">${display}</span>`
}

const openWidget = (widgetId) => {
  state.activeWidgetId = widgetId
  state.widgetDialogOpen = false
  if (widgetId !== 'schedule') {
    state.scheduleTab = 'weekly'
  }
}

const closeWidget = () => {
  state.activeWidgetId = null
}

const openWidgetDialog = () => {
  state.widgetDialogOpen = true
  state.activeWidgetId = null
  const selected = getOrderedSelectedWidgets()
  state.widgetDialogPreviewId = state.widgetDialogPreviewId || selected[0] || WIDGET_REGISTRY[0]?.id || null
}

const closeWidgetDialog = () => {
  state.widgetDialogOpen = false
}

const cssForBrand = (brand) => {
  document.documentElement.style.setProperty('--brand-accent', brand.accent)
  document.documentElement.style.setProperty('--brand-accent-soft', brand.accentSoft)
  document.documentElement.style.setProperty('--brand-panel-glow', brand.panelGlow)
  document.documentElement.style.setProperty('--theme-bg-a', brand.bgA || getTheme().vars.bgA)
  document.documentElement.style.setProperty('--theme-bg-b', brand.bgB || getTheme().vars.bgB)
  document.documentElement.style.setProperty('--theme-bg-c', brand.bgC || getTheme().vars.bgC)
  document.documentElement.style.setProperty('--brand-heading-font', `'${brand.headingFont}', sans-serif`)
  document.documentElement.style.setProperty('--brand-body-font', `'${brand.bodyFont}', sans-serif`)
}

const renderWidgetContent = ({
  widgetId,
  student,
  brand,
  phase,
  task,
  aiPayload,
  visibleModules,
  quickActions,
  schedulePreferences,
  priorityCards,
  phaseQuestions,
  portalLifecycleStatus,
}) => {
  const registrationProfile = state.registrationPlanProfiles?.[student.id] || {}
  const mobility = buildCampusMobilitySnapshot({
    student,
    phase,
    schedulePreferences,
    selectedPlanId: registrationProfile.selectedPlanId || '',
  })

  if (widgetId === 'classes') {
    const classMessage = state.classMessageProfiles[student.id] || {
      teacherName: 'Instructor message',
      message: 'Please review the class plan before leaving for campus. If you need to share a file, attach it below and send a quick update to your instructor.',
      updatedAt: 'Just now',
      isRead: false,
    }
    const classAttachments = Array.isArray(state.classAttachmentProfiles[student.id]) ? state.classAttachmentProfiles[student.id] : []
    const isMessageRead = Boolean(classMessage.isRead)

    return `
      <article class="widget-sheet-block">
        <p class="muted">Class communication center for instructor updates and attachments.</p>
        <div class="class-layout class-layout-single">
          <article class="widget-pane teacher-message-pane">
            <div class="widget-pane-head">
              <div>
                <h4>${escapeHtml(classMessage.teacherName)}</h4>
                <p class="muted">${escapeHtml(classMessage.updatedAt)}</p>
              </div>
              <label class="instructor-read-toggle">
                <input type="checkbox" data-action="class-message-read" ${isMessageRead ? 'checked' : ''} />
                Read
              </label>
            </div>
            <label>
              Message
              <textarea data-action="class-message" rows="5" placeholder="Write a message to the class...">${escapeHtml(classMessage.message)}</textarea>
            </label>
            <p class="muted">Autosaved for this student profile.</p>
            ${isMessageRead ? '<button type="button" data-action="clear-class-message">Clear message</button>' : ''}
            <div class="attachment-row">
              <label>
                Attach files
                <input type="file" data-action="class-attachments" multiple />
              </label>
              <button type="button" data-action="clear-class-attachments">Clear attachments</button>
            </div>
            <div class="attachment-list">
              ${classAttachments.length ? classAttachments.map((item) => `
                <span class="attachment-pill">
                  <strong>${escapeHtml(item.name)}</strong>
                  <small>${escapeHtml(item.kind)}</small>
                </span>
              `).join('') : '<p class="muted">No attachments yet.</p>'}
            </div>
          </article>
        </div>
      </article>
    `
  }

  if (widgetId === 'registration') {
    const optionCards = mobility.scheduleOptions.slice(0, 2)
    const selectedPlanId = optionCards.some((option) => option.label === registrationProfile.selectedPlanId)
      ? registrationProfile.selectedPlanId
      : (optionCards[0]?.label || '')
    const activeHolds = Number(student.status?.activeHolds || 0)
    const waitlistOffers = Number(student.status?.waitlistOffers || 0)
    const waitlistExpiryHours = Number(student.status?.waitlistExpiryHours || 0)
    const liveRegistrationState = buildRegistrationStateModel(student, schedulePreferences)
    const holdOwnerText = activeHolds > 0 ? (liveRegistrationState.holds?.[0]?.owner === 'finance' ? 'Finance Office' : 'Registrar Office') : 'No office required'
    const authorityText = liveRegistrationState.aiInterpretation?.finalAuthority || 'Institutional authority'
    const decisionText = liveRegistrationState.decisionStatus === 'clear'
      ? 'Clear to proceed'
      : liveRegistrationState.decisionStatus === 'requires_review'
        ? 'Pending review'
        : 'Blocked'
    const holdReasonText = liveRegistrationState.holdReason || 'No active hold is affecting registration.'
    const nextStepText = liveRegistrationState.contactGuide?.summary || liveRegistrationState.nextStep || 'Review the preferred schedule and submit registration.'
    const readinessLabel = liveRegistrationState.readiness.registrationEligible
      ? 'Ready for registration'
      : activeHolds > 0 || waitlistOffers > 0
        ? 'Action needed'
        : 'Waiting on status'
    const registrationStatus = registrationProfile.status
      ? String(registrationProfile.status).replaceAll('_', ' ')
      : liveRegistrationState.workflowStates.registrationWorkflow.replaceAll('_', ' ')
    const quickWindowText = optionCards.length
      ? optionCards.map((option) => `${escapeHtml(option.label)} · ${escapeHtml(option.fit)}`).join(' • ')
      : 'No active windows available'

    return `
      <article class="widget-sheet-block registration-status-compact">
        <div class="registration-hold-banner">
          <h3>Hold placed on your account</h3>
          <button
            type="button"
            class="help-button"
            data-action="registration-hold-help-toggle"
            aria-label="Why is there a hold on my account?"
            aria-expanded="false"
          >?</button>
        </div>

        <div class="registration-help-panel" hidden>
          <p><strong>Why:</strong> ${escapeHtml(holdReasonText)}</p>
          <p><strong>Balance due:</strong> ${escapeHtml(liveRegistrationState.financialResolution?.balanceDue || '$0.00')}</p>
          <p><strong>Office:</strong> ${escapeHtml(liveRegistrationState.contactGuide?.officeName || holdOwnerText)}</p>
        </div>

        <div class="registration-actions compact-actions">
          <button type="button" data-action="registration-resolve-hold" ${activeHolds > 0 ? '' : 'disabled'}>Make payment</button>
          <button type="button" data-action="registration-message-registrar">Message registrar</button>
          <button type="button" data-action="registration-make-appointment">Make appt</button>
        </div>

        <article class="widget-pane registration-window-pane">
          <h4>Possible add/drop windows</h4>
          <p class="muted">${quickWindowText}</p>
          <div class="registration-plan-list compact-plan-list">
            ${optionCards.map((option) => `
              <label class="registration-plan-option compact-plan-option">
                <input type="radio" name="registration-plan" data-action="registration-select-plan" value="${escapeHtml(option.label)}" ${option.label === selectedPlanId ? 'checked' : ''} />
                <span>
                  <strong>${escapeHtml(option.label)}</strong>
                  <small>${escapeHtml(option.fit)}</small>
                </span>
              </label>
            `).join('')}
          </div>
        </article>
      </article>
    `
  }

  if (widgetId === 'traffic') {
    return `
      <article class="widget-sheet-block">
        <h3>Local traffic</h3>
        <p class="muted">Pitt/Oakland traffic tends to tighten around class changes and event windows.</p>
        <div class="alert-list">
          ${mobility.trafficAlerts.map((item) => `
            <article class="alert-card">
              <div class="alert-row">
                <h4>${item.title}</h4>
                <span class="severity-pill severity-${item.severity}">${item.severity}</span>
              </div>
              <p>${item.detail}</p>
              <span>${item.action}</span>
            </article>
          `).join('')}
        </div>
      </article>
    `
  }

  if (widgetId === 'transit') {
    return `
      <article class="widget-sheet-block">
        <h3>Local transit issues</h3>
        <p class="muted">Transit updates and shuttle friction that can affect getting to class on time.</p>
        <div class="alert-list">
          ${mobility.transitIssues.map((item) => `
            <article class="alert-card">
              <div class="alert-row">
                <h4>${item.title}</h4>
                <span class="severity-pill severity-${item.severity}">${item.severity}</span>
              </div>
              <p>${item.detail}</p>
            </article>
          `).join('')}
        </div>
      </article>
    `
  }

  if (widgetId === 'busmap') {
    return `
      <article class="widget-sheet-block">
        <h3>Campus mobility map</h3>
        <p class="muted">Quick access to the busline and parking map used for residence, class, and safety routing.</p>
        <div class="link-grid">
          ${mobility.busMapLinks.map((item) => `
            <a class="link-card" href="${item.href}" target="_blank" rel="noreferrer">
              <strong>${item.label}</strong>
              <span>${item.note}</span>
            </a>
          `).join('')}
        </div>
        <article class="widget-pane">
          <h4>Best time to check</h4>
          <p>Check BusMap before class transitions, shuttle departures, or leaving campus for a commute block.</p>
        </article>
      </article>
    `
  }

  if (widgetId === 'dorms') {
    const dormModel = buildDormSelectionModel({
      student,
      selectedDormId: state.registrationPlanProfiles?.[student.id]?.selectedDormId || 'north-hall',
      preferredRanks: state.registrationPlanProfiles?.[student.id]?.dormRanks || ['north-hall', 'oak-terrace'],
    })

    return `
      <article class="widget-sheet-block">
        <h3>Residence hall selection</h3>
        <p class="muted">Campus-first housing options mapped to busline access and building proximity.</p>
        <div class="split">
          <article class="widget-pane">
            <h4>${escapeHtml(dormModel.campusSummary.mapLabel)}</h4>
            <p><strong>Campus:</strong> ${escapeHtml(dormModel.campusSummary.location)}</p>
            <p><strong>Current rank order:</strong> ${escapeHtml(dormModel.rankLabel)}</p>
            <div class="alert-list">
              ${dormModel.options.map((option) => `
                <article class="alert-card">
                  <div class="alert-row">
                    <h4>${escapeHtml(option.name)}</h4>
                    <span class="severity-pill severity-${option.occupancy === 'Available' ? 'moderate' : option.occupancy === 'Limited' ? 'watch' : 'red'}">${escapeHtml(option.occupancy)}</span>
                  </div>
                  <p>${escapeHtml(option.vibe)} · ${escapeHtml(option.distance)} from your next class cluster.</p>
                  <div class="tag-grid">
                    <span class="tag">${escapeHtml(option.block)}</span>
                    ${option.busLines.map((line) => `<span class="tag">${escapeHtml(line)}</span>`).join('')}
                  </div>
                </article>
              `).join('')}
            </div>
          </article>
          <article class="widget-pane">
            <h4>Priority choice</h4>
            <div class="button-stack compact">
              ${dormModel.options.map((option) => `
                <button type="button" data-action="dorm-rank-select" data-dorm-id="${escapeHtml(option.id)}">Rank ${escapeHtml(String(option.rank || 1))}: ${escapeHtml(option.name)}</button>
              `).join('')}
            </div>
            <p class="muted">LogMap campus routing keeps this choice connected to bus access, safety, and move-in needs.</p>
          </article>
        </div>
      </article>
    `
  }

  if (widgetId === 'safety') {
    const rideRoute = buildLogMapChannelsViewModel({ student, phase, intent: 'ride_assist' })
    const emergencyRoute = buildLogMapChannelsViewModel({ student, phase, intent: 'emergency_report' })

    return `
      <article class="widget-sheet-block">
        <h3>Safety</h3>
        <p class="muted">Immediate safety shortcuts for campus travel and urgent reporting.</p>
        <div class="safety-actions">
          <button type="button" class="safety-action" data-action="safety-ride">Ask for a ride</button>
          <button type="button" class="safety-action emergency" data-action="safety-emergency">Report an emergency</button>
        </div>
        <article class="widget-pane">
          <h4>Quick guidance</h4>
          <p>Use ride assist when walking conditions, weather, or route timing feel unsafe. Use emergency reporting for immediate threats and active incidents.</p>
          <p class="muted">${state.safetyNotice || 'No active safety request yet.'}</p>
        </article>
        <div class="card-grid">
          <article class="card">
            <h4>Ride channels</h4>
            <p>${rideRoute.response.channelEvents.map((item) => `${item.channel}: ${item.status}`).join(' · ')}</p>
            <span>${rideRoute.operationLabel}</span>
          </article>
          <article class="card">
            <h4>Emergency channels</h4>
            <p>${emergencyRoute.response.channelEvents.map((item) => `${item.channel}: ${item.status}`).join(' · ')}</p>
            <span>${emergencyRoute.operationLabel}</span>
          </article>
        </div>
      </article>
    `
  }

  if (widgetId === 'profile') {
    return `
      <article class="widget-sheet-block">
        <h3>Profile and brand</h3>
        <label>
          Student profile
          <select data-control="studentId">
            ${studentCandidates.map((user) => `<option value="${user.id}" ${user.id === student.id ? 'selected' : ''}>${user.name} · ${user.persona}</option>`).join('')}
          </select>
        </label>
        <div class="field-row">
          <label>
            Accent color
            <input type="color" data-control="accent" value="${toHex(brand.accent)}" />
          </label>
          <label>
            Soft accent
            <input type="color" data-control="accentSoft" value="${toHex(brand.accentSoft)}" />
          </label>
        </div>
        <label>
          Motto
          <input type="text" data-control="motto" value="${escapeHtml(brand.motto)}" />
        </label>
        <label>
          Heading font
          <select data-control="headingFont">
            ${['Space Grotesk', 'Sora', 'Plus Jakarta Sans'].map((font) => `<option value="${font}" ${brand.headingFont === font ? 'selected' : ''}>${font}</option>`).join('')}
          </select>
        </label>
        <label>
          Body font
          <select data-control="bodyFont">
            ${['IBM Plex Sans', 'Public Sans', 'Manrope'].map((font) => `<option value="${font}" ${brand.bodyFont === font ? 'selected' : ''}>${font}</option>`).join('')}
          </select>
        </label>
        <button data-action="reset-brand" type="button">Reset brand for this student</button>
        <p class="muted">Branding contract: ${portalBranding.surface} · ${portalBranding.sharedConfigPackage}</p>
      </article>
    `
  }

  if (widgetId === 'status') {
    const lifecycle = portalLifecycleStatus?.lifecycle || buildPortalLifecycleStatus(student).lifecycle
    const lifecycleMeta = STUDENT_LIFECYCLE_STATE_MODEL.states.find((entry) => entry.id === lifecycle.lifecycleStage) || STUDENT_LIFECYCLE_STATE_MODEL.states[0]
    const workflowMeta = lifecycle.workflowProfile || STUDENT_LIFECYCLE_STATE_MODEL.workflowTypes.traditional_4_year
    const currentStageIndex = STUDENT_LIFECYCLE_STATE_MODEL.orderedStages.indexOf(lifecycle.lifecycleStage)
    const lifecycleStages = STUDENT_LIFECYCLE_STATE_MODEL.orderedStages.map((stageId, index) => {
      const stateMeta = STUDENT_LIFECYCLE_STATE_MODEL.states.find((entry) => entry.id === stageId) || { label: stageId }
      const stageIsCurrent = stageId === lifecycle.lifecycleStage
      const stageIsDone = index <= currentStageIndex
      return `
        <div class="status-lifecycle-stage ${stageIsCurrent ? 'current' : ''} ${stageIsDone ? 'done' : ''}">
          <span class="status-lifecycle-bullet"></span>
          <div>
            <strong>${escapeHtml(stateMeta.label)}</strong>
            <small>${escapeHtml(stateMeta.summary || '')}</small>
          </div>
        </div>
      `
    }).join('')

    const readinessList = Object.entries(lifecycle.readiness || {}).map(([key, isReady]) => {
      const labelMap = {
        applicationSubmitted: 'Application submitted',
        offerAccepted: 'Offer accepted',
        matriculationComplete: 'Matriculation complete',
        holdsCleared: 'Holds cleared',
        registrationEligible: 'Registration eligible',
        overrideRequired: 'Override review',
      }
      return `<li><span>${labelMap[key] || key}</span><strong>${isReady ? 'Ready' : 'Pending'}</strong></li>`
    })

    return `
      <article class="widget-sheet-block">
        <h3>Lifecycle status</h3>
        <div class="status-lifecycle-overview">
          <div>
            <p class="eyebrow">Current stage</p>
            <h4>${escapeHtml(lifecycleMeta.label)}</h4>
            <p class="muted">${escapeHtml(lifecycleMeta.summary || '')}</p>
          </div>
          <div class="status-lifecycle-pill">${escapeHtml(workflowMeta.label)}</div>
        </div>

        <div class="status-lifecycle-rail">
          ${lifecycleStages}
        </div>

        <div class="split">
          <article class="widget-pane">
            <h4>Readiness gates</h4>
            <ul class="status-readiness-list">${readinessList.join('')}</ul>
          </article>
          <article class="widget-pane">
            <h4>Workflow path</h4>
            <p class="muted">${escapeHtml(workflowMeta.summary || '')}</p>
            <ul class="status-readiness-list">
              ${(workflowMeta.registrationFlow || []).map((step) => `<li><span>${escapeHtml(step.replaceAll('_', ' '))}</span></li>`).join('')}
            </ul>
          </article>
        </div>

        <label>
          Academic phase focus
          <select data-action="phase-focus">
            <option value="auto" ${state.phaseOverride === 'auto' ? 'selected' : ''}>Auto detect</option>
            ${PHASE_ORDER.map((item) => `<option value="${item}" ${state.phaseOverride === item ? 'selected' : ''}>${PHASE_LABELS[item]}</option>`).join('')}
          </select>
        </label>
        <div class="metric-grid">
          <div class="metric"><strong>${student.status?.activeHolds ?? 0}</strong><span>Holds</span></div>
          <div class="metric"><strong>${student.status?.waitlistOffers ?? 0}</strong><span>Waitlist</span></div>
          <div class="metric"><strong>${student.status?.openTasks ?? 0}</strong><span>Tasks</span></div>
          <div class="metric"><strong>${student.status?.financialAid || 'n/a'}</strong><span>Aid</span></div>
        </div>
        <p class="phase-pill">Focus: ${PHASE_LABELS[phase]}</p>
        <p class="muted">${student.status?.todaySchedule || 'No schedule signal'}.</p>
        <p class="muted">Route: ${task} · Modules: ${visibleModules.join(', ') || 'none'}.</p>
      </article>
    `
  }

  if (widgetId === 'priorities') {
    return `
      <article class="widget-sheet-block">
        <h3>What matters now</h3>
        <div class="priority-band">
          ${priorityCards.map((card) => `
            <article class="priority-card">
              <h4>${card.title}</h4>
              <p>${card.why}</p>
              <span>${card.actions}</span>
            </article>
          `).join('')}
        </div>
      </article>
    `
  }

  if (widgetId === 'schedule') {
    const calendar = buildCalendarModel(mobility.scheduleOptions)
    const now = new Date()
    const monthLabel = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    const scheduleAlerts = buildScheduleAlerts({ phase })
    const isAlertsTab = state.scheduleTab === 'alerts'

    return `
      <article class="widget-sheet-block">
        <h3>Schedule Calendar</h3>
        <div class="schedule-tabs" role="tablist" aria-label="Schedule views">
          <button type="button" class="schedule-tab ${!isAlertsTab ? 'active' : ''}" data-action="schedule-tab" data-tab="weekly" role="tab" aria-selected="${!isAlertsTab ? 'true' : 'false'}">Weekly schedule</button>
          <button type="button" class="schedule-tab ${isAlertsTab ? 'active' : ''}" data-action="schedule-tab" data-tab="alerts" role="tab" aria-selected="${isAlertsTab ? 'true' : 'false'}">Calendar alerts</button>
        </div>

        ${isAlertsTab ? `
          <div class="split">
            <article class="widget-pane">
              <h4>Academic calendar alerts</h4>
              <div class="alert-list">
                ${scheduleAlerts.academicAlerts.map((item) => `
                  <article class="alert-card">
                    <div class="alert-row">
                      <h4>${item.title}</h4>
                      <span class="severity-pill severity-moderate">${item.when}</span>
                    </div>
                    <p>${item.detail}</p>
                  </article>
                `).join('')}
              </div>
            </article>
            <article class="widget-pane">
              <h4>Enrollment calendar alerts</h4>
              <div class="alert-list">
                ${scheduleAlerts.enrollmentAlerts.map((item) => `
                  <article class="alert-card">
                    <div class="alert-row">
                      <h4>${item.title}</h4>
                      <span class="severity-pill severity-watch">${item.when}</span>
                    </div>
                    <p>${item.detail}</p>
                  </article>
                `).join('')}
              </div>
            </article>
          </div>
        ` : `
          <article class="schedule-calendar">
            <div class="calendar-head">
              <h4>${monthLabel}</h4>
              <span class="phase-pill">${calendar.primaryLabel}</span>
            </div>
            <div class="calendar-grid">
              ${WEEKDAY_ORDER.map((day) => `
                <article class="calendar-day">
                  <header>${day}</header>
                  <div class="day-events">
                    ${(calendar.byDay[day] || []).length
                      ? (calendar.byDay[day] || []).map((event) => `<span class="event-chip">${event.time} · ${event.course}</span>`).join('')
                      : '<span class="event-chip empty">Open</span>'}
                  </div>
                </article>
              `).join('')}
            </div>
            <div class="calendar-async">
              <h4>Async</h4>
              <div class="day-events">
                ${(calendar.byDay.Async || []).length
                  ? (calendar.byDay.Async || []).map((event) => `<span class="event-chip">${event.course}</span>`).join('')
                  : '<span class="event-chip empty">No async courses</span>'}
              </div>
            </div>
          </article>

          <div class="card-grid compact">
            ${schedulingModel.classTypes.slice(0, 2).map((type) => `<article class="card"><h4>${type.label}</h4><p>${type.description}</p></article>`).join('')}
          </div>
        `}
      </article>
    `
  }

  if (widgetId === 'finance-records') {
    const aidStatus = resolveStudentAidStatus({
      financialAid: student.status?.financialAid,
      activeHolds: Number(student.status?.activeHolds || 0),
    })
    const awardSummary = aidStatus === 'awarded'
      ? 'Your aid award is active and ready for the term.'
      : aidStatus === 'in_review'
        ? 'Your aid file is under review by the financial aid office.'
        : aidStatus === 'blocked'
          ? 'A financial or documentation hold is still blocking the aid review.'
          : aidStatus === 'rejected'
            ? 'This aid decision requires follow-up with the aid office.'
            : 'Aid has not started for this student yet.'

    return `
      <article class="widget-sheet-block">
        <h3>Financial aid</h3>
        <div class="split">
          <article class="widget-pane">
            <h4>Aid contract</h4>
            <p class="muted">Status: <strong>${aidStatus}</strong></p>
            <p>${awardSummary}</p>
            <ul>
              <li><strong>Next action:</strong> ${escapeHtml(buildStudentAidIntegrationResponse({
                studentId: student.id,
                lifecycleStage: portalLifecycleStatus?.lifecycle?.lifecycleStage || 'admitted',
                aidStatus,
                awardSummary,
                requiredDocuments: ['Submit missing verification items', 'Review aid checklist'],
                activeHolds: Number(student.status?.activeHolds || 0) > 0 ? [{ id: 'aid-hold', type: 'financial', severity: String(student.status?.holdSeverity || 'medium').toLowerCase(), isBlocking: true, owner: 'aid' }] : [],
                nextAction: student.status?.financialAid && String(student.status.financialAid).toLowerCase() === 'pending' ? 'Submit missing requirements to resume review.' : 'Review next steps with the aid office.',
              }).nextAction)}</li>
              <li><strong>Required docs:</strong> ${['Submit missing verification items', 'Review aid checklist'].join(', ')}</li>
            </ul>
          </article>
          <article class="widget-pane">
            <h4>Funding paths</h4>
            <ul>${financeModel.fundingSources.map((item) => `<li><strong>${item.label}</strong>: ${item.description}</li>`).join('')}</ul>
            <p class="muted">Methods: ${financeModel.paymentMethods.join(', ')}.</p>
          </article>
        </div>
      </article>
    `
  }

  if (widgetId === 'support-ai') {
    const ticketDraft = getSupportTicketDraft({ student, phase })
    const queueOptions = supportWorkspaceModel.supportQueues || []
    const jiraConfig = getJiraRuntimeConfig()
    const ticketResult = state.supportTicketResultProfiles[student.id] || null
    const routeEvents = ticketResult?.logmapRoute?.response?.channelEvents || []
    const routeSummary = routeEvents.length
      ? routeEvents.map((item) => `${item.channel}: ${item.status}`).join(' | ')
      : ''
    const payloadPreview = ticketResult?.request || buildJiraIssuePayload({
      projectKey: ticketDraft.projectKey,
      issueType: ticketDraft.issueType,
      summary: ticketDraft.summary,
      priority: ticketDraft.priority,
      description: ticketDraft.description,
      labels: String(ticketDraft.labels || '')
        .split(',')
        .map((label) => label.trim().toLowerCase())
        .filter(Boolean),
      incident: {
        title: ticketDraft.summary,
        summary: ticketDraft.description,
        status: 'Open',
      },
    })

    return `
      <article class="widget-sheet-block">
        <h3>Support ticket intake</h3>
        <div class="split">
          <article class="widget-pane">
            <h4>Create ticket</h4>
            <label>
              Project key
              <input type="text" data-action="support-ticket-field" data-field="projectKey" value="${escapeHtml(ticketDraft.projectKey)}" placeholder="PITT" />
            </label>
            <label>
              Issue type
              <select data-action="support-ticket-field" data-field="issueType">
                ${['Task', 'Bug', 'Story', 'Incident'].map((item) => `<option value="${item}" ${ticketDraft.issueType === item ? 'selected' : ''}>${item}</option>`).join('')}
              </select>
            </label>
            <label>
              Queue / owner
              <select data-action="support-ticket-field" data-field="queue">
                ${queueOptions.map((item) => `<option value="${escapeHtml(item)}" ${ticketDraft.queue === item ? 'selected' : ''}>${escapeHtml(item)}</option>`).join('')}
              </select>
            </label>
            <label>
              Priority
              <select data-action="support-ticket-field" data-field="priority">
                ${['Low', 'Medium', 'High', 'Highest'].map((item) => `<option value="${item}" ${ticketDraft.priority === item ? 'selected' : ''}>${item}</option>`).join('')}
              </select>
            </label>
            <label>
              Summary
              <input type="text" data-action="support-ticket-field" data-field="summary" value="${escapeHtml(ticketDraft.summary)}" placeholder="Short ticket summary" />
            </label>
            <label>
              Description
              <textarea data-action="support-ticket-field" data-field="description" rows="4" placeholder="Describe the support issue">${escapeHtml(ticketDraft.description)}</textarea>
            </label>
            <label>
              Labels (comma separated)
              <input type="text" data-action="support-ticket-field" data-field="labels" value="${escapeHtml(ticketDraft.labels)}" placeholder="student-support, registration" />
            </label>
            <button type="button" data-action="support-ticket-create">Create ticket via LogMap + Jira scaffold</button>
          </article>
          <article class="widget-pane">
            <h4>Jira scaffold</h4>
            <p class="muted">Mode: ${jiraConfig.mode === 'live' ? 'Live-ready' : 'Mock'} · Endpoint: ${escapeHtml(jiraConfig.endpoint)}</p>
            ${ticketResult
              ? `<p><strong>${escapeHtml(ticketResult.issueKey)}</strong> · ${escapeHtml(ticketResult.createdAt)}</p><p class="muted">${escapeHtml(ticketResult.status)}</p>`
              : '<p class="muted">Submit the form to generate a scaffolded Jira ticket payload.</p>'}
            ${routeSummary ? `<p class="muted">LogMap route: ${escapeHtml(routeSummary)} · ETA: ${escapeHtml(ticketResult.routeEta || 'Pending')}</p>` : ''}
            <label>
              Payload preview
              <textarea rows="10" readonly>${escapeHtml(JSON.stringify(payloadPreview, null, 2))}</textarea>
            </label>
            <p class="muted">Scaffold flow: logmap-channels routing + Jira issue payload generation. Connect submit to your backend endpoint to create real Jira issues.</p>
          </article>
        </div>
      </article>
    `
  }

  if (widgetId === 'messages') {
    const rows = buildMessageInboxRows({ student, phase })
    const totalUnread = rows.reduce((sum, row) => sum + Number(row.unread || 0), 0)

    return `
      <article class="widget-sheet-block">
        <h3>Messages</h3>
        <p class="muted">${totalUnread} new item${totalUnread === 1 ? '' : 's'} across key channels.</p>
        <div class="message-thread" role="list" aria-label="Message thread">
          ${rows.map((row) => `
            <article class="sms-message message-channel-${row.id} ${row.urgent ? 'is-urgent' : ''} ${row.isNew ? 'is-new' : ''}" role="listitem">
              <header class="sms-meta">
                <span class="sms-source">${row.source}</span>
                <span class="sms-time">${row.sentAt}</span>
              </header>
              <div class="sms-bubble">
                <h4>${row.subject}</h4>
                <p>${row.preview}</p>
              </div>
              <div class="sms-flags">
                ${row.urgent ? '<span class="message-star" aria-label="Urgent sender">★ Urgent</span>' : ''}
                <span class="sms-state ${row.isNew ? 'is-new' : 'is-read'}">${row.isNew ? 'New' : 'Read'}</span>
                <span class="sms-state ${row.unread > 0 ? 'has-unread' : 'no-unread'}">${row.unread > 0 ? `${row.unread} unread` : '0 unread'}</span>
              </div>
            </article>
          `).join('')}
        </div>
      </article>
    `
  }

  if (widgetId === 'catalog-browser') {
    const packages = buildCatalogPackages({ student })
    const profile = getCatalogProfile(student)
    const selectedPackage = packages.find((pkg) => pkg.id === profile.selectedPackageId) || packages[0]
    const receipt = profile.receipt || null
    const savedPackageCount = profile.savedPackages.length
    const statusBadge = profile.paymentStatus === 'paid' ? 'Paid' : profile.paymentStatus === 'in_progress' ? 'In progress' : 'Not started'
    const requirementsReminder = [
      'Attendance requirement: 80% course completion',
      'Payment confirmation required before course access unlocks',
      'Assessment requirement: final quiz or portfolio meeting standard',
      'Certificate preview requires all requirements to be satisfied in the config model',
    ]

    return `
      <article class="widget-sheet-block">
        <h3>Continuing Education catalog</h3>
        <p class="muted">Separate from the regular class catalog: this is the professional education and continuing-ed pathway for adults, working learners, and pay-as-you-go students.</p>

        <div class="split">
          <article class="widget-pane">
            <h4>Current cohort path</h4>
            <div class="alert-row">
              <strong>${escapeHtml(selectedPackage.title)}</strong>
              <span class="severity-pill severity-${selectedPackage.track === 'Continuing ed' ? 'moderate' : 'watch'}">${escapeHtml(selectedPackage.track)}</span>
            </div>
            <p>${escapeHtml(selectedPackage.summary)}</p>
            <div class="tag-grid">
              <span class="tag">${escapeHtml(selectedPackage.price)}</span>
              <span class="tag">${escapeHtml(selectedPackage.schedule)}</span>
              <span class="tag">${escapeHtml(selectedPackage.completionWindow)}</span>
            </div>
            <div class="button-stack compact">
              <button type="button" data-action="catalog-open-detail" data-package-id="${selectedPackage.id}">View details</button>
              <button type="button" data-action="catalog-save" data-package-id="${selectedPackage.id}">${profile.savedPackages.includes(selectedPackage.id) ? 'Saved for later' : 'Save for later'}</button>
              <button type="button" data-action="catalog-open-checkout" data-package-id="${selectedPackage.id}">Pay now</button>
              <button type="button" data-action="catalog-complete" data-package-id="${selectedPackage.id}">Mark complete</button>
              <button type="button" data-action="catalog-open-certificate" data-package-id="${selectedPackage.id}">Certificate preview</button>
            </div>
            <p class="muted">Status: ${escapeHtml(statusBadge)} · ${savedPackageCount} saved package${savedPackageCount === 1 ? '' : 's'}</p>
          </article>

          <article class="widget-pane">
            <h4>Receipt & certificate</h4>
            ${receipt ? `
              <p><strong>Receipt:</strong> ${escapeHtml(receipt.id)}</p>
              <p><strong>Amount:</strong> ${escapeHtml(receipt.amount)}</p>
              <p><strong>Paid:</strong> ${escapeHtml(receipt.paidAt)}</p>
            ` : '<p class="muted">No payment receipt yet.</p>'}
            ${profile.certificateIssued ? `
              <div class="certificate-box">
                <strong>Certificate issued</strong>
                <p>${escapeHtml(selectedPackage.title)} successful completion certificate is ready.</p>
              </div>
            ` : '<p class="muted">Certificate will appear after the class is completed.</p>'}
          </article>
        </div>

        <article class="widget-pane">
          <h4>Requirements definition reminder</h4>
          <ul>
            ${requirementsReminder.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
          </ul>
        </article>

        <article class="widget-pane">
          <h4>Browse all packages</h4>
          <div class="alert-list">
            ${packages.map((pkg) => {
              const isSelected = profile.selectedPackageId === pkg.id
              const isSaved = profile.savedPackages.includes(pkg.id)
              const isPaid = profile.paymentStatus === 'paid' && profile.selectedPackageId === pkg.id
              const isCertificateReady = profile.certificateIssued && profile.selectedPackageId === pkg.id

              return `
                <article class="alert-card">
                  <div class="alert-row">
                    <h4>${escapeHtml(pkg.title)}</h4>
                    <span class="severity-pill severity-${pkg.track === 'Continuing ed' ? 'moderate' : 'watch'}">${escapeHtml(pkg.track)}</span>
                  </div>
                  <p>${escapeHtml(pkg.summary)}</p>
                  <div class="tag-grid">
                    <span class="tag">${escapeHtml(pkg.price)}</span>
                    <span class="tag">${escapeHtml(pkg.schedule)}</span>
                    <span class="tag">${escapeHtml(pkg.intensity)}</span>
                  </div>
                  <ul>
                    ${pkg.modules.map((module) => `<li>${escapeHtml(module)}</li>`).join('')}
                  </ul>
                  <div class="button-stack compact">
                    <button type="button" data-action="catalog-open-detail" data-package-id="${pkg.id}">Details</button>
                    <button type="button" data-action="catalog-pick" data-package-id="${pkg.id}">${isSelected ? 'Selected' : 'Pick'}</button>
                    <button type="button" data-action="catalog-save" data-package-id="${pkg.id}">${isSaved ? 'Saved' : 'Save'}</button>
                    <button type="button" data-action="catalog-open-checkout" data-package-id="${pkg.id}">${isPaid ? 'Paid' : 'Pay'}</button>
                  </div>
                  <p class="muted">${isCertificateReady ? 'Certificate ready' : isPaid ? 'Payment complete' : isSaved ? 'Saved for later' : 'Available'}</p>
                </article>
              `
            }).join('')}
          </div>
        </article>
      </article>
    `
  }

  if (widgetId === 'ask-ai') {
    return `
      <article class="widget-sheet-block">
        <h3>Ask AI</h3>
        <div class="split">
          <article class="widget-pane">
            <label>
              Student question
              <input type="text" data-action="ai-question" value="${escapeHtml(state.aiQuestion)}" placeholder="Ask about finals, classes, location, peer access, menu, registration..." />
            </label>
            <div class="chips selector-grid">
              ${phaseQuestions.map((question) => `<button type="button" data-action="ai-suggest" data-question="${escapeHtml(question)}">${question}</button>`).join('')}
            </div>
            <button type="button" data-action="ask-ai">Ask AI</button>
          </article>
          <article class="widget-pane">
            <h4>AI guidance</h4>
            <p>${state.aiAnswer ? escapeHtml(state.aiAnswer) : `Ask a question for ${PHASE_LABELS[phase].toLowerCase()} guidance.`}</p>
            <p class="muted">Channels: UI + AI + search · Route: ${task}.</p>
          </article>
        </div>
      </article>
    `
  }

  const widget = getWidget(widgetId)
  const widgetLabel = widget?.label || 'Widget'
  const topActions = (quickActions || []).slice(0, 3)

  return `
    <article class="widget-sheet-block">
      <h3>${escapeHtml(widgetLabel)} shell</h3>
      <p class="muted">Scaffolded surface for ${escapeHtml(widgetLabel.toLowerCase())}. Add feature-specific controls in this shell.</p>
      <div class="split">
        <article class="widget-pane">
          <h4>Current context</h4>
          <p>Student: ${escapeHtml(student.name)} · Phase: ${escapeHtml(PHASE_LABELS[phase])}</p>
          <p>Route: ${escapeHtml(task)}</p>
          <p class="muted">Visible modules: ${escapeHtml((visibleModules || []).join(', ') || 'None')}</p>
        </article>
        <article class="widget-pane">
          <h4>Suggested next actions</h4>
          <ul>
            ${(topActions.length ? topActions : ['Define widget inputs', 'Define output cards', 'Add workflow event handlers']).map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
          </ul>
        </article>
      </div>
      <p class="muted">AI context available: ${escapeHtml(aiPayload?.task || task)}.</p>
    </article>
  `
}

const buildRegistrationStateModel = (student, schedulePreferences = {}) => {
  const status = student.status || {}
  const roles = Array.isArray(student.roles) ? student.roles : []
  const activeHolds = Number(status.activeHolds || 0)
  const waitlistOffers = Number(status.waitlistOffers || 0)
  const holdSeverity = String(status.holdSeverity || 'none').toLowerCase()
  const hasEnrollmentIntent = roles.some((role) => ['enrollee', 'student-full', 'student-part'].includes(role))
  const isMatriculated = roles.some((role) => ['student-full', 'student-part'].includes(role)) || Boolean(status.matriculationComplete)
  const holdsCleared = activeHolds === 0
  const scheduleValid = Boolean((schedulePreferences?.preferredModalities?.length || 0) > 0) || activeHolds === 0
  const registrationEligible = isMatriculated && holdsCleared && scheduleValid
  const overrideRequired = activeHolds > 0 || waitlistOffers > 0 || !registrationEligible
  const hasBlockingHold = activeHolds > 0
  const hasWaitlist = waitlistOffers > 0
  const financialBalance = Number(status.balanceDue ?? status.amountDue ?? status.accountBalance ?? 1842.6)
  const balanceDueText = formatCurrency(financialBalance)
  const holdReason = String(status.holdReason || status.holdReasonText || '').trim() || (
    hasBlockingHold
      ? 'A financial hold is active because an account or aid review is still unresolved.'
      : hasWaitlist
        ? 'A course waitlist offer needs a decision before the final schedule is confirmed.'
        : 'No active hold is preventing registration.'
  )
  const defaultContact = hasBlockingHold
    ? {
        officeName: 'Student Accounts Office',
        location: 'Student Services Center, Room 210',
        phone: '(412) 555-0103',
        email: 'studentaccounts@campus.edu',
        hours: 'Mon–Fri, 8:30 a.m.–5:00 p.m.',
        script: `My student ID is [your ID]. My account balance is ${balanceDueText}, and I need the exact payment or aid steps required to clear my financial registration hold before registration opens.`,
      }
    : {
        officeName: 'Registrar Scheduling Office',
        location: 'Office of the Registrar, Suite 110',
        phone: '(412) 555-0141',
        email: 'registrar@campus.edu',
        hours: 'Mon–Fri, 9:00 a.m.–4:30 p.m.',
        script: 'My student ID is [your ID]. I need help confirming the waitlist or alternate schedule path before registration is submitted.',
      }

  const holdResolutionSteps = hasBlockingHold
    ? [
        `Current balance due: ${balanceDueText}.`,
        'Pay the balance online through Student Accounts, or set up a payment plan if eligible.',
        'Confirm any aid, scholarship, or waiver adjustments are posted before finalizing payment.',
        'Once the account shows a cleared balance, Student Accounts will release the registration hold automatically.',
      ]
    : [
        'Review the waitlist offer and choose the best schedule path.',
        'Confirm the alternate class plan with your advisor if the preferred plan is unavailable.',
        'Submit the final registration plan once the schedule is confirmed.',
      ]

  const nextStep = String(status.nextStep || status.nextAction || '').trim() || (
    hasBlockingHold
      ? `Your registration is blocked by a financial hold. Balance due is ${balanceDueText}. Clear it by paying online or setting up a payment plan, then confirm the hold release in Student Accounts before registering.`
      : hasWaitlist
        ? `Contact the Registrar Scheduling Office at ${defaultContact.phone} or ${defaultContact.email}. Review the waitlist offer and confirm your alternate schedule path.`
        : 'Review the preferred schedule and submit registration.'
  )

  const parentLifecycleState = isMatriculated
    ? 'matriculated'
    : hasEnrollmentIntent
      ? 'enrolled'
      : roles.includes('recruit')
        ? 'admitted'
        : 'prospect'

  const registrationWorkflow = !isMatriculated
    ? 'awaiting_matriculation'
    : registrationEligible
      ? 'ready_for_submission'
      : hasBlockingHold
        ? 'blocked_by_holds'
        : hasWaitlist
          ? 'waitlist_review'
          : 'not_started'

  const decisionStatus = !isMatriculated
    ? 'blocked'
    : registrationEligible
      ? 'clear'
      : hasBlockingHold
        ? 'requires_review'
        : hasWaitlist
          ? 'requires_review'
          : 'blocked'

  const policyContext = {
    source: 'institution_policy_repo',
    documentIds: [
      'policy.financial-aid-holds-2026',
      'policy.registration-readiness-2026',
      'policy.override-approval-2026',
    ],
    institutionalAuthorities: [
      'Finance Office',
      'Registrar Office',
      'Student Success Administration',
    ],
    allowAiInterpretation: true,
  }

  const aiInterpretation = {
    summary: hasBlockingHold
      ? 'Registration is paused because a financial hold remains active. The student is matriculated, but registration cannot proceed until the hold is cleared or an approved exception is granted.'
      : hasWaitlist
        ? 'Registration is not blocked by a hold, but a waitlist follow-up is still required before the schedule can be confirmed.'
        : 'Registration is ready to proceed. The student remains on the standard path with no blocking hold or required override.',
    policyBasis: [
      {
        documentId: 'policy.financial-aid-holds-2026',
        rule: hasBlockingHold
          ? 'Unresolved financial obligations block registration until cleared or formally approved.'
          : 'Registration readiness is contingent on the institution’s active policy and any unresolved holds.',
      },
      {
        documentId: 'policy.override-approval-2026',
        rule: 'Administrative override requires documented review and approval by the designated authority.',
      },
    ],
    primaryOffice: hasBlockingHold ? 'Finance Office' : 'Registrar Office',
    secondaryOffice: hasBlockingHold ? 'Registrar Office' : 'Advisor Office',
    finalAuthority: 'Student Success Administration',
    overridePath: {
      isAllowed: hasBlockingHold || hasWaitlist,
      requiresReview: hasBlockingHold || hasWaitlist,
      reviewOwner: hasBlockingHold ? 'admin' : 'advisor',
      decisionStatus: hasBlockingHold ? 'pending_review' : hasWaitlist ? 'pending_review' : 'not_applicable',
      evidenceRequired: hasBlockingHold
        ? ['Aid status documentation', 'Student account verification', 'Exception rationale']
        : ['Waitlist decision', 'Alternate schedule review'],
    },
    recommendedAction: hasBlockingHold
      ? 'Resolve the aid reconciliation issue or initiate a formal exception review through the designated admin authority.'
      : hasWaitlist
        ? 'Review the waitlist offer and confirm the alternate schedule plan.'
        : 'Proceed with the preferred schedule and submit registration.',
    confidence: 'high',
  }

  const portalRenderSpec = {
    showBanner: overrideRequired || registrationWorkflow === 'blocked_by_holds' || registrationWorkflow === 'waitlist_review',
    bannerTone: hasBlockingHold ? 'critical' : hasWaitlist ? 'warning' : 'success',
    title: hasBlockingHold
      ? 'Registration blocked'
      : hasWaitlist
        ? 'Waitlist follow-up required'
        : 'Registration ready',
    subtitle: hasBlockingHold
      ? 'A financial hold is preventing registration. Work with the Finance Office to resolve it or request an exception review.'
      : hasWaitlist
        ? 'Your schedule is still pending a waitlist path or alternate plan.'
        : 'You are clear to review and submit your selected schedule.',
    ctaLabel: hasBlockingHold
      ? 'Contact Finance Office'
      : hasWaitlist
        ? 'Review waitlist'
        : 'Go to registration',
    ctaTarget: hasBlockingHold ? 'finance-office' : 'registration',
  }

  return {
    parentLifecycleState,
    workflowStates: {
      enrollmentWorkflow: isMatriculated ? 'matriculated' : hasEnrollmentIntent ? 'ready_for_matriculation' : 'not_started',
      registrationWorkflow,
      enrollmentToRegistrationHandoff: isMatriculated ? 'clear' : 'needs_matriculation',
    },
    readiness: {
      offerAccepted: hasEnrollmentIntent,
      matriculationComplete: isMatriculated,
      holdsCleared,
      registrationEligible,
      scheduleValid,
      overrideRequired,
    },
    holds: [{
      holdId: 'live-hold-state',
      holdType: hasBlockingHold ? 'financial' : 'none',
      severity: hasBlockingHold ? (holdSeverity || 'medium') : 'none',
      owner: hasBlockingHold ? 'finance' : 'student',
      isBlocking: hasBlockingHold,
      overrideAllowed: hasBlockingHold || hasWaitlist,
      reviewRequired: hasBlockingHold || hasWaitlist,
      status: hasBlockingHold ? 'review_in_progress' : hasWaitlist ? 'exception_requested' : 'resolved',
      exceptionReason: hasBlockingHold ? 'Pending aid reconciliation' : null,
      expiresAt: null,
      resolvedAt: null,
    }],
    contactGuide: {
      officeName: defaultContact.officeName,
      location: defaultContact.location,
      phone: defaultContact.phone,
      email: defaultContact.email,
      hours: defaultContact.hours,
      script: defaultContact.script,
      summary: `Contact ${defaultContact.officeName} at ${defaultContact.phone} or ${defaultContact.email}. Visit ${defaultContact.location} during ${defaultContact.hours}. Current balance due: ${balanceDueText}. Say: “${defaultContact.script}”`,
    },
    financialResolution: {
      balanceDue: balanceDueText,
      steps: holdResolutionSteps,
      office: defaultContact.officeName,
      canClearInPortal: hasBlockingHold,
    },
    policyContext,
    aiInterpretation,
    portalRenderSpec,
    decisionStatus,
    holdReason,
    nextStep,
    fallbackPlan: hasBlockingHold
      ? 'Resolve the blocking hold, then return to preferred schedule selection.'
      : hasWaitlist
        ? 'Review waitlist offer or use alternate schedule fallback.'
        : 'Proceed with the preferred plan and save a backup schedule.',
    updatedAt: new Date().toISOString(),
  }
}

const render = () => {
  const student = getStudent()
  const brand = getBrand()
  const phase = resolveAcademicPhase()
  const task = deriveAIRouterTaskForStudent(student)
  const aiPayload = buildSampleStudentAIRouterPayload(student, { task })
  const visibleModules = aiPayload.context.visibleModules || []
  const quickActions = aiPayload.context.allowedActions || []
  const roleTags = (student.roles || []).map((role) => roleProfiles[role]?.label || role)
  const portalLifecycleStatus = buildPortalLifecycleStatus(student)
  const aidIntegrationStatus = buildStudentAidIntegrationResponse({
    studentId: student.id,
    lifecycleStage: portalLifecycleStatus.lifecycle.lifecycleStage,
    aidStatus: resolveStudentAidStatus({
      financialAid: student.status?.financialAid,
      activeHolds: Number(student.status?.activeHolds || 0),
    }),
    awardSummary: String(student.status?.financialAid || '').toLowerCase() === 'accepted' || String(student.status?.financialAid || '').toLowerCase() === 'active'
      ? 'Aid has been accepted and is active for the term.'
      : String(student.status?.financialAid || '').toLowerCase() === 'denied'
        ? 'Aid was not awarded and requires a follow-up review.'
        : 'Aid status is supplied by the external aid integration and refreshed with the current term.',
    requiredDocuments: ['Finance aid checklist', 'Any missing verification items'],
    activeHolds: Number(student.status?.activeHolds || 0) > 0 ? [{
      id: 'aid-hold',
      type: 'financial',
      severity: String(student.status?.holdSeverity || 'medium').toLowerCase(),
      isBlocking: true,
      owner: 'aid',
    }] : [],
    nextAction: portalLifecycleStatus.lifecycle.nextAction,
  })
  const registrationProfile = state.registrationPlanProfiles[student.id] || {}
  const schedulePreferences = {
    ...(student.schedulePreferences || {}),
    earliestClassTime: registrationProfile.earliestClassTime ?? student.schedulePreferences?.earliestClassTime ?? '',
    latestClassTime: registrationProfile.latestClassTime ?? student.schedulePreferences?.latestClassTime ?? '',
    excludedDays: Array.isArray(registrationProfile.excludedDays)
      ? registrationProfile.excludedDays
      : (student.schedulePreferences?.excludedDays || []),
    preferredModalities: Array.isArray(registrationProfile.preferredModalities)
      ? registrationProfile.preferredModalities
      : (student.schedulePreferences?.preferredModalities || []),
  }
  const priorityCards = buildPriorityCards({ student, phase })
  const phaseQuestions = buildPhaseQuestionSuggestions(phase)
  const portalChannelRoute = buildLogMapChannelsViewModel({ student, phase, intent: 'portal_ai', question: state.aiQuestion })
  const weather = buildWeatherSnapshot(phase)
  const nextClass = buildNextClassSnapshot({ student, phase, schedulePreferences })
  const mobility = buildCampusMobilitySnapshot({
    student,
    phase,
    schedulePreferences,
    selectedPlanId: state.registrationPlanProfiles[student.id]?.selectedPlanId || '',
  })
  const scheduleCalendar = buildCalendarModel(mobility.scheduleOptions)
  const scheduleWeek = buildCurrentWeekSnapshot(scheduleCalendar)
  const classesUnreadCount = buildClassesBadge({ student, phase })
  const topRowOrder = getTopRowOrder()
  const selectedWidgetIds = getOrderedSelectedWidgets()
  const selectedWidgets = selectedWidgetIds.map((widgetId) => getWidget(widgetId)).filter(Boolean)
  const widgetSurfaces = getWidgetSurfaceBuckets(selectedWidgets, (widgetId) => getWidgetBadge(widgetId, { student, priorityCards, phaseQuestions }))
  const homeIconWidgets = widgetSurfaces.small
  const homeMediumWidgets = widgetSurfaces.medium
  const homeDialogWidgets = widgetSurfaces.large
  const activeWidget = state.activeWidgetId ? getWidget(state.activeWidgetId) : null
  const dialogPreviewWidget = getWidget(state.widgetDialogPreviewId)
    || getWidget(selectedWidgetIds[0])
    || WIDGET_REGISTRY[0]
  const dialogPreviewProfile = getWidgetRegistryProfile(dialogPreviewWidget?.id)
  const dialogPreviewSelected = dialogPreviewWidget ? selectedWidgetIds.includes(dialogPreviewWidget.id) : false
  const brandCarouselOptions = state.brandCarouselOptions
  const activeBackground = brand.brandingBackgroundUrl
  const theme = getTheme()
  const liveRegistrationState = buildRegistrationStateModel(student, schedulePreferences)
  const lifecycleStage = liveRegistrationState.parentLifecycleState === 'matriculated'
    ? 'Matriculated student'
    : liveRegistrationState.parentLifecycleState === 'enrolled'
      ? 'Enrollment in progress'
      : liveRegistrationState.parentLifecycleState === 'admitted'
        ? 'Prospective student'
        : 'Student status'
  const registrationReadiness = liveRegistrationState.portalRenderSpec.title || (
    liveRegistrationState.readiness.registrationEligible
      ? 'Ready for registration submission'
      : liveRegistrationState.readiness.holdsCleared
        ? 'Waitlist review required'
        : 'Blocked by active hold'
  )
  const statusUpdateText = liveRegistrationState.aiInterpretation?.summary || liveRegistrationState.nextStep || (
    liveRegistrationState.readiness.registrationEligible
      ? 'Your preferred registration plan was reviewed and is ready for submission.'
      : liveRegistrationState.readiness.holdsCleared
        ? 'The waitlist review is in progress and your alternate schedule is being prepared.'
        : 'A finance review is underway and the registration hold is still active.'
  )
  const holdReasonText = liveRegistrationState.holdReason || 'No active hold is affecting registration.'
  const attentionReason = [
    Number(student.status?.activeHolds || 0) > 0,
    Number(student.status?.waitlistOffers || 0) > 0,
    String(student.status?.financialAid || '').toLowerCase() === 'pending',
    String(student.status?.financialAid || '').toLowerCase() === 'in review',
    Boolean(state.registrationPlanProfiles[student.id]?.status),
    Boolean(state.portalAiAnswer || state.aiAnswer),
  ].some(Boolean)
  const hasAttention = attentionReason

  applyTheme()
  applyBackground(brand)
  cssForBrand(brand)

  const currentLifecycleStage = portalLifecycleStatus.lifecycle.lifecycleStage
  const recordsReady = ['registered', 'active_student'].includes(currentLifecycleStage)
  const supportNeedsReview = portalLifecycleStatus.lifecycle.readiness.overrideRequired
  const signalMarkup = (tone = 'yellow', label = '', done = false) => {
    const normalizedTone = ['green', 'yellow', 'red', 'blue'].includes(tone) ? tone : 'yellow'
    const signalLabel = done ? 'Complete' : label
    const signalText = done ? '✓' : '●'
    return `
      <span class="signal-badge signal-${normalizedTone}">
        <span class="signal-mark">${signalText}</span>
        <span>${escapeHtml(signalLabel || 'Status')}</span>
      </span>
    `
  }

  const studentStatusBadge = ['registered', 'active_student'].includes(currentLifecycleStage)
    ? 'Ready'
    : currentLifecycleStage === 'enrolled'
      ? 'In review'
      : 'Action required'

  const moduleStatusCards = [
    {
      module: 'Aid',
      status: aidIntegrationStatus.aidStatus === 'in_review' ? 'In review' : Number(student.status?.activeHolds || 0) > 0 ? 'Action required' : 'Ready',
      signal: aidIntegrationStatus.aidStatus === 'in_review' || Number(student.status?.activeHolds || 0) > 0 ? 'yellow' : 'green',
      done: aidIntegrationStatus.aidStatus === 'active' || aidIntegrationStatus.aidStatus === 'awarded',
      nextStep: aidIntegrationStatus.nextAction || 'Submit any missing documentation to keep your aid on track.',
      actionLabel: 'Review aid',
      actionTarget: 'finance-records',
      tone: 'aid',
    },
    {
      module: 'Records',
      status: recordsReady ? 'Ready' : 'In review',
      signal: recordsReady ? 'green' : 'yellow',
      done: recordsReady,
      nextStep: recordsReady
        ? 'Your academic record is ready for the next advising or registration checkpoint.'
        : 'Complete the record review so the next step can proceed without delay.',
      actionLabel: 'Open record',
      actionTarget: 'records',
      tone: 'records',
    },
    {
      module: 'Support',
      status: supportNeedsReview ? 'In review' : 'Ready',
      signal: supportNeedsReview ? 'yellow' : 'green',
      done: !supportNeedsReview,
      nextStep: supportNeedsReview
        ? 'Support is reviewing your current exception or hold and will confirm the next move.'
        : 'You can reach support anytime if you need advising, disability services, or a care follow-up.',
      actionLabel: 'Contact support',
      actionTarget: 'support-ai',
      tone: 'support',
    },
  ]

  const visibleModuleStatusCards = moduleStatusCards.filter((card) => {
    if (card.tone === 'aid') return ['in_review', 'pending', 'needs_action'].includes(String(aidIntegrationStatus.aidStatus || '').toLowerCase().replace(/\s+/g, '_')) || Number(student.status?.activeHolds || 0) > 0
    if (card.tone === 'records') return !recordsReady || !!portalLifecycleStatus.actionCards.find((entry) => entry.id === 'register')
    if (card.tone === 'support') return supportNeedsReview || !!portalLifecycleStatus.actionCards.find((entry) => entry.id === 'exception-review')
    return false
  })
  const shouldShowModuleStatusGrid = hasAttention || portalLifecycleStatus.actionCards.length > 0 || visibleModuleStatusCards.length > 1
  const primaryAttention = portalLifecycleStatus.actionCards[0] || null
  const primaryAttentionTarget = primaryAttention?.id === 'resolve-hold'
    ? 'finance-records'
    : primaryAttention?.id === 'register'
      ? 'registration'
      : primaryAttention?.id === 'accept-offer'
        ? 'status'
        : primaryAttention?.id === 'exception-review'
          ? 'support-ai'
          : primaryAttention?.id === 'registered'
            ? 'status'
            : 'status'
  const primaryAttentionSignal = primaryAttention?.id === 'resolve-hold'
    ? 'red'
    : primaryAttention?.id === 'accept-offer' || primaryAttention?.id === 'register' || primaryAttention?.id === 'exception-review'
      ? 'yellow'
      : primaryAttention?.id === 'registered'
        ? 'blue'
        : 'yellow'
  const primaryAttentionBadgeLabel = primaryAttention?.id === 'resolve-hold'
    ? 'Action required'
    : primaryAttention?.id === 'accept-offer'
      ? 'Decision needed'
      : primaryAttention?.id === 'register'
        ? 'In review'
        : primaryAttention?.id === 'exception-review'
          ? 'In review'
          : primaryAttention?.id === 'registered'
            ? 'Complete'
            : 'In review'
  const primaryAttentionSummary = primaryAttention?.id === 'resolve-hold'
    ? `Your ${portalLifecycleStatus.stageMeta.label.toLowerCase()} path is paused by a hold. Clear the blocker before the next registration step can continue.`
    : primaryAttention?.id === 'accept-offer'
      ? 'You have an admission offer and need to accept it to move into enrollment and term activation.'
      : primaryAttention?.id === 'register'
        ? 'You are enrolled and the final registration review is still open. Review the schedule plan, confirm the fallback path, and submit before the term window closes.'
        : primaryAttention?.id === 'exception-review'
          ? 'A support review is active, and staff are checking the exception before the next step is approved.'
          : primaryAttention?.id === 'registered'
            ? 'Your schedule is confirmed and the term is active. The next step is to move into the active-student experience.'
            : `${portalLifecycleStatus.stageMeta.label} is in progress. Your next action is clear and will move you forward as soon as this step is complete.`

  const topRowCards = {
    weather: `
      <article class="weather-card weather-widget top-draggable-card" data-top-card-id="weather" draggable="true" style="--widget-edge-color: ${getWidgetAccentColor('weather')};">
        <div class="weather-widget-head">
          <div>
            <p>${weather.location}</p>
            <span>${weather.condition}</span>
          </div>
          <strong>${weather.temperature}</strong>
        </div>
        <p class="weather-widget-summary">${weather.summary}</p>
        <div class="weather-widget-meta">
          <span>H: ${weather.high} at ${weather.highAt}</span>
          <span>L: ${weather.low} at ${weather.lowAt}</span>
        </div>
        <div class="weather-widget-meta weather-widget-meta-precip">
          <span>Wind ${weather.wind}</span>
          <span>Precip: ${weather.precipByTime.join(' · ')}</span>
        </div>
        <div class="weather-widget-forecast">
          ${weather.forecast.map((item) => `<span>${item}</span>`).join('')}
        </div>
      </article>
    `,
    classes: `
      <button type="button" class="weather-card accent class-widget-card top-draggable-card" data-action="open-widget-card" data-widget-id="classes" data-top-card-id="classes" draggable="true" style="--widget-edge-color: ${getWidgetAccentColor('classes')};">
        <div class="class-widget-head">
          <p>Next class</p>
          ${classesUnreadCount > 0 ? `<span class="class-widget-card-badge">${classesUnreadCount} unread message</span>` : ''}
        </div>
        <strong>${escapeHtml(nextClass.name)}</strong>
        <span>${escapeHtml(nextClass.day)} · ${escapeHtml(nextClass.time)}</span>
        <span>${escapeHtml(nextClass.location)}</span>
      </button>
    `,
    schedule: `
      <button type="button" class="weather-card schedule-widget-card top-draggable-card" data-action="open-widget-card" data-widget-id="schedule" data-top-card-id="schedule" draggable="true" style="--widget-edge-color: ${getWidgetAccentColor('schedule')};">
        <div class="schedule-widget-head">
          <p>Schedule</p>
          <span>${escapeHtml(scheduleWeek.title)}</span>
        </div>
        <strong>${escapeHtml(nextClass.name)}</strong>
        <span class="schedule-widget-next">${escapeHtml(nextClass.day)} · ${escapeHtml(nextClass.time)} · ${escapeHtml(nextClass.location)}</span>
        <div class="schedule-widget-week" role="presentation">
          ${scheduleWeek.days.map((day) => `
            <span class="schedule-weekday ${day.isToday ? 'is-today' : ''} ${day.hasEvents ? 'has-events' : ''}" title="${escapeHtml(day.summary)}">
              <small>${day.day.slice(0, 1)}</small>
              <strong>${day.dateLabel}</strong>
            </span>
          `).join('')}
        </div>
      </button>
    `,
  }

  app.innerHTML = `
    <div class="portal-shell">
      <header class="hero-panel widget">
        <div>
          <p class="eyebrow">${portalBranding.schoolNickname || portalBranding.schoolName || 'University of Pittsburgh'} · ${studentPortalDefaults.navigation.homeRoute}</p>
          <h1>${student.name}</h1>
          <p class="subline">${portalBranding.schoolName || 'University of Pittsburgh'}</p>
          <div class="chips">${roleTags.map((label) => `<span class="chip">${label}</span>`).join('')}</div>
        </div>
        <div class="hero-actions">
          <label>
            <select data-action="theme-switcher" aria-label="Portal color theme">
              ${THEME_REGISTRY.map((item) => `<option value="${item.id}" ${state.themeId === item.id ? 'selected' : ''}>${item.label}</option>`).join('')}
            </select>
          </label>
          <button type="button" class="top-action-pill" data-action="open-safety" aria-label="Open campus safety options">
            <span class="icon-glyph">${iconSvg('shield')}</span>
            <span>Safety</span>
          </button>
        </div>
      </header>

      <section class="home-screen widget" data-home-screen>
        ${primaryAttention ? `
          <article class="needs-attention-card" data-action="open-widget" data-widget-id="${escapeHtml(primaryAttentionTarget)}" aria-live="polite" tabindex="0" role="button" aria-label="Open ${escapeHtml(primaryAttention.label)}">
            <div class="needs-attention-head">
              <span class="needs-attention-kicker">Needs attention</span>
              ${signalMarkup(primaryAttentionSignal, primaryAttentionBadgeLabel, primaryAttentionSignal === 'blue')}
            </div>
            <p class="needs-attention-copy">${escapeHtml(primaryAttentionSummary)}</p>
            <div class="needs-attention-action-row">
              <span class="needs-attention-action-copy">Next step</span>
              <span class="needs-attention-action">${escapeHtml(primaryAttention.label)}</span>
            </div>
          </article>
        ` : ''}
        ${shouldShowModuleStatusGrid ? `
          <div class="module-status-grid">
            ${visibleModuleStatusCards.map((item) => `
              <article class="widget-sheet-block" data-action="open-widget" data-widget-id="${escapeHtml(item.actionTarget)}" aria-label="${escapeHtml(item.module)} status card" tabindex="0" role="button" aria-label="Open ${escapeHtml(item.actionLabel)}">
                <h4>${escapeHtml(item.module)} ${signalMarkup(item.signal, item.status, item.done)}</h4>
                <p class="muted"><strong>Status:</strong> ${escapeHtml(item.status)}</p>
                <p class="muted"><strong>Next step:</strong> ${escapeHtml(item.nextStep)}</p>
              </article>
            `).join('')}
          </div>
        ` : ''}
        <div class="home-top-row" data-drop-zone="top-row">
          ${topRowOrder.map((cardId) => topRowCards[cardId] || '').join('')}
        </div>
        <div class="icon-grid" data-drop-zone="icons">
          ${(() => {
            const regularWidgets = homeIconWidgets.filter((widget) => getWidgetBadge(widget.id, { student, priorityCards, phaseQuestions }) === 0)

            return regularWidgets.map((widget) => {
              const badge = getWidgetBadge(widget.id, { student, priorityCards, phaseQuestions })
              return `
                <button type="button" class="app-icon" data-action="open-widget" data-widget-id="${widget.id}" data-drag-widget-id="${widget.id}" draggable="true" style="--widget-edge-color: ${getWidgetAccentColor(widget.id)};">
                  <span class="icon-tile"><span class="icon-glyph">${iconSvg(widget.glyph)}</span>${iconBadge(badge)}</span>
                  <span class="icon-label">${widget.label}</span>
                </button>
              `
            }).join('')
          })()}
        </div>
        ${homeMediumWidgets.length ? `
          <div class="widget-board" data-drop-zone="widgets">
            ${homeMediumWidgets.map((widget) => renderHomeWidgetCard({
              widget,
              student,
              phase,
              task,
              aiPayload,
              visibleModules,
              quickActions,
              priorityCards,
              phaseQuestions,
            })).join('')}
          </div>
        ` : ''}
        ${homeDialogWidgets.length ? `
          <div class="dialog-launch-row">
            ${homeDialogWidgets.map((widget) => renderDialogLauncherCard({ widget })).join('')}
          </div>
        ` : ''}
        <article class="portal-ai-surface" aria-label="Student message assistant" style="--widget-edge-color: ${getWidgetAccentColor('portal-ai')};">
          <div class="portal-ai-head">
            <h3>Student message AI</h3>
          </div>
          <label class="portal-ai-label">
            <div class="portal-ai-entry">
              <input
                type="text"
                data-action="portal-ai-question"
                value="${escapeHtml(state.aiQuestion)}"
                placeholder="Send in a message: e.g. 'I have a registration hold and need the next step'"
              />
              <button type="button" class="portal-ai-voice" data-action="portal-ai-voice" aria-label="Use voice input" title="Use voice input">
                <span class="icon-glyph">${iconSvg('microphone')}</span>
              </button>
            </div>
          </label>
          <div class="portal-ai-suggestions">
            ${phaseQuestions.slice(0, 3).map((question) => `
              <button type="button" data-action="portal-ai-suggest" data-question="${escapeHtml(question)}">${escapeHtml(question)}</button>
            `).join('')}
          </div>
          <div class="portal-ai-row">
            ${state.portalAiAnswer ? `<span class="muted">${escapeHtml(state.portalAiAnswer)}</span>` : ''}
          </div>
        </article>
      </section>

      ${activeWidget ? `
        <section class="widget-overlay" data-action="close-widget-overlay">
          <div class="widget-sheet widget" role="dialog" aria-modal="true" aria-label="${activeWidget.label}" style="--widget-edge-color: ${getWidgetAccentColor(activeWidget.id)};">
            <header class="widget-sheet-head">
              <h2>${activeWidget.label}</h2>
              <button type="button" data-action="close-widget">Close</button>
            </header>
            ${renderWidgetContent({
              widgetId: activeWidget.id,
              student,
              brand,
              phase,
              task,
              aiPayload,
              visibleModules,
              quickActions,
              schedulePreferences,
              priorityCards,
              phaseQuestions,
              portalLifecycleStatus,
            })}
          </div>
        </section>
      ` : ''}

      ${state.widgetDialogOpen ? `
        <section class="widget-overlay" data-action="close-widget-dialog-overlay">
          <div class="widget-dialog widget compact-config" role="dialog" aria-modal="true" aria-label="Widget selector dialog">
            <header class="widget-sheet-head">
              <div>
                <p class="eyebrow">Home view</p>
                <h2>Quick widgets</h2>
              </div>
              <button type="button" data-action="close-widget-dialog">Done</button>
            </header>
            <p class="muted">Choose which items appear in your campus home view.</p>
            <div class="extensions-layout compact-layout">
              <div class="extensions-list" role="listbox" aria-label="Available widgets">
                ${WIDGET_REGISTRY.map((widget) => {
                  const selected = selectedWidgetIds.includes(widget.id)
                  const isFocused = dialogPreviewWidget?.id === widget.id
                  const profile = getWidgetRegistryProfile(widget.id)
                  return `
                    <button
                      type="button"
                      data-action="focus-widget-preview"
                      data-widget-id="${widget.id}"
                      class="extension-item ${isFocused ? 'focused' : ''} ${selected ? 'selected' : ''}"
                      style="--widget-color: ${profile.color};"
                      data-selected="${selected ? 'true' : 'false'}"
                      aria-selected="${isFocused ? 'true' : 'false'}"
                    >
                      <span class="extension-item-icon icon-glyph">${iconSvg(widget.glyph)}</span>
                      <span class="extension-item-body">
                        <span class="extension-item-title">${widget.label}</span>
                        <span class="extension-item-meta"><span class="extension-color-dot"></span>${selected ? 'Enabled' : 'Disabled'} · ${widget.size}</span>
                      </span>
                    </button>
                  `
                }).join('')}
              </div>
              <aside class="extension-preview-pane compact-preview" style="--widget-color: ${dialogPreviewProfile.color};">
                <header class="extension-preview-head">
                  <span class="extension-preview-icon icon-glyph">${dialogPreviewWidget ? iconSvg(dialogPreviewWidget.glyph) : ''}</span>
                  <div>
                    <h3>${dialogPreviewWidget?.label || 'Widget'}</h3>
                    <p class="muted">${dialogPreviewProfile.category}</p>
                  </div>
                </header>
                <p>${dialogPreviewProfile.description}</p>
                <div class="extension-preview-actions">
                  <button
                    type="button"
                    data-action="toggle-widget"
                    data-widget-id="${dialogPreviewWidget?.id || ''}"
                    class="${dialogPreviewSelected ? 'selected' : ''}"
                    ${dialogPreviewWidget ? '' : 'disabled'}
                  >
                    ${dialogPreviewSelected ? 'Disable' : 'Enable'}
                  </button>
                </div>
              </aside>
            </div>
            <div class="selector-footer">
              <p class="muted">Selected: ${selectedWidgetIds.length}</p>
              <button type="button" data-action="reset-widgets">Reset</button>
            </div>
          </div>
        </section>
      ` : ''}

      ${state.brandCarouselOpen ? `
        <section class="widget-overlay" data-action="close-brand-carousel-overlay">
          <div class="widget-dialog widget brand-carousel" role="dialog" aria-modal="true" aria-label="Brand image carousel">
            <header class="widget-sheet-head">
              <h2>Brand image carousel</h2>
              <button type="button" data-action="close-brand-carousel">Close</button>
            </header>
            <p class="muted">Pick a background image for ${escapeHtml(state.brandCarouselDomain)}.</p>
            <div class="brand-carousel-grid">
              ${brandCarouselOptions.map((item) => {
                const selected = activeBackground === item.url
                return `
                  <button
                    type="button"
                    class="brand-carousel-card ${selected ? 'selected' : ''}"
                    data-action="choose-brand-image"
                    data-image-url="${escapeHtml(item.url)}"
                    aria-pressed="${selected ? 'true' : 'false'}"
                  >
                    <span class="brand-carousel-preview" style="background-image: url('${escapeHtml(item.url)}')"></span>
                    <strong>${escapeHtml(item.label)}</strong>
                  </button>
                `
              }).join('')}
            </div>
          </div>
        </section>
      ` : ''}
    </div>
  `

  bind()
}

const toHex = (cssColor) => {
  const context = document.createElement('canvas').getContext('2d')
  if (!context) {
    return '#0ea5a6'
  }
  context.fillStyle = cssColor
  const normalized = context.fillStyle
  if (normalized.startsWith('#')) {
    return normalized.length === 4
      ? `#${normalized[1]}${normalized[1]}${normalized[2]}${normalized[2]}${normalized[3]}${normalized[3]}`
      : normalized
  }
  const rgbMatch = normalized.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/i)
  if (rgbMatch) {
    const channels = rgbMatch.slice(1).map((value) => Number.parseInt(value, 10).toString(16).padStart(2, '0'))
    return `#${channels.join('')}`
  }
  return '#0ea5a6'
}

const bind = () => {
  let longPressTimer = null
  let draggingWidgetId = null
  let draggingTopCardId = null
  let suppressIconClick = false
  let suppressTopCardClick = false

  document.querySelectorAll('[data-control]').forEach((control) => {
    const key = control.dataset.control
    if (!key) {
      return
    }

    control.addEventListener('input', (event) => {
      if (key === 'studentId') {
        state.studentId = event.target.value
        state.activeWidgetId = null
        render()
        return
      }

      setBrand({ [key]: event.target.value })
      render()
    })

    control.addEventListener('change', (event) => {
      if (key === 'studentId') {
        state.studentId = event.target.value
        state.activeWidgetId = null
        render()
        return
      }

      setBrand({ [key]: event.target.value })
      render()
    })
  })

  document.querySelector('[data-action="reset-brand"]')?.addEventListener('click', () => {
    const student = getStudent()
    delete state.brandProfiles[student.id]
    delete state.brandSourceProfiles[student.id]
    saveStore()
    saveBrandSourceStore()
    render()
  })

  document.querySelectorAll('[data-action="toggle-widget"]').forEach((button) => {
    button.addEventListener('click', () => {
      const widgetId = button.dataset.widgetId
      if (!widgetId) {
        return
      }
      toggleWidgetSelection(widgetId)
      state.widgetDialogPreviewId = widgetId
      state.activeWidgetId = null
      state.widgetDialogOpen = false
      render()
    })
  })

  document.querySelectorAll('[data-action="focus-widget-preview"]').forEach((button) => {
    const setPreview = () => {
      const widgetId = button.dataset.widgetId
      if (!widgetId || state.widgetDialogPreviewId === widgetId) {
        return
      }
      state.widgetDialogPreviewId = widgetId
      render()
    }

    button.addEventListener('click', setPreview)
    button.addEventListener('focus', setPreview)
  })

  const widgetList = document.querySelector('.extensions-list')
  if (widgetList) {
    widgetList.scrollTop = state.widgetDialogScrollTop || 0
    widgetList.addEventListener('scroll', () => {
      state.widgetDialogScrollTop = widgetList.scrollTop
    }, { passive: true })
  }

  document.querySelector('[data-action="reset-widgets"]')?.addEventListener('click', () => {
    setSelectedWidgets(DEFAULT_WIDGETS)
    setSelectedIconOrder(DEFAULT_WIDGETS)
    state.widgetDialogPreviewId = DEFAULT_WIDGETS[0]
    render()
  })

  document.querySelector('[data-action="phase-focus"]')?.addEventListener('change', (event) => {
    state.phaseOverride = event.target.value
    render()
  })

  document.querySelectorAll('[data-action="schedule-tab"]').forEach((button) => {
    button.addEventListener('click', () => {
      const tab = button.dataset.tab
      if (!tab || (tab !== 'weekly' && tab !== 'alerts')) {
        return
      }
      state.scheduleTab = tab
      render()
    })
  })

  document.querySelector('[data-action="class-message"]')?.addEventListener('input', (event) => {
    const student = getStudent()
    const existing = state.classMessageProfiles[student.id] || {}
    state.classMessageProfiles[student.id] = {
      ...existing,
      teacherName: existing.teacherName || 'Instructor message',
      message: event.target.value,
      updatedAt: 'Just now',
      isRead: false,
    }
    saveClassMessageStore()
  })

  document.querySelector('[data-action="class-message-read"]')?.addEventListener('change', (event) => {
    const student = getStudent()
    const existing = state.classMessageProfiles[student.id] || {
      teacherName: 'Instructor message',
      message: '',
      updatedAt: 'Just now',
    }
    state.classMessageProfiles[student.id] = {
      ...existing,
      isRead: Boolean(event.target.checked),
      updatedAt: event.target.checked ? 'Marked as read' : (existing.updatedAt || 'Just now'),
    }
    saveClassMessageStore()
    render()
  })

  document.querySelector('[data-action="clear-class-message"]')?.addEventListener('click', () => {
    const student = getStudent()
    const existing = state.classMessageProfiles[student.id] || {
      teacherName: 'Instructor message',
      message: '',
    }
    state.classMessageProfiles[student.id] = {
      ...existing,
      message: '',
      isRead: false,
      updatedAt: 'Cleared',
    }
    saveClassMessageStore()
    render()
  })

  document.querySelector('[data-action="class-attachments"]')?.addEventListener('change', (event) => {
    const student = getStudent()
    const files = Array.from(event.target.files || [])
    state.classAttachmentProfiles[student.id] = files.map((file) => ({
      name: file.name,
      kind: file.type || 'file',
      size: file.size,
    }))
    saveClassAttachmentStore()
    render()
  })

  document.querySelector('[data-action="clear-class-attachments"]')?.addEventListener('click', () => {
    const student = getStudent()
    delete state.classAttachmentProfiles[student.id]
    saveClassAttachmentStore()
    render()
  })

  document.querySelectorAll('[data-action="registration-select-plan"]').forEach((field) => {
    field.addEventListener('change', (event) => {
      const student = getStudent()
      const value = String(event.target.value || '').trim()
      if (!value) {
        return
      }
      setRegistrationPlanField({ studentId: student.id, field: 'selectedPlanId', value })
      setRegistrationPlanField({ studentId: student.id, field: 'status', value: 'plan_selected' })
      state.portalAiAnswer = `Registration plan ${value} selected.`
      render()
    })
  })

  document.querySelectorAll('[data-action="registration-pref-time"]').forEach((field) => {
    field.addEventListener('change', (event) => {
      const student = getStudent()
      const key = event.target.dataset.field
      if (!key) {
        return
      }
      const value = String(event.target.value || '')
      const existingPreferences = student.schedulePreferences || {}
      student.schedulePreferences = {
        ...existingPreferences,
        [key]: value,
      }
      setRegistrationPlanField({ studentId: student.id, field: key, value })
      setRegistrationPlanField({ studentId: student.id, field: 'status', value: 'filters_updated' })
      render()
    })
  })

  document.querySelectorAll('[data-action="registration-toggle-day"]').forEach((field) => {
    field.addEventListener('change', (event) => {
      const student = getStudent()
      const day = event.target.dataset.day
      if (!day || !WEEKDAY_ORDER.includes(day)) {
        return
      }
      const current = new Set(Array.isArray(student.schedulePreferences?.excludedDays) ? student.schedulePreferences.excludedDays : [])
      if (event.target.checked) {
        current.add(day)
      } else {
        current.delete(day)
      }
      const excludedDays = WEEKDAY_ORDER.filter((item) => current.has(item))
      student.schedulePreferences = {
        ...(student.schedulePreferences || {}),
        excludedDays,
      }
      setRegistrationPlanField({ studentId: student.id, field: 'excludedDays', value: excludedDays })
      setRegistrationPlanField({ studentId: student.id, field: 'status', value: 'filters_updated' })
      render()
    })
  })

  document.querySelectorAll('[data-action="registration-toggle-modality"]').forEach((field) => {
    field.addEventListener('change', (event) => {
      const student = getStudent()
      const mode = event.target.dataset.mode
      if (!mode || !REGISTRATION_MODALITY_OPTIONS.includes(mode)) {
        return
      }
      const allowed = new Set(Array.isArray(student.schedulePreferences?.preferredModalities) ? student.schedulePreferences.preferredModalities : [])
      if (event.target.checked) {
        allowed.add(mode)
      } else {
        allowed.delete(mode)
      }
      const preferredModalities = REGISTRATION_MODALITY_OPTIONS.filter((item) => allowed.has(item))
      student.schedulePreferences = {
        ...(student.schedulePreferences || {}),
        preferredModalities,
      }
      setRegistrationPlanField({ studentId: student.id, field: 'preferredModalities', value: preferredModalities })
      setRegistrationPlanField({ studentId: student.id, field: 'status', value: 'filters_updated' })
      render()
    })
  })

  document.querySelector('[data-action="registration-hold-help-toggle"]')?.addEventListener('click', (event) => {
    const panel = event.currentTarget.closest('.registration-status-compact')?.querySelector('.registration-help-panel')
    if (!panel) {
      return
    }
    const isExpanded = event.currentTarget.getAttribute('aria-expanded') === 'true'
    event.currentTarget.setAttribute('aria-expanded', String(!isExpanded))
    panel.hidden = isExpanded
  })

  const renderCatalogModal = (student, packageId) => {
    const packages = buildCatalogPackages({ student })
    const pkg = packages.find((item) => item.id === packageId) || packages[0]
    const profile = getCatalogProfile(student)
    const quantity = Number(profile.checkoutSelection?.[pkg.id] || 1)
    const total = Number.parseFloat(String(pkg.price).replace(/[$,]/g, '')) * quantity
    const amount = Number.isFinite(total) ? `$${total.toFixed(2)}` : pkg.price

    const overlay = document.createElement('div')
    overlay.className = 'widget-overlay'
    overlay.innerHTML = `
      <div class="widget-sheet widget" role="dialog" aria-modal="true" aria-label="${escapeHtml(pkg.title)} details" style="max-width: 760px;">
        <header class="widget-sheet-head">
          <h2>${escapeHtml(pkg.title)}</h2>
          <button type="button" data-action="catalog-close-modal">Close</button>
        </header>
        <div class="split">
          <article class="widget-pane">
            <h4>Program details</h4>
            <p>${escapeHtml(pkg.summary)}</p>
            <div class="tag-grid">
              <span class="tag">${escapeHtml(pkg.track)}</span>
              <span class="tag">${escapeHtml(pkg.price)}</span>
              <span class="tag">${escapeHtml(pkg.schedule)}</span>
              <span class="tag">${escapeHtml(pkg.intensity)}</span>
            </div>
            <ul>
              ${pkg.modules.map((module) => `<li>${escapeHtml(module)}</li>`).join('')}
            </ul>
            <h5>Requirements definition</h5>
            <ul>
              <li>Attendance requirement: 80% completion</li>
              <li>Final assessment or portfolio standard</li>
              <li>Payment confirmation before access unlocks</li>
              <li>Certificate preview requires configuration approval in the program rules model</li>
            </ul>
          </article>
          <article class="widget-pane">
            <h4>Fast checkout</h4>
            <div class="button-stack compact">
              <button type="button" data-action="catalog-qty-minus" data-package-id="${pkg.id}">−</button>
              <span>${quantity}</span>
              <button type="button" data-action="catalog-qty-plus" data-package-id="${pkg.id}">+</button>
            </div>
            <label>
              Payment method
              <select data-action="catalog-payment-method" data-package-id="${pkg.id}">
                <option value="card" selected>Credit / debit card</option>
                <option value="ach">ACH / bank transfer</option>
                <option value="invoice">Invoice</option>
              </select>
            </label>
            <p><strong>Total:</strong> ${escapeHtml(amount)}</p>
            <button type="button" data-action="catalog-confirm-payment" data-package-id="${pkg.id}">Confirm payment</button>
          </article>
        </div>
      </div>
    `
    document.body.appendChild(overlay)
    overlay.querySelector('[data-action="catalog-close-modal"]')?.addEventListener('click', () => overlay.remove())
    overlay.querySelector('[data-action="catalog-qty-minus"]')?.addEventListener('click', () => {
      const student = getStudent()
      const currentProfile = getCatalogProfile(student)
      const nextQty = Math.max(1, Number(currentProfile.checkoutSelection?.[pkg.id] || 1) - 1)
      saveCatalogProfile(student, { ...currentProfile, checkoutSelection: { ...(currentProfile.checkoutSelection || {}), [pkg.id]: nextQty } })
      overlay.remove()
      render()
    })
    overlay.querySelector('[data-action="catalog-qty-plus"]')?.addEventListener('click', () => {
      const student = getStudent()
      const currentProfile = getCatalogProfile(student)
      const nextQty = Math.max(1, Number(currentProfile.checkoutSelection?.[pkg.id] || 1) + 1)
      saveCatalogProfile(student, { ...currentProfile, checkoutSelection: { ...(currentProfile.checkoutSelection || {}), [pkg.id]: nextQty } })
      overlay.remove()
      render()
    })
    overlay.querySelector('[data-action="catalog-confirm-payment"]')?.addEventListener('click', () => {
      const student = getStudent()
      const currentProfile = getCatalogProfile(student)
      const selectedQty = Math.max(1, Number(currentProfile.checkoutSelection?.[pkg.id] || 1))
      const receiptId = `RCPT-${Date.now().toString().slice(-6)}`
      const paidAmount = Number.parseFloat(String(pkg.price).replace(/[$,]/g, '')) * selectedQty
      const nextProfile = {
        ...currentProfile,
        selectedPackageId: pkg.id,
        checkoutSelection: { ...(currentProfile.checkoutSelection || {}), [pkg.id]: selectedQty },
        paymentStatus: 'paid',
        receipt: {
          id: receiptId,
          amount: `$${paidAmount.toFixed(2)}`,
          paidAt: new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }),
        },
      }
      saveCatalogProfile(student, nextProfile)
      state.portalAiAnswer = `${pkg.title} confirmed. Receipt ${receiptId} has been stored for your continuing-ed enrollment.`
      overlay.remove()
      render()
    })
  }

  document.querySelectorAll('[data-action="catalog-open-detail"]').forEach((button) => {
    button.addEventListener('click', () => {
      const student = getStudent()
      const pkgId = button.dataset.packageId
      state.catalogDetailPackageId = pkgId || null
      renderCatalogModal(student, pkgId || state.catalogDetailPackageId)
    })
  })

  document.querySelectorAll('[data-action="catalog-open-checkout"]').forEach((button) => {
    button.addEventListener('click', () => {
      const student = getStudent()
      const pkgId = button.dataset.packageId
      state.catalogCheckoutOpen = true
      state.catalogDetailPackageId = pkgId || null
      renderCatalogModal(student, pkgId || state.catalogDetailPackageId)
    })
  })

  document.querySelectorAll('[data-action="catalog-open-certificate"]').forEach((button) => {
    button.addEventListener('click', () => {
      const student = getStudent()
      const pkgId = button.dataset.packageId
      const pkg = buildCatalogPackages({ student }).find((item) => item.id === pkgId) || buildCatalogPackages({ student })[0]
      state.catalogCertificateOpen = true
      state.portalAiAnswer = `Certificate preview opened for ${pkg.title}. This preview is generated after the final assessment requirement is satisfied.`
      render()
    })
  })

  document.querySelectorAll('[data-action="catalog-pick"]').forEach((button) => {
    button.addEventListener('click', () => {
      const student = getStudent()
      const packageId = button.dataset.packageId
      const profile = getCatalogProfile(student)
      const nextProfile = {
        ...profile,
        selectedPackageId: packageId,
        savedPackages: profile.savedPackages.includes(packageId) ? profile.savedPackages : [...profile.savedPackages, packageId],
      }
      saveCatalogProfile(student, nextProfile)
      state.portalAiAnswer = `Package selected: ${packageId}. You can resume it anytime before payment.`
      render()
    })
  })

  document.querySelectorAll('[data-action="catalog-save"]').forEach((button) => {
    button.addEventListener('click', () => {
      const student = getStudent()
      const packageId = button.dataset.packageId
      const profile = getCatalogProfile(student)
      const savedPackages = profile.savedPackages.includes(packageId)
        ? profile.savedPackages
        : [...profile.savedPackages, packageId]
      const nextProfile = {
        ...profile,
        selectedPackageId: packageId,
        savedPackages,
        savedAt: new Date().toISOString(),
      }
      saveCatalogProfile(student, nextProfile)
      state.portalAiAnswer = `Saved ${packageId} for later. You can resume this cohort path anytime.`
      render()
    })
  })

  const renderCertificatePreview = (student, packageId) => {
    const pkg = buildCatalogPackages({ student }).find((item) => item.id === packageId) || buildCatalogPackages({ student })[0]
    const overlay = document.createElement('div')
    overlay.className = 'widget-overlay'
    overlay.innerHTML = `
      <div class="widget-sheet widget" role="dialog" aria-modal="true" aria-label="${escapeHtml(pkg.title)} certificate preview" style="max-width: 860px;">
        <header class="widget-sheet-head">
          <h2>Certificate preview</h2>
          <button type="button" data-action="catalog-close-certificate">Close</button>
        </header>
        <div class="certificate-preview-shell" style="position: relative; overflow: hidden; padding: 2.25rem; border: 1px solid rgba(255,255,255,0.18); border-radius: 24px; background: linear-gradient(135deg, rgba(15,23,42,0.9) 0%, rgba(30,64,175,0.78) 40%, rgba(24,48,72,0.88) 100%); color: #eef5ff; min-height: 560px; display: flex; align-items: center; justify-content: center;">
          <div style="position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; opacity: 0.18; font-size: clamp(3rem, 11vw, 10rem); font-weight: 800; color: rgba(255,255,255,0.45); transform: rotate(-18deg); letter-spacing: 0.12em; user-select: none;">UNOFFICIAL</div>
          <div style="position: relative; z-index: 1; width: min(90%, 700px); border: 3px solid rgba(250,204,21,0.9); border-radius: 22px; padding: 2.5rem 2rem; background: rgba(255,255,255,0.04); text-align: center; box-shadow: inset 0 0 0 1px rgba(255,255,255,0.1), 0 22px 50px rgba(15, 23, 42, 0.3);">
            <div style="display: flex; align-items: center; justify-content: center; gap: 0.75rem; margin-bottom: 1.25rem; color: rgba(255,255,255,0.82); letter-spacing: 0.2em; text-transform: uppercase; font-size: 0.74rem;">
              <span style="display: inline-block; width: 40px; height: 1px; background: rgba(255,255,255,0.4);"></span>
              <span>Continuing Education</span>
              <span style="display: inline-block; width: 40px; height: 1px; background: rgba(255,255,255,0.4);"></span>
            </div>
            <h3 style="font-size: clamp(2rem, 4vw, 3rem); margin: 0 0 1rem; line-height: 1.1; letter-spacing: 0.06em; text-transform: uppercase;">Certificate of Completion</h3>
            <p style="font-size: 1.08rem; margin: 0.5rem 0 0.75rem; color: rgba(255,255,255,0.82);">This certifies that</p>
            <h4 style="font-size: clamp(1.8rem, 4vw, 2.6rem); margin: 0; font-weight: 700; letter-spacing: 0.04em;">${escapeHtml(student.name)}</h4>
            <p style="margin: 1rem 0 0.5rem; color: rgba(255,255,255,0.82);">has successfully completed the program</p>
            <h5 style="font-size: clamp(1.4rem, 3vw, 2rem); margin: 0 0 1.5rem; color: #f8fafc; font-weight: 700;">${escapeHtml(pkg.title)}</h5>
            <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.9rem 1rem; margin-top: 1.5rem; padding-top: 1.25rem; border-top: 1px solid rgba(255,255,255,0.22); text-align: left; color: rgba(255,255,255,0.82); font-size: 0.78rem;">
              <div>
                <div style="text-transform: uppercase; letter-spacing: 0.12em; opacity: 0.75; margin-bottom: 0.35rem;">Issued</div>
                <div>${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</div>
              </div>
              <div>
                <div style="text-transform: uppercase; letter-spacing: 0.12em; opacity: 0.75; margin-bottom: 0.35rem;">Status</div>
                <div>Complete</div>
              </div>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: end; gap: 1.5rem; margin-top: 1.75rem; border-top: 1px solid rgba(255,255,255,0.2); padding-top: 1rem;">
              <div style="text-align: left; min-width: 140px;">
                <div style="border-top: 2px solid rgba(255,255,255,0.8); width: 100%; margin-bottom: 0.45rem;"></div>
                <div style="font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.12em; opacity: 0.78;">Program Director</div>
              </div>
              <div style="text-align: right; min-width: 120px;">
                <div style="border-top: 2px solid rgba(255,255,255,0.8); width: 100%; margin-bottom: 0.45rem;"></div>
                <div style="font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.12em; opacity: 0.78;">Institution</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `
    document.body.appendChild(overlay)
    overlay.querySelector('[data-action="catalog-close-certificate"]')?.addEventListener('click', () => overlay.remove())
  }

  document.querySelectorAll('[data-action="catalog-resume"]').forEach((button) => {
    button.addEventListener('click', () => {
      const student = getStudent()
      const packageId = button.dataset.packageId
      const profile = getCatalogProfile(student)
      const nextProfile = {
        ...profile,
        selectedPackageId: packageId,
      }
      saveCatalogProfile(student, nextProfile)
      state.portalAiAnswer = `Resumed ${packageId}. Continue with checkout or keep this package saved.`
      render()
    })
  })

  document.querySelectorAll('[data-action="catalog-open-certificate"]').forEach((button) => {
    button.addEventListener('click', () => {
      const student = getStudent()
      const packageId = button.dataset.packageId
      renderCertificatePreview(student, packageId)
    })
  })

  document.querySelectorAll('[data-action="catalog-pay"]').forEach((button) => {
    button.addEventListener('click', () => {
      const student = getStudent()
      const packageId = button.dataset.packageId
      const profile = getCatalogProfile(student)
      const pkg = buildCatalogPackages({ student }).find((item) => item.id === packageId)
      const receipt = {
        id: `RCPT-${Date.now().toString().slice(-6)}`,
        amount: pkg?.price || '$0',
        paidAt: new Date().toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        }),
      }
      const nextProfile = {
        ...profile,
        selectedPackageId: packageId,
        paymentStatus: 'paid',
        receipt,
        paidAt: new Date().toISOString(),
      }
      saveCatalogProfile(student, nextProfile)
      state.portalAiAnswer = `Payment complete for ${packageId}. Receipt ${receipt.id} has been stored.`
      render()
    })
  })

  document.querySelectorAll('[data-action="catalog-complete"]').forEach((button) => {
    button.addEventListener('click', () => {
      const student = getStudent()
      const packageId = button.dataset.packageId
      const profile = getCatalogProfile(student)
      const nextProfile = {
        ...profile,
        selectedPackageId: packageId,
        paymentStatus: 'paid',
        isCompleted: true,
        certificateIssued: true,
        completedAt: new Date().toISOString(),
      }
      saveCatalogProfile(student, nextProfile)
      state.portalAiAnswer = `Completed ${packageId}. A certificate has been issued for successful completion.`
      render()
    })
  })

  document.querySelector('[data-action="registration-message-registrar"]')?.addEventListener('click', () => {
    state.portalAiAnswer = 'Message sent to the Registrar. They will follow up with the exact next step and documentation needed.'
    render()
  })

  document.querySelector('[data-action="registration-make-appointment"]')?.addEventListener('click', () => {
    state.portalAiAnswer = 'Appointment request created for Student Accounts. A staff member will confirm the best time to clear the hold.'
    render()
  })

  document.querySelector('[data-action="registration-save-plan"]')?.addEventListener('click', () => {
    const student = getStudent()
    const savedAt = new Date().toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
    setRegistrationPlanField({ studentId: student.id, field: 'savedAt', value: savedAt })
    setRegistrationPlanField({ studentId: student.id, field: 'status', value: 'draft_saved' })
    state.portalAiAnswer = 'Registration draft saved. Review blockers and submit when ready.'
    render()
  })

  document.querySelector('[data-action="registration-submit-plan"]')?.addEventListener('click', () => {
    const student = getStudent()
    const holds = Number(student.status?.activeHolds || 0)
    if (holds > 0) {
      state.portalAiAnswer = `Cannot submit enrollment yet: resolve ${holds} active hold(s) first.`
      setRegistrationPlanField({ studentId: student.id, field: 'status', value: 'blocked_by_holds' })
      render()
      return
    }

    const submittedAt = new Date().toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
    setRegistrationPlanField({ studentId: student.id, field: 'submittedAt', value: submittedAt })
    setRegistrationPlanField({ studentId: student.id, field: 'status', value: 'submitted_to_enrollment' })
    state.portalAiAnswer = 'Registration plan submitted to enrollment queue.'
    render()
  })

  document.querySelector('[data-action="registration-resolve-hold"]')?.addEventListener('click', () => {
    const student = getStudent()
    const activeHolds = Number(student.status?.activeHolds || 0)
    if (activeHolds <= 0) {
      state.portalAiAnswer = 'No active holds to resolve.'
      render()
      return
    }

    student.status = {
      ...(student.status || {}),
      activeHolds: Math.max(0, activeHolds - 1),
      holdSeverity: activeHolds - 1 > 0 ? 'medium' : 'none',
    }
    setRegistrationPlanField({ studentId: student.id, field: 'status', value: 'hold_resolution_in_progress' })
    state.portalAiAnswer = `One hold resolved. Remaining holds: ${student.status.activeHolds}.`
    render()
  })

  document.querySelector('[data-action="registration-accept-waitlist"]')?.addEventListener('click', () => {
    const student = getStudent()
    const waitlistOffers = Number(student.status?.waitlistOffers || 0)
    if (waitlistOffers <= 0) {
      state.portalAiAnswer = 'No waitlist offers to accept.'
      render()
      return
    }

    student.status = {
      ...(student.status || {}),
      waitlistOffers: Math.max(0, waitlistOffers - 1),
      waitlistExpiryHours: null,
    }
    setRegistrationPlanField({ studentId: student.id, field: 'status', value: 'waitlist_offer_accepted' })
    state.portalAiAnswer = 'Waitlist seat accepted. Schedule options will refresh with your enrollment lane.'
    render()
  })

  document.querySelector('[data-action="registration-decline-waitlist"]')?.addEventListener('click', () => {
    const student = getStudent()
    const waitlistOffers = Number(student.status?.waitlistOffers || 0)
    if (waitlistOffers <= 0) {
      state.portalAiAnswer = 'No waitlist offers to decline.'
      render()
      return
    }

    student.status = {
      ...(student.status || {}),
      waitlistOffers: Math.max(0, waitlistOffers - 1),
      waitlistExpiryHours: null,
    }
    setRegistrationPlanField({ studentId: student.id, field: 'status', value: 'waitlist_offer_declined' })
    state.portalAiAnswer = 'Waitlist offer declined. The next offer will appear when available.'
    render()
  })

  document.querySelectorAll('[data-action="support-ticket-field"]').forEach((field) => {
    const eventName = field.tagName.toLowerCase() === 'select' ? 'change' : 'input'
    field.addEventListener(eventName, (event) => {
      const student = getStudent()
      const key = event.target.dataset.field
      if (!key) {
        return
      }
      setSupportTicketDraftField({
        studentId: student.id,
        field: key,
        value: event.target.value,
      })
    })
  })

  document.querySelector('[data-action="support-ticket-create"]')?.addEventListener('click', () => {
    const student = getStudent()
    const phase = resolveAcademicPhase()
    const ticket = createSupportTicketScaffold({ student, phase })
    state.portalAiAnswer = `Support ticket scaffold ${ticket.issueKey} created via logmap-channels.`
    state.aiAnswer = state.portalAiAnswer
    render()
  })

  document.querySelector('[data-action="ai-question"]')?.addEventListener('input', (event) => {
    state.aiQuestion = event.target.value
  })

  document.querySelectorAll('[data-action="ai-suggest"]').forEach((button) => {
    button.addEventListener('click', () => {
      state.aiQuestion = button.dataset.question || ''
      render()
    })
  })

  document.querySelector('[data-action="ask-ai"]')?.addEventListener('click', () => {
    const brandingUpdate = applyBrandingSourceFromAI(state.aiQuestion)
    if (brandingUpdate) {
      state.aiAnswer = brandingUpdate
      state.portalAiAnswer = brandingUpdate
      render()
      return
    }

    const student = getStudent()
    const phase = resolveAcademicPhase()
    const task = deriveAIRouterTaskForStudent(student)
    const aiPayload = buildSampleStudentAIRouterPayload(student, { task })
    state.aiAnswer = answerQuestionWithContext({
      question: state.aiQuestion,
      student,
      phase,
      aiPayload,
    })
    state.portalAiAnswer = state.aiAnswer
    render()
  })

  document.querySelector('[data-action="portal-ai-question"]')?.addEventListener('input', (event) => {
    state.aiQuestion = event.target.value
  })

  document.querySelector('[data-action="portal-ai-question"]')?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey) {
      return
    }
    event.preventDefault()
    submitAiQuestion()
  })

  document.querySelectorAll('[data-action="portal-ai-suggest"]').forEach((button) => {
    button.addEventListener('click', () => {
      state.aiQuestion = button.dataset.question || ''
      render()
    })
  })

  const submitAiQuestion = ({ voiceResponse = false } = {}) => {
    const question = String(state.aiQuestion || '').trim()
    if (!question) {
      return
    }

    const brandingUpdate = applyBrandingSourceFromAI(question)
    if (brandingUpdate) {
      state.portalAiAnswer = brandingUpdate
      state.aiAnswer = brandingUpdate
      if (voiceResponse) {
        const utterance = new SpeechSynthesisUtterance(brandingUpdate)
        utterance.lang = 'en-US'
        window.speechSynthesis.cancel()
        window.speechSynthesis.speak(utterance)
      }
      render()
      return
    }

    const student = getStudent()
    const phase = resolveAcademicPhase()
    const task = deriveAIRouterTaskForStudent(student)
    const aiPayload = buildSampleStudentAIRouterPayload(student, { task })
    const channelRoute = buildLogMapChannelsViewModel({ student, phase, intent: 'portal_ai', question })
    const routeTrail = channelRoute.response.channelEvents.map((item) => item.channel).join(' -> ')
    const answer = answerQuestionWithContext({
      question,
      student,
      phase,
      aiPayload,
    })
    state.portalAiAnswer = `${answer} [via ${routeTrail}]`
    state.aiAnswer = state.portalAiAnswer

    if (voiceResponse) {
      const spokenAnswer = answer
      const utterance = new SpeechSynthesisUtterance(spokenAnswer)
      utterance.lang = 'en-US'
      window.speechSynthesis.cancel()
      window.speechSynthesis.speak(utterance)
    }

    render()
  }

  document.querySelector('[data-action="portal-ai-voice"]')?.addEventListener('click', () => {
    const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognitionCtor) {
      state.portalAiAnswer = 'Voice input is not available in this browser.'
      render()
      return
    }

    const recognition = new SpeechRecognitionCtor()
    recognition.lang = 'en-US'
    recognition.continuous = false
    recognition.interimResults = false

    let recognitionFinished = false

    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript || '')
        .join(' ')
        .trim()

      if (!transcript) {
        return
      }

      state.aiQuestion = transcript
      render()
    }

    recognition.onend = () => {
      if (recognitionFinished) {
        return
      }
      recognitionFinished = true
      if (String(state.aiQuestion || '').trim()) {
        submitAiQuestion({ voiceResponse: true })
      }
    }

    recognition.onerror = () => {
      if (recognitionFinished) {
        return
      }
      recognitionFinished = true
      state.portalAiAnswer = 'Voice input was not understood. Please try again.'
      render()
    }

    recognition.start()
  })

  document.querySelectorAll('[data-action="dorm-rank-select"]').forEach((button) => {
    button.addEventListener('click', () => {
      const student = getStudent()
      const dormId = button.dataset.dormId
      if (!dormId) {
        return
      }
      const existing = state.registrationPlanProfiles[student.id] || {}
      const campusRanks = Array.isArray(existing.dormRanks) ? existing.dormRanks.slice() : ['north-hall', 'oak-terrace', 'civic-gardens', 'river-view']
      const nextRanks = campusRanks.includes(dormId) ? campusRanks : [dormId, ...campusRanks.filter((item) => item !== dormId)]
      state.registrationPlanProfiles[student.id] = {
        ...existing,
        selectedDormId: dormId,
        dormRanks: nextRanks,
        status: 'dorm_rank_selected',
      }
      state.portalAiAnswer = `Residence hall preference saved: ${dormId}. Your campus route and busline access will update with this choice.`
      render()
    })
  })

  document.querySelector('[data-action="safety-ride"]')?.addEventListener('click', () => {
    const student = getStudent()
    const phase = resolveAcademicPhase()
    const channelRoute = buildLogMapChannelsViewModel({ student, phase, intent: 'ride_assist' })
    const eta = channelRoute.response.routingSummary.eta || '6-10 minutes'
    const statusLane = channelRoute.response.channelEvents.map((item) => `${item.channel}: ${item.status}`).join(' | ')
    state.safetyNotice = `Ride request sent via logmap-channels. Meeting point: William Pitt Union in ${eta}.`
    state.portalAiAnswer = `Ride assist requested. Stay in a populated, lit area and keep your phone available for driver updates. ${statusLane}`
    render()
  })

  document.querySelector('[data-action="safety-emergency"]')?.addEventListener('click', () => {
    const student = getStudent()
    const phase = resolveAcademicPhase()
    const channelRoute = buildLogMapChannelsViewModel({ student, phase, intent: 'emergency_report' })
    const statusLane = channelRoute.response.channelEvents.map((item) => `${item.channel}: ${item.status}`).join(' | ')
    state.safetyNotice = 'Emergency report submitted via logmap-channels to campus safety. If this is immediate danger, call 911 now.'
    state.portalAiAnswer = `Emergency workflow launched. Share your location and incident details with dispatch immediately. ${statusLane}`
    render()
  })

  document.querySelectorAll('[data-action="open-widget-card"]').forEach((button) => {
    button.addEventListener('click', () => {
      if (Date.now() - Number(state.lastTopCardDropAt || 0) < 250) {
        return
      }
      if (suppressTopCardClick) {
        suppressTopCardClick = false
        return
      }
      const widgetId = button.dataset.widgetId
      if (!widgetId) {
        return
      }
      openWidget(widgetId)
      render()
    })
  })

  document.querySelectorAll('[data-top-card-id]').forEach((card) => {
    card.addEventListener('dragstart', (event) => {
      draggingTopCardId = card.getAttribute('data-top-card-id') || null
      suppressTopCardClick = true
      card.classList.add('dragging')
      if (event.dataTransfer && draggingTopCardId) {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', draggingTopCardId)
      }
    })

    card.addEventListener('dragover', (event) => {
      event.preventDefault()
      const targetCardId = card.getAttribute('data-top-card-id') || ''
      if (draggingTopCardId && draggingTopCardId !== targetCardId) {
        card.classList.add('drag-over')
      }
    })

    card.addEventListener('dragleave', () => {
      card.classList.remove('drag-over')
    })

    card.addEventListener('drop', (event) => {
      event.preventDefault()
      const targetCardId = card.getAttribute('data-top-card-id') || ''
      reorderTopRowCard(draggingTopCardId, targetCardId)
      state.lastTopCardDropAt = Date.now()
      draggingTopCardId = null
      card.classList.remove('drag-over')
      render()
    })

    card.addEventListener('dragend', (event) => {
      event.preventDefault()
      draggingTopCardId = null
      card.classList.remove('dragging')
      document.querySelectorAll('.top-draggable-card.drag-over').forEach((item) => item.classList.remove('drag-over'))
      window.setTimeout(() => {
        suppressTopCardClick = false
      }, 0)
    })
  })

  document.querySelectorAll('[data-action="open-widget"]').forEach((button) => {
    button.addEventListener('click', () => {
      if (Date.now() - Number(state.lastWidgetDropAt || 0) < 250) {
        return
      }
      if (suppressIconClick) {
        suppressIconClick = false
        return
      }
      const widgetId = button.dataset.widgetId
      if (!widgetId) {
        return
      }
      openWidget(widgetId)
      render()
    })

    button.addEventListener('dragstart', (event) => {
      draggingWidgetId = button.dataset.dragWidgetId || null
      suppressIconClick = true
      button.classList.add('dragging')
      if (draggingWidgetId) {
        openWidget(draggingWidgetId)
      }
      if (event.dataTransfer && draggingWidgetId) {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', draggingWidgetId)
      }
    })

    button.addEventListener('dragover', (event) => {
      event.preventDefault()
      if (draggingWidgetId && draggingWidgetId !== button.dataset.dragWidgetId) {
        button.classList.add('drag-over')
      }
    })

    button.addEventListener('dragleave', () => {
      button.classList.remove('drag-over')
    })

    button.addEventListener('drop', (event) => {
      event.preventDefault()
      const targetWidgetId = button.dataset.dragWidgetId
      reorderSelectedWidget(draggingWidgetId, targetWidgetId)
      state.lastWidgetDropAt = Date.now()
      draggingWidgetId = null
      button.classList.remove('drag-over')
      render()
    })

    button.addEventListener('dragend', () => {
      draggingWidgetId = null
      button.classList.remove('dragging')
      document.querySelectorAll('.app-icon.drag-over, .widget-launch-card.drag-over').forEach((item) => item.classList.remove('drag-over'))
      document.querySelectorAll('[data-drop-zone].drag-over-zone').forEach((item) => item.classList.remove('drag-over-zone'))
      window.setTimeout(() => {
        suppressIconClick = false
      }, 0)
    })
  })

  document.querySelectorAll('[data-drop-zone="top-row"]').forEach((zone) => {
    zone.addEventListener('dragover', (event) => {
      if (!draggingTopCardId) {
        return
      }
      event.preventDefault()
      zone.classList.add('drag-over-zone')
    })

    zone.addEventListener('dragleave', (event) => {
      if (event.currentTarget !== zone) {
        return
      }
      zone.classList.remove('drag-over-zone')
    })

    zone.addEventListener('drop', (event) => {
      if (!draggingTopCardId) {
        return
      }
      event.preventDefault()
      moveTopRowCardToEnd(draggingTopCardId)
      state.lastTopCardDropAt = Date.now()
      draggingTopCardId = null
      zone.classList.remove('drag-over-zone')
      render()
    })
  })

  document.querySelectorAll('[data-drop-zone="attention-icons"], [data-drop-zone="icons"], [data-drop-zone="widgets"]').forEach((zone) => {
    zone.addEventListener('dragover', (event) => {
      if (!draggingWidgetId) {
        return
      }
      event.preventDefault()
      zone.classList.add('drag-over-zone')
    })

    zone.addEventListener('dragleave', (event) => {
      if (event.currentTarget !== zone) {
        return
      }
      zone.classList.remove('drag-over-zone')
    })

    zone.addEventListener('drop', (event) => {
      if (!draggingWidgetId) {
        return
      }
      event.preventDefault()
      openWidget(draggingWidgetId)
      moveSelectedWidgetToEnd(draggingWidgetId)
      state.lastWidgetDropAt = Date.now()
      draggingWidgetId = null
      zone.classList.remove('drag-over-zone')
      render()
    })
  })

  document.querySelector('[data-action="close-widget"]')?.addEventListener('click', () => {
    closeWidget()
    render()
  })

  document.querySelector('[data-action="close-widget-overlay"]')?.addEventListener('click', (event) => {
    if (event.target !== event.currentTarget) {
      return
    }
    closeWidget()
    render()
  })

  document.querySelector('[data-action="open-widget-dialog"]')?.addEventListener('click', () => {
    openWidgetDialog()
    render()
  })

  document.querySelector('[data-action="open-safety"]')?.addEventListener('click', () => {
    openWidget('safety')
    render()
  })

  document.querySelector('[data-action="close-widget-dialog"]')?.addEventListener('click', () => {
    closeWidgetDialog()
    render()
  })

  document.querySelector('[data-action="close-widget-dialog-overlay"]')?.addEventListener('click', (event) => {
    if (event.target !== event.currentTarget) {
      return
    }
    closeWidgetDialog()
    render()
  })

  document.querySelector('[data-action="close-brand-carousel"]')?.addEventListener('click', () => {
    state.brandCarouselOpen = false
    render()
  })

  document.querySelector('[data-action="close-brand-carousel-overlay"]')?.addEventListener('click', (event) => {
    if (event.target !== event.currentTarget) {
      return
    }
    state.brandCarouselOpen = false
    render()
  })

  document.querySelectorAll('[data-action="choose-brand-image"]').forEach((button) => {
    button.addEventListener('click', () => {
      const imageUrl = button.dataset.imageUrl || ''
      if (!imageUrl) {
        return
      }
      setBrand({ brandingBackgroundUrl: imageUrl })
      state.portalAiAnswer = `Background updated from carousel for ${state.brandCarouselDomain}.`
      state.aiAnswer = state.portalAiAnswer
      render()
    })
  })

  document.querySelector('[data-action="theme-switcher"]')?.addEventListener('change', (event) => {
    state.themeId = event.target.value
    writeTheme()
    render()
  })

  const homeScreen = document.querySelector('[data-home-screen]')
  if (homeScreen) {
    const cancelLongPress = () => {
      if (longPressTimer) {
        window.clearTimeout(longPressTimer)
        longPressTimer = null
      }
    }

    homeScreen.addEventListener('pointerdown', (event) => {
      if (event.target.closest('button, input, select, textarea, a')) {
        return
      }
      longPressTimer = window.setTimeout(() => {
        openWidgetDialog()
        render()
      }, 650)
    })

    homeScreen.addEventListener('pointerup', cancelLongPress)
    homeScreen.addEventListener('pointerleave', cancelLongPress)
    homeScreen.addEventListener('pointercancel', cancelLongPress)
  }
}

// Initialize i18n with default locale
initializeI18n({
  defaultLocale: DEFAULT_LOCALE,
  supportedLocales: SUPPORTED_LOCALES,
  onLocaleChange: (locale) => {
    console.log('Locale changed to:', locale)
    render() // Re-render on locale change
  }
})

// Initialize accessibility audit
initializeA11y({
  guidelines: WCAG_GUIDELINES,
  runAutomaticChecks: true,
  logViolations: true
})

// Preload essential widgets for better performance
const essentialWidgets = ['classes', 'schedule', 'messages', 'registration']
preloadWidgets(essentialWidgets)
  .then(() => console.log('Essential widgets preloaded:', essentialWidgets))
  .catch(error => console.warn('Widget preloading failed:', error))

render()
