import { button, html, statusPill } from '@highered/shared-ui'
import { serverMessage } from './schedule-server-copy.js'
import { campusInstant, formattersFor, plainDayText, timeRange } from './schedule-model.js'

/**
 * Instructor, room, final exam and the campus time zone on the connected Schedule, from the schedule read. Nothing is filled
 * in: a field the read does not carry is said to be not published. The campus time zone is the college's recorded setting
 * (the read's campusTimeZone); with none, no time is converted.
 */
const DATE = /^\d{4}-\d{2}-\d{2}$/
const CLOCK = /^\d{2}:\d{2}$/
const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null)
const zoneKnown = (zone) => { try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return zone.includes('/') || zone === 'UTC' } catch { return false } }

/** The recorded campus time zone from a schedule read as { zone, source }, or null. */
export const campusZoneOf = (data) => {
  const zone = text(data?.campusTimeZone?.zone)
  return zone && zoneKnown(zone) ? { zone, source: text(data.campusTimeZone.source) } : null
}

export const instructorOf = (item) => text(item?.instructor?.name)
/** Where a meeting is, as short text for the row; null when the college published no building or room. */
export const placeOf = (item) => { const room = roomOf(item); return room ? [room.building, room.number].filter(Boolean).join(' ') : null }
export const roomOf = (item) => {
  const building = text(item?.room?.building), number = text(item?.room?.number)
  return building || number ? { building, number } : null
}
export const finalOf = (item) => (item?.final && DATE.test(item.final.date ?? '') && CLOCK.test(item.final.start ?? '')
  ? { date: item.final.date, start: item.final.start, end: CLOCK.test(item.final.end ?? '') ? item.final.end : '' } : null)

/**
 * A final exam as it falls for the student: the student's day, the two clocks and the start instant (to name the zone). With a
 * recorded campus zone it is converted into the student's time zone; with none it keeps the college's date and clocks.
 */
export const finalForStudent = (state, final, campus) => {
  if (!campus) return { day: final.date, start: final.start, end: final.end, startAt: null, converted: false }
  const zone = formattersFor(state).timeZone
  if (zone === campus.zone) return { day: final.date, start: final.start, end: final.end, startAt: null, converted: false }
  const at = (clock) => {
    const instant = campusInstant(final.date, clock, campus.zone)
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(instant)).map((part) => [part.type, part.value]))
    return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, instant }
  }
  const from = at(final.start), to = final.end ? at(final.end) : null
  return { day: from.day, start: from.time, end: to ? to.time : '', startAt: from.instant, converted: true }
}

const dayHeading = (state, day) => plainDayText(state, day, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })

/** The date and time of a final as one line, in the student's zone. */
const whenText = (state, shown) => serverMessage(state, 'scheduleServer.finals.when', { date: dayHeading(state, shown.day), time: timeRange(state, shown) })

export const zoneNote = (state, campus) => (campus
  ? serverMessage(state, campus.source ? 'scheduleServer.zone.recorded' : 'scheduleServer.zone.noSource', { zone: campus.zone, source: campus.source ?? '' })
  : serverMessage(state, 'scheduleServer.zone.unknown'))

/** Instructor, room and final lines for one meeting; each says when it is not published. */
export const meetingDetail = (state, item, campus) => {
  const say = (id, values) => serverMessage(state, id, values), instructor = instructorOf(item), room = roomOf(item), final = finalOf(item)
  const roomLine = !room ? say('scheduleServer.room.none') : say(room.building && room.number ? 'scheduleServer.room.both' : room.building ? 'scheduleServer.room.building' : 'scheduleServer.room.number', { building: room.building ?? '', number: room.number ?? '' })
  const who = instructor ? button({ label: say('scheduleServer.instructor', { name: instructor }), kind: 'quiet', attributes: { 'aria-label': say('scheduleServer.messageLink', { instructor }) }, data: { action: 'ask-fill', text: say('scheduleServer.draft', { instructor, course: item.courseId ?? '' }) } }) : say('scheduleServer.instructor.none')
  const where = room?.building ? button({ label: roomLine, kind: 'quiet', attributes: { 'aria-label': say('scheduleServer.mapLink', { building: room.building }) }, data: { action: 'schedule-map', building: room.building } }) : roomLine
  return html`<div class="muted" data-detail>
    <div data-instructor="${instructor ? 'published' : 'none'}">${who}</div>
    <div data-room="${room ? 'published' : 'none'}">${where}</div>
    <div data-final-line="${final ? 'published' : 'none'}">${final ? say('scheduleServer.final', { when: whenText(state, finalForStudent(state, final, campus)) }) : say('scheduleServer.final.none')}</div>
  </div>`
}

/** The final exams on the calendar: one card per day in the student's time zone, in time order. Empty when none is published. */
export const renderFinals = (state, meetings, campus) => {
  const say = (id, values) => serverMessage(state, id, values), zone = formattersFor(state).timeZone
  const finals = meetings.map((item) => ({ item, final: finalOf(item) })).filter((entry) => entry.final)
    .map((entry) => ({ ...entry, shown: finalForStudent(state, entry.final, campus) }))
    .sort((a, b) => a.shown.day.localeCompare(b.shown.day) || a.shown.start.localeCompare(b.shown.start))
  const days = [...new Set(finals.map((entry) => entry.shown.day))]
  const basis = !campus ? 'scheduleServer.finals.asPublished' : campus.zone === zone ? 'scheduleServer.finals.campusZone' : 'scheduleServer.finals.yourZone'
  return html`<section class="stack" aria-labelledby="schedule-finals-title" data-finals="${finals.length ? 'published' : 'none'}">
    <h3 id="schedule-finals-title">${say('scheduleServer.finals.title')}</h3>
    <p class="muted">${say('scheduleServer.finals.intro')}</p>
    ${finals.length ? html`<p class="muted" data-finals-zone>${say(basis, { zone, campus: campus?.zone ?? '' })}</p>
      <div class="grid">${days.map((day) => html`<section class="card" data-final-day="${day}"><h4>${dayHeading(state, day)}</h4><ul class="plain stack">${finals.filter((entry) => entry.shown.day === day).map(({ item, shown }) => html`<li data-final="${item.id ?? ''}">
        <strong>${timeRange(state, shown)}</strong> ${statusPill({ label: say('scheduleServer.finals.chip') })}
        <div>${item.number ? say('scheduleServer.course', { course: item.courseId ?? '', number: item.number }) : item.courseId ?? ''}</div></li>`)}</ul></section>`)}</div>`
      : html`<p class="muted">${say('scheduleServer.finals.none')}</p>`}
  </section>`
}
