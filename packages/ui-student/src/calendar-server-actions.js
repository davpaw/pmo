import { buildServerCalendar } from './calendar-server.js'
import { downloadFile } from './calendar-download.js'

/**
 * The Add to my calendar click on the connected Schedule (8.27.45). The file is built here from what the host already holds
 * and handed to the browser; no request is made and nothing is stored but the outcome line the screen shows.
 */
export const addServerCalendar = (store, { download = downloadFile, now = Date.now() } = {}) => {
  const state = store.getState()
  try {
    const file = buildServerCalendar(state, now)
    if (!file.count) { store.setViewState({ scheduleCalendarUi: { status: 'failed' } }); return { ok: false, code: 'NOTHING_TO_ADD' } }
    const result = download(file)
    if (!result?.ok) throw Error(result?.code ?? 'DOWNLOAD_FAILED')
    store.setViewState({ scheduleCalendarUi: { status: 'done', count: file.count, filename: file.filename } })
    return { ok: true, count: file.count, filename: file.filename }
  } catch (error) { store.setViewState({ scheduleCalendarUi: { status: 'failed' } }); return { ok: false, code: error.message } }
}
export const serverCalendarBindings = { click: { 'schedule-calendar-server': (store) => addServerCalendar(store) } }
