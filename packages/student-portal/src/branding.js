/**
 * Student Portal Branding Module
 * Handles all branding, theming, and visual customization logic
 */

import {
  STORAGE_KEY,
  THEME_STORAGE_KEY,
  BRAND_SOURCE_STORAGE_KEY,
  THEME_REGISTRY,
  BRANDING_SOURCE_PRESETS
} from './constants.js'

import {
  hashCode,
  normalizeDomain,
  buildBrandingFromDomain
} from './utils.js'

/**
 * Build default brand configuration for a student
 * @param {Object} student - Student object with id and name
 * @param {Object} portalBranding - Portal branding configuration
 * @returns {Object} Brand configuration
 */
export const buildDefaultBrand = (student, portalBranding = {}) => {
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

/**
 * Build brand theme from source domain
 * @param {string} domain - Domain name
 * @param {Object} student - Fallback student for hash generation
 * @returns {Object} Theme configuration
 */
export const buildBrandThemeFromSource = (domain = '', student = {}) => {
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

/**
 * Parse branding store from localStorage
 * @returns {Object} Parsed store object
 */
export const parseStore = () => {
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

/**
 * Save branding store to localStorage
 * @param {Object} brandProfiles - Brand profiles to save
 */
export const saveStore = (brandProfiles) => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(brandProfiles))
}

/**
 * Parse brand source store from localStorage
 * @returns {Object} Parsed brand source store
 */
export const parseBrandSourceStore = () => {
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

/**
 * Save brand source store to localStorage
 * @param {Object} brandSourceProfiles - Brand source profiles to save
 */
export const saveBrandSourceStore = (brandSourceProfiles) => {
  window.localStorage.setItem(BRAND_SOURCE_STORAGE_KEY, JSON.stringify(brandSourceProfiles))
}

/**
 * Read current theme from localStorage
 * @param {Object} portalBranding - Portal branding configuration
 * @returns {string} Theme ID
 */
export const readTheme = (portalBranding = {}) => {
  const raw = window.localStorage.getItem(THEME_STORAGE_KEY)
  if (!raw) {
    return portalBranding.defaultTheme || 'midnight'
  }
  return THEME_REGISTRY.some((theme) => theme.id === raw) 
    ? raw 
    : (THEME_REGISTRY.some((theme) => theme.id === portalBranding.defaultTheme) 
        ? portalBranding.defaultTheme 
        : 'midnight')
}

/**
 * Write current theme to localStorage
 * @param {string} themeId - Theme ID to save
 */
export const writeTheme = (themeId) => {
  window.localStorage.setItem(THEME_STORAGE_KEY, themeId)
}

/**
 * Get current theme configuration
 * @param {string} themeId - Theme ID
 * @returns {Object} Theme configuration
 */
export const getTheme = (themeId = '') => {
  const targetId = themeId || readTheme()
  return THEME_REGISTRY.find((theme) => theme.id === targetId) || THEME_REGISTRY[0]
}

/**
 * Set brand source domain for a student
 * @param {string} domainValue - Domain value to set
 * @param {Object} student - Current student
 * @param {Object} state - Application state
 * @returns {string} Normalized domain or empty string
 */
export const setBrandSourceDomain = (domainValue = '', student = {}, state = {}) => {
  const normalized = normalizeDomain(domainValue)

  if (!normalized) {
    delete state.brandSourceProfiles[student.id]
    saveBrandSourceStore(state.brandSourceProfiles)
    return ''
  }

  state.brandSourceProfiles[student.id] = normalized
  saveBrandSourceStore(state.brandSourceProfiles)
  
  // Apply the brand theme
  const brandTheme = buildBrandThemeFromSource(normalized, student)
  state.brandProfiles[student.id] = {
    ...state.brandProfiles[student.id],
    ...brandTheme
  }
  saveStore(state.brandProfiles)
  
  return normalized
}

/**
 * Apply branding source from AI prompt
 * @param {string} question - AI question/prompt
 * @param {Object} state - Application state
 * @param {Function} getStudent - Function to get current student
 * @returns {string} Response message or empty string
 */
export const applyBrandingSourceFromAI = (question = '', state = {}, getStudent) => {
  if (!/(brand|branding|theme|logo|background|site|source)/i.test(question)) {
    return ''
  }

  if (/(clear|reset)\s+(brand|branding)\s+(site|source)/i.test(question)) {
    const student = getStudent()
    delete state.brandSourceProfiles[student.id]
    saveBrandSourceStore(state.brandSourceProfiles)
    state.brandCarouselOpen = false
    state.brandCarouselDomain = ''
    state.brandCarouselOptions = []
    return 'Branding source cleared. Reverted to Pitt default branding content.'
  }

  const domain = extractBrandingDomainFromPrompt(question)
  if (!domain) {
    return 'Branding request is unclear. Name a brand or site, for example: use steelers for branding.'
  }

  const appliedDomain = setBrandSourceDomain(domain, getStudent(), state)
  if (!appliedDomain) {
    return ''
  }

  state.brandCarouselDomain = appliedDomain
  state.brandCarouselOptions = buildBrandingCarouselOptions(appliedDomain)
  state.brandCarouselOpen = state.brandCarouselOptions.length > 0

  const currentBrand = getBrand(getStudent(), state, {})
  if (!currentBrand.brandingBackgroundUrl && state.brandCarouselOptions[0]?.url) {
    setBrand({ brandingBackgroundUrl: state.brandCarouselOptions[0].url }, getStudent(), state)
  }

  return `Branding source set to ${appliedDomain}. Select a background from the image carousel.`
}

/**
 * Extract branding domain from user prompt
 * @param {string} question - User question/prompt
 * @returns {string} Normalized domain
 */
export const extractBrandingDomainFromPrompt = (question = '') => {
  const text = String(question || '')
  const commandMatch = text.match(/(?:brand(?:ing)?\s+(?:site|source|content)|use\s+site|use\s+for\s+branding|set\s+branding\s+source)\s*[:=-]?\s*(https?:\/\/)?([a-z0-9.-]+\.[a-z]{2,})(\/[\w\-./?%&=]*)?/i)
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
 * Infer branding domain from prompt
 * @param {string} question - User question/prompt
 * @returns {string} Normalized domain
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
 * Build branding carousel options for a domain
 * @param {string} domain - Domain name
 * @returns {Array} Array of branding options
 */
export const buildBrandingCarouselOptions = (domain = '') => {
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
    }
  )

  return options
}

/**
 * Set brand configuration for a student
 * @param {Object} partial - Partial brand configuration
 * @param {Object} student - Current student
 * @param {Object} state - Application state
 */
export const setBrand = (partial, student = {}, state = {}) => {
  state.brandProfiles[student.id] = {
    ...getBrand(student, state, {}),
    ...partial,
  }
  saveStore(state.brandProfiles)
}

/**
 * Get current brand configuration for a student
 * @param {Object} student - Current student
 * @param {Object} state - Application state
 * @param {Object} portalBranding - Portal branding configuration
 * @returns {Object} Complete brand configuration
 */
export const getBrand = (student = {}, state = {}, portalBranding = {}) => {
  const defaults = buildDefaultBrand(student, portalBranding)
  const theme = getTheme(state.themeId)
  const themeBrand = {
    accent: theme.vars?.accent || defaults.accent,
    accentSoft: theme.vars?.accentSoft || defaults.accentSoft,
  }
  const sourceDomain = normalizeDomain(state.brandSourceProfiles?.[student.id] || '')
  const derivedSource = buildBrandingFromDomain(sourceDomain)
  
  return {
    ...defaults,
    ...themeBrand,
    ...derivedSource,
    ...(state.brandProfiles?.[student.id] || {}),
  }
}

/**
 * Get widget accent color based on widget ID
 * @param {string} widgetId - Widget ID
 * @param {Object} theme - Current theme
 * @param {Object} portalBranding - Portal branding
 * @returns {string} CSS color value
 */
export const getWidgetAccentColor = (widgetId = '', theme = {}, portalBranding = {}) => {
  if (widgetId === 'weather') {
    return '#ffb81c'
  }

  if (widgetId === 'portal-ai') {
    return theme.vars?.accent || portalBranding.schoolColors?.primary || '#003594'
  }

  // Default color for other widgets
  return theme.vars?.accent || '#003594'
}
