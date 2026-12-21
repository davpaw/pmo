import { html } from '@highered/shared-ui'
import { dateTimeText, numberText, percentText, sayFor } from './copy.js'

export const schedulingKind = item => {
 const ids = item.workUnitIds ?? item.steps?.map(step => step.workUnitId) ?? []
 const scenario = item.kind === 'schedule-scenario' || ids.includes('highered.schedule-optimizer.scenario-approval')
 if (scenario) return item.status === 'rejected' ? 'returned' : 'scenario'
 if (item.kind === 'scheduler-handoff' || ids.includes('highered.schedule-optimizer.scheduler-handoff')) return 'handoff'
 if (item.kind === 'section-conflict') return 'conflict'
 if (item.kind === 'room-change') return 'room'
 return 'other'
}
const text = value => typeof value === 'string' && value.trim() ? value : null
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value))
export const recordedResult = (state, evidence) => {
 const say = sayFor(state)
 return evidence && Number.isFinite(evidence.unassignedPct) && Number.isInteger(evidence.hardViolations) && Number.isFinite(evidence.gate?.maxUnassignedPct ?? evidence.limitPct)
  ? html`<section data-schedule-review><p data-recorded-result>${say('read.result', { pct: percentText(state, evidence.unassignedPct), hard: numberText(state, evidence.hardViolations), limit: percentText(state, evidence.gate?.maxUnassignedPct ?? evidence.limitPct) })}</p>${date(evidence.recordedAt) ? html`<p>${say('read.recorded', { date: dateTimeText(state, evidence.recordedAt) })}</p>` : ''}</section>`
  : html`<p data-recorded-result>${say('decisions.missing')}</p>`
}
/** A scheduling record never derives kind, deadlines or commands from free text. */
export const decisionRecord = (state, { item, reference, reason, comment, evidence, draft = false }) => {
 const say = sayFor(state), kind = schedulingKind(item), missing = say('decisions.missing')
 return html`<div class="stack" data-decision-record="${item.id}">
  <p>${say(`decisions.kind.${kind}`)}</p>
  <dl class="impact">
   <div><dt>${say('decisions.reason')}</dt><dd>${text(reason) ?? missing}</dd></div>
   <div><dt>${say('decisions.due')}</dt><dd>${date(item.dueAt) ? dateTimeText(state, item.dueAt) : text(item.due) ? say('decisions.window', { duration: item.due }) : missing}</dd></div>
   <div><dt>${say('decisions.reference')}</dt><dd>${text(reference) ?? missing}</dd></div>
   <div><dt>${say('decisions.comment')}</dt><dd>${text(comment) ?? missing}</dd></div>
  </dl>
  <h3>${say('decisions.result')}</h3>${recordedResult(state, evidence)}
  ${kind === 'returned' && text(comment) ? html`<p data-return-summary>${say('decisions.summary', { reason: comment })}</p>` : ''}
  ${state.role === 'scheduler' && text(reference) ? html`<p><button type="button" class="btn" data-action="navigate" data-route="scenario">${say('decisions.open')}</button></p>` : ''}
  ${draft ? html`<p>${say('decisions.suggestion')}</p><button type="button" class="btn" data-action="scheduler-return-draft" data-id="${item.id}" data-revision="${item.revision ?? ''}">${say('decisions.draft')}</button>` : ''}
 </div>`
}
