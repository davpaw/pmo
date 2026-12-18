import { html, toHtml, createFormatters, button, linkButton } from '@highered/shared-ui'
import { shellMessage as t, shellPreferences } from './shell-copy.js'
import './face-unlock-copy.js'

/**
 * The Face unlock section of the Preferences page (3.4.11). `state.faceUnlock` is { status, passkeys, notice }, kept by the API host:
 * status is idle | loading | ready | failed | disabled. When the platform has no passkeys (disabled) nothing is shown.
 * A device's label is text the person or their browser chose, so it is escaped like any other text.
 */
export const FACE_UNLOCK_ID = 'face-unlock'

export const renderFaceUnlockSection = (state) => {
  const face = state.faceUnlock
  if (!state.remote || !face || face.status === 'disabled') return html``
  const formats = createFormatters(shellPreferences(state))
  const when = (iso) => (iso ? t(state, 'face.lastUsed', { when: toHtml(formats.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' })) }) : t(state, 'face.neverUsed'))
  const notice = face.notice ? html`<p class="theme-notice${face.notice === 'removeFailed' ? ' theme-notice--refused' : ''}" role="${face.notice === 'removeFailed' ? 'alert' : 'status'}">${t(state, `face.${face.notice}`)}</p>` : ''
  const body = face.status === 'failed'
    ? html`<p role="alert">${t(state, 'face.failed')}</p>${button({ label: t(state, 'face.retry'), data: { action: 'face-unlock-load' } })}`
    : face.status !== 'ready' ? html`<p role="status">${t(state, 'face.loading')}</p>`
    : !face.passkeys.length ? html`<p>${t(state, 'face.empty')}</p>`
    : html`<ul class="face-unlock__list" aria-label="${t(state, 'face.listLabel')}">${face.passkeys.map((item) => html`<li class="face-unlock__item"><span class="face-unlock__what"><b>${item.label}</b><small class="muted">${when(item.lastUsedAt)}</small></span>${button({ label: t(state, 'face.remove', { label: item.label }), data: { action: 'face-unlock-remove', id: item.id } })}</li>`)}</ul><p class="muted">${t(state, 'face.removeNote')}</p>`
  const turnOn = face.status === 'ready' && face.turnOnUrl ? html`<div id="face-unlock-turn-on">${linkButton({ label: t(state, 'face.turnOn'), href: face.turnOnUrl })}</div><p class="muted">${t(state, 'face.turnOnNote')}</p>` : ''
  return html`<section class="pref-section face-unlock" id="${FACE_UNLOCK_ID}" aria-labelledby="face-h"><h2 id="face-h" class="eyebrow">${t(state, 'face.title')}</h2><p class="muted">${t(state, 'face.intro')}</p>${body}${turnOn}<div id="face-unlock-notice">${notice}</div></section>`
}
