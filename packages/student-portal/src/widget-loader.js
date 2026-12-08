/**
 * Widget Loader Module
 * Handles lazy loading and dynamic imports for portal widgets
 */

import { WIDGET_REGISTRY } from './constants.js'

/**
 * Widget manifest - maps widget IDs to their dynamic import paths
 * This enables code splitting and lazy loading
 */
export const WIDGET_IMPORTS = {
  'classes': () => import('./widgets/classes-widget.js'),
  'schedule': () => import('./widgets/schedule-widget.js'),
  'messages': () => import('./widgets/messages-widget.js'),
  'registration': () => import('./widgets/registration-widget.js'),
}

/**
 * Cache for loaded widget modules
 */
const widgetCache = new Map()

/**
 * Loading states for widgets
 */
const loadingStates = new Map()

/**
 * Error states for widgets
 */
const errorStates = new Map()

/**
 * Load a widget module dynamically
 * @param {string} widgetId - Widget ID to load
 * @returns {Promise<Module>} Promise that resolves to the widget module
 */
export const loadWidget = async (widgetId) => {
  // Check cache first
  if (widgetCache.has(widgetId)) {
    return widgetCache.get(widgetId)
  }

  // Check if already loading
  if (loadingStates.has(widgetId)) {
    return loadingStates.get(widgetId)
  }

  // Check if widget exists
  const widgetConfig = WIDGET_REGISTRY.find(w => w.id === widgetId)
  if (!widgetConfig) {
    throw new Error(`Widget '${widgetId}' not found in registry`)
  }

  // Get the import function
  const importFn = WIDGET_IMPORTS[widgetId]
  if (!importFn) {
    // Fallback: create a simple widget module for widgets without specific implementations
    const defaultModule = await createDefaultWidgetModule(widgetId, widgetConfig)
    widgetCache.set(widgetId, Promise.resolve(defaultModule))
    return defaultModule
  }

  // Mark as loading
  const loadingPromise = importFn()
    .then(module => {
      widgetCache.set(widgetId, Promise.resolve(module))
      loadingStates.delete(widgetId)
      errorStates.delete(widgetId)
      return module
    })
    .catch(error => {
      loadingStates.delete(widgetId)
      errorStates.set(widgetId, error)
      throw error
    })

  loadingStates.set(widgetId, loadingPromise)
  return loadingPromise
}

/**
 * Create a default widget module for widgets without specific implementations
 * @param {string} widgetId - Widget ID
 * @param {Object} widgetConfig - Widget configuration
 * @returns {Object} Default widget module
 */
const createDefaultWidgetModule = async (widgetId, widgetConfig) => {
  return {
    default: {
      id: widgetId,
      label: widgetConfig.label,
      glyph: widgetConfig.glyph,
      size: widgetConfig.size,
      render: () => `<div class="widget widget-${widgetId}"><h3>${widgetConfig.label}</h3><p>Widget content coming soon...</p></div>`,
      init: () => Promise.resolve(),
      destroy: () => Promise.resolve(),
    },
    [Symbol.toStringTag]: 'Module'
  }
}

/**
 * Preload a widget for better performance
 * @param {string} widgetId - Widget ID to preload
 * @returns {Promise<void>}
 */
export const preloadWidget = async (widgetId) => {
  try {
    await loadWidget(widgetId)
  } catch (error) {
    console.warn(`Failed to preload widget '${widgetId}':`, error)
  }
}

/**
 * Preload multiple widgets
 * @param {string[]} widgetIds - Array of widget IDs to preload
 * @returns {Promise<void>}
 */
export const preloadWidgets = async (widgetIds) => {
  await Promise.all(widgetIds.map(preloadWidget))
}

/**
 * Get widget loading status
 * @param {string} widgetId - Widget ID to check
 * @returns {string} Status: 'loaded', 'loading', 'error', or 'not-loaded'
 */
export const getWidgetStatus = (widgetId) => {
  if (widgetCache.has(widgetId)) {
    return 'loaded'
  }
  if (loadingStates.has(widgetId)) {
    return 'loading'
  }
  if (errorStates.has(widgetId)) {
    return 'error'
  }
  return 'not-loaded'
}

/**
 * Get error for a widget if loading failed
 * @param {string} widgetId - Widget ID to check
 * @returns {Error|null} Error or null if no error
 */
export const getWidgetError = (widgetId) => {
  return errorStates.get(widgetId) || null
}

/**
 * Clear widget cache (useful for HMR in development)
 * @param {string} widgetId - Widget ID to clear (optional, clears all if not provided)
 */
export const clearWidgetCache = (widgetId = null) => {
  if (widgetId) {
    widgetCache.delete(widgetId)
    loadingStates.delete(widgetId)
    errorStates.delete(widgetId)
  } else {
    widgetCache.clear()
    loadingStates.clear()
    errorStates.clear()
  }
}

/**
 * Get all widgets that support lazy loading
 * @returns {string[]} Array of widget IDs that can be lazy loaded
 */
export const getLazyLoadableWidgets = () => {
  return Object.keys(WIDGET_IMPORTS)
}

/**
 * Check if a widget can be lazy loaded
 * @param {string} widgetId - Widget ID to check
 * @returns {boolean} True if widget supports lazy loading
 */
export const canLazyLoadWidget = (widgetId) => {
  return WIDGET_IMPORTS.hasOwnProperty(widgetId)
}

export default {
  loadWidget,
  preloadWidget,
  preloadWidgets,
  getWidgetStatus,
  getWidgetError,
  clearWidgetCache,
  getLazyLoadableWidgets,
  canLazyLoadWidget,
}
