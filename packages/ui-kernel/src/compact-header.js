import { html, raw } from '@highered/shared-ui'
import { shellMessage as t } from './shell-copy.js'
import { renderStateLabel } from './state-label.js'

/** Presentation only: selecting a header never supplies a role or permission. */
export const hasCompactHeader = (state, meta) => !state.hostView && meta.headerLayouts?.[state.role] === 'compact'

/** The demo-design layout (8.2.5): opt-in per module. The demo shell renders it; the connected host keeps the compact header for it. */
export const hasRailHeader = (state, meta) => !state.hostView && !state.remote && meta.headerLayouts?.[state.role] === 'rail'

/**
 * The mobile shell (8.2.8, 8.2.11) is opt-in: a module that declares `mobile: { cards }` gets it below 768px, on its landing screen.
 * A module without it keeps the compact header or its own layout, so replacing a module never changes mobile.
 * In the connected host it also needs a signed-in person whose roles the module accepts and a module that is not read-only;
 * otherwise the compact header stays, with its sign-in and read-only messages. Presentation only: it supplies no role and no permission.
 */
export const hasMobileShell = (state, meta) => {
  if (state.hostView || !meta.mobile?.[state.role]?.declared || state.route !== meta.mobile[state.role].landing) return false
  if (!state.remote) return true
  const platform = meta.platform?.[state.role]
  return state.identity?.status === 'loaded' && Boolean(state.actor) && !platform?.readOnly && Boolean(platform?.roles?.some((id) => state.actor.roles.includes(id)))
}

export const renderCompactHeader = (state, { menu, placeholder, homeRoute = 'home', disabledReason = '', stateLabel = '' }) => html`<header class="topbar compact-topbar">
  <button type="button" class="compact-logo" data-action="navigate" data-route="${homeRoute}" aria-label="${t(state, 'homeLogo')}"><span class="brand-mark" aria-hidden="true">H</span></button>
  ${renderStateLabel(state, stateLabel)}
  <form class="intent compact-intent" data-form="ask" role="search">
    <label class="sr-only" for="intent-input">${t(state, 'askLabel')}</label>
    <input id="intent-input" name="utterance" type="text" maxlength="280" autocomplete="off" placeholder="${placeholder}" title="${disabledReason || t(state, 'askLabel')}" aria-describedby="${disabledReason ? 'header-request-status' : ''}" ${disabledReason ? raw('disabled') : ''}>
    <button type="submit" class="compact-send" aria-label="${t(state, 'ask')}" title="${t(state, 'ask')}" ${disabledReason ? raw('disabled') : ''}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    ${disabledReason ? html`<span class="sr-only" id="header-request-status">${disabledReason}</span>` : ''}
  </form>
  <details class="header-menu" id="header-menu">
    <summary id="header-menu-toggle" aria-label="${t(state, 'menu')}" aria-controls="header-menu-panel"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></summary>
    <div class="header-menu-panel" id="header-menu-panel">${menu}</div>
  </details>
</header>`
