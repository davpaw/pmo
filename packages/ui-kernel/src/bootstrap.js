import { browserSignInRedirect } from './sign-in-redirect.js'
import '@highered/shared-ui/patterns.css'
import '@highered/shared-ui/preferences-panel.css'
import '@highered/shared-ui/theme-menu.css'
import './style.css'
import { GLOBAL_THEME_STORAGE_KEY, PREFERENCES_STORAGE_KEY, readPreferences, storePreferences, applyPreferences } from '@highered/shared-personalization'
import { keepThemeMenuOpen, toHtml, RADII } from '@highered/shared-ui'
import { html } from '@highered/shared-ui'
import { createMobileController } from './mobile-runtime.js'
import { createHost } from './host.js'
import { copyToClipboard } from './clipboard.js'
import { decorateContainerIds, announceCopied } from './container-ids.js'
import { shellMessages } from './shell-copy.js'
import { renderApp } from './shell.js'
import { hasMobileShell } from './compact-header.js'
import { createThemeEditor, applySavedTheme, paintTheme, themeProperties } from './theme-editor.js'
import { renderContrastBody, liveOutputs } from './theme-page.js'
import { ASK_INPUT_ID as ASK_ANSWER_INPUT, ASK_ANSWER_ID } from './ask-first.js'

const BASE_KEY_ATTRS = ['action', 'scope', 'option', 'id', 'route', 'role', 'text', 'topic', 'ref', 'field', 'item', 'mode', 'step', 'channel', 'askId']
const INTENT_IDS = ['intent-input', 'mobile-ask-input', ASK_ANSWER_INPUT]
const toAttr = (key) => key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)

/**
 * Mounts a store into the page. Every click, change and form submit goes
 * through delegation, so a re-render never loses a handler. The kernel only
 * knows a few shell actions; each module and domain adds the handlers for the
 * controls its own views draw (see `bindings` on a part).
 */
export const mountHost = ({ root, store, institutionPreferences = {} }) => {
  const { meta } = store
  const keyAttrs = [...new Set([...BASE_KEY_ATTRS, ...meta.bindings.keyAttrs])]

  /** A selector that finds the same control again after the DOM is rebuilt. */
  const selectorFor = (el) => {
    if (!el?.dataset?.action) return el?.id ? `#${CSS.escape(el.id)}` : null
    return `[data-action="${CSS.escape(el.dataset.action)}"]${keyAttrs.filter((key) => key !== 'action' && el.dataset[key] !== undefined)
      .map((key) => `[data-${toAttr(key)}="${CSS.escape(el.dataset[key])}"]`).join('')}`
  }

  let focusAfter = null
  let focusMainIfLost = false
  let drawerOpener = null
  let lastView = ''
  let clearIntent = false
  let drawerWasOpen = false
  let previousActor = null
  let draftCache = {}
  let sessionChoices = {}
  let appliedAt = null
  let menuOpen = false
  // The Preferences page (8.2.18) is a main-area view the rail's Preferences item opens. It closes when the person goes to another view.
  let prefsOpen = false
  let prefsViewKey = null
  const viewKeyOf = (state) => state.atlasChallenge?.id || state.hostView || `${state.role}/${state.route}`
  // Below 768px a module that declares mobile cards gets the mobile shell (8.2.8); the width decides what is rendered, so no id repeats.
  const narrowQuery = window.matchMedia?.('(max-width: 767.98px)')
  const ui = { focusMain: () => { focusMainIfLost = true }, focusAfter: (selector) => { focusAfter = selector } }

  /** Typed text survives a re-render, so a toast or a status change never wipes a half-written reason. */
  const readDrafts = () => Object.fromEntries([...root.querySelectorAll('textarea[id]')].map((el) => [el.id, el.value]))

  const render = () => {
    const state = store.getState()
    const active = document.activeElement
    const activeSelector = focusAfter || (root.contains(active) ? selectorFor(active) : null)
    // Each ask field keeps its own typed text, selection and caret across a re-render (the compact header, the mobile shell and the ask box at the top of the main column).
    const intentFields = INTENT_IDS.map((id) => root.querySelector(`#${id}`)).filter(Boolean)
    const intentDrafts = Object.fromEntries(intentFields.map((field) => [field.id, { value: clearIntent ? '' : field.value, selection: [field.selectionStart, field.selectionEnd, field.selectionDirection] }]))
    const actor = state.remote ? state.actor?.id : null
    const identityChanged = actor && previousActor && actor !== previousActor
    if (identityChanged) draftCache = {}
    else Object.assign(draftCache, readDrafts())
    const drafts = draftCache
    if (actor) previousActor = actor
    const caret = INTENT_IDS.includes(active?.id) ? active.selectionStart : null
    const fallback = focusMainIfLost
    focusAfter = null
    focusMainIfLost = false
    clearIntent = false

    if (state.displaySync?.status === 'applied' && state.displaySync.at !== appliedAt) {
      appliedAt = state.displaySync.at
      const stored = storePreferences(state.preferences, { institution: institutionPreferences })
      if (stored.ok) sessionChoices = { ...sessionChoices, ...state.preferences }
    }
    applyPreferences({ ...state.preferences, theme: state.theme, language: shellMessages(state).language })
    // The saved theme (colours, radius, density, type scale) goes on top; with nothing saved this removes its tokens and the page is as it was.
    if (editor.editing()) paintTheme(themeProperties(editor.view().theme)); else applySavedTheme(state.preferences)
    const restoreMenu = keepThemeMenuOpen(root)
    const menuWasOpen = Boolean(root.querySelector('#header-menu')?.open)
    const mobileHome = Boolean(narrowQuery?.matches) && hasMobileShell(state, meta)
    if (!mobileHome) menuOpen = false
    if (prefsOpen && viewKeyOf(state) !== prefsViewKey) prefsOpen = false
    if (prefsOpen) editor.sync()
    const compact = mobileHome || !state.hostView
    const tools = mobile.view()
    const preferences = prefsOpen ? { open: true, view: editor.view() } : null
    root.innerHTML = toHtml(html`${renderApp(state, meta, compact ? tools : '', { narrow: mobileHome, menuOpen, preferences })}${compact ? '' : tools}`)
    decorateContainerIds(root, state, meta)
    const menu = root.querySelector('#header-menu')
    if (menu && menuWasOpen) menu.open = true
    mobile.updateControls(root)
    restoreMenu()

    for (const [id, draft] of Object.entries(intentDrafts)) {
      const intent = root.querySelector(`#${id}`)
      if (!intent) continue
      intent.value = identityChanged ? '' : draft.value
      if (!identityChanged) intent.setSelectionRange(...draft.selection)
    }
    for (const [id, value] of Object.entries(drafts)) {
      const field = root.querySelector(`#${CSS.escape(id)}`)
      if (field) field.value = value
    }

    const drawerOpen = Boolean(state.drawer)
    if (drawerOpen && !drawerWasOpen) {
      root.querySelector('#drawer-close')?.focus()
    } else if (activeSelector) {
      const target = root.querySelector(activeSelector)
      if (target) {
        target.focus({ preventScroll: true })
        if (caret !== null && INTENT_IDS.includes(target.id)) target.setSelectionRange(caret, caret)
      } else if (fallback) {
        root.querySelector('#main')?.focus({ preventScroll: true })
      }
    } else if (fallback) {
      root.querySelector('#main')?.focus({ preventScroll: true })
    }

    drawerWasOpen = drawerOpen

    const view = state.atlasChallenge?.id || state.hostView || `${state.role}/${state.route}`
    if (view !== lastView) {
      if (lastView) {
        window.scrollTo(0, 0)
        root.querySelector('#main')?.focus({ preventScroll: true })
      }
      lastView = view
      const desired = `#/${view}`
      if (location.hash !== desired) history.pushState(null, '', desired)
    }
    const challenge = root.querySelector('[data-atlas-challenge]')
    if (challenge) {
      challenge.addEventListener('cancel', event => { event.preventDefault(); focusAfter = '[data-action="atlas-auth-retry"]'; store.cancelAtlasKey() })
      challenge.showModal()
      ;(root.querySelector('#atlas-auth-error') || root.querySelector('#atlas-secret-key:not(:disabled)'))?.focus()
    }
  }

  const mobile = createMobileController({ store, onChange: render, installable: typeof __HIGHERED_INSTALLABLE__ !== 'undefined' && __HIGHERED_INSTALLABLE__, production: Boolean(import.meta.env?.PROD), base: import.meta.env?.BASE_URL || '/' })

  const applyHash = () => {
    const [role, route] = location.hash.replace(/^#\/?/, '').split('/')
    if ((meta.hostViews || []).some((view) => view.id === role)) {
      if (store.getState().hostView !== role) store.openHostView(role)
      return
    }
    if (!meta.routes[role]) return
    if (store.getState().hostView) store.setRole(role)
    if (store.getState().role !== role) store.setRole(role)
    if (route === 'preferences') { if (!prefsOpen) openPreferences(store); return }
    if (route && meta.routes[role].some((item) => item.id === route) && store.getState().route !== route) store.navigate(route)
  }

  /** The shared menu's choice is saved through shared-personalization for every surface. */
  const choosePreferences = patch => {
    const choices = { ...sessionChoices, ...patch }
    const result = storePreferences(choices, { institution: institutionPreferences })
    if (!result.ok) return false
    sessionChoices = choices
    store.setPreferences(result.preferences)
    return true
  }
  const editor = createThemeEditor({ read: () => store.getState().preferences, save: (fields) => choosePreferences(fields) })
  const openPreferences = (s) => { s.loadFaceUnlock?.(); prefsOpen = true; prefsViewKey = viewKeyOf(s.getState()); window.scrollTo(0, 0); focusAfter = '#prefs-h'; render() }
  const chooseTheme = id => choosePreferences({ theme: id })

  const shellClicks = {
    'atlas-auth-retry': s => s.requestAtlasKey(),
    'atlas-auth-cancel': s => { focusAfter = '[data-action="atlas-auth-retry"]'; s.cancelAtlasKey() },
    // The old per-role Preferences route (8.2.62) is the single Preferences page now, so a link or button that names it still works.
    navigate: (s, el) => { if (el.dataset.route === 'preferences') return openPreferences(s); const wasOpen = prefsOpen; prefsOpen = false; s.navigate(el.dataset.route); if (wasOpen) { focusMainIfLost = true; render() } },
    'open-preferences': (s) => openPreferences(s),
    'theme-preset': (_s, el) => { focusAfter = selectorFor(el); editor.choosePreset(el.dataset.id); render() },
    'theme-lucky': (_s, el) => { focusAfter = selectorFor(el); editor.lucky(); render() },
    'theme-undo': (_s, el) => { focusAfter = selectorFor(el); editor.undo(); render() },
    'theme-reset': (_s, el) => { focusAfter = selectorFor(el); editor.reset(); render() },
    // A draft for the Ask box: the words are put in the box and it takes focus; nothing is sent until the person sends it.
    'ask-fill': (_s, el) => {
      const field = INTENT_IDS.map((id) => root.querySelector(`#${id}`)).find((node) => node && node.offsetParent !== null) ?? INTENT_IDS.map((id) => root.querySelector(`#${id}`)).find(Boolean)
      if (!field) return
      field.value = String(el.dataset.text ?? '').slice(0, 280)
      window.scrollTo(0, 0)
      field.focus()
      field.setSelectionRange(field.value.length, field.value.length)
    },
    'ask-preset': (s, el) => {
      // An option pill from What can I do? hands over the ask it was drawn from; the host runs it only while that ask is still permitted.
      if (el.dataset.askId) { focusAfter = `#${ASK_ANSWER_ID}`; window.scrollTo(0, 0); return s.ask(el.dataset.text, { module: el.dataset.askModule, role: el.dataset.askRole, ask: el.dataset.askId }) }
      // A lead pill (What can I do?, About this page) is the same ask as typing it; its answer takes focus.
      if (el.closest('.ask-first__lead')) focusAfter = `#${ASK_ANSWER_ID}`
      // A mobile card's ask carries the card context; the host accepts it only when it is one of the role's own cards.
      const card = el.closest('[data-card-id]')
      if (!card) return s.ask(el.dataset.text)
      window.scrollTo(0, 0)
      return s.ask(el.dataset.text, { module: card.dataset.cardModule, role: card.dataset.cardRole, card: card.dataset.cardId, route: card.dataset.cardRoute })
    },
    // The answer and change boxes (8.2.21). Explain, the confirm panel and the feedback note are shown in place and change nothing.
    'box-explain': (_s, el) => {
      const target = root.querySelector(`#${CSS.escape(el.getAttribute('aria-controls'))}`)
      const open = el.getAttribute('aria-expanded') !== 'true'
      el.setAttribute('aria-expanded', String(open))
      if (target) target.hidden = !open
    },
    // Run it on a change box only opens the confirm panel; the proposal is asked for by the confirm button (ask-preset), never by Run it.
    'box-run': (_s, el) => {
      const panel = root.querySelector(`#${CSS.escape(el.getAttribute('aria-controls'))}`)
      if (!panel) return
      el.setAttribute('aria-expanded', 'true')
      panel.hidden = false
      panel.querySelector('button')?.focus()
    },
    'box-cancel': (_s, el) => {
      const panel = el.closest('.ds-box__confirm')
      if (!panel) return
      panel.hidden = true
      const run = root.querySelector(`[aria-controls="${CSS.escape(panel.id)}"]`)
      run?.setAttribute('aria-expanded', 'false')
      run?.focus()
    },
    // This should be different opens the feedback launcher when the host installed one; otherwise it says so beside the box.
    'box-different': (_s, el) => {
      const launcher = root.ownerDocument.getElementById('highered-feedback-launcher')?.shadowRoot?.querySelector('button')
      if (launcher) return launcher.click()
      const status = el.closest('.ds-box')?.querySelector('.ds-box__status')
      if (status) status.textContent = el.dataset.unavailable || ''
    },
    'toggle-menu': (_s, el) => {
      const menu = root.querySelector(`#${CSS.escape(el.getAttribute('aria-controls'))}`)
      menuOpen = el.getAttribute('aria-expanded') !== 'true'
      el.setAttribute('aria-expanded', String(menuOpen))
      if (menu) menu.hidden = !menuOpen
      if (menuOpen) menu?.querySelector('button, select, input, a')?.focus()
    },
    'copy-runtime-id': async (_s, el) => { await copyToClipboard(el.dataset.text) },
    'copy-container-id': async (s, el) => { if (await copyToClipboard(el.dataset.text)) announceCopied(root, s.getState(), el.dataset.text) },
    'dismiss-answer': (s) => s.dismissAnswer(),
    'open-drawer': (s, el) => { drawerOpener = selectorFor(el); s.openDrawer(el.dataset.topic, el.dataset.ref || null) },
    'close-drawer': (s) => { focusAfter = drawerOpener; s.closeDrawer() },
    'verify-ledger': (s) => s.verifyLedger(),
    'resume-session': (s) => s.resumeSession(),
    'inject-fault': (s) => { focusMainIfLost = true; s.injectFault() },
    reset: (s) => { lastView = ''; s.reset() },
  }
  const clicks = { ...shellClicks, ...meta.bindings.click }
  const changes = {
    role: (s, el) => (el.value.startsWith('view:') ? s.openHostView(el.value.slice('view:'.length)) : s.setRole(el.value)),
    theme: (s, el) => chooseTheme(el.value),
    language: (s, el) => choosePreferences({ language: el.value }),
    'text-size': (s, el) => choosePreferences({ textSize: Number(el.value) }),
    'reduced-motion': (s, el) => choosePreferences({ reducedMotion: el.checked }),
    'debug-mode': (s, el) => s.setDebugMode?.(el.checked),
    'uat-mode': (s, el) => s.setUatMode?.(el.checked),
    ...meta.bindings.change,
  }
  const submits = meta.bindings.submit
  const pointerDowns = meta.bindings.pointerdown || {}
  const pointerMoves = meta.bindings.pointermove || {}
  const pointerUps = meta.bindings.pointerup || {}

  root.addEventListener('click', (event) => {
    if (!mobile.allowEvent(event)) return
    const el = event.target.closest('[data-action]')
    if (!el || !root.contains(el)) return
    if (el.closest('#mobile-menu') && ['navigate', 'open-drawer', 'reset', 'open-preferences'].includes(el.dataset.action)) { menuOpen = false; focusAfter = '#main' }
    const menu = el.closest('#header-menu')
    if (menu && ['navigate', 'open-drawer', 'api-refresh', 'api-reconcile', 'reset', 'open-preferences'].includes(el.dataset.action)) {
      menu.open = false
      focusAfter = '#main'
    }
    clicks[el.dataset.action]?.(store, el, ui)
  })

  /** A theme token being dragged or typed: preview it on the page at once; it is saved (if it passes contrast) when the edit ends. */
  const tokenValue = (token, raw) => (token === 'radius' ? RADII[Number(raw)] : token === 'scale' ? Number(raw) : raw)
  root.addEventListener('input', (event) => {
    if (!mobile.allowEvent(event)) return
    const el = event.target.closest?.('[data-theme-token]')
    if (!el || !root.contains(el)) return
    const token = el.dataset.themeToken
    const view = editor.preview({ [token]: tokenValue(token, el.value) })
    const state = store.getState()
    paintTheme(themeProperties(view.theme))
    const outputs = liveOutputs(state, view.theme)
    if (['accent', 'bg', 'panel', 'text'].includes(token)) root.querySelector(`#hex-${token}`).textContent = el.value
    if (token === 'radius') root.querySelector('#out-radius').textContent = outputs.radius
    if (token === 'scale') root.querySelector('#out-scale').textContent = outputs.scale
    const box = root.querySelector('#theme-contrast')
    if (box) { box.className = `theme-contrast ${view.check.ok ? 'ok' : 'warn'}`; box.innerHTML = toHtml(renderContrastBody(state, view)) }
    const notice = root.querySelector('#theme-notice')
    if (notice) notice.textContent = ''
  })
  root.addEventListener('change', (event) => {
    if (!mobile.allowEvent(event)) return
    const token = event.target.closest?.('[data-theme-token]')
    if (token && root.contains(token)) { focusAfter = selectorFor(token); editor.commit(); render(); return }
  })

  root.addEventListener('change', (event) => {
    if (!mobile.allowEvent(event)) return
    const el = event.target.closest('[data-change]')
    if (!el) return
    if (el.dataset.change === 'role' && el.closest('#header-menu')) {
      el.closest('#header-menu').open = false
      focusAfter = '#main'
    }
    changes[el.dataset.change]?.(store, el, ui)
  })

  root.addEventListener('submit', (event) => {
    if (!mobile.allowEvent(event)) return
    const form = event.target.closest('form[data-form]')
    if (!form) return
    event.preventDefault()
    const kind = form.dataset.form
    if (kind === 'atlas-key') { const field = form.elements.secretKey; const key = field.value; field.value = ''; void store.signInAtlasKey(key); return }
    if (kind === 'ask') {
      const text = form.elements.utterance.value
      clearIntent = text.trim().length > 0
      store.ask(text)
      return
    }
    focusAfter = form.id ? `#${CSS.escape(form.id)}` : null
    focusMainIfLost = true
    submits[kind]?.(store, form, event, ui)
  })

  root.addEventListener('pointerdown', (event) => {
    if (!mobile.allowEvent(event)) return
    const el = event.target.closest('[data-pointerdown]')
    if (!el || !root.contains(el)) return
    pointerDowns[el.dataset.pointerdown]?.(store, el, event, ui)
  })

  root.addEventListener('pointermove', (event) => {
    if (!mobile.allowEvent(event)) return
    const el = event.target.closest('[data-pointermove]')
    if (!el || !root.contains(el)) return
    pointerMoves[el.dataset.pointermove]?.(store, el, event, ui)
  })

  root.addEventListener('pointerup', (event) => {
    if (!mobile.allowEvent(event)) return
    const el = event.target.closest('[data-pointerup]')
    if (!el || !root.contains(el)) return
    pointerUps[el.dataset.pointerup]?.(store, el, event, ui)
  })

  document.addEventListener('pointerdown', (event) => {
    const menu = root.querySelector('#header-menu[open], #theme-menu[open]')
    if (menu?.open && !menu.contains(event.target)) {
      menu.open = false
      menu.querySelector('summary').focus({ preventScroll: true })
    }
  })

  document.addEventListener('keydown', (event) => {
    const menu = root.querySelector('#header-menu[open], #theme-menu[open]')
    if (event.key === 'Escape' && menu?.open) {
      menu.open = false
      menu.querySelector('summary').focus({ preventScroll: true })
      event.preventDefault()
      return
    }
    if (event.key === 'Escape' && menuOpen && root.querySelector('#mobile-menu')) {
      const toggle = root.querySelector('.ds-mobile__menu-toggle')
      menuOpen = false
      toggle.setAttribute('aria-expanded', 'false')
      root.querySelector('#mobile-menu').hidden = true
      toggle.focus({ preventScroll: true })
      event.preventDefault()
      return
    }
    if (event.key === 'Escape' && store.getState().drawer) {
      focusAfter = drawerOpener
      store.closeDrawer()
    }
  })

  window.addEventListener('storage', (event) => {
    if (event.key === GLOBAL_THEME_STORAGE_KEY || event.key === PREFERENCES_STORAGE_KEY || event.key === null) {
      sessionChoices = {}
      store.setPreferences(readPreferences({ institution: institutionPreferences }))
    }
  })

  store.subscribe(render)
  narrowQuery?.addEventListener?.('change', render)
  window.addEventListener('popstate', applyHash)
  applyHash()
  render()
  mobile.start()
  const checkAtlasSession = () => { if (document.visibilityState !== 'hidden') void store.verifyAtlasSession?.() }
  const atlasSessionTimer = setInterval(checkAtlasSession, 30000)
  document.addEventListener('visibilitychange', checkAtlasSession)
  return { stop: () => { mobile.stop(); narrowQuery?.removeEventListener?.('change', render); clearInterval(atlasSessionTimer); document.removeEventListener('visibilitychange', checkAtlasSession) } }
}

/** Runs a set of modules in the page: one module alone, or the whole pilot. */
/** The kernel's default look is the approved prototype's Midnight (8.2.18). An institution's own theme and a person's saved choice both win over it. */
export const KERNEL_DEFAULT_THEME = 'midnight'
export const bootstrap = ({ modules, tour, hostViews = [], institutionPreferences: institution = {}, platformUrl = import.meta.env.VITE_PLATFORM_API_URL, root = document.querySelector('#app') }) => {
  const institutionPreferences = { theme: KERNEL_DEFAULT_THEME, ...institution }
  const preferences = readPreferences({ institution: institutionPreferences })
  const store = createHost({ modules, tour, hostViews, theme: preferences.theme, preferences, platform: { displayProfile: true, signInRedirect: browserSignInRedirect(), online: navigator.onLine !== false, locale: preferences.locale, url: platformUrl, returnPath: location.pathname + location.hash, development: import.meta.env.DEV, devToken: import.meta.env.DEV ? import.meta.env.VITE_PLATFORM_DEV_TOKEN : undefined } })
  mountHost({ root, store, institutionPreferences })
  return store
}
