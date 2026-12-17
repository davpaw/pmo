import { readPreferences, storePreferences, THEME_OPTIONS, TEXT_SIZES, MESSAGE_LANGUAGES } from '@highered/shared-personalization'
import { html, raw, createFormatters, THEME_MENU_ID } from '@highered/shared-ui'
import { shellMessage as t, shellPreferences } from './shell-copy.js'
import { renderPreferencesMenuItem } from './theme-page.js'

/** Pure store boundary; persistence belongs to bootstrap, never a domain action. */
export const initialHostPreferences = (preferences, theme = 'daylight', locale) => readPreferences({ storage: null, browser: locale ? { language: locale, locale } : {}, institution: { theme, ...preferences } })
export const validatePreferencePatch = (current, patch) => storePreferences(patch, { storage: null, browser: {}, institution: current })

/** One status line for the profile sync; nothing is shown until the person is signed in with a profile. */
const syncLine = state => {
  const status = state.displaySync?.status
  return ['applied', 'saving', 'saved', 'failed'].includes(status) ? html`<p class="display-sync" role="status" data-status="${status}">${t(state, `displaySync.${status}`)}</p>` : ''
}

/** The Display menu, shown as its icon alone (the name stays for assistive technology): language, text size, theme and motion in one disclosure, saved to the person's profile when they have one. */
export const renderDisplayMenu = (state, scope = '') => html`<details class="theme-menu display-menu" id="${THEME_MENU_ID}">
  <summary class="theme-menu__toggle" id="${THEME_MENU_ID}-toggle"><span class="theme-menu__icon" aria-hidden="true"></span><span class="sr-only">${t(state, 'displayMenu')}</span></summary>
  <div class="theme-menu__panel display-menu__panel">${renderDisplayControls(state, scope)}</div>
</details>`

export const RAIL_MENU_ID = 'rail-prefs-menu'
/** The rail's display choices (8.2.16): a disclosure in the rail with a visible name. The panel opens in the flow of the rail, so it is as wide as the rail and never clipped. Ids carry the `wide-` scope so the compact header's copy can share the page. */
export const renderRailPreferences = state => html`<details class="rail-prefs" id="${RAIL_MENU_ID}">
  <summary class="rail-prefs__toggle" id="${RAIL_MENU_ID}-toggle"><span class="theme-menu__icon" aria-hidden="true"></span><span>${t(state, 'rail.preferences')}</span></summary>
  <div class="rail-prefs__panel">${renderDisplayControls(state, 'wide-')}</div>
</details>`

/** The same controls laid flat for the compact header menu. `scope` prefixes every id so a second copy can share the page (the rail layout's Display menu, 8.2.9). */
export const renderDisplayControls = (state, scope = '') => html`${renderThemeControl(state, scope)}${renderPreferenceControls(state, scope)}${scope === '' ? renderPreferencesMenuItem(state) : ''}${syncLine(state)}`

export const renderPreferenceControls = (state, scope = '') => {
  const preferences = shellPreferences(state), formats = createFormatters(preferences)
  return html`<div class="shell-preferences" aria-label="${t(state, 'preferences')}">
    <label for="${scope}language-select">${t(state, 'language')}<select id="${scope}language-select" data-change="language">${MESSAGE_LANGUAGES.map(language => html`<option value="${language}" lang="${language}" ${preferences.language.split('-')[0] === language.split('-')[0] ? raw('selected') : ''}>${language === 'es-US' ? 'Español' : 'English'}</option>`)}</select></label>
    <label for="${scope}text-size-select">${t(state, 'textSize')}<select id="${scope}text-size-select" data-change="text-size">${TEXT_SIZES.map(size => html`<option value="${size}" ${preferences.textSize === size ? raw('selected') : ''}>${size === 1 ? t(state, 'normalSize') : formats.number(size, { style: 'percent' })}</option>`)}</select></label>
    <label class="shell-motion" for="${scope}motion-select"><input type="checkbox" role="switch" id="${scope}motion-select" data-change="reduced-motion" ${preferences.reducedMotion ? raw('checked') : ''}><span>${t(state, 'reduceMotion')}</span></label>
    <label class="shell-motion" for="${scope}debug-mode-switch"><input type="checkbox" role="switch" id="${scope}debug-mode-switch" data-change="debug-mode" ${state.runtime?.debugMode ? raw('checked') : ''}><span>${t(state, 'debugMode')}</span></label>
    <label class="shell-motion" for="${scope}uat-mode-switch"><input type="checkbox" role="switch" id="${scope}uat-mode-switch" data-change="uat-mode" ${state.runtime?.uatMode ? raw('checked') : ''}><span>${t(state, 'uatMode')}</span></label>
  </div>`
}

/** A flat control for the compact header menu; other headers keep their theme disclosure. */
export const renderThemeControl = (state, scope = '') => html`<label for="${scope}theme-select">${t(state, 'theme')}<select id="${scope}theme-select" data-change="theme">${THEME_OPTIONS.map(option => html`<option value="${option.id}" ${state.theme === option.id ? raw('selected') : ''}>${t(state, `theme.${option.id}`)}</option>`)}</select></label>`
