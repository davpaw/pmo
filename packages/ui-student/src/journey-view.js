import { button, html, statusPill } from '@highered/shared-ui'
import { acceptanceText, acceptanceView } from './acceptance-copy.js'
import { FOCUS_STOPS, focusOf, journeyModel } from './journey-model.js'
import { formattersFor } from './schedule-model.js'
import { plainOf } from './schedule-copy.js'

/**
 * The accepted student's checklist drawn as a journey: an ordered list with one stop per step, each saying why it matters,
 * its state in words and a glyph (never colour alone), its due date and one action that goes to the area that finishes it.
 * The next stop is marked with aria-current. Every word is in journey-copy.js and every date goes through the shared Intl
 * formatters (G-036). The layout is plain flow with the shared row and stack classes, so it holds at large text and mirrors
 * for right-to-left. A stop only points; it never completes a task.
 */
const TONE = { todo: 'info', progress: 'warn', done: 'ok', overdue: 'danger', preview: 'neutral' }
const GLYPH = { todo: '○', progress: '◐', done: '✓', overdue: '!', preview: '·' }
const NAME = { deposit: 'task.deposit', housing: 'task.housing', 'meal-plan': 'task.mealPlan', 'student-id': 'task.studentId', parking: 'task.parking', registration: 'task.registration', aid: 'task.aid' }

const nowMs = (state) => Date.parse(state.scheduleNow ?? new Date().toISOString())
const dateText = (state, value) => plainOf(formattersFor(state).date(value, { dateStyle: 'long' }))
const numberText = (state, value) => plainOf(formattersFor(state).number(value))

const goButton = (state, stop) => {
  const label = acceptanceText(state, stop.state === 'done' ? 'journey.review' : `journey.go.${stop.id}`)
  const kind = stop.next ? 'primary' : 'secondary'
  if (stop.go.kind === 'route') return button({ label, kind, data: { action: 'navigate', route: stop.go.route } })
  if (stop.go.kind === 'ask') return button({ label, kind, data: { action: 'ask-preset', text: acceptanceText(state, `journey.ask.${stop.id}`) } })
  return button({ label, kind, data: { action: 'journey-go', stop: stop.id } })
}

const stopView = (state, acc, stop, finish) => {
  const m = (id, values) => acceptanceView(state, id, values)
  const name = stop.id === 'deposit' ? m(NAME.deposit, { deposit: plainOf(formattersFor(state).currency(acc.depositCents / 100)) }) : m(NAME[stop.id])
  return html`<li class="card" data-stop="${stop.id}"${stop.owned ? html` data-task="${stop.id}"` : ''} data-state="${stop.state}"${stop.next ? html` aria-current="step"` : ''}>
    <div class="row row--between"><strong>${name}</strong>
      <span>${stop.next ? statusPill({ label: m('journey.nextLabel'), tone: 'info' }) : ''}${statusPill({ label: m(`journey.state.${stop.state}`), tone: TONE[stop.state] })}<span aria-hidden="true"> ${GLYPH[stop.state]}</span></span></div>
    <p class="muted">${m(`journey.why.${stop.id}`)}</p>
    ${stop.dueAt ? html`<small class="muted">${m('task.due', { date: dateText(state, stop.dueAt) })}</small>` : ''}
    ${stop.owned ? '' : html`<p class="muted">${m('journey.linkOnly')}</p>`}
    ${stop.id === 'deposit' && !stop.preview ? html`<p class="muted">${m('task.depositNote')}</p>` : ''}
    ${finish ? finish(stop) : ''}
    ${stop.state === 'preview' ? '' : goButton(state, stop)}
  </li>`
}

const stopName = (state, acc, stop) => {
  const m = (id, values) => acceptanceView(state, id, values)
  return stop.id === 'deposit' ? m(NAME.deposit, { deposit: plainOf(formattersFor(state).currency(acc.depositCents / 100)) }) : m(NAME[stop.id])
}

/** The steps that open once the student accepts, as names only: the short preview on an open offer (8.2.38). Why each matters is in the page explanation. */
export const renderJourneyPreview = (state, acc) => {
  const model = journeyModel(acc, nowMs(state))
  if (!model?.preview) return html``
  return html`<section class="stack" aria-labelledby="journey-title" data-journey="preview">
    <h3 id="journey-title">${acceptanceView(state, 'journey.title')}</h3>
    <ol class="plain" data-journey-list>${model.stops.map((stop) => html`<li data-stop="${stop.id}" data-state="${stop.state}">${stopName(state, acc, stop)}</li>`)}</ol>
  </section>`
}

/**
 * `details` maps a stop with its own section (housing, meal-plan, student-id) to a function that renders that section, and
 * `finish` renders the connected screen's extra "finish this task" note for a stop. Both come from acceptance-view.js, which
 * owns the sections, so this file holds only the journey.
 */
export const renderJourney = (state, acc, ui = {}, { details = {}, finish = null } = {}) => {
  const model = journeyModel(acc, nowMs(state))
  if (!model) return html``
  const m = (id, values) => acceptanceView(state, id, values)
  const focus = focusOf(model, ui)
  const rest = FOCUS_STOPS.filter((id) => id !== focus && details[id])
  return html`<section class="stack" aria-labelledby="journey-title" data-journey="${model.preview ? 'preview' : 'active'}">
    <h3 id="journey-title">${m('journey.title')}</h3>
    ${model.preview ? html`<p class="muted">${m('journey.previewNote')}</p>` : html`<p class="muted">${m('journey.intro')}</p>
      <p data-journey-progress>${model.done === 0 ? m('journey.progressNone') : m('journey.progress', { done: numberText(state, model.done), total: numberText(state, model.total) })}</p>`}
    ${model.allDone ? html`<p>${statusPill({ label: m('journey.allDone'), tone: 'ok' })}</p>` : ''}
    <ol class="plain stack" aria-label="${m('journey.list')}" data-journey-list>${model.stops.map((stop) => stopView(state, acc, { ...stop, preview: model.preview }, finish))}</ol>
    ${focus && details[focus] ? html`<div class="stack" data-journey-detail="${focus}" aria-label="${m('journey.detail')}">${details[focus]()}</div>` : ''}
    ${rest.length ? html`<details data-journey-more><summary>${m('journey.more')}</summary>${rest.map((id) => details[id]())}</details>` : ''}
  </section>`
}
