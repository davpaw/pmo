import { html } from '@highered/shared-ui'
import { chip, pausedNote } from '@highered/pilot-kernel'
import { SCENARIO_GATE_CEILINGS } from '@highered/schedule-optimizer'
import { DEMAND_RANGE, STATUS_CHIP, TERM, currentView, scenarioStatus, scheduleData } from './data.js'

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

export const renderScheduleGate = (state) => {
  const gate = state.scenarioGate
  const registrar = state.role === 'registrar'
  return html`<section aria-labelledby="gate-h">
    <h2 id="gate-h">Scenario gate</h2>
    ${pausedNote(state)}
    ${state.scheduleRuleErrors.length > 0 && html`<div class="notice notice--warn" role="alert"><ul class="plain">${state.scheduleRuleErrors.map((item) => html`<li>${item}</li>`)}</ul></div>`}
    ${registrar ? html`<form class="card" data-form="scenario-gate">
        <h3>When a scenario may come to you</h3>
        <div class="fields">
          <div class="field"><label for="rule-unassigned">Sections that may stay unassigned, in percent</label>
            <input id="rule-unassigned" name="maxUnassignedPct" type="number" min="0" max="${SCENARIO_GATE_CEILINGS.maxUnassignedPct}" step="0.5" value="${gate.maxUnassignedPct}" /></div>
        </div>
        <p class="small muted">The most allowed is ${SCENARIO_GATE_CEILINGS.maxUnassignedPct}%. A hard constraint is never traded away. It applies to new requests; one already sent keeps what it was checked against.</p>
        <button type="submit" class="btn btn--primary">Save</button>
      </form>
      <div class="card">
        <h3>Approved scenarios</h3>
        ${state.scenarios.length === 0 ? html`<p class="small muted">No scenarios have been sent yet.</p>`
          : html`<ul class="plain">${state.scenarios.map((scenario) => {
            const status = scenarioStatus(state, scenario)
            const [label, tone] = STATUS_CHIP[status]
            return html`<li class="row row--between" data-scenario="${scenario.id}">
              <span>${scenario.term} · ${scenario.demandPct}% demand${scenario.roomOutage ? html` · ${scenario.roomOutage} out` : ''}</span>
              ${chip(label, tone)}
              ${status === 'approved' && html`<button type="button" class="btn btn--primary" data-action="prepare-handoff" data-id="${scenario.id}">Prepare the handoff</button>`}
            </li>`
          })}</ul>`}
        <p class="small muted">The handoff is review-only. This module never publishes sections, reserves rooms or enrolls students.</p>
      </div>`
      : html`<div class="card">
        <h3>When a scenario may come to the registrar</h3>
        <p>A scenario may leave up to ${gate.maxUnassignedPct}% of sections unassigned and may break no hard constraint.</p>
        <p class="small muted">Only the registrar changes this, so the scheduler cannot loosen the check on their own scenario.</p>
      </div>`}
  </section>`
}
