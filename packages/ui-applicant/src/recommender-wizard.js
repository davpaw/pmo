import { html, raw, statusPill } from '@highered/shared-ui'
import { PROGRAM, TERM, mineOf } from '@highered/ui-lifecycle'
import { REQUEST_LANGUAGES, copyFor, draftRequest, fill, messagesFor, validEmail, validateRequest } from './copy.js'

/**
 * The recommender request as a wizard (step 8.2.28), in the shape of the shared wizard (8.2.24) and the Housing wizard (8.2.25):
 * one question per step, progress, Back and Next, a Review step with an Edit link per answer, then Send request. The shared
 * wizard asks only choice, scale and check questions, so the two typed steps (who, message) are drawn here with the shared
 * `.ds-wizard` styles and the language step is a choice; the state is plain data like the Housing wizard's.
 *
 * Nothing is sent until Send request on the Review step. The step collects exactly what the old form read, `{ name, email,
 * language, message }`, trimmed, and `submitRecommender` hands it to the same `sendRecommendation` the old form used, so
 * the validation and the sent values are identical. All four answers are required, so there is no Skip. The AI explains a
 * question and never answers it or picks the person (G-037). Words are in copy.js (G-036).
 *
 * View state: `{ step, values, seeded, error, help }`. `values` is null until the first button press, so an untouched
 * request follows the person's language preference; typed text is read from the page when a button is pressed.
 */
export const RECOMMENDER_ACTIONS = Object.freeze(['rec-pick', 'rec-next', 'rec-back', 'rec-edit', 'rec-help', 'rec-help-close'])
export const REC_STEPS = Object.freeze(['who', 'language', 'message', 'review'])
export const REC_FIELDS = Object.freeze(['name', 'email', 'message'])
const LIMITS = Object.freeze({ name: 200, email: 254, message: 2000 })
const FIELD_ID = Object.freeze({ name: '#rec-name', email: '#rec-email', message: '#rec-message' })
export const TITLE_ID = 'rec-wz-title'

export const emptyRecommenderUi = () => ({ step: 'who', values: null, seeded: '', error: null, help: false })

/** The language the request starts in: the person's own when the request is offered in it, otherwise English (as the old form chose). */
export const defaultLanguage = (state) => {
  const preferred = String(state?.preferences?.language || 'en').split('-')[0]
  return REQUEST_LANGUAGES.includes(preferred) ? preferred : 'en'
}
export const valuesOf = (state, ui) => ({ name: '', email: '', message: '', language: defaultLanguage(state), ...(ui?.values ?? {}) })

/** What the old form's submit read: each of the four fields as trimmed text. */
export const requestValues = (values) => Object.fromEntries(['name', 'email', 'language', 'message'].map((field) => [field, String(values[field] || '').trim()]))

/** The drafted message for these answers; the old form drafted before the name was known, the wizard names the recommender. */
export const draftFor = (state, values) => draftRequest({ language: values.language, name: String(values.name || '').trim(), program: PROGRAM, term: TERM, applicant: mineOf(state)?.name })

/** The first thing wrong on a step, as a code the view words: 'name', 'email', 'message', or null. */
export const problemAt = (step, values) => {
  if (step === 'who') return !String(values.name || '').trim() ? 'name' : !validEmail(values.email) ? 'email' : null
  if (step === 'message') return !String(values.message || '').trim() ? 'message' : null
  return null
}
const firstProblem = (values) => { for (const step of REC_STEPS) { const error = problemAt(step, values); if (error) return { step, error } } return null }

// The message is drafted when the person reaches it, and drafted again when they come back and changed the language or name
// without having edited the draft. A message they have typed over is never replaced.
const seed = (state, ui, values) => {
  if (values.message && values.message !== ui.seeded) return { values, seeded: ui.seeded }
  const message = draftFor(state, values)
  return { values: { ...values, message }, seeded: message }
}

const merge = (state, ui, fields = {}) => {
  const values = valuesOf(state, ui)
  for (const field of REC_FIELDS) if (typeof fields[field] === 'string') values[field] = fields[field].slice(0, LIMITS[field])
  return values
}

/**
 * The next view state for an event from a button: { type: 'pick' | 'next' | 'back' | 'edit' | 'help' | 'help-close', value?, id?, fields? }.
 * `fields` are the typed values on the page. Next cannot pass a step whose answer is missing or invalid; nothing leaves the page.
 */
export const nextRecommender = (state, ui, event) => {
  const current = ui?.step ?? 'who'
  let values = merge(state, ui ?? {}, event.fields)
  let at = current, error = null, help = ui?.help === true, seeded = ui?.seeded ?? ''
  const move = (target) => {
    at = target
    help = false
    if (target === 'message') ({ values, seeded } = seed(state, { seeded }, values))
  }
  if (event.type === 'pick') { if (current === 'language' && REQUEST_LANGUAGES.includes(String(event.value))) values = { ...values, language: String(event.value) } }
  else if (event.type === 'next') {
    error = problemAt(current, values)
    if (!error && current !== 'review') move(REC_STEPS[REC_STEPS.indexOf(current) + 1])
  } else if (event.type === 'back') move(REC_STEPS[Math.max(0, REC_STEPS.indexOf(current) - 1)])
  else if (event.type === 'edit') { if (REC_STEPS.includes(event.id) && event.id !== 'review') move(event.id) }
  else if (event.type === 'help') help = true
  else if (event.type === 'help-close') help = false
  return { step: at, values, seeded, error, help }
}

/** Where focus goes after an event: the field that needs fixing, otherwise the question, so a screen reader hears the new step. */
export const focusAfterEvent = (before, after, event) => (after.error ? FIELD_ID[after.error] : ['next', 'back', 'edit'].includes(event.type) ? `#${TITLE_ID}` : null)

/** Send request on Review: the trimmed values to send, or the view state placed on the step to fix. Identical to the old form's check. */
export const submitRecommender = (state, ui, fields) => {
  const values = merge(state, ui ?? {}, fields)
  const request = requestValues(values)
  if (!validateRequest(request) || !REQUEST_LANGUAGES.includes(request.language)) {
    const found = firstProblem(values) ?? { step: 'who', error: null }
    return { ok: false, ui: { step: found.step, values, seeded: ui?.seeded ?? '', error: found.error, help: false } }
  }
  return { ok: true, values: request }
}

/** Sends through the store's own recommendation unit; with none, nothing is sent. The same call the old form made. */
export const sendRecommendation = (store, values) => {
  if (!validateRequest(values)) return { ok: false, code: 'INVALID' }
  return typeof store.requestRecommendation === 'function' ? store.requestRecommendation(values) : { ok: false, code: 'NOT_AVAILABLE' }
}

/** The typed values on the page, read when a button is pressed (the page is redrawn after every step). */
export const fieldsFrom = (el) => {
  const root = el.closest('[data-recommender-wizard]')
  const fields = {}
  for (const field of REC_FIELDS) { const control = root?.querySelector(`[name="${field}"]`); if (control) fields[field] = control.value }
  return fields
}

const localeOf = (state) => (String(state?.preferences?.language ?? state?.preferences?.locale ?? 'en').toLowerCase().startsWith('es') ? 'es-US' : 'en-US')
const number = (locale, value) => new Intl.NumberFormat(locale).format(value)
const field = (id, label, control) => html`<div style="display:grid;grid-template-columns:minmax(0, 1fr);gap:var(--space-1, .25rem);margin-block:.5rem"><label for="${id}">${label}</label>${control}</div>`

/** The wizard for the file screen: the request's current step. Typed text and answers are escaped by the html tag. */
export const renderRecommenderWizard = (state, ui = emptyRecommenderUi()) => {
  const t = copyFor(state), w = t.rw, locale = localeOf(state)
  const view = ui ?? emptyRecommenderUi()
  const values = valuesOf(state, view)
  const at = REC_STEPS.includes(view.step) ? view.step : 'who'
  const n = REC_STEPS.indexOf(at) + 1, total = REC_STEPS.length
  const stepText = fill(w.stepOf, { n: number(locale, n), total: number(locale, total) })
  const error = view.error
  const errorText = error ? w[`err${error[0].toUpperCase()}${error.slice(1)}`] : ''
  const helpKey = { who: 'helpWho', language: 'helpLanguage', message: 'helpMessage' }[at]
  const helpBox = view.help && helpKey ? html`<div class="ds-wizard__help" role="status" aria-live="polite"><div class="ds-wizard__help-head"><p class="ds-wizard__help-label">${w.helpLabel}</p><button type="button" class="ds-button ds-button--quiet" data-action="rec-help-close">${w.dismiss}</button></div><div class="ds-wizard__help-body"><p>${w[helpKey]}</p></div></div>` : ''
  const top = html`<div class="ds-wizard__top"><h3 class="ds-wizard__heading" id="rec-title">${t.recTitle}</h3></div><p class="muted">${t.recIntro} ${statusPill({ label: t.recStatusDraft, tone: 'warn' })}</p>
    <p class="ds-wizard__step-of">${stepText}</p><div class="ds-wizard__progress" role="progressbar" aria-valuemin="1" aria-valuemax="${total}" aria-valuenow="${n}" aria-label="${stepText}"><i style="inline-size:${Math.round((n / total) * 100)}%"></i></div>`
  const wrap = (body) => html`<form class="ds-wizard" data-form="recommender-request" data-recommender-wizard data-rec-step="${at}" novalidate aria-labelledby="rec-title" style="padding:var(--space-3);max-inline-size:none">${top}${body}</form>`
  const alert = html`<p class="ds-wizard__error" id="rec-wz-error" role="alert">${errorText}</p>`
  const title = (text) => html`<p class="ds-wizard__req ds-wizard__req--must">${w.required}</p><h4 class="ds-wizard__title" id="${TITLE_ID}" tabindex="-1">${text}</h4>`
  const actions = (extra = '') => html`<div class="ds-wizard__actions"><button type="button" class="ds-button" data-action="rec-back" ${at === 'who' ? raw('disabled') : ''}>${w.back}</button><button type="button" class="ds-button ds-button--primary" data-action="rec-next">${w.next}</button>${extra}</div>`
  const ask = html`<button type="button" class="ds-button ds-wizard__ask" data-action="rec-help">${w.helpChoose}</button>`
  if (at === 'who') {
    return wrap(html`${title(w.qWho)}
      ${field('rec-name', t.recName, html`<input id="rec-name" style="inline-size:100%;min-inline-size:0;box-sizing:border-box" name="name" dir="auto" autocomplete="off" required maxlength="200" value="${values.name}" ${error === 'name' ? raw('aria-invalid="true" aria-describedby="rec-wz-error"') : ''} />`)}
      ${field('rec-email', t.recEmail, html`<input id="rec-email" style="inline-size:100%;min-inline-size:0;box-sizing:border-box" name="email" type="email" dir="auto" autocomplete="off" required maxlength="254" value="${values.email}" ${error === 'email' ? raw('aria-invalid="true" aria-describedby="rec-wz-error"') : ''} />`)}
      ${alert}${actions(ask)}${helpBox}`)
  }
  if (at === 'language') {
    return wrap(html`${title(w.qLanguage)}
      <div class="ds-wizard__options ds-wizard__options--choice" role="group" aria-labelledby="${TITLE_ID}" data-wizard-options>${REQUEST_LANGUAGES.map((code) => html`<button type="button" class="ds-button ds-wizard__option" lang="${code}" data-action="rec-pick" data-value="${code}" aria-pressed="${String(values.language === code)}">${messagesFor(code).languages[code]}</button>`)}</div>
      ${alert}${actions(ask)}${helpBox}`)
  }
  if (at === 'message') {
    return wrap(html`${title(w.qMessage)}
      ${field('rec-message', t.recMessage, html`<textarea id="rec-message" style="inline-size:100%;min-inline-size:0;box-sizing:border-box" name="message" dir="auto" rows="8" required maxlength="2000" lang="${values.language}" ${error === 'message' ? raw('aria-invalid="true" aria-describedby="rec-wz-error"') : ''}>${values.message}</textarea>`)}
      ${alert}${actions(ask)}${helpBox}`)
  }
  const sent = requestValues(values)
  const row = (id, label, body) => html`<div class="ds-wizard__row"><dt>${label}</dt><dd>${body}</dd><dd class="ds-wizard__edit"><button type="button" class="ds-button ds-button--quiet" data-action="rec-edit" data-id="${id}" aria-label="${w.edit}: ${label}">${w.edit}</button></dd></div>`
  return wrap(html`<h4 class="ds-wizard__title" id="${TITLE_ID}" tabindex="-1">${w.review}</h4>
    <p class="ds-wizard__note">${fill(w.reviewLead, { name: sent.name, email: sent.email })}</p>
    <dl class="ds-wizard__review" data-wizard-review>
      ${row('who', w.rowName, html`<span dir="auto">${sent.name}</span>`)}
      ${row('who', w.rowEmail, html`<span dir="auto">${sent.email}</span>`)}
      ${row('language', w.rowLanguage, html`<span lang="${sent.language}">${messagesFor(sent.language).languages[sent.language]}</span>`)}
      ${row('message', w.rowMessage, html`<span dir="auto" lang="${sent.language}" data-rec-message style="display:block;white-space:pre-wrap;overflow-wrap:anywhere">${sent.message}</span>`)}
    </dl>
    <p class="muted" role="status">${t.recStatusUnavailable}</p>
    <p class="ds-wizard__error" id="rec-wz-error" role="alert">${errorText}</p>
    <div class="ds-wizard__actions"><button type="button" class="ds-button" data-action="rec-back">${w.back}</button><button type="button" class="ds-button ds-button--primary" data-action="rec-submit">${t.recSend}</button></div>`)
}
