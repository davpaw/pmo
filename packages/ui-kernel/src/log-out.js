import { html } from '@highered/shared-ui'
import { shellMessage as t } from './shell-copy.js'

// The Log out entry (step 8.2.61): a button at the bottom of the rail and in the narrow-screen menu. It is shown only when someone is signed in
// and the host has a login page to return to (a host with a development token has neither a session nor a login page).
export const canLogOut = (state, meta) => Boolean(state.actor?.id && meta?.loginUrl)

/**
 * Where the browser goes after a logout (8.2.65): the `next` the logout answer carries (the college's sign-out address, or the platform's
 * own sign-out page). Only an https address without credentials, or a path on this platform's own origin, is followed; anything else
 * (a script address, a protocol-relative address, a path that escapes) is ignored and the caller goes to the login page.
 */
export const followableNext = (next) => {
  if (typeof next !== 'string' || next.length === 0 || next.length > 2048 || /[\u0000-\u001f\\\s]/.test(next)) return null
  if (next.startsWith('/')) return next.startsWith('//') ? null : next
  try {
    const url = new URL(next)
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : null
  } catch { return null }
}

/** The rail's entry: its own navigation landmark under Preferences, labelled by its text. */
export const renderLogOutLink = (state, meta) => (canLogOut(state, meta) ? html`<nav class="rail-logout-link" aria-label="${t(state, 'logOut')}"><button type="button" class="rail-item" data-action="log-out">${t(state, 'logOut')}</button></nav>` : '')

/** The narrow-screen menu's entry: a plain button, no landmark. */
export const renderLogOutMenuItem = (state, meta) => (canLogOut(state, meta) ? html`<button type="button" class="rail-item" data-action="log-out">${t(state, 'logOut')}</button>` : '')
