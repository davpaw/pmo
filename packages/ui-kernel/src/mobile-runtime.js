import { html } from '@highered/shared-ui'
import { mobileMessage, checkedAt } from './mobile-copy.js'

/** Browser-only installation state. No records, credentials, decisions or drafts are persisted. */
export const createMobileController = ({ store, onChange, windowObject = globalThis.window, documentObject = globalThis.document, installable = false, production = false, base = '/' }) => {
  const navigator = windowObject.navigator
  const locale = () => store.getState().preferences?.language || navigator.language || documentObject.documentElement.lang || 'en'
  const state = { online: navigator.onLine !== false, prompt: null, ready: false, failed: false, update: false, installed: Boolean(navigator.standalone || windowObject.matchMedia?.('(display-mode: standalone)').matches) }
  const subscriptions = []
  let wasHidden = documentObject.visibilityState === 'hidden'
  const listen = (target, event, handler) => { target?.addEventListener?.(event, handler); subscriptions.push(() => target?.removeEventListener?.(event, handler)) }
  const update = (patch) => { Object.assign(state, patch); onChange() }
  const connection = () => { const online = navigator.onLine !== false; state.online = online; store.setConnection?.(online); onChange() }
  return {
    state,
    start() {
      listen(windowObject, 'online', connection); listen(windowObject, 'offline', connection)
      const resume = () => { connection(); store.requireRecordRefresh?.(); onChange() }
      listen(windowObject, 'pageshow', (event) => { if (event.persisted) resume() })
      listen(documentObject, 'visibilitychange', () => { if (documentObject.visibilityState === 'hidden') wasHidden = true; else if (wasHidden && documentObject.visibilityState === 'visible') { wasHidden = false; resume() } })
      connection()
      if (!installable) return
      listen(windowObject, 'beforeinstallprompt', (event) => { event.preventDefault(); update({ prompt: event }) })
      listen(windowObject, 'appinstalled', () => update({ installed: true, prompt: null }))
      if (!production) return
      if (!windowObject.isSecureContext || !navigator.serviceWorker) { update({ failed: true }); return }
      navigator.serviceWorker.register(`${base}service-worker.js`, { scope: base, updateViaCache: 'none' }).then((registration) => {
        const check = () => { if (registration.waiting && navigator.serviceWorker.controller) update({ update: true }) }
        check()
        const watch = (worker) => { if (!worker) return; const changed = () => { check(); if (worker.state === 'redundant' && !registration.active) update({ failed: true }) }; listen(worker, 'statechange', changed); changed() }
        watch(registration.installing)
        listen(registration, 'updatefound', () => watch(registration.installing))
        return navigator.serviceWorker.ready.then(() => update({ ready: true }))
      }).catch(() => update({ failed: true }))
    },
    stop() { subscriptions.splice(0).forEach((remove) => remove()) },
    async install() { const prompt = state.prompt; if (!prompt) return; update({ prompt: null }); try { await prompt.prompt(); await prompt.userChoice } catch { update({ failed: true }) } },
    view() {
      return html`<aside class="mobile-status" aria-label="${mobileMessage('install', locale())}">
        ${!state.online && !store.getState().remote ? html`<p role="status">${mobileMessage('demoOffline', locale())}</p>` : ''}
        ${installable && !state.installed ? html`<details><summary>${mobileMessage('install', locale())}</summary><p>${mobileMessage('instructions', locale())}</p>${state.prompt ? html`<button type="button" class="btn" data-action="mobile-install">${mobileMessage('install', locale())}</button>` : ''}</details>` : ''}
        ${state.ready ? html`<p>${mobileMessage('ready', locale())}</p>` : ''}
        ${state.failed ? html`<p role="status">${mobileMessage('unavailable', locale())}</p>` : ''}
        ${state.update ? html`<p role="status">${mobileMessage('update', locale())}</p>` : ''}
      </aside>`
    },
    updateControls(root) {
      const current = store.getState()
      const available = state.online && (!current.remote || (!current.connection?.needsRefresh && !current.connection?.uncertain && !current.busy))
      if (available) return
      for (const button of root.querySelectorAll('button')) {
        const action = button.dataset.action
        if (['navigate', 'open-drawer', 'close-drawer', 'dismiss-answer', 'mobile-install', ...(state.online && !current.busy ? ['api-refresh', 'api-reconcile'] : [])].includes(action)) continue
        if (button.closest('form[data-form]') || action) button.disabled = true
      }
    },
    allowEvent(event) {
      const current = store.getState()
      if (state.online && (!current.remote || (!current.connection?.needsRefresh && !current.connection?.uncertain && !current.busy))) return true
      const action = event.target.closest?.('[data-action]')?.dataset.action
      const change = event.target.closest?.('[data-change]')?.dataset.change
      if (event.type === 'click' && (!action || ['navigate', 'open-drawer', 'close-drawer', 'dismiss-answer', 'mobile-install', ...(state.online ? ['api-refresh', 'api-reconcile'] : [])].includes(action))) return true
      if (event.type === 'change' && (!change || ['theme', 'role', 'language', 'text-size', 'reduced-motion'].includes(change))) return true
      event.preventDefault(); event.stopImmediatePropagation(); return false
    },
  }
}


export const renderConnectionStatus = (state) => {
  const connection = state.connection
  if (!connection) return ''
  const locale = state.preferences?.language || state.locale || 'en'
  return html`<section class="connection-status" aria-label="${mobileMessage('refresh', locale)}">
    ${!connection.online ? html`<p role="status">${mobileMessage('offline', locale)}</p>` : connection.needsRefresh ? html`<p role="status">${mobileMessage('refreshNeeded', locale)}</p>` : ''}
    ${connection.uncertain ? html`<p role="alert">${mobileMessage('uncertain', locale)}</p>` : ''}
    ${state.busy ? html`<p role="status">${mobileMessage('busy', locale)}</p>` : ''}
    ${connection.lastCheckedAt ? html`<p class="muted">${mobileMessage('refreshed', locale, { time: checkedAt(connection.lastCheckedAt, state.preferences?.locale || state.locale, state.preferences?.timeZone) })}</p>` : ''}
    ${connection.online && !state.busy && connection.uncertain && !connection.needsRefresh ? html`<button type="button" class="btn" data-action="api-reconcile">${mobileMessage('reconcile', locale)}</button>` : ''}
  </section>`
}
