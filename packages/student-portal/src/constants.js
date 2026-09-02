/**
 * Student Portal Constants
 * Centralized configuration and constant definitions
 */

// Storage keys for localStorage persistence
export const STORAGE_KEY = 'highered-student-portal-branding-v1'
export const WIDGET_STORAGE_KEY = 'highered-student-portal-widgets-v1'
export const THEME_STORAGE_KEY = 'highered-student-portal-theme-v1'
export const ICON_ORDER_STORAGE_KEY = 'highered-student-portal-icon-order-v1'
export const TOP_ROW_ORDER_STORAGE_KEY = 'highered-student-portal-top-row-order-v1'
export const CLASS_MESSAGE_STORAGE_KEY = 'highered-student-portal-class-messages-v1'
export const CLASS_ATTACHMENT_STORAGE_KEY = 'highered-student-portal-class-attachments-v1'
export const SUPPORT_TICKET_STORAGE_KEY = 'highered-student-portal-support-ticket-v1'
export const SUPPORT_TICKET_RESULT_STORAGE_KEY = 'highered-student-portal-support-ticket-result-v1'
export const BRAND_SOURCE_STORAGE_KEY = 'highered-student-portal-brand-source-v1'
export const REGISTRATION_PLAN_STORAGE_KEY = 'highered-student-portal-registration-plan-v1'
export const CATALOG_STATE_STORAGE_KEY = 'highered-student-portal-catalog-state-v1'

// Academic phase configuration
export const PHASE_LABELS = {
  add_drop: 'Start of semester',
  midterm: 'Midterm checkpoint',
  finals: 'End of semester / finals',
  break: 'Break and prep',
}

export const PHASE_ORDER = ['add_drop', 'midterm', 'finals', 'break']
export const WEEKDAY_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']

// Registration configuration
export const REGISTRATION_MODALITY_OPTIONS = ['onsite', 'online', 'hybrid']
export const TOP_ROW_CARD_IDS = ['classes', 'schedule']

// Location rotation for demo purposes
export const CLASS_LOCATION_ROTATION = [
  'Cathedral of Learning · Floor 2',
  'Benedum Hall · Room 124',
  'Hillman Library · Seminar B',
  'Posvar Hall · Room 1510',
  'Chevron Science Center · Lab 4',
]

// Branding source presets for quick theming
export const BRANDING_SOURCE_PRESETS = {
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

// Theme registry for user-selectable themes
export const THEME_REGISTRY = [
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

// Widget registry - all available widgets for the portal
export const WIDGET_REGISTRY = [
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

// Default widgets shown for new users
export const DEFAULT_WIDGETS = ['classes', 'registration', 'dorms', 'busmap', 'traffic', 'transit', 'messages']

// Set of student module widget IDs for categorization
export const STUDENT_MODULE_WIDGET_IDS = new Set([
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
