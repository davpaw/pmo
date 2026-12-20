import { button, createMessages, html, statusPill, toHtml } from '@highered/shared-ui'

/**
 * The Schedule screen's planning blocks (8.27.60): the trusted schedule advisor card, My schedule as a list or a calendar, up to
 * three alternatives with a status and the reason for it, and the line that says who does what. Every status, fit label and reason
 * comes from the options the server built (rule results are met, not met or cannot be checked); one it did not supply reads "not
 * provided", never a guess. A schedule that breaks a rule the student must meet cannot be made primary. Making one primary is the
 * existing schedule-plan request, which saves a plan and registers nothing. All words are whole messages (G-036).
 */
export const PLAN_MESSAGES = {
  'en-US': {
    'advisor.eyebrow': 'Trusted schedule advisor',
    'advisor.title': 'Use your approved context to curate options',
    'advisor.body': 'You choose what is shared.',
    'advisor.on': 'Sharing: on',
    'advisor.off': 'Sharing: off',
    'advisor.unknown': 'Sharing: not read',
    'advisor.action': 'Use my approved context',
    'advisor.review': 'Review what I share',
    'mine.eyebrow': 'My schedule',
    'mine.title': '{name}',
    'mine.name.primary': 'Primary plan',
    'mine.name.current': 'Your classes',
    'mine.view': 'How to show my schedule',
    'mine.list': 'List',
    'mine.calendar': 'Calendar',
    'mine.empty': 'You are not registered for any class yet.',
    'mine.noTime': 'time not published',
    'status.failed': 'Failed validation',
    'status.ready': 'Ready for submission',
    'status.standby': 'Standby fallback',
    'status.unchecked': 'Not fully checked',
    'status.notProvided': 'Status not provided',
    'fit.mornings': 'Mornings',
    'fit.afternoons': 'Afternoons',
    'fit.fewest-days': 'Fewest days',
    'fit.notProvided': 'Fit not given',
    'option.name': 'Schedule {id}',
    'reason.failed': 'Breaks: {rules}.',
    'reason.ready': 'Meets all rules.',
    'reason.weaker': 'Weaker on: {rules}.',
    'reason.unchecked': 'Unchecked: {rules}.',
    'reason.notProvided': 'Reason not provided.',
    'primary.make': 'Make primary',
    'primary.is': 'Primary plan',
    'primary.blocked': 'Cannot be primary',
    'plans.title': 'Alternatives',
    'plans.proposal': 'Proposal',
    'plans.none': 'No alternatives have been built for you.',
    'plans.withheld': '{count, plural, one {# built schedule is not shown because it broke a rule you must meet.} other {# built schedules are not shown because they broke a rule you must meet.}}',
    'plans.prototype': 'Prototype: sample data.',
  },
  'es-US': {
    'advisor.eyebrow': 'Asesor de horario de confianza',
    'advisor.title': 'Prepare opciones con su contexto',
    'advisor.body': 'Usted elige qué se comparte.',
    'advisor.on': 'Compartiendo: sí',
    'advisor.off': 'Compartiendo: no',
    'advisor.unknown': 'Compartiendo: sin leer',
    'advisor.action': 'Usar mi contexto',
    'advisor.review': 'Revisar lo que comparto',
    'mine.eyebrow': 'Mi horario',
    'mine.title': '{name}',
    'mine.name.primary': 'Plan principal',
    'mine.name.current': 'Sus clases',
    'mine.view': 'Cómo mostrar mi horario',
    'mine.list': 'Lista',
    'mine.calendar': 'Calendario',
    'mine.empty': 'Todavía no está inscrito en ninguna clase.',
    'mine.noTime': 'horario no publicado',
    'status.failed': 'No pasó la validación',
    'status.ready': 'Listo para enviar',
    'status.standby': 'Plan de reserva',
    'status.unchecked': 'Sin verificar',
    'status.notProvided': 'Estado no indicado',
    'fit.mornings': 'Mañanas',
    'fit.afternoons': 'Tardes',
    'fit.fewest-days': 'Menos días',
    'fit.notProvided': 'Sin ajuste',
    'option.name': 'Horario {id}',
    'reason.failed': 'Incumple: {rules}.',
    'reason.ready': 'Cumple las reglas.',
    'reason.weaker': 'Más débil en: {rules}.',
    'reason.unchecked': 'Sin verificar: {rules}.',
    'reason.notProvided': 'Motivo no indicado.',
    'primary.make': 'Hacer principal',
    'primary.is': 'Plan principal',
    'primary.blocked': 'No puede ser principal',
    'plans.title': 'Alternativas',
    'plans.proposal': 'Propuesta',
    'plans.none': 'No se han preparado alternativas para usted.',
    'plans.withheld': '{count, plural, one {# horario preparado no se muestra porque incumplió una regla obligatoria.} other {# horarios preparados no se muestran porque incumplieron una regla obligatoria.}}',
    'plans.prototype': 'Prototipo: datos de muestra.',
  },
}

const cache = new Map()
const messagesFor = (preferences = {}) => {
  const key = JSON.stringify([preferences.language, preferences.locale])
  if (!cache.has(key)) { if (cache.size >= 16) cache.clear(); cache.set(key, createMessages(PLAN_MESSAGES, preferences)) }
  return cache.get(key)
}
const FIT = ['mornings', 'afternoons', 'fewest-days']

/**
 * The status of each option, from its rule results alone. A rule the student must meet that is not met fails it; one that cannot be
 * checked leaves it not fully checked; otherwise it is ready, and the first ready one is Ready for submission and the later ones are
 * Standby fallbacks. `rules` are { id, level, label, met } with met true, false or null.
 */
export const planStatuses = (options) => {
  let firstReady = true
  return options.map((option) => {
    const rules = Array.isArray(option.rules) ? option.rules : null
    if (!rules) return { id: option.id, status: null, failing: [], weaker: [], unchecked: [] }
    const must = rules.filter((rule) => rule.level === 'must')
    const failing = must.filter((rule) => rule.met === false).map((rule) => rule.label)
    const unchecked = must.filter((rule) => rule.met === null).map((rule) => rule.label)
    const weaker = rules.filter((rule) => rule.level !== 'must' && rule.met === false).map((rule) => rule.label)
    if (failing.length) return { id: option.id, status: 'failed', failing, weaker, unchecked }
    if (unchecked.length) return { id: option.id, status: 'unchecked', failing, weaker, unchecked }
    const status = firstReady ? 'ready' : 'standby'
    firstReady = false
    return { id: option.id, status, failing, weaker, unchecked }
  })
}

const TONE = { failed: 'danger', ready: 'ok', standby: 'info', unchecked: 'warn' }

export const renderAdvisorCard = (state, { context = null } = {}) => {
  const say = (id, values) => messagesFor(state.preferences).message(id, values)
  return html`<section class="card" aria-labelledby="advisor-title" data-advisor-card="${context === true ? 'on' : context === false ? 'off' : 'unknown'}">
    <div class="row row--between">
      <div class="stack"><h2 id="advisor-title">${say('advisor.title')}</h2></div>
      ${button({ label: say(context === true ? 'advisor.review' : 'advisor.action'), data: { action: 'navigate', route: 'preferences' } })}
    </div>
    <p role="status" class="muted">${say(context === true ? 'advisor.on' : context === false ? 'advisor.off' : 'advisor.unknown')}</p>
  </section>`
}

export const renderMySchedule = (state, { classes = [], primary = false, view = 'list', calendar = '' } = {}) => {
  const say = (id, values) => messagesFor(state.preferences).message(id, values)
  const plain = (id) => toHtml(messagesFor(state.preferences).message(id))
  return html`<section class="card stack" aria-labelledby="mine-title" data-my-schedule="${view}">
    <div class="row row--between">
      <div class="stack"><h2 id="mine-title">${say('mine.title', { name: plain(primary ? 'mine.name.primary' : 'mine.name.current') })}</h2></div>
      <div class="row" role="group" aria-label="${plain('mine.view')}">
        ${['list', 'calendar'].map((id) => html`<button type="button" class="ds-button ds-button--${view === id ? 'primary' : 'secondary'}" data-action="schedule-class-view" data-view="${id}" aria-pressed="${String(view === id)}">${say(`mine.${id}`)}</button>`)}
      </div>
    </div>
    ${view === 'calendar' ? calendar : classes.length ? html`<ul class="plain stack">${classes.map((item) => html`<li class="row row--between" data-class="${item.code}"><strong>${item.code}</strong><span>${item.time ?? say('mine.noTime')}</span></li>`)}</ul>` : html`<p class="muted">${say('mine.empty')}</p>`}
  </section>`
}

/** `options`: [{ id, name?, strategy, courses: [{ code, time }], rules }]; `primaryId`: the saved pick; `prototype` labels sample data. */
export const renderPlanCards = (state, { options = [], primaryId = null, withheld = 0, prototype = false, extra = '' } = {}) => {
  const say = (id, values) => messagesFor(state.preferences).message(id, values)
  const statuses = new Map(planStatuses(options).map((entry) => [entry.id, entry]))
  const card = (option) => {
    const entry = statuses.get(option.id), status = entry?.status ?? null
    const rules = (list) => list.join(', ')
    const reason = !entry || !status ? say('reason.notProvided') : status === 'failed' ? say('reason.failed', { rules: rules(entry.failing) }) : status === 'unchecked' ? say('reason.unchecked', { rules: rules(entry.unchecked) }) : entry.weaker.length ? say('reason.weaker', { rules: rules(entry.weaker) }) : say('reason.ready')
    const fit = FIT.includes(option.strategy) ? say(`fit.${option.strategy}`) : say('fit.notProvided')
    const isPrimary = primaryId === option.id, canMake = status === 'ready' || status === 'standby'
    return html`<article class="card stack" data-plan="${option.id}" data-plan-status="${status ?? 'unknown'}"${isPrimary ? html` aria-current="true"` : ''}>
      <div class="row row--between"><h3>${say('option.name', { id: option.id })}</h3>${statusPill({ label: status ? say(`status.${status}`) : say('status.notProvided'), tone: TONE[status] ?? 'neutral' })}</div>
      <p><strong>${fit}</strong></p>
      <ul>${option.courses.map((course) => html`<li>${course.code} ${course.time}</li>`)}</ul>
      ${status === 'ready' && !entry?.weaker.length ? '' : html`<p class="muted" data-plan-reason>${reason}</p>`}
      ${isPrimary ? html`<button type="button" class="ds-button ds-button--secondary" disabled>${say('primary.is')}</button>`
        : canMake ? button({ label: say('primary.make'), data: { action: 'registration-pick', option: option.id } })
          : html`<button type="button" class="ds-button ds-button--secondary" disabled>${say('primary.blocked')}</button>`}
    </article>`
  }
  return html`<section class="stack" aria-labelledby="plans-title" data-plans>
    <h2 id="plans-title">${say('plans.title')} ${statusPill({ label: say('plans.proposal'), tone: 'info' })}</h2>
    ${extra}
    ${options.length ? html`<div class="grid grid--3">${options.map(card)}</div>` : html`<p class="muted">${say('plans.none')}</p>`}
    ${withheld ? html`<p class="muted" data-plans-withheld>${say('plans.withheld', { count: withheld })}</p>` : ''}
  </section>`
}

/** The sample schedule the prototype shows, in the shape the connected screen builds from the server's options. */
export const SAMPLE_PLANS = Object.freeze({
  classes: [{ code: 'BIO-220', time: 'Tue/Thu 9:00 AM' }, { code: 'CHEM-201', time: 'Mon/Wed 1:00 PM' }, { code: 'STAT-210', time: 'Fri 4:00 PM' }],
  options: [
    { id: 'A', strategy: 'mornings', courses: [{ code: 'BIO-220', time: 'Tue/Thu 9:00 AM' }, { code: 'CHEM-201', time: 'Mon/Wed 1:00 PM' }, { code: 'STAT-210', time: 'Fri 4:00 PM' }], rules: [{ id: 'r1', level: 'must', label: 'No classes before 10:30 am', met: false }, { id: 'r2', level: 'must', label: 'No Friday classes', met: false }] },
    { id: 'B', strategy: 'afternoons', courses: [{ code: 'BIO-220', time: 'Tue/Thu 11:00 AM' }, { code: 'CHEM-201', time: 'Mon/Wed 1:00 PM' }, { code: 'STAT-210', time: 'Online async' }], rules: [{ id: 'r1', level: 'must', label: 'No classes before 10:30 am', met: true }, { id: 'r2', level: 'must', label: 'No Friday classes', met: true }] },
    { id: 'C', strategy: 'fewest-days', courses: [{ code: 'BIO-220', time: 'Tue/Thu 2:00 PM' }, { code: 'SCI-205', time: 'Mon/Wed 5:00 PM' }, { code: 'STAT-210', time: 'Online async' }], rules: [{ id: 'r1', level: 'must', label: 'No classes before 10:30 am', met: true }, { id: 'r2', level: 'must', label: 'No Friday classes', met: true }, { id: 'r3', level: 'nice', label: 'Preferred meeting times', met: false }] },
  ],
})
