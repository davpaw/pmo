/**
 * Shared personalization contract.
 *
 * This package used to declare an aspirational token vocabulary
 * (`color.primary`, `spacing.compact`, `typography.heading`, …) that matched
 * nothing in any implementation, while student-portal's portal-branding.json
 * named it as its `sharedConfigPackage`. The declaration was decorative.
 *
 * It now describes the token contract the surfaces actually implement, and a
 * test asserts the two agree — so this file is either true or the build fails.
 */

/** Tokens every theme must define. A theme is a complete set of these. */
export const THEME_TOKENS = Object.freeze([
  // page and surface elevation
  '--bg', '--bg-elev', '--surface-1', '--surface-2', '--surface-3',
  // ink
  '--text', '--text-muted', '--text-subtle',
  // lines
  '--border', '--border-strong',
  // brand accent, plus the readable foreground for each accent surface
  '--accent', '--accent-hover', '--on-accent', '--accent-soft', '--accent-contrast',
  // status: hue, tinted fill, and readable text on that fill
  '--ok', '--ok-soft', '--ok-text',
  '--warn', '--warn-soft', '--warn-text',
  '--danger', '--danger-soft', '--danger-text',
  '--info', '--info-soft', '--info-text',
  // readable foreground on a solid status fill
  '--on-ok', '--on-warn', '--on-danger', '--on-info',
  // categorical identity colours for widgets and message channels
  '--channel-1', '--channel-2', '--channel-3', '--channel-4',
  '--channel-5', '--channel-6', '--channel-7',
  // elevation, focus, and the layers over a background photo
  '--shadow-1', '--shadow-2', '--shadow-3', '--ring', '--scrim', '--overlay',
])

/**
 * The shell-owned choice shared by independently mounted demo surfaces.
 * A surface may still offer a per-user appearance override; this value is the
 * common starting point when the presenter moves between applications.
 */
export const GLOBAL_THEME_STORAGE_KEY = 'highered-global-theme-v1'
export const GLOBAL_THEME_IDS = Object.freeze([
  'midnight', 'busmap', 'forest', 'sunset', 'access',
])

export const readGlobalTheme = (storage = globalThis?.localStorage) => {
  try {
    const theme = storage?.getItem(GLOBAL_THEME_STORAGE_KEY)
    return GLOBAL_THEME_IDS.includes(theme) ? theme : ''
  } catch {
    return ''
  }
}

/** Every theme a surface may offer. `daylight` is the default and is never stored. */
export const DEFAULT_THEME_ID = 'daylight'
export const THEME_IDS = Object.freeze([DEFAULT_THEME_ID, ...GLOBAL_THEME_IDS])
const THEME_LABELS = Object.freeze({ daylight: 'Daylight', midnight: 'Midnight', busmap: 'BusMap', forest: 'Forest', sunset: 'Sunset', access: 'High contrast' })
export const THEME_OPTIONS = Object.freeze(THEME_IDS.map((id) => Object.freeze({ id, label: THEME_LABELS[id] || id })))

/**
 * Saves the shared theme choice. Returns false for an unknown theme. Storage
 * can be blocked; the choice still applies for the session, so that is not an error.
 */
export const storeGlobalTheme = (id, storage = globalThis?.localStorage) => {
  if (!THEME_IDS.includes(id)) return false
  try {
    if (GLOBAL_THEME_IDS.includes(id)) storage?.setItem(GLOBAL_THEME_STORAGE_KEY, id)
    else storage?.removeItem(GLOBAL_THEME_STORAGE_KEY)
  } catch {
    // Blocked storage: keep the in-memory choice.
  }
  return true
}

export const applyGlobalTheme = (documentRoot = globalThis?.document?.documentElement) => {
  const theme = readGlobalTheme()
  if (theme && documentRoot) {
    documentRoot.setAttribute('data-theme', theme)
  }
  return theme
}

/** Theme-independent scales. Shared so density reads the same everywhere. */
export const SCALE_TOKENS = Object.freeze({
  size: ['--size-2xs', '--size-xs', '--size-sm', '--size-md', '--size-lg', '--size-xl', '--size-2xl', '--size-3xl'],
  leading: ['--leading-tight', '--leading-snug', '--leading-normal'],
  weight: ['--weight-normal', '--weight-medium', '--weight-semibold', '--weight-bold'],
  space: ['--space-0-5', '--space-1', '--space-1-5', '--space-2', '--space-2-5',
          '--space-3', '--space-4', '--space-5', '--space-6', '--space-8', '--space-10'],
  radius: ['--radius-sm', '--radius-md', '--radius-lg', '--radius-pill'],
  motion: ['--ease', '--duration-fast', '--duration-base'],
  typography: ['--font-heading', '--font-body'],
})

/**
 * `--size-*` is type size and `--text-*` is ink colour. They shared the
 * `--text-` prefix once, which made `--text-sm` and `--text-muted` read as
 * related. Keep the namespaces separate.
 */
export const TOKEN_NAMESPACES = Object.freeze({
  '--size-': 'type size',
  '--text-': 'ink colour',
  '--space-': 'spacing',
  '--radius-': 'corner radius',
  '--shadow-': 'elevation',
  '--channel-': 'categorical identity colour',
})

export const ACCESSIBILITY_DEFAULTS = Object.freeze({
  /** Minimum contrast for any text/surface pair a theme defines. */
  minContrastRatio: 4.5,
  /** Minimum separation so a card reads as raised off the page ground. */
  minSurfaceSeparation: 1.1,
  /** Touch target floor on coarse pointers, in px. */
  minTouchTarget: 44,
  density: 'comfortable',
  keyboardSupport: true,
  respectsReducedMotion: true,
  respectsForcedColors: true,
  screenReaderAware: true,
})

export const PERSONALIZATION_CAPABILITIES = Object.freeze({
  allowReferenceSiteCapture: true,
  allowAutoBranding: true,
  allowThemeOverride: true,
  allowTypographyOverride: true,
  allowMottoOverride: true,
  /** Typography overrides must come from an allowlist, not free text. */
  typographyOverrideRequiresAllowlist: true,
})

/**
 * Check a surface's token declarations against this contract.
 *
 * @param {string[]} declared token names the surface defines per theme
 * @returns {{ missing: string[], extra: string[] }}
 */
export const auditThemeTokens = (declared = []) => {
  const declaredSet = new Set(declared)
  return {
    missing: THEME_TOKENS.filter((token) => !declaredSet.has(token)),
    extra: declared.filter((token) => !THEME_TOKENS.includes(token)),
  }
}

export const sharedPersonalizationModule = {
  name: '@highered/shared-personalization',
  scope: 'shared',
  title: 'Shared personalization',
  summary: 'The design-token contract, accessibility floor, and personalization capabilities that every HigherEd surface inherits.',
  themeTokens: THEME_TOKENS,
  accessibilityDefaults: ACCESSIBILITY_DEFAULTS,
  personalization: PERSONALIZATION_CAPABILITIES,
  policies: [
    'A theme is a complete set of THEME_TOKENS. A surface must not read a colour that is not one of them, and must not define a colour literal outside them.',
    'Every text/surface, muted/surface, accent/surface and *-text/*-soft pair a theme defines must clear minContrastRatio.',
    'Accessibility defaults are a floor, not a preference: a surface may exceed them and may not fall below them.',
    'Typography overrides are drawn from an allowlist because the chosen value is persisted and interpolated into both CSS and a font URL.',
    'This contract describes what the surfaces implement. If they diverge, the contract is wrong and must be corrected — not ignored.',
  ],
}

export default sharedPersonalizationModule
