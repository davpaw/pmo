import { html } from '@highered/shared-ui'
import { chip, pausedNote } from '@highered/ui-kernel'
import { DEMAND_RANGE, TERM, currentView, scheduleData } from './data.js'

const BLOCKER_TEXT = (blocker) => {
  if (blocker.startsWith('hard-violations')) return 'A hard constraint is broken, which no limit allows.'
  if (blocker.startsWith('unassigned')) return 'More sections are unassigned than the registrar allows.'
  return 'This scenario cannot be sent yet.'
}

export const renderScenario = (state) => {
  const view = currentView(state)
  const gate = scheduleData().approvalGate(TERM, state.scenarioGate, { demandPct: state.whatIf.demandPct, roomOutage: state.whatIf.roomOutage || null })
  const mine = state.role === 'scheduler'
  return html`<section aria-labelledby="scenario-h">
    <h2 id="scenario-h">Scenario</h2>
    ${pausedNote(state)}
    <form class="card" data-form="what-if">
      <h3>Assumptions</h3>
      <div class="fields">
        <div class="field"><label for="what-demand">Demand, in percent of expected</label>
          <input id="what-demand" name="demandPct" type="number" min="${DEMAND_RANGE.min}" max="${DEMAND_RANGE.max}" step="1" value="${state.whatIf.demandPct}" /></div>
        <div class="field"><label for="what-room">Room out of service</label>
          <select id="what-room" name="roomOutage">
            <option value="" ${state.whatIf.roomOutage === '' ? 'selected' : ''}>None</option>
            ${scheduleData().rooms().map((room) => html`<option value="${room.id}" ${state.whatIf.roomOutage === room.id ? 'selected' : ''}>${room.id}</option>`)}
          </select></div>
      </div>
      <button type="submit" class="btn btn--primary">Update</button>
    </form>
    <div class="card">
      <div class="row row--between"><h3>${TERM}</h3>${chip(view.basis === 'modeled' ? 'Modeled' : 'As it stands', 'info')}</div>
      <dl class="impact">
        <div><dt>Sections</dt><dd>${view.sections}</dd></div>
        <div><dt>Unassigned</dt><dd>${view.unassigned} (${view.unassignedPct}%)</dd></div>
        <div><dt>Hard violations</dt><dd>${view.hardViolations}</dd></div>
        <div><dt>Seats short</dt><dd>${view.seatsShort}</dd></div>
        <div><dt>Seat use</dt><dd>${view.seatUtilisationPct}%</dd></div>
      </dl>
      ${view.unassignedSections.length > 0 && html`<h4>Sections that could not be assigned</h4>
        <ul class="plain">${view.unassignedSections.slice(0, 8).map((item) => html`<li data-section="${item.id}">${item.courseId} · ${item.reason === 'room-unavailable' ? 'its room is out of service' : 'no room'}</li>`)}</ul>`}
    </div>
    <div class="card">
      <h3>Approval</h3>
      <p>${chip(gate.allowed ? 'Within the gate' : 'Blocked', gate.allowed ? 'ok' : 'warn')} <span class="small muted">The registrar allows ${state.scenarioGate.maxUnassignedPct}% unassigned and no hard violations.</span></p>
      ${!gate.allowed && html`<ul class="plain">${gate.blockers.map((item) => html`<li class="small muted">${BLOCKER_TEXT(item)}</li>`)}</ul>`}
      ${mine && gate.allowed && html`<button type="button" class="btn btn--primary" data-action="request-approval">Send to the registrar</button>`}
      ${!mine && html`<p class="small muted">The scheduler sends scenarios for approval.</p>`}
    </div>
  </section>`
}

export { renderScheduleGate } from './gate-view.js'
