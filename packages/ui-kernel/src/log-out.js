import { html } from '@highered/shared-ui'
import { shellMessage as t } from './shell-copy.js'

// The Log out entry (step 8.2.61): a button at the bottom of the rail and in the narrow-screen menu. It is shown only when someone is signed in
// and the host has a login page to return to (a host with a development token has neither a session nor a login page).
export const canLogOut = (state, meta) => Boolean(state.actor?.id && meta?.loginUrl)

/** The rail's entry: its own navigation landmark under Preferences, labelled by its text. */
export const renderLogOutLink = (state, meta) => (canLogOut(state, meta) ? html`<nav class="rail-logout-link" aria-label="${t(state, 'logOut')}"><button type="button" class="rail-item" data-action="log-out">${t(state, 'logOut')}</button></nav>` : '')

/** The narrow-screen menu's entry: a plain button, no landmark. */
export const renderLogOutMenuItem = (state, meta) => (canLogOut(state, meta) ? html`<button type="button" class="rail-item" data-action="log-out">${t(state, 'logOut')}</button>` : '')
