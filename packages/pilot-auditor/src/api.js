import { html } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/pilot-kernel'

export const auditResources = [
  { id: 'audit', label: 'Audit ledger', path: '/v1/platform/audit' },
  { id: 'events', label: 'Event history', path: '/v1/platform/events' },
  { id: 'verification', label: 'Server chain verification', path: '/v1/platform/audit/verify' },
  { id: 'retention', label: 'Retention report', path: '/v1/platform/retention' },
  { id: 'retention-control', label: 'Retention controls', path: '/v1/platform/retention/control' },
]
const allows = (path, method) => {
  if (method === 'GET' && /^\/v1\/platform\/events(?:\?|$)/.test(path)) {
    const url = new URL(path, 'https://audit.invalid')
    return [...url.searchParams].every(([key, value]) => key === 'type' && /^[a-zA-Z0-9_.-]{1,100}$/.test(value)) && url.searchParams.getAll('type').length <= 1
  }
  if (method !== 'GET' || !/^\/v1\/platform\/audit(?:\?|$)/.test(path)) return false
  const url = new URL(path, 'https://audit.invalid')
  return [...url.searchParams].every(([key, value]) => key === 'after' && /^\d{1,15}$/.test(value)) && url.searchParams.getAll('after').length <= 1
}
export const auditApi = {
  allows,
  render(id, body) {
    if (id === 'events' || (id === 'detail' && Array.isArray(body?.events))) return html`<p role="status">Showing ${Math.min(body.events?.length ?? 0, 100)} of ${body.total ?? 'an unknown number of'} matching events. This is a bounded view; withheld content is not available.</p>${renderApiRecord(body)}<form data-form="audit-events"><label>Event type <input name="type" maxlength="100" pattern="[a-zA-Z0-9_.-]+" required /></label><button class="btn" type="submit">Read matching events</button></form>`
    if (!['audit', 'detail'].includes(id)) return undefined
    const entries = body?.entries
    if (!Array.isArray(entries)) return html`<p role="alert">The server did not return audit entries. History is unavailable.</p>`
    const last = entries.at(-1)
    const complete = entries.length > 0 && entries.length <= 100 && entries.every((entry, index) => entry.seq === index + 1) && last.hash === body.head
    return html`<p role="status">${complete ? 'This page reaches the server head from the first entry.' : 'Incomplete history: this page does not establish the entire ledger history.'}</p>
      <p>Showing ${Math.min(entries.length, 100)} returned entries. Restricted entries and protected counts remain redacted by the server. Chain verification does not reveal withheld content.</p>
      ${body.protectedCounts ? html`<h3>Protected counts</h3>${renderApiRecord(body.protectedCounts)}` : ''}
      ${renderApiRecord(entries)}
      <p>Server head: ${body.head ?? 'Not supplied'}</p>
      <form data-form="audit-page"><label>Read entries after sequence <input name="after" type="number" min="0" max="999999999999999" step="1" required value="${last?.seq ?? 0}" /></label><button class="btn" type="submit">Read page</button></form>`
  },
  bindings: { submit: { 'audit-events': (store, form) => {
    const type = String(form.elements.namedItem('type')?.value ?? '')
    if (!/^[a-zA-Z0-9_.-]{1,100}$/.test(type)) return { ok: false, code: 'INVALID_TYPE' }
    return store.loadDetail(`/v1/platform/events?type=${encodeURIComponent(type)}`)
  }, 'audit-page': (store, form) => {
    const after = String(form.elements.namedItem('after')?.value ?? '')
    if (!/^\d{1,15}$/.test(after)) return { ok: false, code: 'INVALID_CURSOR' }
    return store.loadDetail(`/v1/platform/audit?after=${after}`)
  } } },
}
