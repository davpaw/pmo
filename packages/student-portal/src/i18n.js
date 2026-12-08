/**
 * Internationalization (i18n) Module
 * Provides multi-language support for the Student Portal
 */

/**
 * Default language
 */
export const DEFAULT_LOCALE = 'en-US'

/**
 * Supported locales
 */
export const SUPPORTED_LOCALES = [
  'en-US',  // English (United States)
  'en-GB',  // English (United Kingdom)
  'es-ES',  // Spanish (Spain)
  'es-MX',  // Spanish (Mexico)
  'fr-FR',  // French (France)
  'fr-CA',  // French (Canada)
  'de-DE',  // German (Germany)
  'zh-CN',  // Chinese (Simplified)
  'zh-TW',  // Chinese (Traditional)
  'ja-JP',  // Japanese
  'pt-BR',  // Portuguese (Brazil)
  'ar-SA',  // Arabic (Saudi Arabia)
]

/**
 * Right-to-left languages
 */
export const RTL_LOCALES = ['ar-SA', 'he-IL', 'fa-IR', 'ur-PK']

/**
 * Translation dictionaries
 * Structure: { locale: { namespace: { key: translation } } }
 */
const translations = {
  'en-US': {
    common: {
      loading: 'Loading...',
      error: 'Error',
      success: 'Success',
      warning: 'Warning',
      info: 'Information',
      yes: 'Yes',
      no: 'No',
      cancel: 'Cancel',
      save: 'Save',
      edit: 'Edit',
      delete: 'Delete',
      confirm: 'Confirm',
      back: 'Back',
      next: 'Next',
      previous: 'Previous',
      submit: 'Submit',
      search: 'Search',
      filter: 'Filter',
      sort: 'Sort',
      close: 'Close',
      open: 'Open',
      expand: 'Expand',
      collapse: 'Collapse',
    },
    
    portal: {
      title: 'Student Portal',
      welcome: 'Welcome, {name}',
      description: 'Your personalized academic dashboard',
      lastUpdated: 'Last updated: {date}',
      needsAttention: 'Needs Attention',
      allSet: 'All set!',
      quickActions: 'Quick Actions',
      recentActivity: 'Recent Activity',
      upcomingDeadlines: 'Upcoming Deadlines',
    },
    
    navigation: {
      home: 'Home',
      classes: 'Classes',
      schedule: 'Schedule',
      academics: 'Academics',
      registration: 'Registration',
      finances: 'Finances',
      support: 'Support',
      profile: 'Profile',
      settings: 'Settings',
      logout: 'Log Out',
    },
    
    classes: {
      myClasses: 'My Classes',
      currentTerm: 'Current Term',
      classCode: 'Course Code',
      instructor: 'Instructor',
      location: 'Location',
      time: 'Time',
      noClasses: 'No classes scheduled',
      viewSyllabus: 'View Syllabus',
      joinClass: 'Join Class',
      upcoming: 'Upcoming',
      completed: 'Completed',
      inProgress: 'In Progress',
    },
    
    schedule: {
      title: 'My Schedule',
      weeklyView: 'Weekly View',
      dailyView: 'Daily View',
      noEvents: 'No events scheduled',
      addEvent: 'Add Event',
      today: 'Today',
      tomorrow: 'Tomorrow',
      thisWeek: 'This Week',
      nextWeek: 'Next Week',
    },
    
    registration: {
      title: 'Course Registration',
      availableCourses: 'Available Courses',
      selectedCourses: 'Selected Courses',
      credits: 'Credits',
      register: 'Register',
      drop: 'Drop',
      swap: 'Swap',
      waitlist: 'Waitlist',
      full: 'Full',
      prerequisites: 'Prerequisites',
      restrictions: 'Restrictions',
    },
    
    finances: {
      title: 'Financial Information',
      balance: 'Account Balance',
      dueDate: 'Due Date',
      paymentHistory: 'Payment History',
      financialAid: 'Financial Aid',
      scholarships: 'Scholarships',
      makePayment: 'Make Payment',
      viewStatement: 'View Statement',
      noBalance: 'No balance due',
    },
    
    support: {
      title: 'Student Support',
      submitTicket: 'Submit Support Ticket',
      faq: 'Frequently Asked Questions',
      contact: 'Contact Us',
      liveChat: 'Live Chat',
      phone: 'Phone Support',
      email: 'Email Support',
      ticketStatus: 'Ticket Status',
      open: 'Open',
      resolved: 'Resolved',
      inProgress: 'In Progress',
    },
    
    errors: {
      notFound: 'Page not found',
      serverError: 'Server error occurred',
      unauthorized: 'Unauthorized access',
      forbidden: 'Access denied',
      networkError: 'Network error. Please check your connection.',
      tryAgain: 'Please try again later.',
      contactSupport: 'If the problem persists, please contact support.',
    },
    
    validation: {
      required: 'This field is required',
      invalid: 'Invalid input',
      tooShort: 'Input is too short',
      tooLong: 'Input is too long',
      invalidFormat: 'Invalid format',
      invalidEmail: 'Please enter a valid email address',
      invalidPhone: 'Please enter a valid phone number',
      passwordStrength: 'Password is not strong enough',
      passwordsDontMatch: 'Passwords do not match',
    },
    
    date: {
      today: "Today",
      yesterday: "Yesterday",
      tomorrow: "Tomorrow",
      daysAgo: "{count} days ago",
      inDays: "In {count} days",
      weeksAgo: "{count} weeks ago",
      inWeeks: "In {count} weeks",
      monthsAgo: "{count} months ago",
      inMonths: "In {count} months",
      yearsAgo: "{count} years ago",
      inYears: "In {count} years",
      
      // Month names
      january: "January",
      february: "February",
      march: "March",
      april: "April",
      may: "May",
      june: "June",
      july: "July",
      august: "August",
      september: "September",
      october: "October",
      november: "November",
      december: "December",
      
      // Short month names
      jan: "Jan",
      feb: "Feb",
      mar: "Mar",
      apr: "Apr",
      mayShort: "May",
      jun: "Jun",
      jul: "Jul",
      aug: "Aug",
      sep: "Sep",
      oct: "Oct",
      nov: "Nov",
      dec: "Dec",
      
      // Day names
      sunday: "Sunday",
      monday: "Monday",
      tuesday: "Tuesday",
      wednesday: "Wednesday",
      thursday: "Thursday",
      friday: "Friday",
      saturday: "Saturday",
      
      // Short day names
      sun: "Sun",
      mon: "Mon",
      tue: "Tue",
      wed: "Wed",
      thu: "Thu",
      fri: "Fri",
      sat: "Sat",
    },
  },
  
  // Spanish translations
  'es-ES': {
    common: {
      loading: 'Cargando...',
      error: 'Error',
      success: 'Éxito',
      warning: 'Advertencia',
      info: 'Información',
      yes: 'Sí',
      no: 'No',
      cancel: 'Cancelar',
      save: 'Guardar',
      edit: 'Editar',
      delete: 'Eliminar',
      confirm: 'Confirmar',
      back: 'Atrás',
      next: 'Siguiente',
      previous: 'Anterior',
      submit: 'Enviar',
      search: 'Buscar',
      filter: 'Filtrar',
      sort: 'Ordenar',
      close: 'Cerrar',
      open: 'Abrir',
      expand: 'Expandir',
      collapse: 'Contraer',
    },
    
    portal: {
      title: 'Portal Estudiantil',
      welcome: 'Bienvenido, {name}',
      description: 'Su panel académico personalizado',
      lastUpdated: 'Última actualización: {date}',
      needsAttention: 'Requiere Atención',
      allSet: '¡Todo listo!',
      quickActions: 'Acciones Rápidas',
      recentActivity: 'Actividad Reciente',
      upcomingDeadlines: 'Plazos Próximos',
    },
    
    navigation: {
      home: 'Inicio',
      classes: 'Clases',
      schedule: 'Horario',
      academics: 'Académico',
      registration: 'Registro',
      finances: 'Finanzas',
      support: 'Soporte',
      profile: 'Perfil',
      settings: 'Configuración',
      logout: 'Cerrar Sesión',
    },
    
    classes: {
      myClasses: 'Mis Clases',
      currentTerm: 'Término Actual',
      classCode: 'Código del Curso',
      instructor: 'Instructor',
      location: 'Ubicación',
      time: 'Hora',
      noClasses: 'No hay clases programadas',
      viewSyllabus: 'Ver Programa',
      joinClass: 'Unirse a la Clase',
      upcoming: 'Próximamente',
      completed: 'Completado',
      inProgress: 'En Progreso',
    },
  },
  
  // French translations (sample)
  'fr-FR': {
    common: {
      loading: 'Chargement...',
      error: 'Erreur',
      success: 'Succès',
      yes: 'Oui',
      no: 'Non',
      cancel: 'Annuler',
      save: 'Enregistrer',
    },
    
    portal: {
      title: 'Portail Étudiant',
      welcome: 'Bienvenue, {name}',
      description: 'Votre tableau de bord académique personnalisé',
    },
    
    navigation: {
      home: 'Accueil',
      classes: 'Cours',
      schedule: 'Emploi du temps',
      support: 'Support',
      logout: 'Déconnexion',
    },
  },
}

/**
 * i18n Configuration
 */
export const i18nConfig = {
  defaultLocale: DEFAULT_LOCALE,
  supportedLocales: SUPPORTED_LOCALES,
  fallbackLocale: DEFAULT_LOCALE,
  
  // Language detection
  detectLocale: () => {
    // Try to get from localStorage
    const storedLocale = localStorage.getItem('student-portal-locale')
    if (storedLocale && SUPPORTED_LOCALES.includes(storedLocale)) {
      return storedLocale
    }
    
    // Try to get from navigator
    const navLanguage = navigator.language
    if (SUPPORTED_LOCALES.includes(navLanguage)) {
      return navLanguage
    }
    
    // Try to match language part (e.g., 'en' from 'en-US')
    const baseLanguage = navLanguage.split('-')[0]
    const matchingLocales = SUPPORTED_LOCALES.filter(locale => 
      locale.startsWith(baseLanguage + '-') || locale === baseLanguage
    )
    if (matchingLocales.length > 0) {
      return matchingLocales[0]
    }
    
    return DEFAULT_LOCALE
  },
  
  // Storage key for locale preference
  storageKey: 'student-portal-locale',
  
  // Cache translations
  cache: new Map(),
}

/**
 * i18n Context
 */
let currentLocale = i18nConfig.defaultLocale
let currentNamespace = 'common'

/**
 * Set the current locale
 * @param {string} locale - Locale to set
 * @param {boolean} persist - Whether to persist to storage
 */
export const setLocale = (locale, persist = true) => {
  if (!SUPPORTED_LOCALES.includes(locale)) {
    console.warn(`Locale '${locale}' is not supported. Falling back to '${i18nConfig.fallbackLocale}'`)
    currentLocale = i18nConfig.fallbackLocale
  } else {
    currentLocale = locale
  }
  
  if (persist && typeof localStorage !== 'undefined') {
    localStorage.setItem(i18nConfig.storageKey, currentLocale)
  }
  
  // Clear cache when locale changes
  i18nConfig.cache.clear()
}

/**
 * Set the current namespace
 * @param {string} namespace - Namespace to set
 */
export const setNamespace = (namespace) => {
  currentNamespace = namespace
}

/**
 * Get the current locale
 * @returns {string}
 */
export const getLocale = () => currentLocale

/**
 * Get the current namespace
 * @returns {string}
 */
export const getNamespace = () => currentNamespace

/**
 * Check if locale is right-to-left
 * @param {string} locale - Locale to check
 * @returns {boolean}
 */
export const isRTL = (locale = currentLocale) => {
  return RTL_LOCALES.includes(locale)
}

/**
 * Get the document direction based on current locale
 * @returns {string} 'rtl' or 'ltr'
 */
export const getDocumentDirection = () => {
  return isRTL() ? 'rtl' : 'ltr'
}

/**
 * Translate a key
 * @param {string} key - Translation key
 * @param {Object} params - Parameters for string interpolation
 * @param {string} namespace - Override namespace
 * @param {string} locale - Override locale
 * @returns {string} Translated string or fallback
 */
export const t = (key, params = {}, namespace = null, locale = null) => {
  const targetLocale = locale || currentLocale
  const targetNamespace = namespace || currentNamespace
  
  // Create cache key
  const cacheKey = `${targetLocale}:${targetNamespace}:${key}:${JSON.stringify(params)}`
  
  // Check cache first
  if (i18nConfig.cache.has(cacheKey)) {
    return i18nConfig.cache.get(cacheKey)
  }
  
  // Get translations for locale
  const localeTranslations = translations[targetLocale]
  if (!localeTranslations) {
    // Fallback to default locale
    const fallbackTranslations = translations[i18nConfig.fallbackLocale]
    const translation = getTranslation(fallbackTranslations, targetNamespace, key, params)
    i18nConfig.cache.set(cacheKey, translation)
    return translation
  }
  
  // Get translation
  const translation = getTranslation(localeTranslations, targetNamespace, key, params)
  i18nConfig.cache.set(cacheKey, translation)
  return translation
}

/**
 * Get translation from namespace
 * @param {Object} localeTranslations - Translations for locale
 * @param {string} namespace - Target namespace
 * @param {string} key - Translation key
 * @param {Object} params - Parameters for interpolation
 * @returns {string} Translated string or fallback
 */
const getTranslation = (localeTranslations, namespace, key, params) => {
  // Try with namespace
  if (localeTranslations[namespace] && localeTranslations[namespace][key]) {
    return interpolateString(localeTranslations[namespace][key], params)
  }
  
  // Try without namespace (common translations)
  if (localeTranslations.common && localeTranslations.common[key]) {
    return interpolateString(localeTranslations.common[key], params)
  }
  
  // Fallback to key itself
  console.warn(`Translation not found: ${namespace}.${key}`)
  return key
}

/**
 * Interpolate string with parameters
 * @param {string} str - String with {placeholders}
 * @param {Object} params - Parameters to interpolate
 * @returns {string} Interpolated string
 */
const interpolateString = (str, params) => {
  return str.replace(/\{(\w+)\}/g, (match, placeholder) => {
    return params[placeholder] !== undefined ? String(params[placeholder]) : match
  })
}

/**
 * Translate with namespace prefix
 * @param {string} namespace - Namespace
 * @param {string} key - Key within namespace
 * @param {Object} params - Parameters for interpolation
 * @returns {string} Translated string
 */
export const tns = (namespace, key, params = {}) => {
  return t(key, params, namespace)
}

/**
 * Format date according to locale
 * @param {Date|string} date - Date to format
 * @param {string} locale - Locale to use
 * @param {Object} options - Formatting options
 * @returns {string} Formatted date
 */
export const formatDate = (date, locale = currentLocale, options = {}) => {
  const defaultOptions = {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    ...options
  }
  
  try {
    const dateObj = typeof date === 'string' ? new Date(date) : date
    return new Intl.DateTimeFormat(locale, defaultOptions).format(dateObj)
  } catch (error) {
    console.warn(`Failed to format date: ${error.message}`)
    return String(date)
  }
}

/**
 * Format number according to locale
 * @param {number} value - Number to format
 * @param {string} locale - Locale to use
 * @param {Object} options - Formatting options
 * @returns {string} Formatted number
 */
export const formatNumber = (value, locale = currentLocale, options = {}) => {
  const defaultOptions = {
    style: 'decimal',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
    ...options
  }
  
  try {
    return new Intl.NumberFormat(locale, defaultOptions).format(value)
  } catch (error) {
    console.warn(`Failed to format number: ${error.message}`)
    return String(value)
  }
}

/**
 * Format currency according to locale
 * @param {number} value - Amount to format
 * @param {string} currency - Currency code (e.g., 'USD', 'EUR')
 * @param {string} locale - Locale to use
 * @returns {string} Formatted currency
 */
export const formatCurrency = (value, currency = 'USD', locale = currentLocale) => {
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currency
    }).format(value)
  } catch (error) {
    console.warn(`Failed to format currency: ${error.message}`)
    return `${currency} ${value}`
  }
}

/**
 * Format relative time
 * @param {Date|string} date - Date to format
 * @param {string} locale - Locale to use
 * @returns {string} Relative time string (e.g., "2 days ago")
 */
export const formatRelativeTime = (date, locale = currentLocale) => {
  const dateObj = typeof date === 'string' ? new Date(date) : date
  const now = new Date()
  const diffInSeconds = Math.floor((now - dateObj) / 1000)
  
  const secondsInMinute = 60
  const secondsInHour = 60 * secondsInMinute
  const secondsInDay = 24 * secondsInHour
  const secondsInWeek = 7 * secondsInDay
  const secondsInMonth = 30 * secondsInDay
  const secondsInYear = 365 * secondsInDay
  
  const absDiff = Math.abs(diffInSeconds)
  
  if (absDiff < secondsInMinute) {
    return t('date.now', {}, null, locale)
  }
  
  if (absDiff < secondsInHour) {
    const minutes = Math.floor(absDiff / secondsInMinute)
    return minutes === 1 
      ? t('date.minutesAgoOne', {}, null, locale)
      : t('date.minutesAgo', { count: minutes }, null, locale)
  }
  
  if (absDiff < secondsInDay) {
    const hours = Math.floor(absDiff / secondsInHour)
    return hours === 1
      ? t('date.hourAgo', {}, null, locale)
      : t('date.hoursAgo', { count: hours }, null, locale)
  }
  
  if (absDiff < secondsInWeek) {
    const days = Math.floor(absDiff / secondsInDay)
    return days === 1
      ? t('date.yesterday', {}, null, locale)
      : t('date.daysAgo', { count: days }, null, locale)
  }
  
  if (absDiff < secondsInMonth) {
    const weeks = Math.floor(absDiff / secondsInWeek)
    return weeks === 1
      ? t('date.weekAgo', {}, null, locale)
      : t('date.weeksAgo', { count: weeks }, null, locale)
  }
  
  if (absDiff < secondsInYear) {
    const months = Math.floor(absDiff / secondsInMonth)
    return months === 1
      ? t('date.monthAgo', {}, null, locale)
      : t('date.monthsAgo', { count: months }, null, locale)
  }
  
  const years = Math.floor(absDiff / secondsInYear)
  return years === 1
    ? t('date.yearAgo', {}, null, locale)
    : t('date.yearsAgo', { count: years }, null, locale)
}

/**
 * Add translations for a locale
 * @param {string} locale - Locale identifier
 * @param {Object} translations - Translation dictionary
 */
export const addTranslations = (locale, translations) => {
  if (!translations[locale]) {
    translations[locale] = {}
  }
  Object.assign(translations[locale], translations)
  i18nConfig.cache.clear()
}

/**
 * Add translations for a namespace in a locale
 * @param {string} locale - Locale identifier
 * @param {string} namespace - Namespace
 * @param {Object} translations - Translation dictionary
 */
export const addNamespaceTranslations = (locale, namespace, translations) => {
  if (!translations[locale]) {
    translations[locale] = {}
  }
  if (!translations[locale][namespace]) {
    translations[locale][namespace] = {}
  }
  Object.assign(translations[locale][namespace], translations)
  i18nConfig.cache.clear()
}

/**
 * Initialize i18n system
 * @param {Object} options - Configuration options
 */
export const initI18n = (options = {}) => {
  // Merge options with defaults
  Object.assign(i18nConfig, options)
  
  // Set initial locale
  if (typeof window !== 'undefined') {
    currentLocale = i18nConfig.detectLocale()
  } else {
    currentLocale = i18nConfig.defaultLocale
  }
  
  // Set HTML lang attribute if in browser
  if (typeof document !== 'undefined') {
    document.documentElement.lang = currentLocale
    if (isRTL(currentLocale)) {
      document.documentElement.dir = 'rtl'
    }
  }
  
  console.log(`i18n initialized with locale: ${currentLocale}`)
}

/**
 * Get all available locales with their display names
 * @returns {Array} Array of { code, name, nativeName }
 */
export const getAvailableLocales = () => {
  return SUPPORTED_LOCALES.map(locale => {
    const displayName = getLocaleDisplayName(locale)
    const nativeName = getLocaleNativeName(locale)
    return { code: locale, name: displayName, nativeName }
  })
}

/**
 * Get display name for a locale
 * @param {string} locale - Locale code
 * @returns {string} Display name in English
 */
const getLocaleDisplayName = (locale) => {
  const displayNames = {
    'en-US': 'English (United States)',
    'en-GB': 'English (United Kingdom)',
    'es-ES': 'Spanish (Spain)',
    'es-MX': 'Spanish (Mexico)',
    'fr-FR': 'French (France)',
    'fr-CA': 'French (Canada)',
    'de-DE': 'German (Germany)',
    'zh-CN': 'Chinese (Simplified)',
    'zh-TW': 'Chinese (Traditional)',
    'ja-JP': 'Japanese',
    'pt-BR': 'Portuguese (Brazil)',
    'ar-SA': 'Arabic (Saudi Arabia)',
  }
  return displayNames[locale] || locale
}

/**
 * Get native name for a locale
 * @param {string} locale - Locale code
 * @returns {string} Native name
 */
const getLocaleNativeName = (locale) => {
  const nativeNames = {
    'en-US': 'English',
    'en-GB': 'English',
    'es-ES': 'Español',
    'es-MX': 'Español',
    'fr-FR': 'Français',
    'fr-CA': 'Français',
    'de-DE': 'Deutsch',
    'zh-CN': '简体中文',
    'zh-TW': '繁體中文',
    'ja-JP': '日本語',
    'pt-BR': 'Português',
    'ar-SA': 'العربية',
  }
  return nativeNames[locale] || locale
}

/**
 * Create language switcher component
 * @param {Object} options - Options for the switcher
 * @returns {string} HTML for language switcher
 */
export const createLanguageSwitcher = (options = {}) => {
  const { className = '', currentLocale: locale = currentLocale } = options
  const availableLocales = getAvailableLocales()
  
  const localeOptions = availableLocales.map(loc => {
    const selected = loc.code === locale
    return `<option value="${loc.code}" ${selected ? 'selected' : ''}>${loc.nativeName} (${loc.name})</option>`
  }).join('')
  
  return `
    <div class="language-switcher ${className}" role="region" aria-label="Language Selection">
      <label for="locale-select" class="sr-only">Select Language</label>
      <select id="locale-select" data-action="change-locale" aria-label="Select Language">
        ${localeOptions}
      </select>
    </div>
  `
}

// Initialize i18n on module load
if (typeof window !== 'undefined') {
  initI18n()
}

export const initializeI18n = (options = {}) => initI18n(options)
export const translate = (key, params = {}, namespace = null, locale = null) => t(key, params, namespace, locale)
export const getCurrentLocale = () => getLocale()

export default {
  // Configuration
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  RTL_LOCALES,
  i18nConfig,
  
  // Core functions
  setLocale,
  getLocale,
  setNamespace,
  getNamespace,
  t,
  translate,
  tns,
  
  // Formatting
  formatDate,
  formatNumber,
  formatCurrency,
  formatRelativeTime,
  
  // Utilities
  isRTL,
  getDocumentDirection,
  addTranslations,
  addNamespaceTranslations,
  getAvailableLocales,
  createLanguageSwitcher,
  
  // Initialization
  initI18n,
  initializeI18n,
  getCurrentLocale,
}
