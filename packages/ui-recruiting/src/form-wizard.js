import { WIZARD_MESSAGES, html, raw } from '@highered/shared-ui'

/**
 * The recruiting forms as wizards (step 8.2.29). The shared wizard (shared-ui, 8.2.24) holds only option questions; these three
 * forms also ask for typed text and for several options at once, so this module keeps the same pattern and the same markup
 * classes (ds-wizard*) and adds two question kinds: `text` / `textarea` and `multi`. It is pure state plus one view and stores
 * nothing: a wizard's state is plain data, `{ step, answers, error, help }`, kept in the host state and rebuilt on every render.
 * Answers stay there until Submit; Submit hands the answers to the old form's own action, so the wizard adds no authority.
 *
 * A step is `{ id, kind: 'text' | 'textarea' | 'choice' | 'multi', required, label, question, note?, emptyNote?, emptyShown?, hint?, help?, maxlength?, rows?, options? }`.
 * Errors are codes ('required', 'missing'); the view turns them into words. Every word comes from the caller's messages (G-036).
 */
export const FORM_KINDS = Object.freeze(['text', 'textarea', 'choice', 'multi'])
export const REVIEW = 'review'

const isText = (step) => step.kind === 'text' || step.kind === 'textarea'
const isEmpty = (step, value) => (step.kind === 'multi' ? !Array.isArray(value) || value.length === 0 : value === undefined || value === null || value === '')

/** An answer as the step allows it: only listed options, in the options' order (the old checkboxes were read in page order), text cut at its limit. */
export const cleanAnswer = (step, value) => {
  if (step.kind === 'multi') {
    const wanted = new Set([].concat(value ?? []).map(String))
    return step.options.map((option) => String(option.value)).filter((candidate) => wanted.has(candidate))
  }
  if (step.kind === 'choice') {
    const chosen = String(value ?? '')
    return step.options.some((option) => String(option.value) === chosen) ? chosen : ''
  }
  const typed = String(value ?? '')
  return step.maxlength ? typed.slice(0, step.maxlength) : typed
}

const withAnswer = (step, answers, value) => {
  const next = { ...answers }
  const clean = cleanAnswer(step, value)
  if (isEmpty(step, clean)) delete next[step.id]
  else next[step.id] = clean
  return next
}

/** Typed text is read from the page only when a button is pressed, so typing never re-renders and never loses the caret. */
const applyField = (steps, answers, field) => {
  const step = field && steps.find((candidate) => candidate.id === field.id)
  return step && isText(step) ? withAnswer(step, answers, field.value) : answers
}

const problemOf = (step, answers) => (step.required && isEmpty(step, answers[step.id]) ? 'required' : null)
const indexOf = (steps, snapshot) => {
  if (snapshot.step === REVIEW) return steps.length
  const found = steps.findIndex((step) => step.id === snapshot.step)
  return found < 0 ? 0 : found
}
const snapshotAt = (steps, at, answers, error = null, help = false) => ({ step: at >= steps.length ? REVIEW : steps[at].id, answers, error, help })

/** The starting state: the first step, with the answers the caller seeds. */
export const startWizard = (steps, answers = {}) => ({ step: steps[0].id, answers, error: null, help: false })

/**
 * The next state for a button event `{ type: 'pick' | 'next' | 'back' | 'skip' | 'edit' | 'help' | 'help-close' | 'set', value?, id?, field? }`.
 * `field` is the typed text on the page. Next cannot pass a required question; Skip works only on an optional one.
 */
export const stepWizard = (steps, snapshot, event) => {
  let answers = applyField(steps, snapshot.answers ?? {}, event.field)
  let at = indexOf(steps, snapshot)
  const step = steps[at]
  let error = null
  let help = snapshot.help === true
  if (event.type === 'pick' && step && (step.kind === 'choice' || step.kind === 'multi')) {
    const value = String(event.value)
    const current = answers[step.id]
    if (step.kind === 'multi') answers = withAnswer(step, answers, (current ?? []).includes(value) ? current.filter((item) => item !== value) : [...(current ?? []), value])
    else answers = withAnswer(step, answers, current === value ? '' : value)
  } else if (event.type === 'next') {
    if (step) { error = problemOf(step, answers); if (!error) { at += 1; help = false } }
  } else if (event.type === 'back') { at = Math.max(0, at - 1); help = false }
  else if (event.type === 'skip') {
    if (!step || step.required) error = 'required'
    else { answers = withAnswer(step, answers, ''); at += 1; help = false }
  } else if (event.type === 'edit') {
    const target = steps.findIndex((candidate) => candidate.id === event.id)
    if (target >= 0) at = target
    help = false
  } else if (event.type === 'help') help = true
  else if (event.type === 'help-close') help = false
  return snapshotAt(steps, at, answers, error, help)
}

/** Rows for Review, one per question, in order. These are exactly the answers Submit reports. */
export const reviewRows = (steps, answers) => steps.map((step) => ({ id: step.id, error: problemOf(step, answers), value: answers[step.id] }))

/** Submit works only from Review with nothing required missing; otherwise it stays on Review with the error. */
export const submitWizard = (steps, snapshot, field) => {
  const answers = applyField(steps, snapshot.answers ?? {}, field)
  const gaps = reviewRows(steps, answers).filter((row) => row.error)
  if (gaps.length) return { ok: false, snapshot: snapshotAt(steps, steps.length, answers, 'missing') }
  const kept = {}
  for (const step of steps) if (!isEmpty(step, answers[step.id])) kept[step.id] = answers[step.id]
  return { ok: true, answers: kept, snapshot: snapshotAt(steps, steps.length, answers) }
}

/** The page's button event: the action, the option or step it names, and the typed text on the page. */
export const wizardEventOf = (el) => {
  const root = el.closest?.('[data-form-wizard]')
  const input = root?.querySelector?.('[data-wz-field]')
  return {
    key: root?.dataset?.formWizard ?? '',
    event: { type: String(el.dataset.action ?? '').slice('rwz-'.length), value: el.dataset.value, id: el.dataset.id, ...(input ? { field: { id: input.dataset.wzField, value: input.value } } : {}) },
  }
}

// Named rwz-, not wz-: the shared wizard's own wz-* actions are declared by other packages' parts, and a host merges every part's bindings.
export const WIZARD_ACTIONS = Object.freeze(['rwz-pick', 'rwz-next', 'rwz-back', 'rwz-skip', 'rwz-edit', 'rwz-help', 'rwz-help-close', 'rwz-later'])
/** Focus returns to the question after a step changes, so a screen reader hears it. */
export const focusAfterStep = (ui, id, event) => { if (['next', 'back', 'skip', 'edit'].includes(event.type)) ui?.focusAfter?.(`#${id}-title`) }

const fill = (template, values) => String(template).replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''))
const numberOf = (locale, value) => new Intl.NumberFormat(locale).format(value)
const idOf = (key) => `wz-${String(key).replace(/[^a-z0-9]+/gi, '-')}`
export const wizardIdOf = idOf

/**
 * The wizard's current page. `messages` adds to the shared wizard words (later, skip, submit and the form's own); `error` is a code
 * from the last Next or Submit; `help` is trusted markup (the AI explains and suggests, the person decides, G-037); `reviewNote` is
 * what Review tells the person before Submit; `previewLabel` adds a read-only check beside Submit (Check the audience).
 */
export const formWizardView = ({ steps, snapshot, formKey, locale = 'en-US', messages = {}, heading = '', help = '', reviewNote = '', previewLabel = '', headingLevel = 3 }) => {
  const m = { ...(WIZARD_MESSAGES[locale] ?? WIZARD_MESSAGES['en-US']), ...messages }
  const level = [1, 2, 3].includes(headingLevel) ? headingLevel : 3
  const id = idOf(formKey), titleId = `${id}-title`
  const at = indexOf(steps, snapshot)
  const review = at >= steps.length
  const total = steps.length + 1
  const stepText = fill(m.stepOf, { n: numberOf(locale, at + 1), total: numberOf(locale, total) })
  const error = snapshot.error
  const errorText = error === 'required' ? m.errRequired : error === 'missing' ? m.errMissing : ''
  const answers = snapshot.answers ?? {}
  const list = new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' })
  const top = html`<div class="ds-wizard__top"><p class="ds-wizard__heading">${heading}</p><button type="button" class="ds-button ds-button--quiet" data-action="rwz-later">${m.later}</button></div>`
  const progress = html`<p class="ds-wizard__step-of">${stepText}</p><div class="ds-wizard__progress" role="progressbar" aria-valuemin="1" aria-valuemax="${total}" aria-valuenow="${at + 1}" aria-label="${stepText}"><i style="inline-size:${Math.round(((at + 1) / total) * 100)}%"></i></div>`
  const helpBox = help ? html`<div class="ds-wizard__help" role="status" aria-live="polite"><div class="ds-wizard__help-head"><p class="ds-wizard__help-label">${m.helpLabel}</p><button type="button" class="ds-button ds-button--quiet" data-action="rwz-help-close">${m.dismiss}</button></div><div class="ds-wizard__help-body">${help}</div></div>` : ''
  // The kernel styles a bare h3 as a small grey label; the question keeps the wizard's own look at any level.
  const plain = level === 3 ? ' style="text-transform:none;letter-spacing:normal;color:inherit"' : ''
  const title = (text) => html`${raw(`<h${level} class="ds-wizard__title" id="${titleId}" tabindex="-1"${plain}>`)}${text}${raw(`</h${level}>`)}`
  const shown = (step, value) => {
    if (isEmpty(step, value)) return step.emptyShown ?? m.notAnswered
    if (step.kind === 'multi') return list.format(value.map((item) => step.options.find((option) => String(option.value) === item)?.label ?? item))
    if (step.kind === 'choice') return step.options.find((option) => String(option.value) === value)?.label ?? value
    return step.kind === 'textarea' ? html`<span style="white-space:pre-wrap">${value}</span>` : value
  }
  if (review) {
    const rows = reviewRows(steps, answers)
    return html`<section class="ds-wizard" data-form-wizard="${formKey}" data-wizard-step="${REVIEW}" aria-labelledby="${titleId}">${top}${progress}
      ${title(m.review)}
      ${reviewNote}
      <dl class="ds-wizard__review" data-wizard-review>${rows.map((row) => {
        const step = steps.find((candidate) => candidate.id === row.id)
        return html`<div class="ds-wizard__row${row.error ? ' ds-wizard__row--bad' : ''}"><dt>${step.label}</dt><dd>${shown(step, row.value)}${row.error ? html` <b class="ds-wizard__needed">${m.needed}</b>` : ''}</dd><dd class="ds-wizard__edit"><button type="button" class="ds-button ds-button--quiet" data-action="rwz-edit" data-id="${row.id}" aria-label="${m.edit}: ${step.label}">${m.edit}</button></dd></div>`
      })}</dl>
      ${errorText ? html`<p class="ds-wizard__error" role="alert">${errorText}</p>` : ''}
      <div class="ds-wizard__actions"><button type="button" class="ds-button" data-action="rwz-back">${m.back}</button>${previewLabel ? html`<button type="button" class="ds-button" data-action="rwz-preview">${previewLabel}</button>` : ''}<button type="button" class="ds-button ds-button--primary" data-action="rwz-submit">${m.submit}</button></div>${helpBox}</section>`
  }
  const step = steps[at]
  const value = answers[step.id]
  // A long list (the majors, the territories) scrolls inside its own box, which the keyboard can reach, instead of lengthening the page.
  const long = (step.options?.length ?? 0) > 12
  const group = (kind) => html`<div class="ds-wizard__options ds-wizard__options--${kind}" role="group" aria-labelledby="${titleId}" data-wizard-options${long ? raw(' tabindex="0" style="max-block-size:min(24rem,60vh);overflow:auto;padding-inline-end:var(--space-2)"') : ''}>${step.options.map((option) => html`<button type="button" class="ds-button ds-wizard__option" data-action="rwz-pick" data-value="${option.value}" aria-pressed="${String(step.kind === 'multi' ? (value ?? []).includes(String(option.value)) : String(value) === String(option.value))}">${option.label}</button>`)}</div>`
  const field = step.kind === 'text'
    ? html`<div class="field field--grow"><input type="text" id="${id}-field" data-wz-field="${step.id}" dir="auto" autocomplete="off" value="${value ?? ''}" ${step.maxlength ? raw(`maxlength="${Number(step.maxlength)}"`) : ''} aria-labelledby="${titleId}" aria-label="${step.question}" aria-describedby="${id}-error" /></div>`
    : step.kind === 'textarea'
      ? html`<div class="field field--grow"><textarea id="${id}-field" data-wz-field="${step.id}" dir="auto" rows="${step.rows ?? 5}" ${step.maxlength ? raw(`maxlength="${Number(step.maxlength)}"`) : ''} aria-labelledby="${titleId}" aria-label="${step.question}" aria-describedby="${id}-error">${value ?? ''}</textarea></div>`
      : step.options?.length ? group(step.kind) : html`<p class="ds-wizard__hint">${step.emptyNote ?? ''}</p>`
  return html`<section class="ds-wizard" data-form-wizard="${formKey}" data-wizard-step="${step.id}" aria-labelledby="${titleId}">${top}${progress}
    <p class="ds-wizard__req${step.required ? ' ds-wizard__req--must' : ''}">${step.required ? m.required : m.optional}</p>
    ${title(step.question)}
    ${step.note && at === 0 ? html`<p class="ds-wizard__note">${step.note}</p>` : ''}
    ${field}
    ${step.hint ? html`<p class="ds-wizard__hint">${step.hint}</p>` : ''}
    <p class="ds-wizard__error" id="${id}-error" role="alert">${errorText}</p>
    <div class="ds-wizard__actions"><button type="button" class="ds-button" data-action="rwz-back" ${at === 0 ? raw('disabled') : ''}>${m.back}</button><button type="button" class="ds-button ds-button--primary" data-action="rwz-next">${m.next}</button>${step.required ? '' : html`<button type="button" class="ds-button" data-action="rwz-skip">${m.skip}</button>`}${step.help ? html`<button type="button" class="ds-button ds-wizard__ask" data-action="rwz-help">${m.helpChoose}</button>` : ''}</div>${helpBox}</section>`
}
