import { installSurfaceFeedback } from './feedback.js'
import '@highered/shared-personalization/tokens.css'
import './style.css'
import './work-floor.css'
import { GLOBAL_THEME_IDS, GLOBAL_THEME_STORAGE_KEY } from '@highered/shared-personalization'
import { startStateSyncIfConfigured, subscribe as subscribeDemoState } from '@highered/demo-state'
import { root, STORAGE_KEYS } from './app-constants.js'
import { renderApp } from './app-render.js'

const initialTheme = window.localStorage.getItem(STORAGE_KEYS.theme) || 'midnight'
root.setAttribute('data-surface', 'root-portal')
root.setAttribute('data-theme', initialTheme)
if (GLOBAL_THEME_IDS.includes(initialTheme)) {
  window.localStorage.setItem(GLOBAL_THEME_STORAGE_KEY, initialTheme)
} else {
  window.localStorage.removeItem(GLOBAL_THEME_STORAGE_KEY)
}
window.addEventListener('hashchange', renderApp)
renderApp()

// Re-render when another surface changes shared state, so a student action in
// the portal shows up on the registrar and educator surfaces live.
subscribeDemoState(() => {
  renderApp()
})

// Keep this person's preferences and hand-offs in step with the platform server.
// Off unless a platform address and a token are configured (see startStateSyncIfConfigured).
startStateSyncIfConfigured({
  baseUrl: import.meta.env.VITE_PLATFORM_API_URL,
  devToken: import.meta.env.DEV ? import.meta.env.VITE_PLATFORM_DEV_TOKEN : undefined,
})

// The hosting page supplies endpoint and the reviewer credential for this audience.
installSurfaceFeedback()
