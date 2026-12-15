import { button, html } from '@highered/shared-ui'
import { CAMPUS_TIME_ZONE } from './data.js'
import { scheduleMessage } from './schedule-copy.js'
import { buildServerCalendar } from './calendar-server.js'
import { campusZoneOf } from './schedule-server-detail.js'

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

/**
 * Add to my calendar on the connected Schedule (8.27.45). It says which time zone the class and final times carry, or that the
 * college has not recorded one and nothing is converted; with nothing to add it says so and offers no button. The file is made
 * only when the student presses the button (calendar-server-actions.js).
 */
export const renderServerCalendarExport = (state, data) => {
  const t = (id, values) => scheduleMessage(state, id, values), done = state.viewState?.scheduleCalendarUi
  const campus = campusZoneOf(data), empty = buildServerCalendar(state).count === 0
  const status = done?.status === 'done' ? t('calendar.done', { count: done.count, filename: done.filename }) : done?.status === 'failed' ? t('calendar.failed') : ''
  return html`<section class="card" aria-labelledby="calendar-title" data-calendar-export="connected" data-calendar-zone="${campus ? 'recorded' : 'unknown'}">
    <h3 id="calendar-title">${t('calendar.title')}</h3>
    <p class="muted">${empty ? t('calendarServer.empty') : campus ? t('calendarServer.note', { zone: campus.zone }) : t('calendarServer.noteNoZone')}</p>
    ${empty ? '' : html`<p>${button({ label: t('calendar.button'), data: { action: 'schedule-calendar-server' } })}</p>`}
    <p role="status" data-calendar-status data-state="${done?.status ?? 'idle'}">${status}</p>
  </section>`
}
