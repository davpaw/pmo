/**
 * Appearance choices a person may make beyond the theme presets: custom colours,
 * a background and density. Everything here is a pure, bounded check; nothing
 * touches the network. A background image is only ever a data URL made from a
 * file on the person's device, so it can never be fetched from, or sent to, a server.
 */

export const DENSITIES = Object.freeze(['comfortable', 'compact'])
export const BACKGROUND_PRESETS = Object.freeze(['dawn', 'slate', 'meadow'])
export const BACKGROUND_IMAGE_TYPES = Object.freeze(['png', 'jpeg', 'webp'])
/** Largest stored image, as the length of its data URL. Local storage is small and shared. */
export const BACKGROUND_IMAGE_MAX_LENGTH = 262144
/** Share of the page colour laid over a background so text stays readable. */
export const BACKGROUND_OVERLAY = 0.9
export const CUSTOM_COLOR_KEYS = Object.freeze(['accent', 'bg', 'panel', 'text'])

export const MIN_TEXT_CONTRAST = 4.5
export const MIN_COMPONENT_CONTRAST = 3

const HEX = /^#[0-9a-f]{6}$/i
const IMAGE_URL = new RegExp(`^data:image/(${BACKGROUND_IMAGE_TYPES.join('|')});base64,[A-Za-z0-9+/]+={0,2}$`)

const channels = hex => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16))
const linear = value => { const unit = value / 255; return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4 }
const luminance = rgb => 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2])
const ratioOf = (a, b) => { const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (light + 0.05) / (dark + 0.05) }

/** WCAG 2 contrast ratio between two #rrggbb colours, from 1 to 21. */
export const contrastRatio = (first, second) => {
  if (!HEX.test(first) || !HEX.test(second)) throw new TypeError('Colours must be #rrggbb')
  return ratioOf(channels(first), channels(second))
}

/** Black or white, whichever reads better on the colour. Always at least 4.5:1. */
export const readableOn = hex => (contrastRatio(hex, '#000000') >= contrastRatio(hex, '#ffffff') ? '#000000' : '#ffffff')

export const isColor = value => typeof value === 'string' && HEX.test(value)

/**
 * Checks the colours a person picked. `issues` names each failing pair so the
 * editor can say which two colours to change. Text must reach 4.5:1 on the page
 * and on panels; the accent must reach 3:1 on both so controls stay visible.
 * With an image behind the page the text is also checked against the page colour
 * as it looks after the overlay over the worst possible image (black or white).
 */
export const validateCustomColors = (colors, { withImage = false } = {}) => {
  const issues = []
  if (!colors || typeof colors !== 'object' || Array.isArray(colors)) return { ok: false, issues: [{ code: 'shape' }] }
  for (const key of CUSTOM_COLOR_KEYS) if (!isColor(colors[key])) issues.push({ code: 'color', key })
  if (Object.keys(colors).some(key => !CUSTOM_COLOR_KEYS.includes(key))) issues.push({ code: 'shape' })
  if (issues.length) return { ok: false, issues }
  const pairs = [['text', 'bg', MIN_TEXT_CONTRAST], ['text', 'panel', MIN_TEXT_CONTRAST], ['accent', 'bg', MIN_COMPONENT_CONTRAST], ['accent', 'panel', MIN_COMPONENT_CONTRAST]]
  for (const [foreground, background, min] of pairs) {
    const ratio = contrastRatio(colors[foreground], colors[background])
    if (ratio < min) issues.push({ code: 'contrast', foreground, background, ratio, min })
  }
  if (withImage) {
    const page = channels(colors.bg)
    for (const extreme of [[0, 0, 0], [255, 255, 255]]) {
      const blended = page.map((value, index) => Math.round(BACKGROUND_OVERLAY * value + (1 - BACKGROUND_OVERLAY) * extreme[index]))
      const ratio = ratioOf(channels(colors.text), blended)
      if (ratio < MIN_TEXT_CONTRAST) issues.push({ code: 'contrast', foreground: 'text', background: 'image', ratio, min: MIN_TEXT_CONTRAST })
    }
  }
  return { ok: issues.length === 0, issues }
}

/** The custom colours as stored: lower-case, only the four known keys. */
export const normalizeCustomColors = colors => Object.fromEntries(CUSTOM_COLOR_KEYS.map(key => [key, colors[key].toLowerCase()]))

/** Whether a data URL is an allowed background image: type, charset and size. */
export const isBackgroundImage = value => typeof value === 'string' && value.length <= BACKGROUND_IMAGE_MAX_LENGTH && IMAGE_URL.test(value)

/** `false` means none. A preset is a bundled gradient; an image is a data URL from the device. */
export const validBackground = value => {
  if (value === false) return false
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  if (value.kind === 'preset' && BACKGROUND_PRESETS.includes(value.id) && Object.keys(value).length === 2) return { kind: 'preset', id: value.id }
  if (value.kind === 'image' && isBackgroundImage(value.dataUrl) && Object.keys(value).length === 2) return { kind: 'image', dataUrl: value.dataUrl }
  return null
}

/** `false` means no custom colours. Anything that fails the contrast rules is refused, never repaired. */
export const validCustom = value => {
  if (value === false) return false
  const result = validateCustomColors(value)
  return result.ok ? normalizeCustomColors(value) : null
}

/**
 * The rest of an edited theme (8.2.18): the shape of the interface. `preset` names the gallery preset the theme started from (or null once
 * edited), `radius` is one of the allowed corner radii in px, `density` is the spacing step and `scale` multiplies the type size.
 * The colours of a theme are the `custom` field, which already refuses a pair that fails contrast. `false` means no edited look.
 */
export const LOOK_RADII = Object.freeze([0, 4, 8, 12, 16, 24])
export const LOOK_DENSITIES = Object.freeze(['compact', 'comfortable', 'spacious'])
export const LOOK_SCALE = Object.freeze({ min: 0.9, max: 1.25 })
export const validLook = value => {
  if (value === false) return false
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const { preset, radius, density, scale } = value
  if (Object.keys(value).length !== 4) return null
  if (!(preset === null || (typeof preset === 'string' && /^[a-z]{1,24}$/.test(preset)))) return null
  if (!LOOK_RADII.includes(radius) || !LOOK_DENSITIES.includes(density)) return null
  if (typeof scale !== 'number' || !Number.isFinite(scale) || scale < LOOK_SCALE.min || scale > LOOK_SCALE.max) return null
  return { preset, radius, density, scale: Math.round(scale * 100) / 100 }
}

/** Every override the person can make as root properties, so a reset removes them all. */
export const APPEARANCE_PROPERTIES = Object.freeze(['--bg', '--bg-elev', '--surface-1', '--text', '--accent', '--on-accent', '--scrim', '--preference-background-image'])

export const appearanceProperties = ({ custom, background }) => {
  const properties = {}
  if (custom) {
    Object.assign(properties, { '--bg': custom.bg, '--bg-elev': custom.panel, '--surface-1': custom.panel, '--text': custom.text, '--accent': custom.accent, '--on-accent': readableOn(custom.accent) })
    properties['--scrim'] = `color-mix(in srgb, ${custom.bg} ${BACKGROUND_OVERLAY * 100}%, transparent)`
  }
  if (background?.kind === 'image') properties['--preference-background-image'] = `url("${background.dataUrl}")`
  return properties
}
