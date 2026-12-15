import { button, html } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'
import { scheduleMessage } from './schedule-copy.js'
import { clockText, formattersFor } from './schedule-model.js'
import { scheduleModel } from './schedule-view.js'
import { zoneNote } from './schedule-server-detail.js'

/**
 * The connected Registration and events screen. It draws only what the registration schedule read returns: whether the
 * student can register, the credits and classes they are registered for, their waitlist and anything that holds them back.
 * No demonstration option or date appears. The server holds no registration dates or schedule options for a student, so those
 * stay in the demonstration only (G-036: words are whole messages, numbers and times use the student's locale).
 */
export const SCHEDULE_UNIT = 'highered.registration.schedule'
const t = (state) => (id, values) => scheduleMessage(state, id, values)
const WEEKDAYS = { Su: 0, M: 1, Tu: 2, W: 3, Th: 4, F: 5, Sa: 6 }
const dayShort = (token, locale) => new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 7 + WEEKDAYS[token])))

const statusOf = (state) => {
  const held = state.resources?.[SCHEDULE_UNIT]
  if (!held || held.status === 'loading') return 'loading'
  if (held.status === 'no-result' || (held.data?.data ?? held.data)?.found === false) return 'none'
  return held.status === 'loaded' ? 'ready' : 'unavailable'
}

const meeting = (state, item) => {
  const say = t(state), { locale } = formattersFor(state), number = formattersFor(state).number
  const days = (Array.isArray(item.days) ? item.days : []).filter((token) => token in WEEKDAYS).map((token) => dayShort(token, locale)).join(' ')
  const when = days && item.start ? `${days} ${clockText(item.start, locale)}${item.end ? `–${clockText(item.end, locale)}` : ''}` : say('registration.server.noTime')
  return html`<li data-meeting="${item.id ?? ''}">
    <strong>${item.courseId ?? ''}</strong>${item.number ? html` · ${say('registration.server.section', { number: item.number })}` : ''}
    <div class="muted">${when}${item.modality ? html` · ${item.modality}` : ''}${typeof item.seatsOpen === 'number' ? html` · ${say('registration.server.seats', { count: item.seatsOpen })}` : ''}</div>
  </li>`
}

export const renderRegistrationConnected = (state) => {
  const say = t(state), code = statusOf(state)
  const head = html`<header><h1 id="registration-title">${say('registration.title')}</h1><p class="muted">${say('registration.server.intro')}</p></header>`
  if (code !== 'ready') return html`<div class="stack" data-registration="server" data-registration-status="${code}">${head}<p role="status">${say(`registration.server.${code}`)}</p></div>`
  const held = state.resources[SCHEDULE_UNIT], model = scheduleModel(held.data?.data ?? held.data)
  const blocked = model.holds.length > 0 || model.canRegister === false
  return html`<div class="stack" data-registration="server" data-registration-status="ready">
    ${head}
    <section class="card" aria-labelledby="registration-state-title" data-registration-state="${blocked ? 'hold' : 'open'}">
      <h2 id="registration-state-title">${say('registration.server.statusTitle')}</h2>
      <p><span class="chip chip--${blocked ? 'warn' : 'ok'}">${blocked ? say('registration.server.hold', { count: Math.max(1, model.holds.length) }) : say('registration.server.open')}</span></p>
      ${Number.isFinite(model.credits) ? html`<p>${say('registration.server.credits', { count: model.credits })}</p>` : ''}
    </section>
    <section class="card" aria-labelledby="registration-classes-title">
      <h2 id="registration-classes-title">${say('registration.server.classes')}</h2>
      ${model.meetings.length ? html`<ul class="plain stack">${model.meetings.map((item) => meeting(state, item))}</ul><p class="muted" data-campus-zone="${model.campus ? 'recorded' : 'unknown'}">${zoneNote(state, model.campus)}</p>` : html`<p class="muted">${say('registration.server.noClasses')}</p>`}
    </section>
    <section class="card" aria-labelledby="registration-waitlist-title"><h2 id="registration-waitlist-title">${say('registration.server.waitlist')}</h2>
      ${model.waitlist.length ? renderApiRecord(model.waitlist, 0, state.preferences) : html`<p class="muted">${say('registration.server.none2')}</p>`}</section>
    <section class="card" aria-labelledby="registration-holds-title"><h2 id="registration-holds-title">${say('registration.server.holds')}</h2>
      ${model.holds.length ? renderApiRecord(model.holds, 0, state.preferences) : html`<p class="muted">${say('registration.server.none2')}</p>`}</section>
    <p>${button({ label: say('registration.server.schedule'), data: { action: 'navigate', route: 'schedule' } })}</p>
  </div>`
}
