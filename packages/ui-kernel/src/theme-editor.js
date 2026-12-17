import { PRESETS, DEFAULT_PRESET, DENSITY_SPACE, presetTheme, deriveTokens, checkTheme, createThemeStore, luminance, mix, contrast } from '@highered/shared-ui'

/**
 * The theme editor (8.2.18): which theme a person has, how it becomes page tokens, and the edit session on the Preferences page.
 * A theme is accent, background, panel, text, radius, density and type scale (the shared-ui theme model, ported from the prototype
 * the owner approved in 8.2.15). It is saved per person in the existing preferences store as two fields: `custom` (the four colours,
 * which the store itself refuses when a pair fails contrast) and `look` (preset, radius, density, scale). With neither saved, nothing
 * here changes the page: every package renders as it did before.
 */

/** The built-in theme each saved-nothing state starts from, by its theme id. */
const BASE_PRESET = Object.freeze({ daylight: 'daylight', midnight: 'midnight', access: 'contrast' })

const SPACE_TOKENS = Object.freeze({ '--space-0-5': 0.125, '--space-1': 0.25, '--space-1-5': 0.375, '--space-2': 0.5, '--space-2-5': 0.625, '--space-3': 0.75, '--space-4': 1, '--space-5': 1.25, '--space-6': 1.5, '--space-8': 2, '--space-10': 2.5 })
const COLOR_PROPERTIES = Object.freeze(['--bg', '--bg-elev', '--surface-1', '--surface-2', '--surface-3', '--text', '--text-muted', '--text-subtle', '--border', '--border-strong', '--accent', '--accent-hover', '--accent-soft', '--accent-contrast', '--on-accent', '--brand-red'])
const SHAPE_PROPERTIES = Object.freeze(['--radius-sm', '--radius-md', '--radius-lg', '--radius', '--type-scale', ...Object.keys(SPACE_TOKENS)])
/** Every property this module may set on the page root, so a reset removes them all. */
export const THEME_EDIT_PROPERTIES = Object.freeze([...COLOR_PROPERTIES, ...SHAPE_PROPERTIES])

const COLOR_KEYS = ['accent', 'bg', 'panel', 'text']

/** The theme and gallery preset a person has now: their saved choice, or the built-in theme's matching preset. */
export const themeFromPreferences = (preferences = {}) => {
  const base = presetTheme(BASE_PRESET[preferences.theme] ?? DEFAULT_PRESET)
  const theme = { ...base }
  if (preferences.custom) for (const key of COLOR_KEYS) theme[key] = preferences.custom[key]
  if (preferences.look) Object.assign(theme, { radius: preferences.look.radius, density: preferences.look.density, scale: preferences.look.scale })
  const preset = preferences.look ? preferences.look.preset : (preferences.custom ? null : (BASE_PRESET[preferences.theme] ?? DEFAULT_PRESET))
  return { theme, preset: PRESETS[preset] ? preset : null }
}

/** What is saved for a theme: the two preference fields. */
export const storedTheme = (theme, preset = null) => ({
  custom: Object.fromEntries(COLOR_KEYS.map(key => [key, String(theme[key]).toLowerCase()])),
  look: { preset: PRESETS[preset] ? preset : null, radius: theme.radius, density: theme.density, scale: theme.scale },
})

const px = value => `${Math.round(value * 10) / 10}px`

/** The page tokens for a theme. `colors` and `shape` say which halves apply (a person may have saved only one). */
export const themeProperties = (theme, { colors = true, shape = true } = {}) => {
  const properties = {}
  if (colors) {
    const d = deriveTokens(theme)
    Object.assign(properties, {
      '--bg': d.bg, '--bg-elev': d.panel, '--surface-1': d.panel, '--surface-2': d.panel2, '--surface-3': mix(d.panel, d.text, 0.12),
      '--text': d.text, '--text-muted': d.muted, '--text-subtle': d.muted,
      '--border': d.hairline, '--border-strong': d.border,
      '--accent': d.accent, '--accent-hover': mix(d.accent, d.text, 0.18), '--accent-soft': d.accentSoft,
      '--accent-contrast': contrast(d.accent, d.accentSoft) >= 4.5 ? d.accent : d.text,
      '--on-accent': d.onAccent, '--brand-red': d.brandRed,
    })
  }
  if (shape) {
    const r = theme.radius
    Object.assign(properties, { '--radius-sm': px(r * 0.5), '--radius-md': px(r * 0.85), '--radius-lg': px(r * 1.15), '--radius': px(r * 1.67) })
    const space = DENSITY_SPACE[theme.density] ?? 1
    if (space !== 1) for (const [name, rem] of Object.entries(SPACE_TOKENS)) properties[name] = `${Math.round(rem * space * 1000) / 1000}rem`
    if (theme.scale !== 1) properties['--type-scale'] = String(theme.scale)
  }
  return properties
}

/** Sets or removes the editor's tokens on the page root. With nothing saved this removes them all and the page is as it was. */
export const paintTheme = (properties, root = globalThis.document?.documentElement) => {
  if (!root?.style) return
  for (const name of THEME_EDIT_PROPERTIES) {
    if (Object.hasOwn(properties, name)) root.style.setProperty(name, properties[name]); else root.style.removeProperty(name)
  }
}

/** Applies the saved theme (after applyPreferences). A custom palette also picks the light or dark base of the built-in tokens, so status colours and shadows suit it. */
export const applySavedTheme = (preferences, root = globalThis.document?.documentElement) => {
  const colors = Boolean(preferences.custom), shape = Boolean(preferences.look)
  if (!colors && !shape) { paintTheme({}, root); return {} }
  const { theme } = themeFromPreferences(preferences)
  const properties = themeProperties(theme, { colors, shape })
  paintTheme(properties, root)
  if (colors) root?.setAttribute?.('data-theme', luminance(theme.panel) < 0.18 ? 'midnight' : 'daylight')
  return properties
}

/**
 * One edit session on the Preferences page. `read()` returns the saved preferences; `save(fields)` stores them and returns whether it did.
 * An edit is previewed as it happens and saved only when it ends and passes every contrast rule; a failing theme is refused with a plain
 * notice and the last saved theme stays in use.
 */
export const createThemeEditor = ({ read, save }) => {
  let store
  let editing = false
  let notice = null
  const fresh = () => { const { theme, preset } = themeFromPreferences(read()); store = createThemeStore({ theme, preset }) }
  fresh()

  const settle = () => {
    const { theme, preset, check } = store.get()
    if (!check.ok) { notice = { kind: 'refused', failures: check.failures }; store.undo(); return false }
    const stored = storedTheme(theme, preset)
    const ok = save(stored)
    if (!ok) { notice = { kind: 'refused', failures: [] }; store.undo(); return false }
    notice = { kind: 'saved' }
    return true
  }

  return {
    view: () => ({ ...store.get(), notice }),
    /** Re-reads what is saved (another tab, a demo reset), unless an edit is in progress. */
    sync() { if (editing) return; const { theme, preset } = themeFromPreferences(read()); const now = store.get(); if (JSON.stringify([theme, preset]) !== JSON.stringify([now.theme, now.preset])) fresh() },
    choosePreset(id) { editing = false; store.choosePreset(id); return settle() },
    /** A random theme that passes every contrast rule. A seed makes it reproducible (tests); the page passes none. */
    lucky(seed) { editing = false; store.lucky(seed); const ok = settle(); if (ok) notice = { kind: 'lucky' }; return ok },
    undo() { editing = false; if (!store.undo()) return false; return settle() },
    reset() { editing = false; const ok = save({ custom: false, look: false }); fresh(); notice = ok ? { kind: 'reset' } : { kind: 'refused', failures: [] }; return ok },
    /** A live edit: the first change of a session marks an undo point; nothing is saved until commit(). */
    preview(patch) { if (!editing) { store.mark(); editing = true } store.preview(patch); return store.get() },
    commit() { if (!editing) return true; editing = false; return settle() },
    editing: () => editing,
  }
}
