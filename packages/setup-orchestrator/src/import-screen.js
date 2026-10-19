import { toHtml } from '@highered/shared-ui'
import { createImportClient, parseCsv, stageFile } from './import-client.js'
import { renderImportView } from './import-view.js'

/**
 * The load-data screen. The sign-in token is held in a variable here and nowhere else:
 * not in storage, not in the address, not in the page.
 */
export const createImportScreen = ({ app, nav = '' }) => {
  let token = ''
  let client = null
  const state = { connected: false, baseUrl: '', entities: [], imports: [], reconciliation: [], notice: '', error: '', results: [], busy: false }

  const fail = (error) => { state.error = error?.message || 'That did not work.'; state.notice = '' }
  const refresh = async () => {
    const [imports, reconciliation] = await Promise.all([client.list(), client.reconciliation()])
    state.imports = imports
    state.reconciliation = reconciliation
  }

  const render = () => {
    app.innerHTML = toHtml(nav) + toHtml(renderImportView(state))
    app.querySelector('[data-action="import-connect"]')?.addEventListener('submit', connect)
    app.querySelector('[data-action="import-stage"]')?.addEventListener('submit', stage)
    for (const form of app.querySelectorAll('[data-action="import-decide"]')) form.addEventListener('submit', decide)
  }

  async function connect(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    token = String(data.get('token') || '')
    state.baseUrl = String(data.get('baseUrl') || '')
    state.error = ''
    try {
      client = createImportClient({ baseUrl: state.baseUrl, getToken: () => token })
      state.entities = await client.entities()
      await refresh()
      state.connected = true
      state.notice = 'Connected.'
    } catch (error) {
      state.connected = false
      token = ''
      fail(error)
    }
    render()
  }

  async function stage(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const file = data.get('file')
    const entity = String(data.get('entity') || '')
    state.error = ''
    state.results = []
    if (!(file instanceof File) || !file.size) { state.error = 'Choose a CSV file.'; return render() }
    state.busy = true
    state.notice = ''
    render()
    try {
      const parsed = parseCsv(await file.text())
      if (!parsed.ok) throw new Error(parsed.error)
      state.results = await stageFile(client, { entity, headers: parsed.headers, rows: parsed.rows, source: file.name })
      state.notice = `${parsed.rows.length} rows sent. Nothing is published until a different person approves it.`
      await refresh()
    } catch (error) {
      fail(error)
      if (error?.details?.stoppedFor) state.error = `${error.message} ${error.details.stoppedFor.join('. ')}.`
    }
    state.busy = false
    render()
  }

  async function decide(event) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form, event.submitter)
    const id = form.dataset.id
    const rationale = String(data.get('rationale') || '')
    state.error = ''
    try {
      if (data.get('decision') === 'discard') {
        await client.discard(id, { rationale })
        state.notice = 'Discarded.'
      } else {
        await client.publish(id, { rationale, acknowledgeRejected: data.get('acknowledgeRejected') === 'on' })
        state.notice = 'Published.'
      }
      await refresh()
    } catch (error) {
      fail(error)
      if (error?.code === 'SEPARATION_OF_DUTIES') state.error = 'A different person than the one who staged this file must publish it.'
    }
    render()
  }

  return { render }
}
