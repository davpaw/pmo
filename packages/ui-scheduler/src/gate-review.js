import { html, statusPill } from '@highered/shared-ui'
import { dateTimeText, numberText, percentText, sayFor } from './copy.js'

const measured = result => result && typeof result.term === 'string' && result.term.trim()
 && ['modeled', 'observed'].includes(result.basis) && Number.isInteger(result.sections) && result.sections > 0
 && Number.isFinite(result.unassignedPct) && result.unassignedPct >= 0 && result.unassignedPct <= 100
 && Number.isInteger(result.hardViolations) && result.hardViolations >= 0
const applicable = gate => gate && gate.maxHardViolations === 0 && Number.isFinite(gate.maxUnassignedPct) && gate.maxUnassignedPct >= 0 && gate.maxUnassignedPct <= 100
const values = (state, result, gate) => ({ term: result.term, pct: percentText(state, result.unassignedPct), limit: percentText(state, gate.maxUnassignedPct), hard: numberText(state, result.hardViolations), hardLimit: numberText(state, gate.maxHardViolations) })
export const gateExceptionText = (state, result, gate) => measured(result) && applicable(gate) ? sayFor(state)('gateReview.draftText', values(state, result, gate)) : null

/** Current authorized facts only. The gate and exception delivery have no write here. */
export const renderGateReview = (state, { result, gate, canSend = false, owner = null, draft = null }) => {
 const say = sayFor(state), hasResult = measured(result), hasGate = applicable(gate), known = hasResult && hasGate
 const unassignedBlocked = known && result.unassignedPct > gate.maxUnassignedPct, hardBlocked = known && result.hardViolations > gate.maxHardViolations
 const ready = known && !unassignedBlocked && !hardBlocked && canSend
 const pendingDraft = state.draft?.returnedDraft || state.viewState?.schedulerReturnedDraft
 const missing = say('gateReview.missing')
 return html`<section class="stack" data-gate-review>
  <h2>${say('gateReview.question')}</h2>
  ${hasResult ? html`<p data-gate-basis>${say(result.basis === 'modeled' ? 'gateReview.modeled' : 'gateReview.observed', { term: result.term })}</p>` : ''}
  <div class="card stack" data-gate-rule="unassigned"><h3>${say('gateReview.unassigned')}</h3>
   <p data-gate-comparison>${say('gateReview.comparison', { limit: hasGate ? percentText(state, gate.maxUnassignedPct) : missing, current: hasResult ? percentText(state, result.unassignedPct) : missing })}</p>
   <p>${say('gateReview.unassignedDefinition')}</p></div>
  <div class="card stack" data-gate-rule="hard"><h3>${say('gateReview.hard')}</h3>
   <p data-gate-comparison>${say('gateReview.comparison', { limit: hasGate ? numberText(state, gate.maxHardViolations) : missing, current: hasResult ? numberText(state, result.hardViolations) : missing })}</p>
   <p>${say('gateReview.hardDefinition')}</p></div>
  <p data-gate-owner>${owner && typeof owner.by === 'string' && typeof owner.at === 'string' && Number.isFinite(Date.parse(owner.at)) ? say('gateReview.owner', { by: owner.by, date: dateTimeText(state, owner.at) }) : say('gateReview.ownerMissing')}</p>
  <section class="card stack" aria-labelledby="gate-review-answer" data-gate-answer><h3 id="gate-review-answer">${say('gateReview.answerTitle')}</h3>
   ${known ? html`<p>${say('gateReview.answer', values(state, result, gate))}</p>` : ''}
   ${statusPill({ label: say(ready ? 'gateReview.ready' : 'gateReview.blocked'), tone: ready ? 'ok' : 'warn' })}
   ${unassignedBlocked ? html`<p data-gate-blocker>${say('gateReview.unassignedBlocker', { limit: percentText(state, gate.maxUnassignedPct) })}</p>` : ''}
   ${hardBlocked ? html`<p data-gate-blocker>${say('gateReview.hardBlocker', { limit: numberText(state, gate.maxHardViolations) })}</p>` : ''}
   ${pendingDraft ? html`<p>${say('decisions.drafted')}</p>` : !known || !canSend && !unassignedBlocked && !hardBlocked ? html`<p>${say('gateReview.unknown')}</p>` : ''}
   <button type="button" class="btn" data-action="navigate" data-route="scenario">${say('read.send')}</button><p class="small muted">${say('gateReview.openNote')}</p>
  </section>
  ${known ? html`<button type="button" class="btn" data-action="scheduler-gate-exception">${say('gateReview.draft')}</button>` : ''}
  ${typeof draft === 'string' ? html`<section class="card stack" data-exception-draft><label>${say('gateReview.draftLabel')}<textarea name="gateException" data-change="scheduler-gate-exception-edit" maxlength="2000">${draft}</textarea></label><p>${say('gateReview.unavailable')}</p></section>` : ''}
 </section>`
}
