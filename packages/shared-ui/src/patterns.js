import { html, raw } from './html.js'
import { escapeHtml } from './escape.js'

/**
 * Layout and control patterns taken from the root demo (docs/DEMO-DESIGN-REFERENCE.md).
 * They are pure render functions over caller-supplied text: no component here carries
 * copy of its own, so labels, formats and wording come from the caller's message
 * catalogue or data dictionary (G-036). Styles are in patterns.css, tokens only (G-011).
 */

const DATA_NAME = /^[a-z][a-z0-9-]*$/
/** `{ route: 'x' }` becomes data-route="x". Names are checked and values escaped. */
const dataAttributes = (data = {}) => raw(Object.entries(data).map(([name, value]) => {
  if (!DATA_NAME.test(name)) throw new TypeError(`Invalid data attribute name: ${name}`)
  return ` data-${name}="${escapeHtml(String(value))}"`
}).join(''))

export const BUTTON_KINDS = Object.freeze(['secondary', 'primary', 'approve', 'decline'])
export const PILL_TONES = Object.freeze(['neutral', 'info', 'ok', 'warn', 'danger'])

/**
 * The one button. `secondary` is the demo's default (1px border, panel colour on hover);
 * `primary` is the filled call to action; `approve` and `decline` keep the demo's coloured outlines.
 */
export const button = ({ label, kind = 'secondary', data = {}, type = 'button', disabled = false, title = '' }) => html`<button type="${type}" class="ds-button ds-button--${BUTTON_KINDS.includes(kind) ? kind : 'secondary'}"${dataAttributes(data)} ${disabled ? raw('disabled') : ''} ${title ? raw(`title="${escapeHtml(title)}"`) : ''}>${label}</button>`

/** Small uppercase label above a title or group heading. */
export const eyebrow = ({ text, as = 'p' }) => {
  const tag = ['p', 'span', 'div'].includes(as) ? as : 'p'
  return raw(`<${tag} class="ds-eyebrow">${escapeHtml(text)}</${tag}>`)
}

/** State or severity as a label. The words always carry the meaning; the tone only reinforces it. */
export const statusPill = ({ label, tone = 'neutral' }) => html`<span class="ds-pill ds-pill--${PILL_TONES.includes(tone) ? tone : 'neutral'}">${label}</span>`

/** A fixed rail beside a fluid main area. Below 768px the rail stacks above the content. */
export const railLayout = ({ railLabel, rail, main, mainId = 'main' }) => html`<div class="ds-shell">
  <aside class="ds-rail" aria-label="${railLabel}">${rail}</aside>
  <main class="ds-main" id="${mainId}" tabindex="-1">${main}</main>
</div>`

/** A strip above the shell for simulation controls: who is signed in, which scenario is running. */
export const demoBar = ({ label, regionLabel = label, controls = [], note = '' }) => html`<div class="ds-demo-bar" role="region" aria-label="${regionLabel}">
  <span class="ds-demo-bar__label">${label}</span>
  ${controls.map(control => html`<span class="ds-demo-bar__control">${control}</span>`)}
  ${note ? html`<span class="ds-demo-bar__note">${note}</span>` : ''}
</div>`

/**
 * "What would you like to do?": one field, a submit button and suggested requests.
 * Submits through `data-form` and suggestions through the kernel's `ask-preset` action.
 */
export const askBox = ({ id = 'ask-input', formKind = 'ask', fieldName = 'utterance', label, placeholder = '', submitLabel, suggestions = [], value = '' }) => html`<form class="ds-ask" data-form="${formKind}">
  <label class="ds-ask__label" for="${id}">${label}</label>
  <div class="ds-ask__row">
    <input class="ds-ask__input" id="${id}" name="${fieldName}" value="${value}" placeholder="${placeholder}" autocomplete="off">
    ${button({ label: submitLabel, kind: 'primary', type: 'submit' })}
  </div>
  ${suggestions.length ? html`<ul class="ds-ask__suggestions">${suggestions.map(text => html`<li>${button({ label: text, data: { action: 'ask-preset', text } })}</li>`)}</ul>` : ''}
</form>`

const sectionBody = section => html`${section.text ? html`<p>${section.text}</p>` : ''}${section.items?.length ? html`<${section.ordered ? 'ol' : 'ul'}>${section.items.map(item => html`<li>${item}</li>`)}</${section.ordered ? 'ol' : 'ul'}>` : ''}`

/**
 * A decision: what is proposed, why, under which policy and with what effect, then the actions.
 * `sections` are `{ title, text?, items?, ordered? }`; `actions` are `{ id, label, kind, disabled?, title? }`
 * and report through `data-decision-action`. Approving needs a reason, so the reason field is part of the card.
 */
export const decisionCard = ({ id, title, ref = '', status = null, flags = [], summary = '', subject = '', attention = false, open = false, detailsLabel, sections = [], reasonLabel, reasonValue = '', actions = [], busy = false }) => html`<article class="ds-decision${attention ? ' ds-decision--attention' : ''}" data-decision-id="${id}" aria-labelledby="${id}-title">
  <header class="ds-decision__head">
    <h4 id="${id}-title">${title}</h4>
    ${ref ? html`<span class="ds-decision__ref">${ref}</span>` : ''}
    ${status ? statusPill(status) : ''}
    ${flags.map(flag => statusPill({ label: flag, tone: 'warn' }))}
  </header>
  ${summary ? html`<p class="ds-decision__summary">${summary}${subject ? html` <span class="ds-decision__subject">${subject}</span>` : ''}</p>` : ''}
  ${sections.length ? html`<details class="ds-decision__details" ${open || attention ? raw('open') : ''}><summary>${detailsLabel}</summary>
    ${sections.map(section => html`<section class="ds-decision__section" aria-label="${section.title}">${eyebrow({ text: section.title })}${sectionBody(section)}</section>`)}
  </details>` : ''}
  <div class="ds-decision__form">
    <label class="ds-decision__reason-label" for="${id}-reason">${reasonLabel}</label>
    <input class="ds-decision__reason" id="${id}-reason" name="reason" value="${reasonValue}" autocomplete="off">
    <div class="ds-decision__actions">${actions.map(action => button({ label: action.label, kind: action.kind, data: { 'decision-action': action.id }, disabled: action.disabled || busy, title: action.title }))}</div>
  </div>
</article>`
