import { html, toHtml, createFormatters, PRESETS, RADII, THEME_DENSITIES, SCALE_RANGE, button } from '@highered/shared-ui'
import { shellMessage as t, shellPreferences } from './shell-copy.js'
import { renderPreferenceControls, renderThemeControl } from './preferences.js'
import './theme-copy.js'
import { renderFaceUnlockSection } from './face-unlock.js'

/**
 * The Preferences page (8.2.18): theme presets, the token editor with live preview, Get lucky, undo and reset, and the contrast check.
 * Approved in the 8.2.15 prototype (2026-12-16). The page is a main-area view the rail's Preferences item opens; since 8.2.37 it also holds language, text size and motion, which are not rail panels; it is not a rail panel.
 * There is no seed field (owner edit): Get lucky only draws a theme; the editor takes a seed only so tests can reproduce one. The new theme is announced politely.
 */

export const PREFERENCES_PAGE_ID = 'theme-page'
const COLOR_FIELDS = [['accent', 'prefs.accent'], ['bg', 'prefs.background'], ['panel', 'prefs.panel'], ['text', 'prefs.text']]

const lang = state => (shellPreferences(state).language || 'en-US').startsWith('es') ? 'es' : 'en'
const ratio = (state, value) => t(state, 'prefs.ratio', { ratio: toHtml(createFormatters(shellPreferences(state)).number(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })) })

/** The entry in the rail's navigation (and the compact menus). */
export const renderPreferencesLink = (state, { open = false } = {}) => html`<nav class="rail-prefs-link" aria-label="${t(state, 'prefs.title')}"><button type="button" class="rail-item" data-action="open-preferences" ${open ? html`aria-current="page"` : ''}>${t(state, 'prefs.link')}</button></nav>`

/** The compact menus' entry: a plain button, no landmark. */
export const renderPreferencesMenuItem = state => html`<button type="button" class="rail-item" data-action="open-preferences">${t(state, 'prefs.link')}</button>`

/** The plain notice after an edit ends: saved, refused (with what failed) or reset. */
const renderNotice = (state, notice) => {
  if (!notice) return ''
  if (notice.kind === 'refused') {
    const formats = createFormatters(shellPreferences(state))
    const failures = notice.failures.map(row => toHtml(t(state, 'prefs.fail', { check: toHtml(t(state, `prefs.check.${row.label}`)), ratio: toHtml(formats.number(row.ratio, { minimumFractionDigits: 1, maximumFractionDigits: 1 })), min: toHtml(formats.number(row.min)) })))
    return html`<p class="theme-notice theme-notice--refused" role="alert">${failures.length ? t(state, 'prefs.refused', { failures: toHtml(formats.list(failures, { style: 'long', type: 'conjunction' })) }) : t(state, 'prefs.notSaved')}</p>`
  }
  return html`<p class="theme-notice" role="status" aria-live="polite">${t(state, ({ reset: 'prefs.resetDone', lucky: 'prefs.luckyDone' })[notice.kind] || 'prefs.saved')}</p>`
}

/** The contrast box body: one row per rule. Used on first render and rewritten live while a token is dragged. */
export const renderContrastBody = (state, view) => html`<p class="theme-contrast__label" role="${view.check.ok ? 'status' : 'alert'}">${t(state, 'prefs.contrast')} · ${t(state, view.check.ok ? 'prefs.contrastOk' : 'prefs.contrastWarn')}</p>
  <ul>${view.check.rows.map(row => html`<li class="${row.ok ? 'ok' : 'bad'}"><span>${t(state, `prefs.check.${row.label}`)}</span><b>${ratio(state, row.ratio)}</b></li>`)}</ul>`

/** `section` is the role's own preferences (8.2.62), drawn under the display settings so every setting is on this one page. */
export const renderPreferencesPage = (state, view, section = '') => {
  const { theme, preset, canUndo } = view
  const language = lang(state)
  const color = ([key, message]) => html`<label class="swatch-field"><span>${t(state, message)}</span><input type="color" id="tok-${key}" data-theme-token="${key}" value="${theme[key]}"><code id="hex-${key}" dir="ltr">${theme[key]}</code></label>`
  const radiusIndex = Math.max(0, RADII.indexOf(theme.radius))
  return html`<section class="prefs-page" id="${PREFERENCES_PAGE_ID}" aria-labelledby="prefs-h">
  <h1 id="prefs-h" tabindex="-1">${t(state, 'prefs.title')}</h1>
  <p class="muted">${t(state, 'prefs.intro')}</p>
  <section class="pref-section" aria-labelledby="theme-h">
    <h2 id="theme-h" class="eyebrow">${t(state, 'prefs.theme')}</h2>
    <div class="theme-gallery" role="group" aria-label="${t(state, 'prefs.presets')}">
      ${Object.entries(PRESETS).map(([id, item]) => html`<button type="button" class="theme-preset" data-action="theme-preset" data-id="${id}" aria-pressed="${String(preset === id)}">
        <span class="theme-chips" style="--c-bg:${item.theme.bg};--c-panel:${item.theme.panel};--c-accent:${item.theme.accent};--c-text:${item.theme.text}" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span>${item.name[language]}</span></button>`)}
    </div>
    <div class="theme-actions">
      ${button({ label: t(state, 'prefs.getLucky'), kind: 'primary', data: { action: 'theme-lucky' } })}
      ${button({ label: t(state, 'prefs.undo'), data: { action: 'theme-undo' }, disabled: !canUndo })}
      ${button({ label: t(state, 'prefs.reset'), data: { action: 'theme-reset' } })}
    </div>
    <div class="theme-tokens">
      ${COLOR_FIELDS.map(color)}
      <label class="theme-field" for="tok-radius"><span>${t(state, 'prefs.radius')}</span><output id="out-radius" for="tok-radius">${t(state, 'prefs.radiusValue', { value: theme.radius })}</output></label>
      <input type="range" id="tok-radius" data-theme-token="radius" min="0" max="${RADII.length - 1}" step="1" value="${radiusIndex}">
      <label class="theme-field" for="tok-density"><span>${t(state, 'prefs.density')}</span></label>
      <select id="tok-density" data-theme-token="density">${THEME_DENSITIES.map(item => html`<option value="${item}" ${item === theme.density ? html`selected` : ''}>${t(state, `prefs.density.${item}`)}</option>`)}</select>
      <label class="theme-field" for="tok-scale"><span>${t(state, 'prefs.scale')}</span><output id="out-scale" for="tok-scale">${t(state, 'prefs.scaleValue', { value: toHtml(createFormatters(shellPreferences(state)).number(theme.scale, { style: 'percent' })) })}</output></label>
      <input type="range" id="tok-scale" data-theme-token="scale" min="${SCALE_RANGE.min}" max="${SCALE_RANGE.max}" step="0.05" value="${theme.scale}">
    </div>
    <div class="theme-contrast ${view.check.ok ? 'ok' : 'warn'}" id="theme-contrast">${renderContrastBody(state, view)}</div>
    <div id="theme-notice">${renderNotice(state, view.notice)}</div>
  </section>
  <section class="pref-section" aria-labelledby="display-h">
    <h2 id="display-h" class="eyebrow">${t(state, 'prefs.display')}</h2>
    <div class="prefs-display">${renderThemeControl(state, 'page-')}${renderPreferenceControls(state, 'page-')}</div>
  </section>
  ${renderFaceUnlockSection(state)}
  ${section}
</section>`
}

/** Plain text for the live outputs while a token is dragged (the page is not re-rendered until the edit ends). */
export const liveOutputs = (state, theme) => ({
  radius: toHtml(t(state, 'prefs.radiusValue', { value: theme.radius })),
  scale: toHtml(t(state, 'prefs.scaleValue', { value: toHtml(createFormatters(shellPreferences(state)).number(theme.scale, { style: 'percent' })) })),
})
