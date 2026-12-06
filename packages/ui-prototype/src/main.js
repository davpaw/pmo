import { installSurfaceFeedback } from './feedback.js'
import '@highered/shared-ui/theme-menu.css'
import './style.css'
import { GLOBAL_THEME_STORAGE_KEY, readGlobalTheme, storeGlobalTheme } from '@highered/shared-personalization'
import { keepThemeMenuOpen, toHtml } from '@highered/shared-ui'
import { ROLES, ROUTES } from './data.js'
import { createPilotStore } from './store.js'
import { renderApp } from './views.js'
import { installFrozenBanner } from './frozen-banner.js'

const root = document.querySelector('#app')
installFrozenBanner()
const store = createPilotStore({ theme: readGlobalTheme() || 'daylight' })

const KEY_ATTRS = ['action', 'scope', 'option', 'id', 'route', 'role', 'text', 'topic', 'ref', 'field', 'item', 'mode', 'step', 'channel']
const toAttr = (key) => key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)

/** A selector that finds the same control again after the DOM is rebuilt. */
const selectorFor = (el) => {
  if (!el?.dataset?.action) return el?.id ? `#${CSS.escape(el.id)}` : null
  return `[data-action="${CSS.escape(el.dataset.action)}"]${KEY_ATTRS.filter((key) => key !== 'action' && el.dataset[key] !== undefined)
    .map((key) => `[data-${toAttr(key)}="${CSS.escape(el.dataset[key])}"]`).join('')}`
}

let focusAfter = null
let focusMainIfLost = false
let drawerOpener = null
let lastView = ''
let clearIntent = false
let drawerWasOpen = false

/** Typed text survives a re-render, so a toast or a status change never wipes a half-written reason. */
const readDrafts = () => Object.fromEntries([...root.querySelectorAll('textarea[id]')].map((el) => [el.id, el.value]))

const render = () => {
  const state = store.getState()
  const active = document.activeElement
  const activeSelector = focusAfter || (root.contains(active) ? selectorFor(active) : null)
  const intentValue = clearIntent ? '' : root.querySelector('#intent-input')?.value || ''
  const drafts = readDrafts()
  const caret = active?.id === 'intent-input' ? active.selectionStart : null
  const fallback = focusMainIfLost
  focusAfter = null
  focusMainIfLost = false
  clearIntent = false

  document.documentElement.setAttribute('data-theme', state.theme)
  const restoreMenu = keepThemeMenuOpen(root)
  root.innerHTML = toHtml(renderApp(state))
  restoreMenu()

  const intent = root.querySelector('#intent-input')
  if (intent) intent.value = intentValue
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
      if (caret !== null && target.id === 'intent-input') target.setSelectionRange(caret, caret)
    } else if (fallback) {
      root.querySelector('#main')?.focus({ preventScroll: true })
    }
  } else if (fallback) {
    root.querySelector('#main')?.focus({ preventScroll: true })
  }

  drawerWasOpen = drawerOpen

  const view = `${state.role}/${state.route}`
  if (view !== lastView) {
    if (lastView) {
      window.scrollTo(0, 0)
      root.querySelector('#main')?.focus({ preventScroll: true })
    }
    lastView = view
    const desired = `#/${view}`
    if (location.hash !== desired) history.pushState(null, '', desired)
  }
}

const applyHash = () => {
  const [role, route] = location.hash.replace(/^#\/?/, '').split('/')
  if (!ROLES[role]) return
  if (store.getState().role !== role) store.setRole(role)
  if (route && ROUTES[role].some((item) => item.id === route) && store.getState().route !== route) store.navigate(route)
}

/** The shared menu's choice is saved through shared-personalization for every surface. */
const chooseTheme = (id) => {
  if (store.setTheme(id).ok) storeGlobalTheme(id)
}

root.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action]')
  if (!el || !root.contains(el)) return
  const { action } = el.dataset
  switch (action) {
    case 'navigate': store.navigate(el.dataset.route); break
    case 'ask-preset': store.ask(el.dataset.text); break
    case 'grant-and-ask':
      if (!store.getState().consent[el.dataset.scope]) store.toggleConsent(el.dataset.scope)
      store.ask(el.dataset.text)
      break
    case 'toggle-consent': store.toggleConsent(el.dataset.scope); break
    case 'dismiss-answer': store.dismissAnswer(); break
    case 'open-drawer': drawerOpener = selectorFor(el); store.openDrawer(el.dataset.topic, el.dataset.ref || null); break
    case 'close-drawer': focusAfter = drawerOpener; store.closeDrawer(); break
    case 'choose-option': store.chooseOption(el.dataset.option); break
    case 'withdraw': store.withdrawRequest(el.dataset.id); break
    case 'select-proposal': store.selectProposal(el.dataset.id); break
    case 'simulate-draft': store.simulateDraft(el.dataset.id); break
    case 'submit-draft': focusMainIfLost = true; store.submitDraft(el.dataset.id); break
    case 'publish-draft': focusMainIfLost = true; store.publishDraft(el.dataset.id); break
    case 'verify-ledger': store.verifyLedger(); break
    case 'preview-retention': store.previewRetention(); break
    case 'inject-fault': focusMainIfLost = true; store.injectFault(); break
    case 'propose-intervention': store.proposeIntervention(el.dataset.id); break
    case 'submit-application': store.submitApplication(); break
    case 'upload-item': store.uploadItem(el.dataset.item); break
    case 'accept-offer': store.acceptOffer(); break
    case 'decline-offer': store.declineOffer(); break
    case 'respond-aid': store.respondAid(el.dataset.mode); break
    case 'complete-step': store.completeStep(el.dataset.step); break
    case 'register': focusMainIfLost = true; store.register(el.dataset.option); break
    case 'toggle-notice': store.setNoticePref(el.dataset.channel, el.getAttribute('aria-checked') !== 'true'); break
    case 'read-notices': store.markNoticesRead(); break
    case 'select-application': store.selectApplication(el.dataset.id); break
    case 'reset': lastView = ''; store.reset(); break
    default: break
  }
})

root.addEventListener('change', (event) => {
  const el = event.target.closest('[data-change]')
  if (!el) return
  switch (el.dataset.change) {
    case 'role': store.setRole(el.value); break
    case 'theme': chooseTheme(el.value); break
    case 'audit-filter': store.setAuditFilter(el.value); break
    case 'scenario': store.setScenario(el.dataset.field, el.value); break
    default: break
  }
})

root.addEventListener('submit', (event) => {
  const form = event.target.closest('form[data-form]')
  if (!form) return
  event.preventDefault()
  const kind = form.dataset.form
  if (kind === 'ask') {
    const text = form.elements.utterance.value
    clearIntent = text.trim().length > 0
    store.ask(text)
    return
  }
  focusAfter = form.id ? `#${CSS.escape(form.id)}` : null
  focusMainIfLost = true
  if (kind === 'decide') store.decide(form.dataset.id, event.submitter?.value, form.elements.reason.value)
  else if (kind === 'new-draft') store.createDraft(form.dataset.id, form.elements.value.value)
  else if (kind === 'draft-value') store.setDraftValue(form.dataset.id, form.elements.value.value)
  else if (kind === 'review') store.reviewDraft(form.dataset.id, event.submitter?.value, form.elements.note.value)
  else if (kind === 'recover') store.recover(form.elements.reason.value)
  else if (kind === 'application-decision') store.decideApplication(form.dataset.id, event.submitter?.value, form.elements.reason.value)
  else if (kind === 'aid-release') store.releaseAid(form.dataset.id, event.submitter?.value, form.elements.note.value)
  else if (kind === 'clear-hold') store.clearHold(form.dataset.id, form.dataset.hold, form.elements.reason.value)
})

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && store.getState().drawer) {
    focusAfter = drawerOpener
    store.closeDrawer()
  }
})

window.addEventListener('storage', (event) => {
  if (event.key === GLOBAL_THEME_STORAGE_KEY) store.setTheme(readGlobalTheme() || 'daylight')
})

store.subscribe(render)
window.addEventListener('popstate', applyHash)
applyHash()
render()

// The hosting page supplies endpoint and the reviewer credential for this audience.
installSurfaceFeedback()
