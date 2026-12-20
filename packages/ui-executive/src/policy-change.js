import { button, createFormatters, createMessages, html, statusPill } from '@highered/shared-ui'
import { plainOf } from './forecast-copy.js'

/**
 * The Provost's policy-change screen (8.16.11). The Provost names a course and the prerequisite a change would add, sees a projection
 * from published records (students affected; graduation delay, capacity and cost only when the platform has a source, otherwise
 * "not loaded"), and sends the change to the registrar as a governed request. The projection is a proposal and a forecast, never a
 * decision (G-003); nothing changes until the registrar decides. The prototype computes its projection from a small labelled
 * fixture; the connected screen shows the server's projection and files the server's request.
 */
export const POLICY_CHANGE_PATHS = Object.freeze({ impact: '/v1/platform/provost/policy-impact', request: '/v1/academics/policy-change' })

export const POLICY_CHANGE_MESSAGES = {
  'en-US': {
    'title': 'Try a policy change',
    'purpose': 'See who a rule change would reach before you propose it. The registrar decides and carries it out.',
    'prototype': 'Prototype: figures here come from sample data, not from the college’s records.',
    'course': 'Course',
    'prerequisite': 'New prerequisite',
    'help': 'Example: BIO 301 and BIO 201.',
    'run': 'Show the projection',
    'projection': 'Projection',
    'label': 'A projection, not a decision',
    'enrolled': 'Students enrolled now: {count}',
    'sections': 'Sections involved: {count}',
    'affected': 'Students with no recorded completion of the prerequisite: {count}',
    'delay': 'Graduation delay',
    'capacity': 'Capacity',
    'cost': 'Cost',
    'notLoaded': 'not loaded',
    'reason.no_completion_records': 'No completion records for the prerequisite are published yet.',
    'reason.no_degree_requirement_source': 'No degree-requirement source is connected.',
    'reason.no_forecast_source': 'No forecast source is connected.',
    'reason.no_cost_source': 'No cost source is connected.',
    'send': 'Send to the registrar',
    'sent': 'Sent to the registrar. Nothing changes until the registrar decides.',
    'sending.refused': 'The request was not sent. {reason}',
    'error.COURSE_UNKNOWN': 'No published section or enrollment names that course.',
    'error.COURSE_REQUIRED': 'Name the course the change applies to.',
    'error.PREREQUISITE_REQUIRED': 'Name the prerequisite course.',
    'error.PREREQUISITE_SELF': 'A course cannot be its own prerequisite.',
    'error.unavailable': 'The projection could not be loaded.',
    'roles': 'The Provost proposes. The registrar decides and implements. Every step is recorded.',
  },
  'es-US': {
    'title': 'Probar un cambio de política',
    'purpose': 'Vea a quién alcanzaría un cambio de regla antes de proponerlo. El registrador decide y lo lleva a cabo.',
    'prototype': 'Prototipo: las cifras provienen de datos de muestra, no de los registros de la universidad.',
    'course': 'Curso',
    'prerequisite': 'Nuevo prerrequisito',
    'help': 'Ejemplo: BIO 301 y BIO 201.',
    'run': 'Mostrar la proyección',
    'projection': 'Proyección',
    'label': 'Una proyección, no una decisión',
    'enrolled': 'Estudiantes matriculados ahora: {count}',
    'sections': 'Secciones involucradas: {count}',
    'affected': 'Estudiantes sin finalización registrada del prerrequisito: {count}',
    'delay': 'Retraso de graduación',
    'capacity': 'Capacidad',
    'cost': 'Costo',
    'notLoaded': 'no cargado',
    'reason.no_completion_records': 'Todavía no se publican registros de finalización del prerrequisito.',
    'reason.no_degree_requirement_source': 'No hay una fuente de requisitos de titulación conectada.',
    'reason.no_forecast_source': 'No hay una fuente de pronóstico conectada.',
    'reason.no_cost_source': 'No hay una fuente de costos conectada.',
    'send': 'Enviar al registrador',
    'sent': 'Enviado al registrador. No cambia nada hasta que el registrador decida.',
    'sending.refused': 'La solicitud no se envió. {reason}',
    'error.COURSE_UNKNOWN': 'Ninguna sección ni matrícula publicada nombra ese curso.',
    'error.COURSE_REQUIRED': 'Indique el curso al que se aplica el cambio.',
    'error.PREREQUISITE_REQUIRED': 'Indique el curso prerrequisito.',
    'error.PREREQUISITE_SELF': 'Un curso no puede ser su propio prerrequisito.',
    'error.unavailable': 'No se pudo cargar la proyección.',
    'roles': 'El Provost propone. El registrador decide e implementa. Cada paso queda registrado.',
  },
}

const cache = new Map()
const messagesFor = (preferences = {}) => {
  const key = JSON.stringify([preferences.language, preferences.locale])
  if (!cache.has(key)) { if (cache.size >= 16) cache.clear(); cache.set(key, createMessages(POLICY_CHANGE_MESSAGES, preferences)) }
  return cache.get(key)
}

const KNOWN_ERRORS = ['COURSE_UNKNOWN', 'COURSE_REQUIRED', 'PREREQUISITE_REQUIRED', 'PREREQUISITE_SELF']
const errorId = (code) => `error.${KNOWN_ERRORS.includes(code) ? code : 'unavailable'}`
const key = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
/** Sample records for the prototype only. A course the sample does not hold is unknown, exactly as the server refuses one. */
const SAMPLE = Object.freeze({
  BIO301: { sections: 3, enrolled: 84, completions: { BIO201: 53 } },
  CHEM201: { sections: 2, enrolled: 52, completions: {} },
})
export const sampleProjection = ({ course, prerequisite }) => {
  const id = key(course), pre = key(prerequisite)
  if (!id) return { error: 'COURSE_REQUIRED' }
  if (!pre) return { error: 'PREREQUISITE_REQUIRED' }
  if (id === pre) return { error: 'PREREQUISITE_SELF' }
  const row = SAMPLE[id]
  if (!row) return { error: 'COURSE_UNKNOWN' }
  const known = Object.hasOwn(row.completions, pre)
  return {
    result: {
      label: 'projection', change: { kind: 'add_prerequisite', courseId: id, prerequisiteId: pre }, sectionsInvolved: row.sections, enrolledNow: row.enrolled,
      affected: known ? { value: row.enrolled - row.completions[pre] } : { value: null, reason: 'no_completion_records' },
      graduationDelay: { value: null, reason: 'no_degree_requirement_source' }, capacity: { value: null, reason: 'no_forecast_source' }, cost: { value: null, reason: 'no_cost_source' },
    },
  }
}

/** What to send for the request: the change only. The server recomputes the projection and ignores any figure from here. */
export const requestBody = (form) => ({ payload: { kind: 'add_prerequisite', course: String(form.course ?? '').trim(), prerequisite: String(form.prerequisite ?? '').trim() }, rationale: `Proposed prerequisite ${String(form.prerequisite ?? '').trim()} for ${String(form.course ?? '').trim()}.` })

/** The panel. `panel` = { form, result, error, sent, refused, live }, all from view state; a missing result simply shows the form. */
export const renderPolicyChange = (state, panel = {}) => {
  const messages = messagesFor(state.preferences), say = (id, values) => messages.message(id, values)
  const plain = (id, values) => plainOf(messages.message(id, values))
  const formats = createFormatters(state.preferences)
  const count = (value) => plainOf(formats.number(value))
  const form = panel.form ?? {}, result = panel.result
  const formName = panel.live ? 'policy-change-live' : 'policy-change'
  const figure = (id, entry) => html`<li><strong>${say(id)}</strong> ${entry?.value === null || entry === undefined ? html`${statusPill({ label: say('notLoaded'), tone: 'warn' })} <span class="muted">${say(`reason.${entry?.reason ?? 'no_cost_source'}`)}</span>` : html`${count(entry.value)}`}</li>`
  return html`<section class="card" data-policy-change aria-labelledby="pc-title">
    <h2 id="pc-title">${say('title')}</h2>
    <p class="muted">${say('purpose')}</p>
    ${panel.live ? '' : html`<p role="note" data-prototype-note>${say('prototype')}</p>`}
    <form data-form="${formName}">
      <div class="fields">
        <label for="pc-course">${say('course')}</label><input id="pc-course" name="course" type="text" maxlength="30" autocomplete="off" value="${form.course ?? ''}" />
        <label for="pc-prerequisite">${say('prerequisite')}</label><input id="pc-prerequisite" name="prerequisite" type="text" maxlength="30" autocomplete="off" value="${form.prerequisite ?? ''}" aria-describedby="pc-help" />
      </div>
      <p id="pc-help" class="muted">${say('help')}</p>
      <div class="row">${button({ label: say('run'), type: 'submit' })}</div>
    </form>
    ${panel.error ? html`<p role="alert" data-policy-error>${say(errorId(panel.error))}</p>` : ''}
    ${result ? html`<div data-policy-projection aria-live="polite">
      <h3>${say('projection')} ${statusPill({ label: say('label'), tone: 'info' })}</h3>
      <ul>
        <li>${say('enrolled', { count: count(result.enrolledNow) })}</li>
        <li>${say('sections', { count: count(result.sectionsInvolved) })}</li>
        ${result.affected?.value === null || result.affected === undefined ? html`<li><strong>${say('affected', { count: plain('notLoaded') })}</strong> <span class="muted">${say(`reason.${result.affected?.reason ?? 'no_completion_records'}`)}</span></li>` : html`<li>${say('affected', { count: count(result.affected.value) })}</li>`}
        ${figure('delay', result.graduationDelay)}${figure('capacity', result.capacity)}${figure('cost', result.cost)}
      </ul>
      ${panel.sent ? html`<p role="status" data-policy-sent>${say('sent')}</p>` : html`<div class="row">${button({ label: say('send'), data: { action: panel.live ? 'policy-change-send-live' : 'policy-change-send' } })}</div>`}
      ${panel.refused ? html`<p role="alert">${say('sending.refused', { reason: plain(errorId(panel.refused)) })}</p>` : ''}
    </div>` : ''}
    <p class="muted">${say('roles')}</p>
  </section>`
}
