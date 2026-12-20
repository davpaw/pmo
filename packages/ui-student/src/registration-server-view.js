import { button, html, statusPill } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'
import { SCHEDULE_UNIT, generatedOf, registrationOf, serverDatesOf, serverOptionsOf } from './registration-model.js'
import { compare, eventRow, registrationUiOf } from './registration-view.js'
import { scheduleMessage } from './schedule-copy.js'
import { clockText, formattersFor, plainDayText } from './schedule-model.js'
import { scheduleModel } from './schedule-view.js'
import { zoneNote } from './schedule-server-detail.js'

/**
 * The connected Registration and events screen. It draws only what the registration schedule read returns: whether the
 * student can register, the credits and classes they are registered for, their waitlist and anything that holds them back.
 * No demonstration option or date appears. The registration dates and schedule options are the college's own, served in the
 * `registration` field of that read (8.27.34): listed in date order with a next step on each, compared on the demonstration's
 * table, and a pick is saved only after confirmation as the existing schedule-plan request, which saves a plan and registers
 * nothing. Where the college provided none, the screen says so (G-036: words are whole messages, numbers and times use the
 * student's locale; the college's option names and rule words are records, shown as written).
 */
export { SCHEDULE_UNIT }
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

const notice = (state, ui) => {
  if (!ui.notice) return ''
  const say = t(state)
  return ui.notice.kind === 'sent'
    ? html`<p role="status" data-registration-notice="sent">${say('registration.server.sent', { id: ui.notice.id })}</p>`
    : html`<p role="alert" data-registration-notice="refused">${say('registration.server.refused')}</p>`
}

const datesCard = (state, registration) => {
  const say = t(state)
  if (!registration) return html`<section class="card" aria-labelledby="registration-events" data-registration-dates="none"><h2 id="registration-events">${say('registration.upcoming')}</h2><p class="muted">${say('registration.server.datesNone')}</p></section>`
  const { upcoming, past } = serverDatesOf(state, registration)
  return html`<section class="card" aria-labelledby="registration-events" data-registration-dates="server">
    <h2 id="registration-events">${say('registration.upcoming')}</h2>
    ${upcoming.length ? html`<ul class="plain stack">${upcoming.map((event) => eventRow(state, event, false))}</ul>` : html`<p class="muted">${say('registration.noUpcoming')}</p>`}
    ${past.length ? html`<details data-registration-past><summary>${say('registration.pastTitle', { count: past.length })}</summary><ul class="plain stack">${past.map((event) => eventRow(state, event, true))}</ul></details>` : ''}
    <p class="muted">${say('registration.server.datesZone', { zone: registration.timeZone, term: registration.term })}</p>
  </section>`
}

const confirm = (state, registration, options, model, pending) => {
  const option = options.find((item) => item.id === pending)
  if (!option) return ''
  const say = t(state), { closes } = serverDatesOf(state, registration), current = Number.isFinite(model?.credits) ? model.credits : 0
  return html`<section class="card stack" role="group" aria-labelledby="registration-confirm-title" data-registration-confirm="${option.id}">
    <h2 id="registration-confirm-title">${say('registration.confirmTitle', { id: option.id })}</h2>
    <p>${option.credits === null ? say('registration.server.confirmEffectNoCredits', { id: option.id, current }) : say('registration.server.confirmEffect', { id: option.id, count: option.credits, current })}</p>
    <p>${say('registration.confirmMoney')}</p>
    <p>${say('registration.server.confirmSave')}</p>
    ${closes ? html`<p class="muted">${say('registration.server.confirmUntil', { date: plainDayText(state, closes, { month: 'long', day: 'numeric', year: 'numeric' }) })}</p>` : ''}
    <div class="row">${button({ label: say('registration.server.confirmYes', { id: option.id }), kind: 'primary', data: { action: 'registration-plan-send', option: option.id } })}${button({ label: say('registration.confirmNo'), data: { action: 'registration-cancel' } })}</div>
  </section>`
}

const optionsCard = (state, registration, model) => {
  const say = t(state), ui = registrationUiOf(state)
  if (!registration) return html`<section class="card" aria-labelledby="registration-options" data-registration-options="none"><h2 id="registration-options">${say('registration.server.optionsTitle')}</h2><p class="muted">${say('registration.server.optionsNone')}</p></section>`
  const options = serverOptionsOf(state, registration), withheld = registration.withheldOptions?.length ?? 0
  const body = !options.length ? html`<p class="muted">${say('registration.server.optionsNone')}</p>`
    : !serverDatesOf(state, registration).open ? html`<p class="notice">${say('registration.closed')}</p>`
      : html`${confirm(state, registration, options, model, ui.pending)}${compare(state, { options }, ui.sent, { savedKey: 'registration.server.sentMark', captionKey: 'registration.server.compareCaption' })}`
  return html`<section class="stack" aria-labelledby="registration-options" data-registration-options="${options.length ? 'server' : 'none'}">
    <h2 id="registration-options">${say('registration.server.optionsTitle')}</h2>
    ${options.length ? html`<p class="muted">${say('registration.server.optionsIntro', { term: registration.term })}</p>` : ''}
    ${notice(state, ui)}
    ${body}
    ${withheld ? html`<p class="muted" data-registration-withheld>${say('registration.server.optionsWithheld', { count: withheld })}</p>` : ''}
  </section>`
}

/**
 * The options the platform built for this student (8.27.51): proposals beside the college's recorded ones, each rule shown as met, not met
 * or cannot be checked. When it cannot build any, it says why in words. Saving a pick is the same schedule-plan request as above.
 */
const generatedCard = (state, registration, model) => {
  const generated = generatedOf(state, registration)
  if (!generated || !serverDatesOf(state, registration).open) return ''
  const say = t(state), ui = registrationUiOf(state)
  const body = generated.status === 'generated'
    ? html`<p class="muted">${say('registration.server.gen.intro', { term: registration.term })}</p>${confirm(state, registration, generated.options, model, ui.pending)}${compare(state, { options: generated.options }, ui.sent, { savedKey: 'registration.server.sentMark', captionKey: 'registration.server.gen.caption' })}`
    : html`<p role="status" data-generated-reason="${generated.reason ?? 'unknown'}">${say(`registration.server.gen.unavailable.${generated.reason ?? 'error'}`, { rules: generated.ruleIds.join(', ') })}</p>`
  return html`<section class="stack" aria-labelledby="registration-generated" data-registration-generated="${generated.status}">
    <h2 id="registration-generated">${say('registration.server.gen.title')} ${statusPill({ label: say('registration.server.gen.proposal'), tone: 'info' })}</h2>
    ${body}
    ${generated.withheld ? html`<p class="muted" data-generated-withheld>${say('registration.server.gen.withheld', { count: generated.withheld })}</p>` : ''}
    ${generated.truncated ? html`<p class="muted">${say('registration.server.gen.truncated')}</p>` : ''}
    ${generated.status === 'generated' && generated.solverLimit ? html`<p class="muted" data-generated-solver>${say('registration.server.gen.solver')}</p>` : ''}
  </section>`
}

export const renderRegistrationConnected = (state) => {
  const say = t(state), code = statusOf(state)
  const head = html`<header><h1 id="registration-title">${say('registration.title')}</h1><p class="muted">${say('registration.server.intro')}</p></header>`
  if (code !== 'ready' && code !== 'none') return html`<div class="stack" data-registration="server" data-registration-status="${code}">${head}<p role="status">${say(`registration.server.${code}`)}</p></div>`
  const registration = registrationOf(state)
  if (code === 'none') {
    // No classes on file: the college's dates and options are still the student's to see.
    return html`<div class="stack" data-registration="server" data-registration-status="none">${head}<p role="status">${say('registration.server.none')}</p>${datesCard(state, registration)}${optionsCard(state, registration, null)}</div>`
  }
  const held = state.resources[SCHEDULE_UNIT], model = scheduleModel(held.data?.data ?? held.data)
  const blocked = model.holds.length > 0 || model.canRegister === false
  return html`<div class="stack" data-registration="server" data-registration-status="ready">
    ${head}
    <section class="card" aria-labelledby="registration-state-title" data-registration-state="${blocked ? 'hold' : 'open'}">
      <h2 id="registration-state-title">${say('registration.server.statusTitle')}</h2>
      <p>${statusPill({ label: blocked ? say('registration.server.hold', { count: Math.max(1, model.holds.length) }) : say('registration.server.open'), tone: blocked ? 'warn' : 'ok' })}</p>
      ${Number.isFinite(model.credits) ? html`<p>${say('registration.server.credits', { count: model.credits })}</p>` : ''}
    </section>
    ${datesCard(state, registration)}
    ${optionsCard(state, registration, model)}
    ${generatedCard(state, registration, model)}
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
export { confirm as confirmServer, notice as noticeServer }
