/**
 * Presentations of contextual reads in the shared result area (step 8.9.14). A read that has one is shown as a designed status
 * from the shared-ui patterns instead of a field list. A presenter shows only the fields that answer the question; it never
 * renders a decision control, a reference to evidence, or a field it was not written for, and it makes no request.
 */
import { html, statusPill, createFormatters, toHtml } from '@highered/shared-ui'
import { shellMessage as t } from './shell-copy.js'
import { money } from './ui.js'

const STAGE_TONE = Object.freeze({ 'in-review': 'info', admitted: 'ok', denied: 'danger', waitlisted: 'warn' })
const when = (value, state) => {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return null
  const preferences = state.preferences || {}
  return toHtml(createFormatters({ locale: preferences.locale || state.locale || 'en-US', timeZone: preferences.timeZone || 'UTC' }).dateTime(value, { dateStyle: 'medium' }))
}
const present = (value) => (typeof value === 'string' && value.trim() ? value : null)

/** Application status: the stage, the term and program, when it was submitted and how many documents are in. */
export const renderApplicationStatus = (data, state) => {
  const record = data?.data ?? data ?? {}
  if (record.found === false) return html`<section class="card" data-read-status="application"><h2>${t(state, 'status.application.title')}</h2><p role="status">${t(state, 'status.application.notFound')}</p></section>`
  const stage = typeof record.stage === 'string' && Object.hasOwn(STAGE_TONE, record.stage) ? record.stage : null
  const documents = Number.isInteger(record.documentCount) ? record.documentCount : Array.isArray(record.documents) ? record.documents.length : null
  const rows = [
    [t(state, 'status.application.term'), present(record.term)],
    [t(state, 'status.application.program'), present(record.intendedMajor)],
    [t(state, 'status.application.submitted'), when(record.submittedAt, state)],
    [t(state, 'status.application.documents'), documents === null ? null : new Intl.NumberFormat(state.preferences?.locale || 'en-US').format(documents)],
  ].filter(([, value]) => value !== null)
  return html`<section class="card" data-read-status="application"><h2>${t(state, 'status.application.title')}</h2>
    <p>${statusPill({ label: t(state, `status.stage.${stage || 'unknown'}`), tone: stage ? STAGE_TONE[stage] : 'neutral', data: { stage: stage || 'unknown' } })}</p>
    <dl class="impact">${rows.map(([label, value]) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>
    <p class="muted">${t(state, 'status.application.readOnly')}</p></section>`
}

const OFFER_TONE = Object.freeze({ open: 'info', accepted: 'ok', declined: 'neutral', expired: 'warn' })
const TASK_TONE = Object.freeze({ open: 'info', completed: 'ok', overdue: 'warn', closed: 'neutral' })
const KNOWN_TASKS = new Set(['deposit', 'housing', 'student-id', 'meal-plan'])
const taskName = (id, state) => KNOWN_TASKS.has(id) ? t(state, `status.task.${id}`) : /^[a-z][a-z0-9-]{0,40}$/.test(id) ? id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()) : t(state, 'status.task.other')

/** Enrollment offer: its status, deposit and deadline, the onboarding tasks and whether text reminders were chosen. No identifier or evidence reference. */
export const renderOfferStatus = (data, state) => {
  const record = data?.data ?? data ?? {}
  if (record.found === false) return html`<section class="card" data-read-status="offer"><h2>${t(state, 'status.offer.title')}</h2><p role="status">${t(state, 'status.offer.noOffer')}</p></section>`
  const status = typeof record.status === 'string' && Object.hasOwn(OFFER_TONE, record.status) ? record.status : null
  const tasks = record.tasks && typeof record.tasks === 'object' ? Object.entries(record.tasks).filter(([, task]) => task && Object.hasOwn(TASK_TONE, task.status)) : []
  const preferences = state.preferences || {}
  const deposit = Number.isSafeInteger(record.depositCents) ? money(record.depositCents / 100, preferences) : null
  const deadline = when(record.deadline, state)
  return html`<section class="card" data-read-status="offer"><h2>${t(state, 'status.offer.title')}</h2>
    <p>${statusPill({ label: t(state, `status.offer.${status || 'unknown'}`), tone: status ? OFFER_TONE[status] : 'neutral', data: { offer: status || 'unknown' } })}</p>
    <dl class="impact">${deposit ? html`<div><dt>${t(state, 'status.offer.deposit')}</dt><dd>${deposit}</dd></div>` : ''}${deadline ? html`<div><dt>${t(state, 'status.offer.deadline')}</dt><dd>${deadline}</dd></div>` : ''}
      <div><dt>${t(state, 'status.offer.texts')}</dt><dd>${t(state, record.smsConsent?.active ? 'status.offer.textsOn' : 'status.offer.textsOff')}</dd></div></dl>
    <h3>${t(state, 'status.offer.tasks')}</h3>
    ${tasks.length ? html`<ul class="plain">${tasks.map(([id, task]) => html`<li class="request-row"><span>${taskName(id, state)}</span>${statusPill({ label: t(state, `status.task.${task.status}`), tone: TASK_TONE[task.status] })}</li>`)}</ul>` : html`<p class="muted">${t(state, 'status.offer.noTasks')}</p>`}
    <p class="muted">${t(state, 'status.offer.readOnly')}</p></section>`
}

const CODE = /^[A-Za-z]{2,6}\s?\d{3,5}[A-Za-z]?$/

/** A named program: its name, the required courses (codes only), the number of elective options and of open revisions. Counts only; no person is named. */
export const renderProgramDetails = (data, state) => {
  const record = data?.data ?? data ?? {}
  if (record.found !== true) return html`<section class="card" data-read-status="program"><h2>${t(state, 'status.program.title')}</h2><p role="status">${t(state, 'status.program.noProgram')}</p></section>`
  const locale = state.preferences?.locale || state.locale || 'en-US'
  const count = (value) => (Number.isSafeInteger(value) && value >= 0 ? new Intl.NumberFormat(locale).format(value) : null)
  const core = Array.isArray(record.core) ? record.core.filter((code) => typeof code === 'string' && CODE.test(code)) : []
  const rows = [[t(state, 'status.program.core'), count(core.length)], [t(state, 'status.program.electives'), count(record.electives)], [t(state, 'status.program.revisions'), count(record.openRevisions)]].filter(([, value]) => value !== null)
  return html`<section class="card" data-read-status="program"><h2>${present(record.majorName) ?? t(state, 'status.program.title')}</h2>
    <dl class="impact">${rows.map(([label, value]) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>
    ${core.length ? html`<ul class="chips" aria-label="${t(state, 'status.program.core')}">${core.map((code) => html`<li class="ds-pill ds-pill--neutral">${code}</li>`)}</ul>` : ''}
    <p class="muted">${t(state, 'status.program.readOnly')}</p></section>`
}

/** Presenters by registered work unit. A unit that is not listed keeps the generic record view. */
export const READ_PRESENTERS = Object.freeze({
  'highered.admissions.application-status': renderApplicationStatus,
  'highered.enrollment.offer': renderOfferStatus,
  'highered.programs.program-details': renderProgramDetails,
})
