export { createFormatters, createMessages } from './locale.js'
export { escapeHtml, escapeUrl, escapeRecord } from './escape.js'
export { html, raw, toHtml, isRaw } from './html.js'
export { courseDescription } from './course-description.js'
export { preferencesPanel, preferencesFeedback, preferencesFromForm, checkPreferences, imageFileToDataUrl, PREFERENCES_CATALOGS, PREFERENCES_FORM_ID, PREFERENCES_STATUS_ID, DEFAULT_CUSTOM_COLORS, DEFAULT_NOTIFICATIONS, LOCALE_CHOICES, zoneForSearch } from './preferences-panel.js'
export { askBox, button, decisionCard, demoBar, eyebrow, linkButton, lookupInput, mobileShell, railLayout, statusPill, summaryCard, textField, BOX_KINDS, BUTTON_KINDS, contextBox, MOBILE_CARD_LIMIT, PILL_TONES } from './patterns.js'
export { createWizard, wizardView, wizardAction, wizardActions, wizardActionType, WIZARD_ACTION_NAMES, WIZARD_KINDS, WIZARD_ERRORS, WIZARD_MESSAGES } from './wizard.js'
export { PRESETS, DEFAULT_PRESET, RADII, DENSITIES as THEME_DENSITIES, DENSITY_SPACE, SCALE_RANGE, presetTheme, deriveTokens, themeVars, checkTheme, getLucky, createThemeStore, hexToRgb, rgbToHex, luminance, contrast, mix, hslToHex, rng } from './theme-model.js'
export { themeMenu, keepThemeMenuOpen, THEME_MENU_ID, THEME_SELECT_ID } from './theme-menu.js'

export const sharedUiPackage = {
  name: '@highered/shared-ui',
  scope: 'shared',
  title: 'Shared UI primitives',
  summary: 'DOM-safety and render primitives shared by every HigherEd web surface.',
  policies: [
    'Any value that did not originate in code — form input, uploaded file content or name, stored state — must be escaped before it reaches innerHTML.',
    'Prefer the html`` tagged template over manual escapeHtml calls so new interpolations are safe by default.',
    'URLs rendered into href or src must pass through escapeUrl so script-bearing schemes cannot execute.',
  ],
}

export default sharedUiPackage
