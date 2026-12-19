import { html, isRaw, raw, toHtml } from './html.js'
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

const BUTTON_ATTRIBUTES = Object.freeze(['id', 'aria-label', 'aria-controls', 'aria-expanded', 'aria-pressed', 'aria-describedby', 'formnovalidate'])
/**
 * Extra button attributes: only id, aria-label, aria-controls, aria-expanded, aria-pressed, aria-describedby, formnovalidate and data-* names are
 * accepted, values are escaped (an html`` message is used as already escaped), and any other name (event handlers, style, href, ...) throws.
 */
const buttonAttributes = (attributes = {}) => raw(Object.entries(attributes).map(([name, value]) => {
  if (!BUTTON_ATTRIBUTES.includes(name) && !(name.startsWith('data-') && DATA_NAME.test(name.slice(5)))) throw new TypeError(`Attribute not allowed on button: ${name}`)
  // A value that is already an html`` result (a translated message) is escaped markup; anything else is escaped here.
  return ` ${name}="${isRaw(value) ? toHtml(value) : escapeHtml(String(value))}"`
}).join(''))

export const BUTTON_KINDS = Object.freeze(['secondary', 'primary', 'approve', 'decline', 'quiet'])
export const PILL_TONES = Object.freeze(['neutral', 'info', 'ok', 'warn', 'danger'])

/**
 * The one button. `secondary` is the demo's default (1px border, panel colour on hover);
 * `primary` is the filled call to action; `approve` and `decline` keep the demo's coloured outlines;
 * `quiet` is the borderless, underlined action. `attributes` carries an id, an accessible name and the
 * aria-controls/aria-expanded pair (see buttonAttributes).
 */
export const button = ({ label, kind = 'secondary', data = {}, type = 'button', disabled = false, title = '', name = '', value = '', attributes = {} }) => html`<button type="${type}" class="ds-button ds-button--${BUTTON_KINDS.includes(kind) ? kind : 'secondary'}"${dataAttributes(data)}${buttonAttributes(attributes)}${name ? raw(` name="${escapeHtml(name)}" value="${escapeHtml(value)}"`) : ''} ${disabled ? raw('disabled') : ''} ${title ? raw(`title="${escapeHtml(title)}"`) : ''}>${label}</button>`

const LINK_TARGET = /^(\/(?!\/)|#|https?:|data:(text\/csv|application\/json);)/
/**
 * A link that looks like a button (the same ds-button shape). Use it for navigation or a download, never for an action.
 * The address must be relative, an anchor, http(s), or a csv or json data address for a download; anything else throws.
 */
export const linkButton = ({ label, href, kind = 'secondary', download = '' }) => {
  if (!LINK_TARGET.test(String(href))) throw new TypeError(`Link address not allowed on a link button: ${String(href).slice(0, 20)}`)
  return html`<a class="ds-button ds-button--${BUTTON_KINDS.includes(kind) ? kind : 'secondary'}" href="${href}"${download ? raw(` download="${escapeHtml(download)}"`) : ''}>${label}</a>`
}

/** Input with native type-ahead suggestions and an optional AI assist trigger. */
export const lookupInput = ({ id, name, value = '', placeholder = '', required = false, maxlength = '', minlength = '', options = [], autocomplete = 'on', aiPrompt = '', aiLabel = '', ariaInvalid = false, ariaDescribedBy = '' }) => {
  const items = [...new Set((Array.isArray(options) ? options : []).map((item) => String(item ?? '').trim()).filter(Boolean))]
  const listId = `${id}-lookup`
  return html`<div class="ds-lookup">${raw(`<input id="${escapeHtml(id)}" name="${escapeHtml(name)}" value="${escapeHtml(String(value ?? ''))}" placeholder="${escapeHtml(String(placeholder ?? ''))}"${required ? ' required' : ''}${maxlength ? ` maxlength="${Number(maxlength)}"` : ''}${minlength ? ` minlength="${Number(minlength)}"` : ''}${items.length ? ` list="${escapeHtml(listId)}"` : ''} autocomplete="${escapeHtml(String(autocomplete || 'on'))}"${ariaInvalid ? ' aria-invalid="true"' : ''}${ariaDescribedBy ? ` aria-describedby="${escapeHtml(String(ariaDescribedBy))}"` : ''}>`)}
    ${items.length ? html`<datalist id="${listId}">${items.map((item) => html`<option value="${item}"></option>`)}</datalist>` : ''}
    ${aiPrompt ? button({ label: aiLabel || 'AI suggest', data: { action: 'ask-preset', text: aiPrompt } }) : ''}
  </div>`
}

/**
 * A labelled multi-line text field. It takes its colours, border, radius, spacing and type from the theme tokens, so the theme editor
 * changes it with every other field. The label, hint and error are tied to the control for screen readers; the maximum length and a
 * focus ring come with it. `value` is escaped.
 */
export const textField = ({ id, name, label, value = '', rows = 3, maxlength = '', hint = '', hintId = '', error = null, errorId = '', required = false, autocomplete = 'off' }) => {
  const hintRef = hint ? (hintId || `${id}-hint`) : '', errorRef = error ? (errorId || `${id}-error`) : ''
  const describedBy = [hintRef, errorRef].filter(Boolean).join(' ')
  return html`<div class="ds-field">
    <label class="ds-field__label" for="${id}">${label}</label>
    ${raw(`<textarea class="ds-field__control" id="${escapeHtml(id)}" name="${escapeHtml(name)}" rows="${Number(rows) || 3}"${maxlength ? ` maxlength="${escapeHtml(String(maxlength))}"` : ''}${required ? ' required' : ''} autocomplete="${escapeHtml(autocomplete)}"${describedBy ? ` aria-describedby="${escapeHtml(describedBy)}"` : ''}${error ? ' aria-invalid="true"' : ''}>${escapeHtml(String(value ?? ''))}</textarea>`)}
    ${hint ? html`<p class="ds-field__hint" id="${hintRef}">${hint}</p>` : ''}
    ${error ? html`<p class="ds-field__error" id="${errorRef}" role="alert">${error}</p>` : ''}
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
  <aside class="ds-rail" aria-label="${railLabel}" data-container="rail">${rail}</aside>
  <main class="ds-main" id="${mainId}" data-container="main" tabindex="-1">${main}</main>
</div>`

/** A strip above the shell for simulation controls: who is signed in, which scenario is running. */
export const demoBar = ({ label, regionLabel = label, controls = [], note = '' }) => html`<div class="ds-demo-bar" role="region" aria-label="${regionLabel}" data-container="session-tools">
  <span class="ds-demo-bar__label">${label}</span>
  ${controls.map(control => html`<span class="ds-demo-bar__control">${control}</span>`)}
  ${note ? html`<span class="ds-demo-bar__note">${note}</span>` : ''}
</div>`

/**
 * "What would you like to do?": one field, a submit button and suggested requests.
 * Submits through `data-form` and suggestions through the kernel's `ask-preset` action.
 */
export const askBox = ({ id = 'ask-input', formKind = 'ask', fieldName = 'utterance', label, placeholder = '', submitLabel, suggestions = [], value = '' }) => html`<form class="ds-ask" data-form="${formKind}" data-container="ask">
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
  return html`<article class="ds-decision${attention ? ' ds-decision--attention' : ''}" data-decision-id="${id}" data-container="decision-${id}" aria-labelledby="${id}-title">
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

/** The most cards a mobile home may show. Less is more on a phone; everything else is reached by asking. */
export const MOBILE_CARD_LIMIT = 5

/**
 * The mobile shell: a header with a hamburger, the AI section first, then a short stack of summary cards (step 8.37.6).
 * It is for narrow screens; wide screens use railLayout. No wording of its own: every label is the caller's (G-036).
 *
 * `ask` are the askBox props for the AI section (reused, not redrawn); `answer` is trusted markup shown under it in a
 * polite live region, where the caller puts the AI's reply. `menu` is trusted markup (the navigation) inside a `<nav>`
 * that is hidden unless `menuOpen`; the hamburger reports through `data-action="menuAction"` and carries
 * aria-expanded and aria-controls, and the caller toggles `menuOpen` and re-renders. `cards` are summaryCard results;
 * more than MOBILE_CARD_LIMIT is refused, because the limit is the design.
 */
export const mobileShell = ({ title, menuLabel, menuId = 'mobile-menu', menuAction = 'toggle-menu', menu = '', menuOpen = false, headerExtra = '', ask, answer = '', aiLabel, cards = [], cardsLabel, mainId = 'main' }) => {
  if (!ask) throw new TypeError('mobileShell needs ask: the AI section comes first')
  if (cards.length > MOBILE_CARD_LIMIT) throw new RangeError(`mobileShell shows at most ${MOBILE_CARD_LIMIT} cards, got ${cards.length}`)
  return html`<div class="ds-mobile">
  <header class="ds-mobile__header">
    <button type="button" class="ds-button ds-mobile__menu-toggle" data-action="${menuAction}" aria-expanded="${menuOpen ? 'true' : 'false'}" aria-controls="${menuId}" aria-label="${menuLabel}"><span class="ds-mobile__bars" aria-hidden="true"></span></button>
    <h1 class="ds-mobile__title">${title}</h1>
    ${headerExtra ? html`<div class="ds-mobile__header-extra">${headerExtra}</div>` : ''}
  </header>
  <nav class="ds-mobile__menu" id="${menuId}" data-container="mobile-menu" aria-label="${menuLabel}" ${menuOpen ? '' : raw('hidden')}>${menu}</nav>
  <main class="ds-mobile__main" id="${mainId}" data-container="main" tabindex="-1">
    <section class="ds-mobile__ai" data-container="mobile-ai" aria-label="${aiLabel}">${askBox(ask)}<div class="ds-mobile__answer" aria-live="polite">${answer}</div></section>
    ${cards.length ? html`<section data-container="mobile-cards" aria-label="${cardsLabel}"><ul class="ds-mobile__cards">${cards.map(card => html`<li>${card}</li>`)}</ul></section>` : ''}
  </main>
</div>`
}

export const BOX_KINDS = Object.freeze(['answer', 'change'])

/**
 * The answer and change box (step 8.2.21, the approved 8.2.15 prototype). One pattern, two kinds:
 *   answer  read only: it shows what is true now and changes nothing.
 *   change  needs approval: it shows a "Needs approval" label (`approvalLabel`), and Run it only opens a confirm panel
 *           (`confirm`); the box asks for the proposal only when the person presses the confirm button.
 * A box has a title, `values` ([{ label, value }]), example-ask `examples` ([{ label, data }], the pills), one primary action
 * (`run: { label, data }`), an Explain button (`explain: { label, text }`, text shown in place) and a link-styled
 * "This should be different" action (`different: { label, data }`). Every text comes from the caller (G-036), values and
 * labels are escaped, and a missing required part throws, so a box cannot be drawn without its example asks or its way out.
 * `confirm: { text, sendLabel, cancelLabel, sendData }` is required for a change box.
 */
export const contextBox = ({ id, kind = 'answer', kindLabel, approvalLabel = '', title, values = [], examplesLabel, examples = [], run, explain, different, confirm = null, headingLevel = 3, status = '', data = {} }) => {
  if (!BOX_KINDS.includes(kind)) throw new TypeError(`contextBox kind must be one of ${BOX_KINDS.join(', ')}`)
  if (!id || !title || !run?.label || !explain?.label || !different?.label || !kindLabel) throw new TypeError('contextBox needs id, title, kindLabel, run, explain and different')
  if (kind === 'change' && (!approvalLabel || !confirm?.sendLabel || !confirm?.cancelLabel || !confirm?.text)) throw new TypeError('A change box needs approvalLabel and confirm: { text, sendLabel, cancelLabel }; it never runs without the person confirming')
  const level = HEADING_LEVELS.includes(headingLevel) ? headingLevel : 3
  const change = kind === 'change'
  const base = `box-${id}`, explainId = `${base}-explain`, confirmId = `${base}-confirm`
  return html`<article class="ds-box ds-box--${kind}" data-container="box-${id}" data-box="${id}" data-kind="${kind}" aria-labelledby="${base}-title"${dataAttributes(data)}>
  <header class="ds-box__head">
    <p class="ds-box__kind">${statusPill({ label: kindLabel, tone: change ? 'warn' : 'info' })}${change ? html` <span class="ds-box__approval">${approvalLabel}</span>` : ''}</p>
    ${raw(`<h${level} class="ds-box__title" id="${escapeHtml(base)}-title">`)}${title}${raw(`</h${level}>`)}
  </header>
  ${values.length ? html`<dl class="ds-box__values">${values.map((item) => html`<div><dt>${item.label}</dt><dd>${item.value}</dd></div>`)}</dl>` : ''}
  ${examples.length ? html`<ul class="ds-box__pills" aria-label="${examplesLabel}">${examples.map((example) => html`<li>${button({ label: example.label, data: example.data ?? {} })}</li>`)}</ul>` : ''}
  <div class="ds-box__actions">
    ${button({ label: run.label, kind: 'primary', data: run.data ?? {}, attributes: change ? { 'aria-controls': confirmId, 'aria-expanded': 'false' } : {} })}
    ${button({ label: explain.label, kind: 'quiet', data: { action: 'box-explain', box: id }, attributes: { 'aria-controls': explainId, 'aria-expanded': 'false' } })}
    ${button({ label: different.label, kind: 'quiet', data: different.data ?? { action: 'box-different', box: id } })}
  </div>
  ${change ? html`<div class="ds-box__confirm" id="${confirmId}" role="group" aria-label="${approvalLabel}" hidden>
    <p>${confirm.text}</p>
    <div class="ds-box__actions">${button({ label: confirm.sendLabel, kind: 'primary', data: confirm.sendData ?? {} })}${button({ label: confirm.cancelLabel, data: { action: 'box-cancel', box: id } })}</div>
  </div>` : ''}
  <p class="ds-box__explain" id="${explainId}" hidden>${explain.text ?? ''}</p>
  <p class="ds-box__status" role="status" aria-live="polite" data-box-status="${id}">${status}</p>
</article>`
}

/**
 * One summary on the mobile home: a title, a one-line value, optional detail and a status, then what a person can do
 * with it. Every card can be asked about, so `ask` is required: `{ label, text }` reports through the kernel's
 * `ask-preset` action with `text` as the question. `open` is optional: `{ label, data }`, for a card that has a screen.
 */
export const summaryCard = ({ id, title, value, detail = '', status = null, headingLevel = 3, open = null, ask }) => {
  if (!ask?.label || !ask?.text) throw new TypeError('summaryCard needs ask: { label, text }; every card can be asked about')
  const level = HEADING_LEVELS.includes(headingLevel) ? headingLevel : 3
  return html`<article class="ds-summary" data-container="card-${id}" aria-labelledby="${id}-title">
  <header class="ds-summary__head">
    ${raw(`<h${level} class="ds-summary__title" id="${escapeHtml(id)}-title">`)}${title}${raw(`</h${level}>`)}
    ${status ? statusPill(status) : ''}
  </header>
  <p class="ds-summary__value">${value}</p>
  ${detail ? html`<p class="ds-summary__detail">${detail}</p>` : ''}
  <div class="ds-summary__actions">
    ${button({ label: ask.label, data: { action: 'ask-preset', text: ask.text } })}
    ${open ? button({ label: open.label, data: open.data ?? {} }) : ''}
  </div>
</article>`
}
