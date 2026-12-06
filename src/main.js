import '@highered/shared-personalization/tokens.css'
import './style.css'
import './landing.css'
import { GLOBAL_THEME_IDS, GLOBAL_THEME_STORAGE_KEY } from '@highered/shared-personalization'
import { html, toHtml, raw } from '@highered/shared-ui'
import { app, root, STORAGE_KEYS } from './app-constants.js'
import { renderLandingHtml } from './landing-view.js'

// The root entry is the public, static commercial landing page. The full
// interactive demo lives on its own entry (demo.html, served off /demo). This
// page renders cards and in-page anchor navigation only — it never mounts or
// links into a live module runtime.
const initialTheme = window.localStorage.getItem(STORAGE_KEYS.theme) || 'daylight'
root.setAttribute('data-surface', 'root-portal')
root.setAttribute('data-theme', initialTheme)
if (GLOBAL_THEME_IDS.includes(initialTheme)) {
  window.localStorage.setItem(GLOBAL_THEME_STORAGE_KEY, initialTheme)
} else {
  window.localStorage.removeItem(GLOBAL_THEME_STORAGE_KEY)
}

// renderLandingHtml() returns a string that escapes every interpolated value
// itself (see src/landing-view.js); it enters the html`` shell via raw(), the
// same sanctioned sink the opening-portal shell uses for its sub-renderers.
app.innerHTML = toHtml(html`${raw(renderLandingHtml())}`)

