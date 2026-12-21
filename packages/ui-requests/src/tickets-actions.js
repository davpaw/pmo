import { TICKET_LIMITS, ticketText } from '../../../src/contracts/service-tickets.js'

/**
 * The ticket controls (step 8.10.19). A pill opens the form (view state only); sending is one governed write to the platform, which
 * checks it again; the office's Open is a read the platform records; a note and a close are writes by the owning office. Nothing here
 * keeps a ticket: what the page holds is the form's words until it is sent or cancelled.
 */
const keep = (store, patch) => store.setViewState({ ticketUi: patch })
const uiOf = (store) => store.getState()?.viewState?.ticketUi ?? {}
const BASE = '/v1/platform/service-tickets'

const read = (form) => { const data = new FormData(form); return { what: String(data.get('what') ?? ''), where: String(data.get('where') ?? ''), detail: String(data.get('detail') ?? '') } }

export const ticketBindings = {
  click: {
    'ticket-open': (store, el) => keep(store, { open: String(el.dataset.id ?? ''), values: {}, errors: {}, refused: null, sent: null }),
    'ticket-cancel': (store) => keep(store, {}),
    'ticket-read': (store, el) => store.loadDetail(`${BASE}/${encodeURIComponent(el.dataset.id)}`),
  },
  submit: {
    'service-ticket': async (store, form) => {
      const values = read(form), type = String(form.dataset.type ?? '')
      const errors = {}
      if (ticketText(values.what, TICKET_LIMITS.what) === null) errors.what = true
      if (ticketText(values.where, TICKET_LIMITS.where) === null) errors.where = true
      if (values.detail.trim() !== '' && ticketText(values.detail, TICKET_LIMITS.detail) === null) errors.detail = true
      if (Object.keys(errors).length) return keep(store, { open: type, values, errors, refused: null })
      const result = await store.change(BASE, { typeId: type, what: values.what.trim(), where: values.where.trim(), ...(values.detail.trim() ? { detail: values.detail.trim() } : {}) }, 'POST')
      const ticket = result?.body?.ticket
      if (result?.status === 201 && ticket) return keep(store, { sent: { reference: ticket.reference, office: ticket.office } })
      return keep(store, { open: type, values, errors: {}, refused: String(result?.body?.error?.code ?? result?.body?.code ?? result?.code ?? 'other').slice(0, 40) })
    },
    'ticket-office': async (store, form, event) => {
      const action = event.submitter?.value, id = String(form.dataset.id ?? '')
      if (!['note', 'close'].includes(action)) return undefined
      const text = String(new FormData(form).get('text') ?? '').trim()
      if (action === 'note' && ticketText(text, TICKET_LIMITS.note) === null) return keep(store, { noteError: id })
      keep(store, {})
      return store.change(`${BASE}/${encodeURIComponent(id)}/${action}`, text ? { text } : {}, 'POST')
    },
  },
}
