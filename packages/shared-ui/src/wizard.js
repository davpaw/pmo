import { html, raw } from './html.js'
import { escapeHtml } from './escape.js'

/**
 * The shared wizard (step 8.2.24, matching the owner-approved prototype in ui-prototype/ai-first-wizard.js):
 * one question or small group at a time, progress, Back and Next, option buttons for short lists, required
 * validation, a Review step with an Edit link per answer, Submit, and Skip or Save and finish later where the
 * form allows it. The logic is pure state with no DOM. Answers stay in memory until Submit; the wizard stores
 * nothing and sends nothing, so it adds no authority: the caller decides what Submit does with `answers`.
 */

export const WIZARD_KINDS = Object.freeze(['choice', 'scale', 'check', 'text', 'multi'])
export const WIZARD_ERRORS = Object.freeze(['required', 'distinct', 'missing', 'not-review'])

const isEmpty = (value) => value === undefined || value === null || value === '' || value === false

/** What a multi step joins its chosen values with. Commas by default; a step whose values hold commas names another separator. */
const separatorOf = (step) => (typeof step.separator === 'string' && step.separator ? step.separator : ',')

/** The click actions of the wizard's buttons. A namespace (step 8.2.58) makes them `<namespace>-wz-<name>`, so two wizard modules in one host cannot collide; none keeps `wz-<name>`. */
export const WIZARD_ACTION_NAMES = Object.freeze(['pick', 'next', 'back', 'skip', 'later', 'help', 'help-close', 'edit', 'submit'])
const checkNamespace = (namespace) => {
  if (namespace === undefined || namespace === null || namespace === '') return ''
  if (typeof namespace !== 'string' || !/^[a-z][a-z0-9-]*$/.test(namespace)) throw new TypeError('A wizard namespace is lowercase letters, digits and hyphens, starting with a letter')
  return namespace
}
export const wizardAction = (namespace, name) => `${checkNamespace(namespace) ? `${namespace}-` : ''}wz-${name}`
/** Every action name of a wizard with this namespace (add `preview` or others the caller handles itself). */
export const wizardActions = (namespace = '') => Object.freeze(WIZARD_ACTION_NAMES.map((name) => wizardAction(namespace, name)))
/** The wizard event name behind a button's action ('pick', 'help-close' and so on), or '' when the action is not this namespace's. */
export const wizardActionType = (action, namespace = '') => { const prefix = wizardAction(namespace, ''); return String(action ?? '').startsWith(prefix) ? String(action).slice(prefix.length) : '' }

const checkSteps = (steps) => {
  if (!Array.isArray(steps) || !steps.length) throw new TypeError('A wizard needs at least one step')
  const seen = new Set()
  for (const step of steps) {
    if (!step || typeof step.id !== 'string' || !step.id) throw new TypeError('Every wizard step needs an id')
    if (seen.has(step.id)) throw new TypeError(`Duplicate wizard step id: ${step.id}`)
    seen.add(step.id)
    if (!WIZARD_KINDS.includes(step.kind)) throw new TypeError(`Wizard step ${step.id} has an unknown kind: ${step.kind}`)
    if (step.kind !== 'text' && (!Array.isArray(step.options) || (!step.options.length && typeof step.emptyNote !== 'string'))) throw new TypeError(`Wizard step ${step.id} needs options`)
    if (step.kind === 'multi' && step.options.some((option) => String(option.value).includes(separatorOf(step)))) throw new TypeError(`Wizard step ${step.id} has an option value that contains its separator`)
  }
}

/**
 * A wizard over a list of steps `{ id, kind: 'choice' | 'scale' | 'check' | 'text' | 'multi', required, group?, label, question, note?, hint?, help?, options: [{ value, label }] }`.
 * A `text` step takes typed words (no options; `maxLength`, `autocomplete` and `inputMode` are optional) and a `multi` step takes one or more of its
 * options, kept as the chosen values joined by commas in option order (`toggle` adds or removes one, `values` lists them).
 * Steps are 0..n-1 and index n is Review. `group` names steps whose answers must differ (such as ranked choices).
 * Errors are codes ('required', 'distinct'); the view turns them into the caller's words.
 *
 * Optional step settings, all off by default: a multi step's `separator` (when its values hold commas); a text step's `multiline` (a textarea),
 * `verbatim` (kept as typed, never trimmed, cut at `maxLength` instead of refused) and `form` (the kernel's form field look); a multi step's
 * `conjunction` (Review lists them as "A, B and C"); a step's `scroll` (a long option list scrolls in its own box) and, for a step whose options may be
 * empty, `emptyNote` (shown instead of options) and `emptyShown` (Review's words for no answer).
 * `options.namespace` prefixes every click action the view emits (see `wizardAction`); without one the old `wz-*` names stay.
 */
export const createWizard = (steps, { namespace = '' } = {}) => {
  checkSteps(steps)
  const ns = checkNamespace(namespace)
  const list = steps.map((step) => ({ ...step, required: step.required === true }))
  const answers = {}
  let index = 0
  let saved = false
  let submitted = false
  const total = list.length + 1
  const stepAt = (i) => list[i] ?? null
  const allowed = (step, value) => step.options.some((option) => String(option.value) === String(value))
  const listOf = (step, value) => (Array.isArray(value) ? value : String(value ?? '').split(separatorOf(step))).map((item) => String(item)).filter(Boolean)
  const joinMulti = (step, chosen) => step.options.map((option) => String(option.value)).filter((value) => chosen.includes(value)).join(separatorOf(step))
  const problem = (step) => {
    if (!step) return null
    const value = answers[step.id]
    if (step.required && isEmpty(value)) return 'required'
    if (step.group && !isEmpty(value) && list.some((other) => other !== step && other.group === step.group && String(answers[other.id]) === String(value))) return 'distinct'
    return null
  }
  const missing = () => list.filter((step) => problem(step)).map((step) => ({ id: step.id, error: problem(step) }))
  return {
    steps: list, total, namespace: ns,
    get index() { return index },
    get answers() { return { ...answers } },
    get saved() { return saved },
    get submitted() { return submitted },
    isReview: () => index === list.length,
    current: () => stepAt(index),
    progress: () => ({ n: index + 1, total }),
    /** Records an answer; a value that is not one of the step's options, or an unknown step, is ignored. An empty value clears it. */
    answer(id, value) {
      const step = list.find((candidate) => candidate.id === id)
      if (!step) return false
      if (step.kind === 'text') {
        const typed = String(value ?? '')
        const text = step.verbatim ? (Number.isInteger(step.maxLength) ? typed.slice(0, step.maxLength) : typed) : typed.trim()
        if (!text) { delete answers[id]; return true }
        if (!step.verbatim && Number.isInteger(step.maxLength) && text.length > step.maxLength) return false
        answers[id] = text
        return true
      }
      if (step.kind === 'multi') {
        const chosen = listOf(step, value)
        if (!chosen.length) { delete answers[id]; return true }
        if (!chosen.every((item) => allowed(step, item))) return false
        answers[id] = joinMulti(step, chosen)
        return true
      }
      if (isEmpty(value)) { delete answers[id]; return true }
      if (!allowed(step, value)) return false
      answers[id] = String(value)
      return true
    },
    /** On a multi step, adds the value to the chosen ones or removes it. Other steps and values that are not options are ignored. */
    toggle(id, value) {
      const step = list.find((candidate) => candidate.id === id)
      if (!step || step.kind !== 'multi' || !allowed(step, value)) return false
      const chosen = listOf(step, answers[id])
      const next = chosen.includes(String(value)) ? chosen.filter((item) => item !== String(value)) : [...chosen, String(value)]
      return this.answer(id, next)
    },
    /** The chosen values of a multi step, in option order. */
    values: (id) => { const step = list.find((candidate) => candidate.id === id); return step && step.kind === 'multi' ? listOf(step, answers[id]) : [] },
    /** Next validates the current step, so a required answer or a consent cannot be passed over. On Review it does nothing. */
    next() { if (index >= list.length) return { ok: true }; const error = problem(stepAt(index)); if (error) return { ok: false, error }; index += 1; return { ok: true } },
    back() { if (index > 0) index -= 1; return index },
    /** Skip is only for optional steps; a skipped step stays unanswered. A required step, including a consent, cannot be skipped. */
    skip() { const step = stepAt(index); if (!step || step.required) return { ok: false, error: 'required' }; delete answers[step.id]; index += 1; return { ok: true } },
    goTo(target) { const i = typeof target === 'number' ? target : list.findIndex((step) => step.id === target); if (Number.isInteger(i) && i >= 0 && i <= list.length) index = i; return index },
    /** One row per question, in order. These are exactly the answers Submit reports. */
    review: () => list.map((step) => ({ id: step.id, label: step.label, kind: step.kind, value: answers[step.id], required: step.required, error: problem(step) })),
    missing,
    canSubmit: () => missing().length === 0,
    /** Submit works only from Review with nothing missing, and returns exactly the answers Review lists. Nothing is stored. */
    submit() {
      if (index !== list.length) return { ok: false, error: 'not-review' }
      const gaps = missing()
      if (gaps.length) return { ok: false, error: 'missing', missing: gaps }
      submitted = true
      return { ok: true, answers: { ...answers } }
    },
    /** Save and finish later: leave, keeping the answers and place in memory for this session only. */
    saveForLater() { saved = true },
    resume() { saved = false },
    error: () => problem(stepAt(index)),
  }
}

/** Words the wizard shows, in the two supported locales. A caller may pass its own catalogue with the same keys. */
export const WIZARD_MESSAGES = Object.freeze({
  'en-US': Object.freeze({
    stepOf: 'Step {n} of {total}', review: 'Review your answers', back: 'Back', next: 'Next', submit: 'Submit', skip: 'Skip for now', later: 'Save and finish later',
    helpChoose: 'Help me choose', required: 'Required', optional: 'Optional', edit: 'Edit', needed: 'Needed', notAnswered: 'Not answered', yes: 'Yes',
    errRequired: 'Answer this question to continue.', errDistinct: 'Choose a different option; each choice must be different.', errMissing: 'Some required answers are missing. Use Edit to add them.',
    dismiss: 'Dismiss', helpLabel: 'Help with this question',
  }),
  'es-US': Object.freeze({
    stepOf: 'Paso {n} de {total}', review: 'Revise sus respuestas', back: 'Atrás', next: 'Siguiente', submit: 'Enviar', skip: 'Omitir por ahora', later: 'Guardar y terminar después',
    helpChoose: 'Ayúdeme a elegir', required: 'Obligatorio', optional: 'Opcional', edit: 'Editar', needed: 'Falta', notAnswered: 'Sin responder', yes: 'Sí',
    errRequired: 'Responda esta pregunta para continuar.', errDistinct: 'Elija otra opción; cada opción debe ser distinta.', errMissing: 'Faltan respuestas obligatorias. Use Editar para añadirlas.',
    dismiss: 'Cerrar', helpLabel: 'Ayuda con esta pregunta',
  }),
})

const fill = (template, values) => String(template).replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''))
/** A caller's text is a string or `{ en, es }` (or `{ 'en-US', 'es-US' }`); pick the one for the locale, falling back to English. */
const pick = (value, locale) => {
  if (value && typeof value === 'object') return String(value[locale] ?? value[locale.slice(0, 2)] ?? value.en ?? value['en-US'] ?? '')
  return String(value ?? '')
}
const chosenOf = (step, value) => String(value ?? '').split(separatorOf(step)).filter(Boolean)
const number = (locale, value) => new Intl.NumberFormat(locale).format(value)

const sentinel = 'wz'
/**
 * Renders the wizard's current page: a step, the Review step, or (when `doneBody` is given and the wizard is submitted) the sent page.
 * Every button reports through `data-action`: wz-pick (with data-value), wz-next, wz-back, wz-skip, wz-later, wz-help,
 * wz-help-close, wz-edit (with data-id), wz-submit. The caller handles them, calls the wizard, and re-renders.
 * With a `namespace` (here, or the one the wizard was created with) each is `<namespace>-wz-<name>` instead (see `wizardActions`).
 * Optional layout settings for forms that need them, all off by default: `formKey` (adds `data-form-wizard` to the section),
 * `previewLabel` (a read-only check button beside Submit, action `<namespace>-wz-preview`), `hintBelow` (a step's hint under its field),
 * `reviewNoteFirst` (the Review note above the answers), and `plainHeading` (a level 3 question keeps the wizard's own look).
 *
 * `locale` is en-US or es-US; `messages` replaces the built-in catalogue; `error` is a code from the last Next or Submit;
 * `help` is trusted markup for the AI's answer to Help me choose (the AI explains and suggests, the person decides, G-037);
 * `reviewNote` is trusted markup shown on the Review step above Submit, such as what will be shared and with whom;
 * `heading` is the form's name shown above the step; `headingLevel` (1 to 3, default 1) is the level of the step's question. Answers and text are escaped here.
 */
export const wizardView = ({ wizard, locale = 'en-US', messages = WIZARD_MESSAGES[locale] ?? WIZARD_MESSAGES['en-US'], heading = '', error = null, help = '', doneBody = null, id = sentinel, headingLevel = 1, reviewNote = '', namespace = wizard?.namespace ?? '', formKey = '', previewLabel = '', hintBelow = false, reviewNoteFirst = false, plainHeading = false }) => {
  if (!wizard) throw new TypeError('wizardView needs a wizard')
  const act = (name) => wizardAction(namespace, name)
  const keyAttr = formKey ? raw(` data-form-wizard="${escapeHtml(formKey)}"`) : ''
  const m = messages
  const level = [1, 2, 3].includes(headingLevel) ? headingLevel : 1
  const { n, total } = wizard.progress()
  const stepText = fill(m.stepOf, { n: number(locale, n), total: number(locale, total) })
  const errorText = error === 'required' ? m.errRequired : error === 'distinct' ? m.errDistinct : error === 'missing' ? m.errMissing : ''
  const titleId = `${id}-title`
  const open = (text) => html`${raw(`<h${level} class="ds-wizard__title" id="${escapeHtml(titleId)}" tabindex="-1"${plainHeading && level === 3 ? ' style="text-transform:none;letter-spacing:normal;color:inherit"' : ''}>`)}${text}${raw(`</h${level}>`)}`
  if (wizard.submitted && doneBody) return html`<section class="ds-wizard" data-wizard aria-labelledby="${titleId}">${doneBody}</section>`
  const progress = html`<p class="ds-wizard__step-of">${stepText}</p><div class="ds-wizard__progress" role="progressbar" aria-valuemin="1" aria-valuemax="${total}" aria-valuenow="${n}" aria-label="${stepText}"><i style="inline-size:${Math.round((n / total) * 100)}%"></i></div>`
  const top = html`<div class="ds-wizard__top"><p class="ds-wizard__heading">${heading}</p><button type="button" class="ds-button ds-button--quiet" data-action="${act('later')}">${m.later}</button></div>`
  const helpBox = help ? html`<div class="ds-wizard__help" role="status" aria-live="polite"><div class="ds-wizard__help-head"><p class="ds-wizard__help-label">${m.helpLabel}</p><button type="button" class="ds-button ds-button--quiet" data-action="${act('help-close')}">${m.dismiss}</button></div><div class="ds-wizard__help-body">${help}</div></div>` : ''
  const answerText = (step, value) => {
    if (isEmpty(value)) return step.emptyShown !== undefined ? pick(step.emptyShown, locale) : m.notAnswered
    if (step.kind === 'check') return m.yes
    if (step.kind === 'text') return step.multiline ? html`<span style="white-space:pre-wrap">${String(value)}</span>` : String(value)
    if (step.kind === 'multi') {
      const words = chosenOf(step, value).map((item) => { const option = step.options.find((candidate) => String(candidate.value) === item); return option ? pick(option.label, locale) : item })
      return step.conjunction ? new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(words) : words.join(', ')
    }
    const option = step.options.find((candidate) => String(candidate.value) === String(value))
    return option ? pick(option.label, locale) : String(value)
  }
  if (wizard.isReview()) {
    const rows = wizard.review()
    return html`<section class="ds-wizard" data-wizard${keyAttr} data-wizard-step="review" aria-labelledby="${titleId}">${top}${progress}
      ${open(m.review)}
      ${reviewNote && reviewNoteFirst ? html`<div class="ds-wizard__review-note" data-wizard-review-note>${reviewNote}</div>` : ''}
      <dl class="ds-wizard__review" data-wizard-review>${rows.map((row) => {
        const step = wizard.steps.find((candidate) => candidate.id === row.id)
        const label = pick(row.label, locale)
        return html`<div class="ds-wizard__row${row.error ? ' ds-wizard__row--bad' : ''}"><dt>${label}</dt><dd>${answerText(step, row.value)}${row.error ? html` <b class="ds-wizard__needed">${m.needed}</b>` : ''}</dd><dd class="ds-wizard__edit"><button type="button" class="ds-button ds-button--quiet" data-action="${act('edit')}" data-id="${row.id}" aria-label="${m.edit}: ${label}">${m.edit}</button></dd></div>`
      })}</dl>
      ${reviewNote && !reviewNoteFirst ? html`<div class="ds-wizard__review-note" data-wizard-review-note>${reviewNote}</div>` : ''}
      ${errorText ? html`<p class="ds-wizard__error" role="alert">${errorText}</p>` : ''}
      <div class="ds-wizard__actions"><button type="button" class="ds-button" data-action="${act('back')}">${m.back}</button>${previewLabel ? html`<button type="button" class="ds-button" data-action="${act('preview')}">${previewLabel}</button>` : ''}<button type="button" class="ds-button ds-button--primary" data-action="${act('submit')}">${m.submit}</button></div>${helpBox}</section>`
  }
  const step = wizard.current()
  const value = wizard.answers[step.id]
  const pressed = (option) => (step.kind === 'multi' ? chosenOf(step, value).includes(String(option.value)) : String(value) === String(option.value))
  const taken = (option) => step.group && wizard.steps.some((other) => other !== step && other.group === step.group && wizard.answers[other.id] === String(option.value))
  const options = (step.options ?? []).map((option) => html`<button type="button" class="ds-button ds-wizard__option" data-action="${act('pick')}" data-value="${option.value}" aria-pressed="${String(pressed(option))}"${taken(option) ? raw(` aria-describedby="${escapeHtml(id)}-error"`) : ''}>${pick(option.label, locale)}</button>`)
  const ends = step.kind === 'scale' && Array.isArray(step.scaleEnds) ? step.scaleEnds.map((end) => pick(end, locale)).join(' · ') : ''
  const hint = step.hint ? html`<p class="ds-wizard__hint" id="${id}-hint">${pick(step.hint, locale)}</p>` : ''
  const describedBy = step.hint ? raw(`aria-describedby="${escapeHtml(id)}-hint ${escapeHtml(id)}-error"`) : raw(`aria-describedby="${escapeHtml(id)}-error"`)
  const maxAttr = Number.isInteger(step.maxLength) ? raw(`maxlength="${step.maxLength}"`) : ''
  // A form-style field also carries the question as its own name, as the recruiting forms' fields always did.
  const nameAttr = step.form ? html` aria-label="${pick(step.question, locale)}"` : ''
  const typed = () => {
    if (step.multiline) {
      const area = html`<textarea${step.form ? '' : raw(' class="ds-wizard__input"')} id="${id}-input" name="${step.id}" data-wizard-input="${step.id}"${step.form ? raw(' dir="auto"') : ''} rows="${step.rows ?? 5}" ${maxAttr} aria-labelledby="${titleId}"${nameAttr} ${describedBy}>${value ?? ''}</textarea>`
      return step.form ? html`<div class="field field--grow">${area}</div>` : area
    }
    const input = html`<input${step.form ? '' : raw(' class="ds-wizard__input"')} type="text" id="${id}-input" name="${step.id}" data-wizard-input="${step.id}"${step.form ? raw(' dir="auto"') : ''} value="${value ?? ''}" ${maxAttr} autocomplete="${step.autocomplete ?? 'off'}" aria-labelledby="${titleId}"${nameAttr} ${describedBy}>`
    return step.form ? html`<div class="field field--grow">${input}</div>` : input
  }
  // A long list scrolls inside its own box, which the keyboard can reach, instead of lengthening the page.
  const scroll = step.scroll ? raw(' tabindex="0" style="max-block-size:min(24rem,60vh);overflow:auto;padding-inline-end:var(--space-2)"') : ''
  const field = step.kind === 'text' ? typed()
    : step.options.length ? html`<div class="ds-wizard__options ds-wizard__options--${step.kind}" role="group" aria-labelledby="${titleId}" data-wizard-options${scroll}>${options}</div>`
      : html`<p class="ds-wizard__hint">${pick(step.emptyNote ?? '', locale)}</p>`
  return html`<section class="ds-wizard" data-wizard${keyAttr} data-wizard-step="${step.id}" aria-labelledby="${titleId}">${top}${progress}
    <p class="ds-wizard__req${step.required ? ' ds-wizard__req--must' : ''}">${step.required ? m.required : m.optional}</p>
    ${open(pick(step.question, locale))}
    ${step.note && n === 1 ? html`<p class="ds-wizard__note">${pick(step.note, locale)}</p>` : ''}
    ${hintBelow ? '' : hint}
    ${field}
    ${hintBelow ? hint : ''}
    ${ends ? html`<p class="ds-wizard__hint">${ends}</p>` : ''}
    <p class="ds-wizard__error" id="${id}-error" role="alert">${errorText}</p>
    <div class="ds-wizard__actions"><button type="button" class="ds-button" data-action="${act('back')}" ${n === 1 ? raw('disabled') : ''}>${m.back}</button><button type="button" class="ds-button ds-button--primary" data-action="${act('next')}">${m.next}</button>${step.required ? '' : html`<button type="button" class="ds-button" data-action="${act('skip')}">${m.skip}</button>`}${step.help ? html`<button type="button" class="ds-button ds-wizard__ask" data-action="${act('help')}">${m.helpChoose}</button>` : ''}</div>${helpBox}</section>`
}
