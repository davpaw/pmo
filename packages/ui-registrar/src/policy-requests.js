import { button, createFormatters, createMessages, html, statusPill, toHtml } from '@highered/shared-ui'

/**
 * The registrar's view of the Provost's policy-change requests (8.16.12). A request arrives with its projection summary, labelled a
 * projection and never a decision (G-003); the registrar decides it in the decision list below, and approval sends it to this office to
 * carry out. The list of affected students is opened only here, by the registrar's role, and the server audits each opening. A figure
 * the platform did not supply reads not loaded, never zero.
 */
export const POLICY_CHANGE_UNIT = 'highered.academics.policy-change'
export const POLICY_LIST_PREFIX = '/v1/platform/registrar/policy-impact/students'

export const POLICY_REQUEST_MESSAGES = {
  'en-US': {
    'title': 'Policy changes from the Provost',
    'intro': 'The Provost proposes; you decide and carry out. Decide each request in the list below. Approving records the decision and sends it to you to carry out; nothing changes by approval alone.',
    'prototype': 'Prototype: this request and its figures are sample data, not the college’s records.',
    'none': 'No policy change from the Provost is waiting.',
    'request': 'Add {prerequisite} as a prerequisite of {course}',
    'from': 'From the Provost',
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
    'open': 'Open the list of affected students',
    'listTitle': 'Affected students (opening this list is recorded)',
    'listEmpty': 'The list is not available: {reason}',
    'listFailed': 'The list could not be opened.',
    'decide': 'Decide this request in the list below.',
  },
  'es-US': {
    'title': 'Cambios de política del Provost',
    'intro': 'El Provost propone; usted decide y lleva a cabo. Decida cada solicitud en la lista de abajo. Aprobar registra la decisión y se la envía a usted para que la lleve a cabo; la aprobación por sí sola no cambia nada.',
    'prototype': 'Prototipo: esta solicitud y sus cifras son datos de muestra, no los registros de la universidad.',
    'none': 'No hay ningún cambio de política del Provost en espera.',
    'request': 'Agregar {prerequisite} como prerrequisito de {course}',
    'from': 'Del Provost',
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
    'open': 'Abrir la lista de estudiantes afectados',
    'listTitle': 'Estudiantes afectados (abrir esta lista queda registrado)',
    'listEmpty': 'La lista no está disponible: {reason}',
    'listFailed': 'No se pudo abrir la lista.',
    'decide': 'Decida esta solicitud en la lista de abajo.',
  },
}

const cache = new Map()
const messagesFor = (preferences = {}) => {
  const key = JSON.stringify([preferences.language, preferences.locale])
  if (!cache.has(key)) { if (cache.size >= 16) cache.clear(); cache.set(key, createMessages(POLICY_REQUEST_MESSAGES, preferences)) }
  return cache.get(key)
}
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }
const plainOf = (marker) => toHtml(marker).replace(/&(amp|lt|gt|quot|#39);/g, (_m, name) => ENTITIES[name])

/** The policy-change requests waiting in the inbox queue, as the screen shows them. Anything not a plain, well-formed request is left out. */
export const policyRequestsOf = (queue) => (Array.isArray(queue) ? queue : []).flatMap((item) => {
  const step = (item?.steps ?? []).find((entry) => entry?.workUnitId === POLICY_CHANGE_UNIT)
  const payload = step?.payload
  if (!item?.id || !payload?.change?.courseId || !payload?.projection) return []
  const listPath = typeof payload.affectedStudents?.listPath === 'string' && payload.affectedStudents.listPath.startsWith(POLICY_LIST_PREFIX) ? payload.affectedStudents.listPath : null
  return [{ id: String(item.id), course: String(payload.change.courseId), prerequisite: String(payload.change.prerequisiteId ?? ''), projection: payload.projection, listPath }]
})

/** True when the host's detail read is the registrar's affected-student list (it names the change and the students). */
export const isPolicyList = (body) => Boolean(body?.change?.courseId && 'students' in body)

/** The opened list, drawn as the host's detail view. Students are shown only here, to the registrar, and opening it was audited by the server. */
export const renderPolicyList = (state, body) => {
  const messages = messagesFor(state.preferences), say = (id, values) => messages.message(id, values)
  const students = Array.isArray(body.students) ? body.students.map(String) : null
  return html`<section class="card" data-policy-list role="status" aria-labelledby="policy-list-title">
    <h2 id="policy-list-title">${say('request', { course: String(body.change.courseId), prerequisite: String(body.change.prerequisiteId ?? '') })}</h2>
    <p>${statusPill({ label: say('label'), tone: 'info' })}</p>
    <h3>${say('listTitle')}</h3>
    ${students ? html`<ul>${students.map((student) => html`<li>${student}</li>`)}</ul>` : html`<p>${say('listEmpty', { reason: say(`reason.${body.reason ?? 'no_completion_records'}`) })}</p>`}
  </section>`
}

/** The sample request the prototype shows, with sample student references; the connected screen never uses it. */
export const SAMPLE_POLICY_REQUEST = Object.freeze({
  id: 'sample-policy-1', course: 'BIO301', prerequisite: 'BIO201', listPath: `${POLICY_LIST_PREFIX}?sample=1`,
  projection: { sectionsInvolved: 3, enrolledNow: 84, affected: { value: 31 }, graduationDelay: { value: null, reason: 'no_degree_requirement_source' }, capacity: { value: null, reason: 'no_forecast_source' }, cost: { value: null, reason: 'no_cost_source' } },
})
export const SAMPLE_POLICY_LIST = Object.freeze({ students: ['SAMPLE-0007', 'SAMPLE-0012', 'SAMPLE-0031'], count: 31 })

/** The panel. `lists` holds what has been opened, by request id: { students, count, reason } or { failed: true }. */
export const renderPolicyRequests = (state, { requests = [], lists = {}, prototype = false, live = true } = {}) => {
  const messages = messagesFor(state.preferences), say = (id, values) => messages.message(id, values)
  const formats = createFormatters(state.preferences ?? {})
  const count = (value) => plainOf(formats.number(value))
  const figure = (id, entry) => html`<li><strong>${say(id)}</strong> ${entry?.value === null || entry === undefined ? html`${statusPill({ label: say('notLoaded'), tone: 'warn' })} <span class="muted">${say(`reason.${entry?.reason ?? 'no_cost_source'}`)}</span>` : html`${count(entry.value)}`}</li>`
  const card = (request) => {
    const p = request.projection, list = lists[request.id]
    return html`<article class="card" data-policy-request="${request.id}">
      <h3>${say('request', { course: request.course, prerequisite: request.prerequisite })}</h3>
      <p>${statusPill({ label: say('from'), tone: 'neutral' })} ${statusPill({ label: say('label'), tone: 'info' })}</p>
      <ul>
        <li>${say('enrolled', { count: count(p.enrolledNow) })}</li>
        <li>${say('sections', { count: count(p.sectionsInvolved) })}</li>
        ${p.affected?.value === null || p.affected === undefined ? html`<li><strong>${say('affected', { count: plainOf(say('notLoaded')) })}</strong> <span class="muted">${say(`reason.${p.affected?.reason ?? 'no_completion_records'}`)}</span></li>` : html`<li>${say('affected', { count: count(p.affected.value) })}</li>`}
        ${figure('delay', p.graduationDelay)}${figure('capacity', p.capacity)}${figure('cost', p.cost)}
      </ul>
      ${request.listPath ? html`<div class="row">${button({ label: say('open'), kind: 'quiet', data: { action: live ? 'policy-list-open-live' : 'policy-list-open', id: request.id, path: request.listPath } })}</div>` : ''}
      ${list ? (list.failed ? html`<p role="alert">${say('listFailed')}</p>` : Array.isArray(list.students) ? html`<div data-policy-list role="status"><h4>${say('listTitle')}</h4><ul>${list.students.map((student) => html`<li>${student}</li>`)}</ul></div>` : html`<p role="status">${say('listEmpty', { reason: say(`reason.${list.reason ?? 'no_completion_records'}`) })}</p>`) : ''}
      <p class="muted">${say('decide')}</p>
    </article>`
  }
  return html`<section class="stack" data-policy-requests aria-labelledby="policy-requests-title">
    <h2 id="policy-requests-title">${say('title')}</h2>
    <p class="muted">${say('intro')}</p>
    ${prototype ? html`<p role="note" data-prototype-note>${say('prototype')}</p>` : ''}
    ${requests.length ? requests.map(card) : html`<p>${say('none')}</p>`}
  </section>`
}
