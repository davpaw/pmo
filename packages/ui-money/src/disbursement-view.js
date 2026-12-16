import { button, html, raw } from '@highered/shared-ui'
import { pausedNote } from '@highered/ui-kernel'
import { aidData } from './data.js'
import { audienceCounts } from './disbursement-part.js'
import { disbursementMessages } from './disbursement-copy.js'
import { plainOf } from './plain.js'

const STAGES = ['disbursed', 'ready', 'delayed', 'not-accepted', 'held', 'declined', 'unknown']
const DATES = ['published', 'posted', 'scheduled', 'after-decision', 'after-documents', 'no-term', 'not-recorded', 'none']
const KNOWN_STAGE = new Set(STAGES)

const tools = (state) => {
  const messages = disbursementMessages(state)
  const m = (id, values) => messages.message(id, values)
  const number = (value) => new Intl.NumberFormat(messages.locale).format(value)
  const day = (value) => new Intl.DateTimeFormat(messages.locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
  const when = (value) => new Intl.DateTimeFormat(messages.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: state?.preferences?.timeZone || 'UTC' }).format(new Date(value))
  return { m, number, day, when }
}

/** The groups a reviewer sees, each as [key, count]: the known ones that have awards, plus any stage the data holds that is not named. */
const groups = (counts, order) => [...order.filter((key) => counts[key] > 0), ...Object.keys(counts).filter((key) => !order.includes(key) && counts[key] > 0)]

/** The reminder the assistant drafts for a group, as a whole message. */
export const draftText = (state, audience, count) => plainOf(tools(state).m(`reminder.text.${audience}`, { count }))

/** What the assistant says when asked which awards are waiting and why. It sends nothing. */
export const describeDisbursement = (state) => {
  const { m, number } = tools(state)
  const overview = aidData().disbursementOverview()
  const counts = audienceCounts()
  return {
    title: plainOf(m('assistant.title', { waiting: number(counts.student + counts.documents) })),
    lines: [plainOf(m('assistant.line', { student: number(counts.student), documents: number(counts.documents), late: number(overview.late), lateWord: plainOf(m('assistant.late')) })), plainOf(m('measure.lateDefinition'))],
    action: { label: plainOf(m('title')), route: 'aid-disbursement' },
  }
}

const reminderForm = (state, t) => {
  const { m, number } = t
  const draft = state.reminderDraft
  const counts = audienceCounts()
  const error = state.reminderError
  const text = draft ? (draft.text ?? draftText(state, draft.audience, draft.count)) : ''
  return html`<section class="card" aria-labelledby="disb-reminder-h" data-disbursement-reminder>
    <h2 id="disb-reminder-h">${m('reminder.title')}</h2>
    <p>${m('reminder.intro')}</p>
    ${error ? html`<div class="notice notice--warn" role="alert" data-reminder-error="${error}"><p>${m(error === 'unconfirmed' ? 'reminder.unconfirmed' : 'reminder.nothing')}</p></div>` : ''}
    <form data-form="disbursement-reminder">
      <div class="field"><label for="disb-audience">${m('reminder.audience')}</label>
        <select id="disb-audience" name="audience">
          <option value="student" ${draft?.audience === 'student' ? raw('selected') : ''}>${m('reminder.audience.student', { count: number(counts.student) })}</option>
          <option value="documents" ${draft?.audience === 'documents' ? raw('selected') : ''}>${m('reminder.audience.documents', { count: number(counts.documents) })}</option>
        </select></div>
      ${button({ label: m('reminder.draft'), type: 'submit', name: 'action', value: 'draft' })}
      ${draft ? html`<div class="field"><label for="disb-text">${m('reminder.text')}</label>
        <textarea id="disb-text" name="text" rows="4" maxlength="1000" data-change="reminder-text">${text}</textarea></div>
        <label class="row"><input type="checkbox" name="confirm" value="yes" /> <span>${m('reminder.confirm')}</span></label>
        ${button({ label: m('reminder.send'), kind: 'primary', type: 'submit', name: 'action', value: 'send' })}` : ''}
    </form>
    ${state.reminders.length ? html`<ul class="plain" data-reminders>${state.reminders.map((entry) => html`<li>${m('reminder.recorded', { when: t.when(entry.at), audience: plainOf(m(`reminder.audience.${entry.audience}`, { count: number(entry.count) })) })}</li>`)}</ul>` : html`<p class="muted">${m('reminder.none')}</p>`}
  </section>`
}

export const renderDisbursement = (state) => {
  const t = tools(state)
  const { m, number, day } = t
  const result = aidData().disbursementOverview()
  const count = (value) => value
  const stages = groups(result.byState, STAGES)
  const dates = groups(result.byDateBasis, DATES)
  const stageSum = stages.reduce((total, key) => total + result.byState[key], 0)
  const dateSum = dates.reduce((total, key) => total + result.byDateBasis[key], 0)
  return html`<section class="stack" aria-labelledby="disb-h" data-disbursement>
    <h1 id="disb-h">${m('title')}</h1>
    ${pausedNote(state)}
    <p data-disbursement-asof>${m('asOf', { date: day(result.asOf) })}</p>
    <p class="muted">${m('source.demo')}</p>
    <p data-disbursement-total><strong>${m('total', { count: result.awards })}</strong></p>
    <div class="card" data-disbursement-stages>
      <h2>${m('stage.title')}</h2>
      <p class="small muted">${m('stage.intro')}</p>
      <ul class="plain">${stages.map((key) => html`<li data-stage="${key}"><span class="row row--between"><span>${KNOWN_STAGE.has(key) ? m(`stage.${key}`) : key}</span><strong>${number(count(result.byState[key]))}</strong></span>${KNOWN_STAGE.has(key) ? html`<span class="small muted">${m(`why.${key}`)}</span>` : ''}</li>`)}</ul>
      <p class="small" data-stage-total>${m('sum.stages', { count: number(stageSum) })}</p>
    </div>
    <div class="card" data-disbursement-dates>
      <h2>${m('date.title')}</h2>
      <p class="small muted">${m('date.intro')}</p>
      <ul class="plain">${dates.map((key) => html`<li class="row row--between" data-date-basis="${key}"><span>${DATES.includes(key) ? m(`date.${key}`) : key}</span><strong>${number(result.byDateBasis[key])}</strong></li>`)}</ul>
      <p class="small" data-date-total>${m('sum.dates', { count: number(dateSum) })}</p>
    </div>
    <div class="card" data-disbursement-timing>
      <h2>${m('measure.title')}</h2>
      <dl class="impact">
        <div><dt>${m('measure.late')}</dt><dd data-measure="late">${number(result.late)}</dd></div>
        <div><dt>${m('measure.next')}</dt><dd data-measure="next">${result.nextExpectedOn ? day(result.nextExpectedOn) : m('measure.nextNone')}</dd></div>
      </dl>
      <p class="small muted" data-late-definition>${m('measure.lateDefinition')}</p>
    </div>
    ${reminderForm(state, t)}
    <div class="card" data-disbursement-gaps><h2>${m('gaps.title')}</h2><p>${m('gaps.text')}</p></div>
  </section>`
}
