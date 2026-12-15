import { button, html } from '@highered/shared-ui'
import { CAMPUS_TIME_ZONE } from './data.js'
import { scheduleMessage } from './schedule-copy.js'

/**
 * The Add to my calendar card on Schedule: what the file holds, the button, and a status line that says it was made (or
 * that it could not be). Wording is whole messages in calendar-copy.js (G-036).
 */
export const renderCalendarExport = (state) => {
  const t = (id, values) => scheduleMessage(state, id, values), done = state.scheduleCalendar
  const status = done?.status === 'done' ? t('calendar.done', { count: done.count, filename: done.filename }) : done?.status === 'failed' ? t('calendar.failed') : ''
  return html`<section class="card" aria-labelledby="calendar-title" data-calendar-export>
    <h2 id="calendar-title">${t('calendar.title')}</h2>
    <p class="muted">${t('calendar.note', { zone: CAMPUS_TIME_ZONE })}</p>
    <p>${button({ label: t('calendar.button'), data: { action: 'schedule-calendar' } })}</p>
    <p role="status" data-calendar-status data-state="${done?.status ?? 'idle'}">${status}</p>
  </section>`
}
