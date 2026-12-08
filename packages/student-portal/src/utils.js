/**
 * Student Portal Utilities
 * Helper functions and common utilities
 */

import {
  WIDGET_REGISTRY,
  STUDENT_MODULE_WIDGET_IDS,
  PHASE_LABELS,
  CLASS_LOCATION_ROTATION,
  BRANDING_SOURCE_PRESETS
} from './constants.js'

/**
 * Convert widget ID to display label
 * @param {string} value - Widget ID (e.g., 'student-id')
 * @returns {string} Display label (e.g., 'Student ID')
 */
export const toDisplayLabelFromId = (value = '') => {
  return String(value)
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

/**
 * Get widget registry profile by ID
 * @param {string} widgetId - Widget ID
 * @returns {Object} Widget profile with category, author, color, description
 */
export const getWidgetRegistryProfile = (widgetId = '') => {
  if (widgetId === 'classes') {
    return {
      category: 'Student / Academics',
      author: 'Academic Experience Team',
      color: 'var(--channel-1)',
      description: 'Instructor messages, class notes, and attachment quick actions in one place.',
      sneakPeek: ['Teacher message thread', 'Read/clear toggle', 'Quick attachment upload'],
    }
  }

  if (widgetId === 'registration') {
    return {
      category: 'Student / Registration',
      author: 'Enrollment Systems Team',
      color: 'var(--channel-2)',
      description: 'Compare schedule options with constraints before final enrollment actions.',
      sneakPeek: ['A/B/C schedule options', 'Rule-aware constraints', 'Weekly lineup summary'],
    }
  }

  if (widgetId === 'messages') {
    return {
      category: 'Student / Communication',
      author: 'Student Communications Team',
      color: 'var(--channel-5)',
      description: 'Channel-style inbox for advisor, class, and support updates.',
      sneakPeek: ['Unread badges', 'Urgent channel highlight', 'Thread-style message cards'],
    }
  }

  if (widgetId === 'schedule') {
    return {
      category: 'Student / Planning',
      author: 'Planning and Advising Team',
      color: 'var(--channel-6)',
      description: 'Weekly calendar plus calendar alerts for add/drop and milestone windows.',
      sneakPeek: ['Week grid + async lane', 'Academic alerts tab', 'Enrollment reminder tab'],
    }
  }

  if (widgetId === 'dorms') {
    return {
      category: 'Student / Campus life',
      author: 'Housing and Residence Life',
      color: 'var(--channel-5)',
      description: 'Compare residence hall options on a campus map and rank preferred housing by route, bus access, and fit.',
      sneakPeek: ['Campus map view', 'Busline-aware ranking', 'Residence hall comparison'],
    }
  }

  if (widgetId === 'busmap') {
    return {
      category: 'Student / Campus mobility',
      author: 'Mobility and Transit Team',
      color: 'var(--channel-6)',
      description: 'Check routes, shuttle timing, and parking changes before class trips and evening campus travel.',
      sneakPeek: ['Route timing', 'Busline view', 'Campus access updates'],
    }
  }

  if (widgetId === 'support-ai' || widgetId === 'support') {
    return {
      category: 'Student / Support',
      author: 'Student Success Support Team',
      color: 'var(--channel-3)',
      description: 'Support intake with Jira scaffold and LogMap routing transparency.',
      sneakPeek: ['Ticket draft form', 'Payload preview', 'Queue and ETA route trace'],
    }
  }

  if (STUDENT_MODULE_WIDGET_IDS.has(widgetId)) {
    const label = toDisplayLabelFromId(widgetId)
    return {
      category: 'Student / Module shell',
      author: 'HigherEd Platform Team',
      color: 'var(--channel-6)',
      description: `${label} module widget with context-safe starter actions and AI-ready shell content.`,
      sneakPeek: ['Module context snapshot', 'Starter actions', 'Extensible shell scaffold'],
    }
  }

  return {
    category: 'Student / Utility',
    author: 'HigherEd Core Widgets Team',
    color: 'var(--channel-7)',
    description: 'Widget is available in the student launcher and can be enabled for quick access.',
    sneakPeek: ['Icon launcher shortcut', 'Home-screen placement', 'Extensible widget surface'],
  }
}

/**
 * Simple hash function for generating consistent values from strings
 * @param {string} value - Input string
 * @returns {number} Hash value between 0-360
 */
export const hashCode = (value = '') => {
  return [...String(value)].reduce((result, char) => (result * 31 + char.charCodeAt(0)) % 360, 23)
}

/**
 * Escape HTML to prevent XSS
 * @param {string} value - HTML content
 * @returns {string} Escaped HTML
 */
export const escapeHtml = (value = '') => {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/**
 * Format currency value
 * @param {number} value - Amount in dollars
 * @returns {string} Formatted currency string
 */
export const formatCurrency = (value = 0) => {
  const numericValue = Number(value)
  if (!Number.isFinite(numericValue)) {
    return '$0.00'
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(numericValue)
}

/**
 * Convert date to month-day number for comparison
 * @param {Date} dateValue - Date object
 * @returns {number} MMDD format number
 */
export const toMonthDayNumber = (dateValue = new Date()) => {
  const month = String(dateValue.getMonth() + 1).padStart(2, '0')
  const day = String(dateValue.getDate()).padStart(2, '0')
  return Number.parseInt(`${month}${day}`, 10)
}

/**
 * Detect current academic phase based on calendar
 * @param {Date} dateValue - Date to check
 * @returns {string} Academic phase: 'add_drop', 'midterm', 'finals', or 'break'
 */
export const detectAcademicPhase = (dateValue = new Date(), academicCalendarWindows = []) => {
  const target = toMonthDayNumber(dateValue)
  const windows = academicCalendarWindows || []
  
  for (const window of windows) {
    const start = Number.parseInt(String(window.start || '').replace('-', ''), 10)
    const end = Number.parseInt(String(window.end || '').replace('-', ''), 10)
    if (target >= start && target <= end) {
      return window.phase
    }
  }
  return 'midterm'
}

/**
 * Normalize domain name for branding
 * @param {string} value - Domain string
 * @returns {string} Normalized domain
 */
export const normalizeDomain = (value = '') => {
  const cleaned = String(value || '').trim().toLowerCase()
  if (!cleaned || !cleaned.includes('.')) {
    return ''
  }

  const withProtocol = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`
  try {
    const parsed = new URL(withProtocol)
    const hostname = parsed.hostname.replace(/^www\./, '')
    return hostname.includes('.') ? hostname : ''
  } catch {
    return ''
  }
}

/**
 * Build branding configuration from domain
 * @param {string} domain - Domain name
 * @returns {Object} Branding configuration
 */
export const buildBrandingFromDomain = (domain = '') => {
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

/**
 * Infer branding domain from user prompt
 * @param {string} question - User question/prompt
 * @returns {string} Normalized domain or empty string
 */
export const inferBrandingDomainFromPrompt = (question = '') => {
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

/**
 * Extract branding domain from user prompt
 * @param {string} question - User question/prompt
 * @returns {string} Normalized domain or empty string
 */
export const extractBrandingDomainFromPrompt = (question = '') => {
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

/**
 * Get random location from rotation
 * @returns {string} Location string
 */
export const getRandomLocation = () => {
  const index = Math.floor(Math.random() * CLASS_LOCATION_ROTATION.length)
  return CLASS_LOCATION_ROTATION[index]
}

/**
 * Get phase label from phase ID
 * @param {string} phase - Phase ID
 * @returns {string} Human-readable label
 */
export const getPhaseLabel = (phase) => {
  return PHASE_LABELS[phase] || phase
}
