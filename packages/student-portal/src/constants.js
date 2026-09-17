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

// Theme registry for user-selectable themes.
// Presentation lives entirely in tokens.css as `:root[data-theme='<id>']`.
// This registry only drives selection + the swatch picker, so a theme is
// added by appending one entry here and one block in tokens.css.
export const THEME_REGISTRY = [
  {
    id: 'daylight',
    label: 'Daylight',
    mode: 'light',
    description: 'Clean light neutral with Pitt royal blue.',
    swatch: ['#eef2f8', '#ffffff', '#00308f'],
  },
  {
    id: 'midnight',
    label: 'Midnight',
    mode: 'dark',
    description: 'Deep navy with a soft blue accent.',
    swatch: ['#0a1020', '#141c30', '#7aa7ff'],
  },
  {
    id: 'graphite',
    label: 'Graphite',
    mode: 'dark',
    description: 'True neutral dark, no hue cast.',
    swatch: ['#09090b', '#1c1c21', '#60a5fa'],
  },
  {
    id: 'spirit',
    label: 'Spirit',
    mode: 'dark',
    description: 'Navy and gold school colours.',
    swatch: ['#071634', '#0f2350', '#ffc043'],
  },
  {
    id: 'paper',
    label: 'Paper',
    mode: 'light',
    description: 'Warm low-blue-light reading mode.',
    swatch: ['#eee6d5', '#fffdf7', '#8a4b1f'],
  },
  {
    id: 'busmap',
    label: 'BusMap',
    mode: 'dark',
    description: 'Night transit map with bright route-blue signals.',
    swatch: ['#071728', '#0d2238', '#38bdf8'],
  },
  {
    id: 'forest',
    label: 'Forest',
    mode: 'light',
    description: 'Calm botanical light mode.',
    swatch: ['#eaf5ef', '#ffffff', '#166534'],
  },
  {
    id: 'sunset',
    label: 'Sunset',
    mode: 'light',
    description: 'Warm light mode with a burnt-orange accent.',
    swatch: ['#ffefdc', '#fffdfb', '#c2410c'],
  },
  {
    id: 'access',
    label: 'High Contrast',
    mode: 'dark',
    description: 'High-contrast black, white, and yellow interface.',
    swatch: ['#000000', '#171717', '#facc15'],
  },
]

export const DEFAULT_THEME_ID = 'daylight'

// Fonts the brand editor may select. This is an allowlist, not a menu: the
// chosen value is persisted, interpolated into a CSS custom property and used
// to build a Google Fonts URL, so an arbitrary stored value must not pass.
export const HEADING_FONTS = ['Space Grotesk', 'Sora', 'Plus Jakarta Sans']
export const BODY_FONTS = ['IBM Plex Sans', 'Public Sans', 'Manrope']

export const isAllowedFont = (family = '', kind = 'body') =>
  (kind === 'heading' ? HEADING_FONTS : BODY_FONTS).includes(String(family))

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
export const DEFAULT_WIDGETS = ['classes', 'registration', 'traffic', 'transit', 'messages', 'catalog-browser']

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
