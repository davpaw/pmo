import { html, raw } from './html.js'

export const THEME_MENU_ID = 'theme-menu'
export const THEME_SELECT_ID = 'theme-select'

/**
 * The one theme control for staff surfaces: a disclosure menu in the header
 * that holds a labelled theme select. It emits `data-change="theme"`; the
 * surface passes THEME_OPTIONS from shared-personalization and applies the
 * choice with storeGlobalTheme, so shared-ui stays free of theme data.
 */
export const themeMenu = ({ options, current, label = 'Menu', themeLabel = 'Theme' }) => html`<details class="theme-menu" id="${THEME_MENU_ID}">
  <summary class="theme-menu__toggle" id="${THEME_MENU_ID}-toggle"><span class="theme-menu__icon" aria-hidden="true"></span><span>${label}</span></summary>
  <div class="theme-menu__panel">
    <label for="${THEME_SELECT_ID}">${themeLabel}</label>
    <select id="${THEME_SELECT_ID}" data-change="theme">${options.map((theme) => html`<option value="${theme.id}" ${current === theme.id ? raw('selected') : ''}>${theme.label}</option>`)}</select>
  </div>
</details>`

/**
 * A full re-render replaces the menu and would close it while the user is
 * choosing. Call before rendering; call the returned function after.
 */
export const keepThemeMenuOpen = (root) => {
  const wasOpen = Boolean(root?.querySelector?.(`#${THEME_MENU_ID}`)?.open)
  return () => {
    const menu = root?.querySelector?.(`#${THEME_MENU_ID}`)
    if (wasOpen && menu) menu.open = true
  }
}
