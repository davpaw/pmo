/**
 * Presentations of contextual reads in the shared result area (step 8.9.14). A read that has one is shown as a designed status
 * from the shared-ui patterns instead of a field list. A presenter shows only the fields that answer the question; it never
 * renders a decision control, a reference to evidence, or a field it was not written for, and it makes no request.
 */
import { html, statusPill, createFormatters, toHtml } from '@highered/shared-ui'
import { shellMessage as t } from './shell-copy.js'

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
  const documents = Array.isArray(record.documents) ? record.documents.length : null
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

/** Presenters by registered work unit. A unit that is not listed keeps the generic record view. */
export const READ_PRESENTERS = Object.freeze({
  'highered.admissions.application-status': renderApplicationStatus,
})
