import { button, html, statusPill } from '@highered/shared-ui'
import { exceptionMessages } from './exception-copy.js'
import { plainOf } from './plain.js'
import { queueKinds } from './exception-view.js'

/**
 * The reviewer's Exceptions screen when connected: each case shows the facts the platform sends for it, with the student
 * reduced to the last characters of a reference (never a name), and says "not stated" for a fact the platform does not send
 * (the rule at issue is not part of the inbox rows). The assistant's summary is labelled a suggestion. Approve and Decline stay
 * on the existing decision form, which needs the reviewer's own reason; nothing automated decides (G-037).
 */
const TYPES = { 'highered.aid-eligibility.exception-review': 'exception-review', 'highered.student-aid.aid-appeal': 'aid-appeal' }
const DAY = 86_400_000

const tailOf = (reference) => { const text = String(reference ?? ''); return text.length > 4 ? text.slice(-4) : text.length ? text.slice(-2) : '' }
const typeOf = (item) => (item.workUnitIds ?? []).map((id) => TYPES[id]).find(Boolean) ?? null

const facts = (state, item, tools) => {
  const { m, number, date, now } = tools
  const type = typeOf(item)
  const tail = tailOf(item.subjectId)
  const created = Date.parse(item.createdAt)
  const notices = Array.isArray(item.effects) ? item.effects.map((entry) => entry?.notice).filter((notice) => typeof notice === 'string' && notice.trim()) : []
  const waiting = item.status === 'awaiting_approval'
  const due = waiting && Number.isFinite(Date.parse(item.expiresAt)) ? date(new Date(item.expiresAt)) : ''
  const unstated = m('facts.unstated')
  const row = (label, value, key) => html`<div><dt>${label}</dt><dd data-fact="${key}">${value}</dd></div>`
  return html`<dl class="api-facts" data-exception-facts>
    ${row(m('facts.type'), type ? m(`type.${type}`) : unstated, 'type')}
    ${row(m('facts.student'), tail ? m('student.masked', { tail }) : unstated, 'student')}
    ${row(m('facts.rule'), unstated, 'rule')}
    ${row(m('facts.flagged'), item.agentId ?? unstated, 'flagged')}
    ${row(m('facts.age'), Number.isFinite(created) ? m('age.days', { count: Math.max(0, Math.floor((now - created) / DAY)) }) : unstated, 'age')}
    ${waiting ? row(m('facts.due'), due || unstated, 'due') : row(m('facts.status'), item.status, 'status')}
    ${row(m('facts.effect'), notices.length ? html`<ul>${notices.map((notice) => html`<li>${notice}</li>`)}</ul>` : unstated, 'effect')}
  </dl>`
}

const suggestion = (state, item, tools) => {
  const { m } = tools
  const type = typeOf(item)
  const notices = Array.isArray(item.effects) ? item.effects.map((entry) => entry?.notice).filter((notice) => typeof notice === 'string' && notice.trim()) : []
  return html`<div class="notice" data-suggestion><strong>${m('suggestion.label')}</strong><p>${m('suggestion.text', { type: type ? plainOf(m(`type.${type}`)) : plainOf(m('facts.unstated')), student: tailOf(item.subjectId) ? plainOf(m('student.masked', { tail: tailOf(item.subjectId) })) : plainOf(m('facts.unstated')), effect: notices[0] ?? '' })}</p></div>`
}

export const renderServerExceptions = (state, { items, card, now = Date.now() }) => {
  const messages = exceptionMessages(state)
  const m = (id, values) => messages.message(id, values)
  const number = (value) => new Intl.NumberFormat(messages.locale).format(value)
  const zone = state?.preferences?.timeZone || 'UTC'
  const date = (value) => new Intl.DateTimeFormat(messages.locale, { dateStyle: 'medium', timeZone: zone }).format(value)
  const tools = { m, number, date, now }
  const cases = items
  const waiting = cases.filter((item) => ['awaiting_approval', 'approved'].includes(item.status))
  const decided = cases.filter((item) => !['awaiting_approval', 'approved'].includes(item.status))
  const waitingCount = cases.filter((item) => item.status === 'awaiting_approval').length
  return html`<section class="stack" aria-labelledby="exc-h" data-aid-exceptions="server">
    <h1 id="exc-h">${m('title')}</h1>
    <p>${m('intro')}</p>
    <p data-flag-note>${m('flags')}</p>
    <p class="muted">${m('source.server')}</p>
    <h2>${m('queue.title')}</h2>
    <p data-exception-count aria-live="polite">${m('queue.count', { count: waitingCount })}</p>
    ${waiting.length ? waiting.map((item) => html`<div data-exception-case="${item.id}">${facts(state, item, tools)}${suggestion(state, item, tools)}<p class="muted">${m('decide.note')}</p>${card(item)}</div>`) : html`<div data-exceptions-empty><p>${m('queue.empty')}</p>${queueKinds(m)}</div>`}
    <h2>${m('decided.title')}</h2>
    ${decided.length ? html`<ul class="plain" data-decided-list>${decided.map((item) => html`<li><strong>${item.id}</strong> ${statusPill({ label: item.status, tone: item.status === 'rejected' ? 'danger' : 'neutral' })} ${facts(state, item, tools)}</li>`)}</ul>` : html`<p>${m('decided.none')}</p>`}
  </section>`
}
