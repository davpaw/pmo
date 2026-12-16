import { html, createFormatters, toHtml } from '@highered/shared-ui'
import { readPreferences } from '@highered/shared-personalization'
import { shellMessage, sourceText } from './shell-copy.js'

export const when = (iso, preferences = readPreferences()) => toHtml(createFormatters(preferences).dateTime(iso, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))

export const OUTCOME = Object.freeze({ pass: [sourceText('outcomePass'), 'ok'], 'needs-review': [sourceText('outcomeReview'), 'warn'], info: [sourceText('outcomeNote'), 'info'] })

export const chip = (text, tone = 'neutral', preferences = readPreferences()) => {
  const key = ['outcomePass', 'outcomeReview', 'outcomeNote'].find(key => sourceText(key) === text)
  const shared = ['neutral', 'info', 'ok', 'warn', 'danger'].includes(tone) ? tone : 'neutral'
  // The shared status pill shape plus the kernel's long-standing chip names, so existing selectors keep matching.
  return html`<span class="ds-pill ds-pill--${shared} chip chip--${shared}">${key ? shellMessage(preferences, key) : text}</span>`
}

export const renderTimeline = (items, preferences = readPreferences()) => html`<ol class="timeline">${items.map((item) => html`<li><time datetime="${item.at}">${when(item.at, preferences)}</time> ${item.label}</li>`)}</ol>`

export const money = (amount, preferences = readPreferences(), currency = 'USD') => toHtml(createFormatters(preferences).currency(amount, currency, { minimumFractionDigits: 0, maximumFractionDigits: 20 }))

/** A labelled-by-text progress bar. The number beside it carries the meaning, so it is hidden from assistive tech. */
export const bar = (value, max, tone = '') => html`<span class="bar-track" aria-hidden="true"><span class="bar-fill ${tone}" style="width:${Math.max(2, Math.round((value / max) * 100))}%"></span></span>`

/** The notice every write screen shows while the platform has paused changes. */
export const pausedNote = (state) => state.platform.mode === 'degraded' && html`<p class="notice notice--warn" role="status">${shellMessage(state, 'pausedNote')}</p>`
