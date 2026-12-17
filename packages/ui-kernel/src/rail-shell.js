import { html, raw, toHtml } from '@highered/shared-ui'
import { shellMessage as t } from './shell-copy.js'

/**
 * The frame every desktop screen sits in (8.2.16, approved prototype 8.2.15): a brand bar across the full width, then the left rail.
 * The bar holds the brand and nothing else. The rail holds the institution card, the person card, navigation, session tools and
 * the display choices. Below 768px none of this is shown; the compact header and the mobile shell take over (style.css).
 */

/** HigherEd with "Ed" in the brand red token. Product branding only: no controls, no navigation. */
export const renderBrandBar = (state) => html`<header class="brand-bar" id="brand-bar">
  <span class="brand-mark" aria-hidden="true">H</span><strong class="wordmark">Higher<span class="ed">Ed</span></strong>
</header>`

const initialsOf = (text) => String(text || '').split(/\s+/).filter(Boolean).map((word) => Array.from(word)[0]).slice(0, 2).join('')

/** The institution card: its label, mark and name. */
export const renderPortalCard = (state) => {
  const name = t(state, 'rail.institution')
  const mark = Array.from(String(toHtml(name)).replace(/<[^>]*>/g, '').trim())[0] || ''
  return html`<section class="rail-portal" data-container="institution" aria-label="${t(state, 'rail.portal')}">
    <p class="eyebrow">${t(state, 'rail.portal')}</p>
    <div class="rail-portal__brand"><span class="rail-portal__mark" aria-hidden="true">${mark}</span><strong class="rail-portal__name">${name}</strong></div>
  </section>`
}

/** The person card: initials, name and role. */
export const renderPersonCard = (name, title, secret = false) => html`<div class="rail-person" ${secret ? raw('data-private') : ''} data-container="person"><span class="rail-person__avatar" aria-hidden="true">${initialsOf(name)}</span>
  <p class="rail-who"><span class="rail-who__name">${name}</span>${title ? html`<small>${title}</small>` : ''}</p></div>`
