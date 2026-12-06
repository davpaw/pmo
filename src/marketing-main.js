import '@highered/shared-personalization/tokens.css'
import './style.css'
import './landing.css'
import { GLOBAL_THEME_IDS, GLOBAL_THEME_STORAGE_KEY } from '@highered/shared-personalization'
import { html, toHtml, raw } from '@highered/shared-ui'
import { app, root, STORAGE_KEYS } from './app-constants.js'
import { renderPage } from './marketing-view.js'

// One bootstrap for every dedicated marketing page. Each page's HTML entry sets
// `data-page` on <body> (platform, ai, policy, workflow, integration, features);
// this reads it and renders that page. Like the home landing, every page is
// static — it renders cards and navigation between marketing pages only, and
// never mounts or links into a live module runtime.
const initialTheme = window.localStorage.getItem(STORAGE_KEYS.theme) || 'daylight'
root.setAttribute('data-surface', 'root-portal')
root.setAttribute('data-theme', initialTheme)
if (GLOBAL_THEME_IDS.includes(initialTheme)) {
  window.localStorage.setItem(GLOBAL_THEME_STORAGE_KEY, initialTheme)
} else {
  window.localStorage.removeItem(GLOBAL_THEME_STORAGE_KEY)
}

// renderPage() returns a string that escapes every interpolated value itself
// (see src/marketing-view.js); it enters the html`` shell via raw(), the same
// sanctioned sink the landing and opening-portal shells use for sub-renderers.
const page = document.body.dataset.page || 'platform'
app.innerHTML = toHtml(html`${raw(renderPage(page))}`)
