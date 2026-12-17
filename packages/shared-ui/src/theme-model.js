// Theme model (step 8.2.18), ported from the approved prototype (packages/ui-prototype/src/ai-first-theme.js, step 8.2.15).
// A theme is data: accent, bg, panel, text, radius, density, scale. Everything else is derived,
// and checkTheme() says whether it passes the contrast rules (text 4.5:1, large text and controls 3:1).
// Pure functions, no DOM and no storage; the kernel saves and applies a theme (ui-kernel/src/theme-editor.js).

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

export const hexToRgb = (hex) => {
  const h = String(hex).replace('#', '')
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16))
}
export const rgbToHex = (rgb) => `#${rgb.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')}`

const channel = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
export const luminance = (hex) => { const [r, g, b] = hexToRgb(hex); return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b) }
export const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
/** Mix a toward b by t (0 gives a, 1 gives b). */
export const mix = (a, b, t) => { const x = hexToRgb(a), y = hexToRgb(b); return rgbToHex(x.map((v, i) => v + (y[i] - v) * t)) }

export const hslToHex = (h, s, l) => {
  const sat = s / 100, light = l / 100
  const k = (n) => (n + h / 30) % 12
  const a = sat * Math.min(light, 1 - light)
  const f = (n) => light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return rgbToHex([f(0) * 255, f(8) * 255, f(4) * 255])
}

export const RADII = [0, 4, 8, 12, 16, 24]
export const DENSITIES = ['compact', 'comfortable', 'spacious']
export const DENSITY_SPACE = { compact: 0.8, comfortable: 1, spacious: 1.25 }
export const SCALE_RANGE = { min: 0.9, max: 1.25 }

const T = (accent, bg, panel, text, radius = 12, density = 'comfortable', scale = 1) => ({ accent, bg, panel, text, radius, density, scale })

/** Shipped presets. Midnight is the default. */
export const PRESETS = Object.freeze({
  midnight: { name: { en: 'Midnight', es: 'Medianoche' }, theme: T('#7aa7ff', '#0a1020', '#141c30', '#e8edf7') },
  contrast: { name: { en: 'High contrast', es: 'Alto contraste' }, theme: T('#facc15', '#000000', '#111111', '#ffffff', 4) },
  daylight: { name: { en: 'Daylight', es: 'Luz del día' }, theme: T('#1d4ed8', '#f3f6fb', '#ffffff', '#16213a') },
  sandstone: { name: { en: 'Sandstone', es: 'Arenisca' }, theme: T('#9a3412', '#f6f0e6', '#fffaf1', '#2b2118', 8) },
  forest: { name: { en: 'Forest', es: 'Bosque' }, theme: T('#5fd4ac', '#0b1712', '#13241c', '#e6f3ec', 16) },
  plum: { name: { en: 'Plum', es: 'Ciruela' }, theme: T('#d8a7ff', '#150d1f', '#211630', '#f1e9f8', 24, 'spacious') },
})
export const DEFAULT_PRESET = 'midnight'
export const presetTheme = (id) => ({ ...(PRESETS[id] ?? PRESETS[DEFAULT_PRESET]).theme })

/** Everything the page needs, derived from the seven tokens. Muted text and control borders are tightened until they pass. */
export const deriveTokens = (theme) => {
  const { accent, bg, panel, text } = theme
  let muted = text
  for (let t = 0.32; t >= 0; t -= 0.02) { muted = mix(text, panel, t); if (contrast(muted, panel) >= 4.5 && contrast(muted, bg) >= 4.5) break }
  let border = text
  for (let t = 0.5; t <= 1; t += 0.05) { border = mix(panel, text, t); if (contrast(border, panel) >= 3 && contrast(border, bg) >= 3) break }
  // Brand red for the "Ed" in the wordmark: a red hue pushed lighter on dark panels and darker on light ones until it reads 4.5:1
  // on the panel (the bar background) and on the page background. If no red can, the wordmark falls back to the text colour.
  const darkPanel = luminance(panel) < 0.18
  let brandRed = text
  for (let l = darkPanel ? 50 : 50; darkPanel ? l <= 90 : l >= 10; l += darkPanel ? 2 : -2) {
    const candidate = hslToHex(2, 85, l)
    if (contrast(candidate, panel) >= 4.5 && contrast(candidate, bg) >= 4.5) { brandRed = candidate; break }
  }
  const onAccent = contrast('#000000', accent) >= contrast('#ffffff', accent) ? '#000000' : '#ffffff'
  return {
    bg, panel, text, accent, muted, border, onAccent, brandRed,
    panel2: mix(panel, text, 0.07),
    hairline: mix(panel, text, 0.16),
    accentSoft: mix(panel, accent, 0.2),
  }
}

/** CSS custom properties for a theme (the page sets these on :root). */
export const themeVars = (theme) => {
  const d = deriveTokens(theme)
  return {
    '--bg': d.bg, '--panel': d.panel, '--panel-2': d.panel2, '--text': d.text, '--muted': d.muted,
    '--border': d.border, '--hairline': d.hairline, '--accent': d.accent, '--accent-soft': d.accentSoft, '--on-accent': d.onAccent, '--brand-red': d.brandRed,
    '--radius': `${theme.radius}px`, '--density': String(DENSITY_SPACE[theme.density] ?? 1), '--scale': String(theme.scale),
  }
}

/** The contrast rules. Each row: what is compared, the ratio, the minimum, and whether it passes. */
export const checkTheme = (theme) => {
  const d = deriveTokens(theme)
  const rows = [
    ['text', 'text-on-background', d.text, d.bg, 4.5],
    ['text-panel', 'text-on-panel', d.text, d.panel, 4.5],
    ['muted', 'muted-on-panel', d.muted, d.panel, 4.5],
    ['button', 'button-label', d.onAccent, d.accent, 4.5],
    ['accent-bg', 'accent-on-background', d.accent, d.bg, 3],
    ['accent-panel', 'accent-on-panel', d.accent, d.panel, 3],
    ['border', 'control-border', d.border, d.panel, 3],
    ['brand-red', 'brand-red', d.brandRed, d.panel, 4.5],
    ['brand-red-bg', 'brand-red-bg', d.brandRed, d.bg, 4.5],
  ].map(([id, label, fg, back, min]) => { const ratio = contrast(fg, back); return { id, label, ratio, min, ok: ratio >= min } })
  return { ok: rows.every((r) => r.ok), rows, failures: rows.filter((r) => !r.ok) }
}

/** Small seeded generator so a lucky theme can be reproduced from its seed. */
export const rng = (seed) => {
  let a = (Number(seed) >>> 0) || 1
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

const generate = (seed) => {
  const r = rng(seed)
  const pick = (list) => list[Math.floor(r() * list.length)]
  const dark = r() < 0.5
  const hue = Math.floor(r() * 360)
  const bgL = dark ? 6 + r() * 8 : 93 + r() * 5
  const bg = hslToHex(hue, 12 + r() * 25, bgL)
  const panel = dark ? hslToHex(hue, 14 + r() * 25, bgL + 5 + r() * 3) : hslToHex(hue, 20 + r() * 30, 99)
  const text = hslToHex(hue, 8 + r() * 14, dark ? 92 + r() * 5 : 7 + r() * 7)
  const accentHue = (hue + 30 + Math.floor(r() * 300)) % 360
  const sat = 60 + r() * 30
  let l = dark ? 62 : 42
  let accent = hslToHex(accentHue, sat, l)
  for (let i = 0; i < 60 && (contrast(accent, bg) < 3 || contrast(accent, panel) < 3); i += 1) {
    l = clamp(l + (dark ? 2 : -2), 5, 95)
    accent = hslToHex(accentHue, sat, l)
  }
  return T(accent, bg, panel, text, pick(RADII), pick(DENSITIES), Math.round((0.95 + r() * 0.15) * 100) / 100)
}

/** A random theme from a seed. It always passes checkTheme: if a draw fails, the next seed is tried, then Midnight. */
export const getLucky = (seed) => {
  for (let i = 0; i < 20; i += 1) {
    const theme = generate((Number(seed) >>> 0) + i)
    if (checkTheme(theme).ok) return { seed: Number(seed) >>> 0, theme }
  }
  return { seed: Number(seed) >>> 0, theme: presetTheme(DEFAULT_PRESET) }
}

/** The editable theme with undo and reset. Pure state, no DOM. */
export const createThemeStore = (initial = DEFAULT_PRESET) => {
  // `initial` is a preset id, or { theme, preset } to resume a saved theme (the kernel does this with the person's saved choice).
  const saved = initial && typeof initial === 'object' ? initial : null
  let preset = saved ? (PRESETS[saved.preset] ? saved.preset : null) : (PRESETS[initial] ? initial : DEFAULT_PRESET)
  let theme = saved ? { ...presetTheme(DEFAULT_PRESET), ...saved.theme } : presetTheme(preset)
  let seed = null
  const history = []
  const push = () => { history.push({ theme: { ...theme }, preset, seed }); if (history.length > 50) history.shift() }
  return {
    get: () => ({ theme: { ...theme }, preset, seed, canUndo: history.length > 0, check: checkTheme(theme) }),
    choosePreset(id) { if (!PRESETS[id]) return; push(); preset = id; seed = null; theme = presetTheme(id) },
    set(patch) { push(); theme = { ...theme, ...patch }; preset = null; seed = null },
    /** Live edits: change without a history entry; call commit() when the edit ends. */
    preview(patch) { theme = { ...theme, ...patch }; preset = null; seed = null },
    mark() { push() },
    lucky(nextSeed = Math.floor(Math.random() * 1e9)) { push(); const result = getLucky(nextSeed); theme = result.theme; seed = result.seed; preset = null },
    undo() { const last = history.pop(); if (!last) return false; theme = last.theme; preset = last.preset; seed = last.seed; return true },
    reset() { push(); preset = DEFAULT_PRESET; seed = null; theme = presetTheme(preset) },
  }
}
