import { button, html, statusPill } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'
import { campusZoneOf, meetingDetail, placeOf, renderFinals, roomOf, zoneNote } from './schedule-server-detail.js'
import { serverMessage } from './schedule-server-copy.js'
import { renderScheduleAppointments } from './support-booking-view.js'
import { renderServerCalendarExport } from './calendar-view.js'

/**
 * The student's schedule as a week of meetings instead of a record dump. The figures are the server's: credits, each meeting's
 * course, time, modality and seat count. The student's identifier is deliberately not shown: the dictionary classes it as
 * identity data and decides what a role sees of it (step 3.10.18). Existing classes only (card, grid, stat, chip), tokens only.
 */
const DAYS = [['M', 1], ['Tu', 2], ['W', 3], ['Th', 4], ['F', 5], ['Sa', 6], ['Su', 0]]
const WORDS = {
  en: { credits: 'Credits', meetings: 'Meetings', registration: 'Registration', open: 'Open', onHold: 'On hold', week: 'Your week', unscheduled: 'No set meeting time', waitlist: 'Waitlist', holds: 'Holds', none: 'None', seats: '{n} seats open', full: 'Full', waitlisted: '{n} on the waitlist', notFound: 'No schedule was found for this account.', section: 'Section', overlaps: 'Overlaps with {title}' },
  es: { credits: 'Créditos', meetings: 'Clases', registration: 'Inscripción', open: 'Abierta', onHold: 'Retenida', week: 'Su semana', unscheduled: 'Sin horario fijo', waitlist: 'Lista de espera', holds: 'Retenciones', none: 'Ninguna', seats: '{n} cupos disponibles', full: 'Completo', waitlisted: '{n} en lista de espera', notFound: 'No se encontró un horario para esta cuenta.', section: 'Sección', overlaps: 'Se superpone con {title}' },
}
const words = (state) => WORDS[state.preferences?.language?.split('-')[0]] || WORDS.en
const clock = (value, locale) => (/^\d{2}:\d{2}$/.test(String(value)) ? new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: 'UTC' }).format(new Date(`2000-01-01T${value}:00Z`)) : String(value ?? ''))
const dayName = (weekday, locale) => new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 7 + weekday)))

export const scheduleModel = (data) => {
  const meetings = (Array.isArray(data?.meetings) ? data.meetings : []).filter((item) => item && typeof item === 'object')
  const byDay = DAYS.map(([token, weekday]) => ({ token, weekday, meetings: meetings.filter((item) => Array.isArray(item.days) && item.days.includes(token)).sort((a, b) => String(a.start).localeCompare(String(b.start))) })).filter((day) => day.meetings.length)
  const unscheduled = meetings.filter((item) => !Array.isArray(item.days) || !item.days.some((token) => DAYS.some(([known]) => known === token)))
  return { found: data?.found !== false, campus: campusZoneOf(data), credits: data?.credits, canRegister: data?.canRegister, meetings, byDay, unscheduled, waitlist: Array.isArray(data?.waitlist) ? data.waitlist : [], holds: Array.isArray(data?.holds) ? data.holds : [] }
}

export const renderServerSchedule = (data, state) => {
  const t = words(state), locale = state.preferences?.locale, model = scheduleModel(data)
  if (!model.found) return html`<p role="status">${t.notFound}</p>`
  const number = new Intl.NumberFormat(locale)
  const overlapsOf = (item, others) => others.filter((other) => other !== item && /^\d{2}:\d{2}$/.test(item.start ?? '') && /^\d{2}:\d{2}$/.test(other.start ?? '') && String(item.start) < String(other.end ?? other.start) && String(other.start) < String(item.end ?? item.start))
  const detail = (item) => meetingDetail(state, item, model.campus)
  const meeting = (item, _index, siblings = []) => {
    const room = roomOf(item), place = placeOf(item)
    const course = [item.courseId ?? '', item.number ? `${t.section} ${item.number}` : ''].filter(Boolean).join(' · ')
    return html`<li data-meeting="${item.id ?? ''}"><strong>${item.start ? html`${clock(item.start, locale)}${item.end ? html`–${clock(item.end, locale)}` : ''}` : ''}</strong>
    <details data-class-detail><summary>${course}</summary>
      <p class="muted">${[item.id ? html`<code class="api-id">${item.id}</code>` : '', item.modality ? statusPill({ label: item.modality }) : '']}
      ${Number.isFinite(item.credits) ? `${number.format(item.credits)} ${t.credits.toLowerCase()}` : ''}${typeof item.seatsOpen === 'number' ? ` · ${item.seatsOpen > 0 ? t.seats.replace('{n}', number.format(item.seatsOpen)) : t.full}` : ''}${item.waitlisted > 0 ? ` · ${t.waitlisted.replace('{n}', number.format(item.waitlisted))}` : ''}</p>
      ${detail(item)}</details>
    ${room?.building ? button({ label: place, kind: 'quiet', attributes: { 'aria-label': serverMessage(state, 'scheduleServer.mapLink', { building: room.building }) }, data: { action: 'schedule-map', building: room.building } }) : html`<span class="muted" data-place="none">${serverMessage(state, 'scheduleServer.where.none')}</span>`}
    ${overlapsOf(item, siblings).map((other) => html` ${statusPill({ label: t.overlaps.replace('{title}', other.courseId ?? ''), tone: 'danger', data: { flag: 'overlap' } })}`)}</li>`
  }
  return html`<section data-schedule>
    <div class="grid grid--3">
      <dl class="stat"><dt>${t.credits}</dt><dd>${Number.isFinite(model.credits) ? number.format(model.credits) : ''}</dd></dl>
      <dl class="stat"><dt>${t.meetings}</dt><dd>${number.format(model.meetings.length)}</dd></dl>
      <dl class="stat"><dt>${t.registration}</dt><dd>${statusPill({ label: model.canRegister && !model.holds.length ? t.open : t.onHold, tone: model.canRegister && !model.holds.length ? 'ok' : 'warn' })}</dd></dl>
    </div>
    <h3>${t.week}</h3><p class="muted" data-campus-zone="${model.campus ? 'recorded' : 'unknown'}">${zoneNote(state, model.campus)}</p>
    <div class="grid">${model.byDay.map((day) => html`<section class="card" data-day="${day.token}"><h4>${dayName(day.weekday, locale)}</h4><ul class="stack">${day.meetings.map((item, index) => meeting(item, index, day.meetings))}</ul></section>`)}
      ${model.unscheduled.length ? html`<section class="card" data-day="none"><h4>${t.unscheduled}</h4><ul class="stack">${model.unscheduled.map(meeting)}</ul></section>` : ''}</div>
    ${renderFinals(state, model.meetings, model.campus)}
    <h3>${t.waitlist}</h3>${model.waitlist.length ? renderApiRecord(model.waitlist, 0, state.preferences) : html`<p class="muted">${t.none}</p>`}
    <h3>${t.holds}</h3>${model.holds.length ? renderApiRecord(model.holds, 0, state.preferences) : html`<p class="muted">${t.none}</p>`}
    ${renderScheduleAppointments(state)}
    ${renderServerCalendarExport(state, data)}
  </section>`
}
