import { readPreferences, storePreferences, THEME_OPTIONS, TEXT_SIZES, MESSAGE_LANGUAGES } from '@highered/shared-personalization'
import { html, raw, themeMenu, createFormatters } from '@highered/shared-ui'
import { shellMessage as t, shellPreferences } from './shell-copy.js'

/** Pure store boundary; persistence belongs to bootstrap, never a domain action. */
export const initialHostPreferences = (preferences, theme = 'daylight', locale) => readPreferences({ storage: null, browser: locale ? { language: locale, locale } : {}, institution: { theme, ...preferences } })
export const validatePreferencePatch = (current, patch) => storePreferences(patch, { storage: null, browser: {}, institution: current })

export const renderThemeMenu = state => themeMenu({
  current: state.theme, label: t(state, 'menu'), themeLabel: t(state, 'theme'),
  options: THEME_OPTIONS.map(option => ({ ...option, label: t(state, `theme.${option.id}`) })),
})
export const renderPreferenceControls = state => {
  const preferences = shellPreferences(state), formats = createFormatters(preferences)
  return html`<div class="shell-preferences" aria-label="${t(state, 'preferences')}">
    <label for="language-select">${t(state, 'language')}<select id="language-select" data-change="language">${MESSAGE_LANGUAGES.map(language => html`<option value="${language}" lang="${language}" ${preferences.language.split('-')[0] === language.split('-')[0] ? raw('selected') : ''}>${language === 'es-US' ? 'Español' : 'English'}</option>`)}</select></label>
    <label for="text-size-select">${t(state, 'textSize')}<select id="text-size-select" data-change="text-size">${TEXT_SIZES.map(size => html`<option value="${size}" ${preferences.textSize === size ? raw('selected') : ''}>${size === 1 ? t(state, 'normalSize') : formats.number(size, { style: 'percent' })}</option>`)}</select></label>
    <label class="shell-motion" for="motion-select"><input type="checkbox" id="motion-select" data-change="reduced-motion" ${preferences.reducedMotion ? raw('checked') : ''}>${t(state, 'reduceMotion')}</label>
  </div>`
}

/** A flat control for the compact header menu; other headers keep their theme disclosure. */
export const renderThemeControl = state => html`<label for="theme-select">${t(state, 'theme')}<select id="theme-select" data-change="theme">${THEME_OPTIONS.map(option => html`<option value="${option.id}" ${state.theme === option.id ? raw('selected') : ''}>${t(state, `theme.${option.id}`)}</option>`)}</select></label>`
