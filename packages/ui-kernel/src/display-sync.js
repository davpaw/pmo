import { TEXT_SIZES } from '@highered/shared-personalization'

/** The profile's text-size codes, in the order of the shell's TEXT_SIZES (a test keeps them equal). */
export const TEXT_SIZE_CODES = Object.freeze(['normal', 'large', 'larger', 'largest'])

const provided = (value) => ({ state: 'provided', value })
const valueOf = (field) => (field && field.state === 'provided' ? field.value : undefined)

/** Shell preferences -> the profile's display section (every value carries a state, like any person-owned value). */
export const toProfileDisplay = (preferences) => {
  const display = {}
  if (typeof preferences.language === 'string') display.language = provided(preferences.language)
  const index = TEXT_SIZES.indexOf(preferences.textSize)
  if (index >= 0) display.textSize = provided(TEXT_SIZE_CODES[index])
  if (typeof preferences.reducedMotion === 'boolean') display.reducedMotion = provided(preferences.reducedMotion)
  if (typeof preferences.theme === 'string') display.theme = provided(preferences.theme)
  return display
}

/** The profile's display section -> a preference patch holding only the values the person has provided. */
export const fromProfileDisplay = (display) => {
  const patch = {}
  if (!display || typeof display !== 'object') return patch
  const language = valueOf(display.language), size = TEXT_SIZE_CODES.indexOf(valueOf(display.textSize))
  const motion = valueOf(display.reducedMotion), theme = valueOf(display.theme)
  if (typeof language === 'string') patch.language = language
  if (size >= 0) patch.textSize = TEXT_SIZES[size]
  if (typeof motion === 'boolean') patch.reducedMotion = motion
  if (typeof theme === 'string') patch.theme = theme
  return patch
}
