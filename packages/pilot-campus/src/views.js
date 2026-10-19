import { html } from '@highered/shared-ui'
import { chip, pausedNote } from '@highered/pilot-kernel'
import { HOUSING_RULE_LIMITS } from '@highered/dorms'
import { DINING_RULE_LIMITS } from '@highered/food-plans'
import { PARKING_RULE_LIMITS } from '@highered/parking'
import { SAFETY_RULE_LIMITS } from '@highered/safety'
import { ANNOUNCEMENT_AUDIENCES, ANNOUNCEMENT_LIMITS } from '@highered/campus-life'
import { AUDIENCE_LABEL, STATUS_CHIP, announcementStatus, campusLifeData, diningData, housingData, parkingData, safetyData } from './data.js'

const errorsOf = (list) => list.length > 0 && html`<div class="notice notice--warn" role="alert"><ul class="plain">${list.map((item) => html`<li>${item}</li>`)}</ul></div>`
const label = (value) => String(value).replace(/-/g, ' ')

/** One numeric setting, shown only to the role that owns it. */
const ruleForm = ({ form, id, title, field, limit, value, unit, note, owner }) => (owner
  ? html`<form class="card" data-form="${form}">
    <h3>${title}</h3>
    <div class="fields">
      <div class="field"><label for="${id}">${unit}</label>
        <input id="${id}" name="${field}" type="number" min="${limit.min}" max="${limit.max}" step="1" value="${value}" /></div>
    </div>
    <p class="small muted">Between ${limit.min} and ${limit.max} whole numbers. ${note} Each change is recorded.</p>
    <button type="submit" class="btn btn--primary">Save</button>
  </form>`
  : html`<div class="card"><p class="small muted">Only the owning office changes this setting.</p></div>`)

export const renderHousing = (state) => {
  const rule = state.housingRule
  const open = housingData().availability(rule)
  const arrivals = housingData().arrivals()
  return html`<section aria-labelledby="housing-h">
    <h2 id="housing-h">Housing</h2>
    ${pausedNote(state)}
    ${errorsOf(state.housingRuleErrors)}
    <div class="card">
      <h3>Open beds</h3>
      <dl class="impact">
        <div><dt>Open beds</dt><dd>${open.open} of ${open.beds}</dd></div>
        <div><dt>Open accessible beds</dt><dd>${open.openAccessible}</dd></div>
        <div><dt>Held in the accessible reserve</dt><dd>${open.reserve}</dd></div>
        <div><dt>Reserve short by</dt><dd>${open.reserveShort}</dd></div>
        <div><dt>Open to general assignment</dt><dd>${open.generalOpen}</dd></div>
      </dl>
      ${open.reserveShort > 0 ? html`<div class="notice notice--warn" role="status"><p>The reserve is short by ${open.reserveShort}. Fewer accessible beds are open than the reserve asks for, so general assignment cannot draw on them.</p></div>` : ''}
      <ul class="plain">${open.byBuilding.map((building) => html`<li class="row row--between"><span>${building.name} · ${label(building.kind)}</span><span>${building.open} open</span></li>`)}</ul>
    </div>
    <div class="card">
      <h3>Arrivals</h3>
      <dl class="impact">
        <div><dt>Assigned</dt><dd>${arrivals.assigned}</dd></div>
        <div><dt>Need an accessible room</dt><dd>${arrivals.needAccessibleRoom}</dd></div>
        ${Object.entries(arrivals.arrivalExceptions).map(([name, count]) => html`<div><dt>${name}</dt><dd>${count}</dd></div>`)}
      </dl>
      <p class="small muted">Counts only. Groups under five are shown as a floor, and no student is named. A student’s own placement opens in the platform.</p>
    </div>
    ${ruleForm({ form: 'housing-rule', id: 'housing-reserve', title: 'Accessible reserve', field: 'accessibleReserveBeds', limit: HOUSING_RULE_LIMITS.accessibleReserveBeds, value: rule.accessibleReserveBeds, unit: 'Accessible beds held back', note: 'These beds are kept from general assignment.', owner: state.role === 'housing-coordinator' })}
  </section>`
}

export const renderDining = (state) => {
  const rule = state.diningRule
  const pace = diningData().pace(rule)
  return html`<section aria-labelledby="dining-h">
    <h2 id="dining-h">Dining</h2>
    ${pausedNote(state)}
    ${errorsOf(state.diningRuleErrors)}
    <div class="card">
      <h3>Plan pace</h3>
      <dl class="impact">
        <div><dt>Accounts</dt><dd>${pace.accounts}</dd></div>
        <div><dt>Share of the term gone</dt><dd>${pace.termProgressPct}%</dd></div>
        <div><dt>Running low (ahead of pace by more than ${pace.paceTolerancePct}%)</dt><dd>${pace.runningLow}</dd></div>
        <div><dt>Barely used (behind pace by more than ${pace.paceTolerancePct}%)</dt><dd>${pace.underused}</dd></div>
        <div><dt>On pace</dt><dd>${pace.onPace}</dd></div>
      </dl>
      <p class="small muted">Counts only. Groups under five are shown as a floor, and no account or student is named. A student’s own balance opens in the platform.</p>
    </div>
    ${ruleForm({ form: 'dining-rule', id: 'dining-tolerance', title: 'Pace tolerance', field: 'paceTolerancePct', limit: DINING_RULE_LIMITS.paceTolerancePct, value: rule.paceTolerancePct, unit: 'Percent from the term’s pace', note: 'An account further than this from the share of the term gone is flagged.', owner: state.role === 'dining-manager' })}
  </section>`
}

export const renderParking = (state) => {
  const rule = state.parkingRule
  const view = parkingData().availability(rule)
  return html`<section aria-labelledby="parking-h">
    <h2 id="parking-h">Parking</h2>
    ${pausedNote(state)}
    ${errorsOf(state.parkingRuleErrors)}
    <div class="card">
      <h3>Lots</h3>
      <ul class="plain">${view.lots.map((lot) => html`<li class="row row--between" data-lot="${lot.id}"><span>${lot.name} · ${lot.permitType} · ${lot.occupancyPct}% full · ${lot.spacesLeft} spaces left</span>${lot.crowded ? chip('Crowded', 'warn') : chip('Space', 'ok')}</li>`)}</ul>
      <p class="small muted">${view.crowded} of ${view.lots.length} lots are at or over ${view.crowdedPct}% full. Occupancy is a sample reading, not a live count.</p>
    </div>
    ${ruleForm({ form: 'parking-rule', id: 'parking-crowded', title: 'When a lot is crowded', field: 'crowdedPct', limit: PARKING_RULE_LIMITS.crowdedPct, value: rule.crowdedPct, unit: 'Percent full', note: 'A lot at or over this is called crowded.', owner: state.role === 'parking-manager' })}
  </section>`
}

export const renderSafety = (state) => {
  const rule = state.safetyRule
  const brief = safetyData().brief(rule)
  return html`<section aria-labelledby="safety-h">
    <h2 id="safety-h">Safety</h2>
    ${pausedNote(state)}
    ${errorsOf(state.safetyRuleErrors)}
    <div class="card">
      <h3>Open incidents</h3>
      <dl class="impact">
        <div><dt>Open</dt><dd>${brief.open}</dd></div>
        ${Object.entries(brief.bySeverity).map(([severity, count]) => html`<div><dt>${severity} severity</dt><dd>${count}</dd></div>`)}
        <div><dt>Follow-ups overdue</dt><dd>${brief.overdueFollowUps}</dd></div>
        <div><dt>Escalated (${brief.escalateAfterHours} hours or more overdue)</dt><dd>${brief.escalated}</dd></div>
        <div><dt>Responders with open work</dt><dd>${brief.responders}</dd></div>
      </dl>
      <p class="small muted">Counts only. No incident, category, building or person is shown here; those stay in the restricted record with named readers.</p>
    </div>
    ${ruleForm({ form: 'safety-rule', id: 'safety-hours', title: 'When an overdue follow-up is escalated', field: 'escalateAfterHours', limit: SAFETY_RULE_LIMITS.escalateAfterHours, value: rule.escalateAfterHours, unit: 'Hours overdue', note: 'A follow-up this far past due goes to the on-call lead.', owner: state.role === 'safety-responder' })}
  </section>`
}

export const renderEvents = (state) => {
  const summary = campusLifeData().eventSummary()
  return html`<section aria-labelledby="events-h">
    <h2 id="events-h">Events</h2>
    ${pausedNote(state)}
    <div class="card">
      <h3>Campus events</h3>
      <dl class="impact">
        <div><dt>Open</dt><dd>${summary.open}</dd></div>
        <div><dt>Full</dt><dd>${summary.full}</dd></div>
        <div><dt>Draft, not shown to students</dt><dd>${summary.draft}</dd></div>
      </dl>
      <p class="small muted">Students see open and full events. Drafts stay internal until they are opened.</p>
    </div>
  </section>`
}

export const renderAnnouncements = (state) => {
  const author = state.role === 'events-moderator'
  const service = campusLifeData()
  return html`<section aria-labelledby="ann-h">
    <h2 id="ann-h">Announcements</h2>
    ${pausedNote(state)}
    ${errorsOf(state.announceErrors)}
    ${author ? html`<form class="card" data-form="announcement">
      <h3>Draft an announcement</h3>
      <div class="fields">
        <div class="field"><label for="ann-title">Title</label><input id="ann-title" name="title" type="text" maxlength="${ANNOUNCEMENT_LIMITS.titleMax}" autocomplete="off" /></div>
        <div class="field"><label for="ann-body">Message</label><textarea id="ann-body" name="body" rows="4" maxlength="${ANNOUNCEMENT_LIMITS.bodyMax}"></textarea></div>
        <div class="field"><label for="ann-audience">Audience</label>
          <select id="ann-audience" name="audience">${ANNOUNCEMENT_AUDIENCES.map((audience) => html`<option value="${audience}">${AUDIENCE_LABEL[audience]} · reaches ${service.reach(audience)}</option>`)}</select></div>
      </div>
      <p class="small muted">Student affairs approves it after seeing the audience size and the screening result. You cannot approve your own announcement.</p>
      <button type="submit" class="btn btn--primary">Send to student affairs</button>
    </form>` : ''}
    <div class="card">
      <h3>Announcements</h3>
      ${state.announcements.length === 0
    ? html`<p class="small muted">No announcement has been drafted yet.</p>`
    : html`<ul class="plain">${state.announcements.map((item) => {
      const [text, tone] = STATUS_CHIP[announcementStatus(state, item.proposalId)]
      return html`<li class="row row--between" data-announcement="${item.id}"><span>${item.title} · ${AUDIENCE_LABEL[item.audience]} · reaches ${item.reach}</span>${chip(text, tone)}</li>`
    })}</ul>`}
    </div>
  </section>`
}
