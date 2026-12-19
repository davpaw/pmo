import { button, html } from '@highered/shared-ui'
import { mobileMessage, checkedAt } from './mobile-copy.js'

/** Browser-only installation state. No records, credentials, decisions or drafts are persisted. */
export const createMobileController = ({ store, onChange, windowObject = globalThis.window, documentObject = globalThis.document, installable = false, production = false, base = '/' }) => {
  const navigator = windowObject.navigator
  const locale = () => store.getState().preferences?.language || navigator.language || documentObject.documentElement.lang || 'en'
  const state = { online: navigator.onLine !== false, ready: false, failed: false, update: false }
  const subscriptions = []
  let wasHidden = documentObject.visibilityState === 'hidden'
  const listen = (target, event, handler) => { target?.addEventListener?.(event, handler); subscriptions.push(() => target?.removeEventListener?.(event, handler)) }
  const update = (patch) => { Object.assign(state, patch); onChange() }
  const connection = () => { const online = navigator.onLine !== false; state.online = online; store.setConnection?.(online); onChange() }
  // Authentication recovers access; stale record and decision guards must not disable its own controls.
  // Log out is one of them (8.2.61): a person on a stale or offline page must still be able to try it, and is told if it fails.
  const authAction = element => ['atlas-auth-cancel', 'atlas-auth-retry', 'log-out'].includes(element.closest?.('[data-action]')?.dataset.action)
  const authForm = (element, current) => current.atlasChallenge?.open && element.closest?.('form[data-form="atlas-key"]')
  return {
    state,
    start() {
      listen(windowObject, 'online', connection); listen(windowObject, 'offline', connection)
      // Coming back to a hidden page marks its records stale, then refreshes them itself (8.2.60), exactly as the Refresh button does,
      // so the person never has to press it. It does not refresh when a change was in flight (the outcome is unknown and needs the
      // person to reconcile it), when offline, or in the Atlas key flow, which has its own session check. If the refresh fails the
      // stale notice and the Refresh button stay.
      const resume = () => {
        connection(); store.requireRecordRefresh?.(); onChange()
        const now = store.getState()
        if (now.connection?.online && !now.connection?.uncertain && !now.atlasChallenge && !now.atlasAuthenticated) store.resumeSession?.()
      }
      listen(windowObject, 'pageshow', (event) => { if (event.persisted) resume() })
      listen(documentObject, 'visibilitychange', () => { if (documentObject.visibilityState === 'hidden') wasHidden = true; else if (wasHidden && documentObject.visibilityState === 'visible') { wasHidden = false; resume() } })
      connection()
      if (!installable) return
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
    view() {
      return html`<aside class="mobile-status" aria-label="${mobileMessage('status', locale())}">
        ${!state.online && !store.getState().remote ? html`<p role="status">${mobileMessage('demoOffline', locale())}</p>` : ''}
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
        if (authAction(button) || (state.online && authForm(button, current))) continue
        const action = button.dataset.action
        if (['navigate', 'toggle-menu', 'open-drawer', 'close-drawer', 'dismiss-answer', ...(state.online && !current.busy ? ['api-refresh', 'api-reconcile'] : [])].includes(action)) continue
        if (button.closest('form[data-form]') || action) button.disabled = true
      }
    },
    allowEvent(event) {
      const current = store.getState()
      if (authAction(event.target)) return true
      if (authForm(event.target, current)) {
        if (state.online && current.atlasChallenge.status === 'idle') return true
        event.preventDefault(); event.stopImmediatePropagation(); return false
      }
      if (state.online && (!current.remote || (!current.connection?.needsRefresh && !current.connection?.uncertain && !current.busy))) return true
      const action = event.target.closest?.('[data-action]')?.dataset.action
      const change = event.target.closest?.('[data-change]')?.dataset.change
      if (event.type === 'click' && (!action || ['navigate', 'toggle-menu', 'open-drawer', 'close-drawer', 'dismiss-answer', ...(state.online ? ['api-refresh', 'api-reconcile'] : [])].includes(action))) return true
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
    ${connection.online && !state.busy && connection.uncertain && !connection.needsRefresh ? html`${button({ label: mobileMessage('reconcile', locale), data: { action: 'api-reconcile' } })}` : ''}
  </section>`
}
