import { html } from '@highered/shared-ui'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { educatorText as T, errorText, listOf } from './educator-copy.js'

// Step 8.81.7: the Educator in the composed suite reads and files through the real server as its own verified identity.
// Reads: the classes the instructor teaches (the server's subject check returns no one else's). Proposals: finalize and
// unlock, which the registrar decides. Nothing here changes a grade or a record by itself.
const unit = (key) => GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.id === `highered.records.${key}`)
const classes = { id: 'educator-classes', label: unit('class-roster').label, path: unit('class-roster').api.path }
const requests = { id: 'educator-requests', label: 'Grade requests', path: '/v1/platform/proposals' }
export const educatorResources = Object.freeze({ classes, requests })

const FINALIZE = unit('grade-finalization').api.path
const UNLOCK = unit('grade-unlock').api.path
const CLASS_ID = /^[a-z0-9-]{1,40}$/
const EXPORT = /^\/v1\/platform\/educator\/grades\/[a-z0-9-]{1,40}\/export$/
const bodyOf = (read) => read?.data?.data ?? read?.data
const field = (form, name) => String(form.elements.namedItem(name)?.value || '').trim()
const ours = (item) => (item.workUnitIds || item.steps?.map((step) => step.workUnitId) || []).some((id) => [unit('grade-finalization').id, unit('grade-unlock').id].includes(id))
const ready = (state) => state.identity.status === 'loaded' && state.resources[classes.id]?.status === 'loaded' && !state.resources[classes.id].stale && state.connection.online && !state.connection.needsRefresh && !state.connection.uncertain
const isEducator = (state) => Boolean(state.actor?.roles?.includes('educator'))
const taught = (state) => (Array.isArray(bodyOf(state.resources[classes.id])?.classes) ? bodyOf(state.resources[classes.id]).classes : [])

const held = new WeakMap(), outcomes = new WeakMap()
const once = (store, path, body) => {
  const actor = store.getState().actor, key = JSON.stringify([actor.id, path, body])
  let calls = held.get(store)
  if (!calls) { calls = new Map(); held.set(store, calls) }
  if (!calls.has(key)) calls.set(key, Promise.resolve(store.change(path, body)).then(async (response) => {
    if (store.getState().actor === actor) { outcomes.set(actor, response); await store.load() }
    if (response?.status >= 400 && response.status < 500) calls.delete(key)
    return response
  }))
  return calls.get(key)
}
const outcome = (state) => {
  const response = outcomes.get(state.actor)
  if (!response) return ''
  if (typeof response.body?.csv === 'string') return html`<p role="status" data-educator-exported>${T(state, 'api.exported', { rows: response.body.rows })}</p><p><a data-educator-download download="${response.body.filename}" href="data:text/csv;charset=utf-8,${encodeURIComponent(response.body.csv)}">${T(state, 'api.exportDownload', { name: response.body.filename })}</a></p>`
  return response.body?.proposal ? html`<p role="status" data-educator-sent>${T(state, 'api.sent')}</p>` : html`<p role="alert" data-educator-problem>${errorText(state, ['NOT_YOUR_CLASS', 'REASON_REQUIRED'].includes(response.body?.error?.code) ? response.body.error.code : 'CLASS_LOCKED')}</p>`
}
const requestForm = (state, item, kind) => html`<form class="stack" data-form="educator-${kind}" data-class="${item.id}">
  <div class="field" style="min-inline-size:0"><label for="api-${kind}-${item.id}">${T(state, 'api.reason')}</label><textarea id="api-${kind}-${item.id}" name="rationale" required minlength="3" maxlength="2000" style="inline-size:100%;min-inline-size:0"></textarea></div>
  <button type="submit" class="btn" ${ready(state) && isEducator(state) ? '' : 'disabled'}>${T(state, kind === 'finalize' ? 'api.finalize' : 'api.unlock', { title: item.title })}</button>
</form>`

export const educatorApi = Object.freeze({
  allows(path, method) {
    if (method === 'GET') return path === classes.path || new RegExp(`^${classes.path}\\?classId=[a-z0-9-]{1,40}$`).test(path)
    return method === 'POST' && ([FINALIZE, UNLOCK].includes(path) || EXPORT.test(path))
  },
  render(id, body, state) {
    const data = body.data ?? body
    if (id === classes.id) {
      const rows = Array.isArray(data.classes) ? data.classes : []
      return html`${outcome(state)}<section data-educator-api-classes>
        <h3>${T(state, 'api.title')}</h3><p class="small muted">${T(state, 'api.access')}</p>
        ${rows.length === 0 ? html`<p class="muted">${T(state, 'api.none')}</p>` : html`<div class="table-wrap" style="overflow-x:auto;inline-size:0;min-inline-size:100%"><table class="table"><caption class="sr-only">${T(state, 'api.title')}</caption>
          <thead><tr><th scope="col">${T(state, 'api.colClass')}</th><th scope="col">${T(state, 'api.colTerm')}</th><th scope="col">${T(state, 'api.colSections')}</th><th scope="col">${T(state, 'api.colStudents')}</th></tr></thead>
          <tbody>${rows.map((item) => html`<tr data-class="${item.id}"><th scope="row" style="overflow-wrap:anywhere">${item.title}</th><td>${item.term}</td><td>${listOf(state, item.sections ?? [])}</td><td>${item.students}</td></tr>`)}</tbody></table></div>`}
      </section>`
    }
    if (id === requests.id) {
      const mine = (Array.isArray(data.proposals) ? data.proposals : []).filter(ours)
      return html`${outcome(state)}<section data-educator-api-requests>
        <h3>${T(state, 'api.requestsTitle')}</h3><p class="small muted">${T(state, 'api.registrarDecides')}</p>
        ${taught(state).map((item) => html`<article class="card" data-class="${item.id}"><h4 style="overflow-wrap:anywhere">${item.title}</h4>${requestForm(state, item, 'finalize')}${requestForm(state, item, 'unlock')}${exportForm(state, item)}</article>`)}
        ${mine.length === 0 ? html`<p class="muted">${T(state, 'api.noRequests')}</p>` : html`<ul class="plain small">${mine.map((item) => html`<li data-proposal="${item.id}">${item.id}: ${item.status}</li>`)}</ul>`}
      </section>`
    }
    return ''
  },
  bindings: {
    submit: {
      'educator-finalize': (store, form) => file(store, form, FINALIZE),
      'educator-unlock': (store, form) => file(store, form, UNLOCK),
      'educator-export': (store, form) => exportGrades(store, form),
    },
  },
})

const exportGrades = (store, form) => {
  const state = store.getState(), classId = form.dataset.class, reason = field(form, 'reason')
  if (!isEducator(state) || !ready(state)) return { ok: false, code: 'NOT_READY' }
  if (!CLASS_ID.test(classId ?? '') || !taught(state).some((item) => item.id === classId)) return { ok: false, code: 'NOT_YOUR_CLASS' }
  if (reason.length < 10 || reason.length > 300) return { ok: false, code: 'REASON_REQUIRED' }
  return once(store, `/v1/platform/educator/grades/${classId}/export`, { reason })
}

const file = (store, form, path) => {
  const state = store.getState(), classId = form.dataset.class, rationale = field(form, 'rationale')
  if (!isEducator(state) || !ready(state)) return { ok: false, code: 'NOT_READY' }
  if (!CLASS_ID.test(classId ?? '') || !taught(state).some((item) => item.id === classId)) return { ok: false, code: 'NOT_YOUR_CLASS' }
  if (rationale.length < 3 || rationale.length > 2000) return { ok: false, code: 'RATIONALE_REQUIRED' }
  return once(store, path, { rationale, payload: { classId } })
}

const exportForm = (state, item) => html`<form class="stack" data-form="educator-export" data-class="${item.id}">
  <h5>${T(state, 'api.exportTitle')}</h5><p class="small muted">${T(state, 'api.exportWhy')}</p>
  <div class="field" style="min-inline-size:0"><label for="api-export-${item.id}">${T(state, 'api.exportReason')}</label><textarea id="api-export-${item.id}" name="reason" required minlength="10" maxlength="300" style="inline-size:100%;min-inline-size:0"></textarea></div>
  <button type="submit" class="btn" ${ready(state) && isEducator(state) ? '' : 'disabled'}>${T(state, 'api.exportButton', { title: item.title })}</button>
</form>`

export const educatorPlatform = Object.freeze({ roles: ['educator'], domain: educatorApi, routes: { classes: [classes], gradebook: [classes, requests], 'grade-intake': [classes], 'grade-history': [classes], 'class-setup': [classes] } })
