import { html } from '@highered/shared-ui'

export const when = (iso) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

export const OUTCOME = Object.freeze({ pass: ['Pass', 'ok'], 'needs-review': ['Needs review', 'warn'], info: ['Note', 'info'] })

export const chip = (text, tone = 'neutral') => html`<span class="chip chip--${tone}">${text}</span>`

export const renderTimeline = (items) => html`<ol class="timeline">${items.map((item) => html`<li><time datetime="${item.at}">${when(item.at)}</time> ${item.label}</li>`)}</ol>`

export const money = (amount) => `$${amount.toLocaleString('en-US')}`

/** A labelled-by-text progress bar. The number beside it carries the meaning, so it is hidden from assistive tech. */
export const bar = (value, max, tone = '') => html`<span class="bar-track" aria-hidden="true"><span class="bar-fill ${tone}" style="width:${Math.max(2, Math.round((value / max) * 100))}%"></span></span>`

/** The notice every write screen shows while the platform has paused changes. */
export const pausedNote = (state) => state.platform.mode === 'degraded' && html`<p class="notice notice--warn" role="status">Changes are paused because the audit record failed verification. You can still read everything here.</p>`
