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
export const button = ({ label, kind = 'secondary', data = {}, type = 'button', disabled = false, title = '', name = '', value = '' }) => html`<button type="${type}" class="ds-button ds-button--${BUTTON_KINDS.includes(kind) ? kind : 'secondary'}"${dataAttributes(data)}${name ? raw(` name="${escapeHtml(name)}" value="${escapeHtml(value)}"`) : ''} ${disabled ? raw('disabled') : ''} ${title ? raw(`title="${escapeHtml(title)}"`) : ''}>${label}</button>`

/** Input with native type-ahead suggestions and an optional AI assist trigger. */
export const lookupInput = ({ id, name, value = '', placeholder = '', required = false, maxlength = '', minlength = '', options = [], autocomplete = 'on', aiPrompt = '', aiLabel = '', ariaInvalid = false, ariaDescribedBy = '' }) => {
  const items = [...new Set((Array.isArray(options) ? options : []).map((item) => String(item ?? '').trim()).filter(Boolean))]
  const listId = `${id}-lookup`
  return html`<div class="ds-lookup">${raw(`<input id="${escapeHtml(id)}" name="${escapeHtml(name)}" value="${escapeHtml(String(value ?? ''))}" placeholder="${escapeHtml(String(placeholder ?? ''))}"${required ? ' required' : ''}${maxlength ? ` maxlength="${Number(maxlength)}"` : ''}${minlength ? ` minlength="${Number(minlength)}"` : ''}${items.length ? ` list="${escapeHtml(listId)}"` : ''} autocomplete="${escapeHtml(String(autocomplete || 'on'))}"${ariaInvalid ? ' aria-invalid="true"' : ''}${ariaDescribedBy ? ` aria-describedby="${escapeHtml(String(ariaDescribedBy))}"` : ''}>`)}
    ${items.length ? html`<datalist id="${listId}">${items.map((item) => html`<option value="${item}"></option>`)}</datalist>` : ''}
    ${aiPrompt ? button({ label: aiLabel || 'AI suggest', data: { action: 'ask-preset', text: aiPrompt } }) : ''}
  </div>`
}

/** Small uppercase label above a title or group heading. */
export const eyebrow = ({ text, as = 'p' }) => {
  const tag = ['p', 'span', 'div'].includes(as) ? as : 'p'
  return raw(`<${tag} class="ds-eyebrow">${escapeHtml(text)}</${tag}>`)
}

/** State or severity as a label. The words always carry the meaning; the tone only reinforces it. */
export const statusPill = ({ label, tone = 'neutral', data = {} }) => html`<span class="ds-pill ds-pill--${PILL_TONES.includes(tone) ? tone : 'neutral'}"${dataAttributes(data)}>${label}</span>`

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

const sectionBody = section => html`${section.body ?? ''}${section.text ? html`<p>${section.text}</p>` : ''}${section.items?.length ? html`<${section.ordered ? 'ol' : 'ul'}>${section.items.map(item => html`<li>${item}</li>`)}</${section.ordered ? 'ol' : 'ul'}>` : ''}`

const HEADING_LEVELS = [2, 3, 4, 5]
const reasonField = ({ id, reasonId, reasonName, reasonValue, form }) => form
  ? html`<textarea class="ds-decision__reason" id="${reasonId}" name="${reasonName}" required rows="3"${form.maxlength ? raw(` maxlength="${Number(form.maxlength)}"`) : ''}${form.minlength ? raw(` minlength="${Number(form.minlength)}"`) : ''}>${reasonValue}</textarea>`
  : html`<input class="ds-decision__reason" id="${reasonId}" name="${reasonName}" value="${reasonValue}" autocomplete="off">`

/**
 * A decision: what is proposed, why, under which policy and with what effect, then the actions.
 * `sections` are `{ title, text?, items?, ordered?, body? }` (`body` is trusted markup, such as a figures list); `actions` are `{ id, label, kind, disabled?, title?, data? }`.
 * By default an action reports through `data-decision-action` and the reason is a single-line field.
 * Approving needs a reason, so the reason field is part of the card.
 *
 * `form: { kind, data?, maxlength?, minlength? }` makes the action area a real `<form data-form="kind">`: the reason is a
 * required text area named `reasonName`, and each action without `data` is a submit button (`name="decision"`, `value` = its id),
 * so a kernel submit binding reads the reason and `event.submitter.value`. An action with `data` stays a plain button.
 * `body` is trusted markup shown between the summary and the details; `note` is shown above the actions;
 * `withForm: false` leaves the reason and actions out (a decided card).
 */
export const decisionCard = ({ id, title, headingLevel = 4, ref = '', status = null, flags = [], summary = '', subject = '', attention = false, open = false, detailsLabel, sections = [], body = '', reasonLabel, reasonId = `${id}-reason`, reasonName = 'reason', reasonValue = '', form = null, note = '', withForm = true, actions = [], busy = false }) => {
  const level = HEADING_LEVELS.includes(headingLevel) ? headingLevel : 4
  const actionButton = action => action.data
    ? button({ label: action.label, kind: action.kind, data: action.data, disabled: action.disabled || busy, title: action.title })
    : form
      ? button({ label: action.label, kind: action.kind, type: 'submit', name: 'decision', value: action.id, data: { 'decision-action': action.id }, disabled: action.disabled || busy, title: action.title })
      : button({ label: action.label, kind: action.kind, data: { 'decision-action': action.id }, disabled: action.disabled || busy, title: action.title })
  const controls = html`<label class="ds-decision__reason-label" for="${reasonId}">${reasonLabel}</label>
    ${reasonField({ id, reasonId, reasonName, reasonValue, form })}
    ${note}
    <div class="ds-decision__actions">${actions.map(actionButton)}</div>`
  return html`<article class="ds-decision${attention ? ' ds-decision--attention' : ''}" data-decision-id="${id}" aria-labelledby="${id}-title">
  <header class="ds-decision__head">
    ${raw(`<h${level} id="${escapeHtml(id)}-title">`)}${title}${raw(`</h${level}>`)}
    ${ref ? html`<span class="ds-decision__ref">${ref}</span>` : ''}
    ${status ? statusPill(status) : ''}
    ${flags.map(flag => statusPill({ label: flag, tone: 'warn' }))}
  </header>
  ${summary ? html`<p class="ds-decision__summary">${summary}${subject ? html` <span class="ds-decision__subject">${subject}</span>` : ''}</p>` : ''}
  ${body}
  ${sections.length ? html`<details class="ds-decision__details" ${open || attention ? raw('open') : ''}><summary>${detailsLabel}</summary>
    ${sections.map(section => html`<section class="ds-decision__section" aria-label="${section.title}">${eyebrow({ text: section.title })}${sectionBody(section)}</section>`)}
  </details>` : ''}
  ${withForm ? (form ? html`<form class="ds-decision__form" data-form="${form.kind}"${dataAttributes(form.data)}>${controls}</form>` : html`<div class="ds-decision__form">${controls}</div>`) : ''}
</article>`
}
