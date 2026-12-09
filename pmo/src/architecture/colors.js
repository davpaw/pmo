// React Flow needs concrete colour strings for markers, the background and the minimap, so these are read from the
// active theme's custom properties at render time. No colour literal belongs in this directory (see ../architecture.test.js).
export const KIND_TOKENS = { module: '--accent', offered: '--ok', called: '--info', persistence: '--warn', integration: '--danger', package: '--text-subtle' }
export const MARKER_TOKEN = '--text-subtle'
export const GRID_TOKEN = '--border-strong'

export function resolveToken(name, element = typeof document === 'undefined' ? null : document.documentElement) {
  if (!element || typeof getComputedStyle !== 'function') return 'currentColor'
  return getComputedStyle(element).getPropertyValue(name).trim() || 'currentColor'
}

export function resolvePalette(element) {
  return {
    kinds: Object.fromEntries(Object.entries(KIND_TOKENS).map(([kind, token]) => [kind, resolveToken(token, element)])),
    marker: resolveToken(MARKER_TOKEN, element),
    grid: resolveToken(GRID_TOKEN, element)
  }
}

/** Calls `onChange` when the theme, contrast or text-size attributes on the document root change; returns a stop function. */
export function watchTheme(onChange, element = typeof document === 'undefined' ? null : document.documentElement) {
  if (!element || typeof MutationObserver !== 'function') return () => {}
  const observer = new MutationObserver(onChange)
  observer.observe(element, { attributes: true, attributeFilter: ['data-theme', 'data-contrast', 'data-text-size', 'class', 'style'] })
  return () => observer.disconnect()
}
