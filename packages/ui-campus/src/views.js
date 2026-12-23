import { createFormatters, html, statusPill, button } from '@highered/shared-ui'
import { pausedNote } from '@highered/ui-kernel'
import { HOUSING_RULE_LIMITS, ROOMMATE_RULE_LIMITS } from '@highered/dorms'
import { DINING_RULE_LIMITS } from '@highered/food-plans'
import { FINE_RULE_LIMITS, PARKING_RULE_LIMITS } from '@highered/parking'
import { DISCLOSURE_RULE_LIMITS, SAFETY_RULE_LIMITS } from '@highered/safety'
import { ANNOUNCEMENT_AUDIENCES, ANNOUNCEMENT_LIMITS, MODERATION_RULE_LIMITS } from '@highered/campus-life'
import { diningMessage, plainOf } from './dining-copy.js'
import { announcementMessage } from './announcements-copy.js'
import { eventMessage } from './events-copy.js'
import { EVENT_GROUPS, STALE_DRAFT_DAYS, eventRows } from './events-part.js'
import { moderationMessage } from './moderation-copy.js'
import { REPORT_DECISIONS, reportRows, suggestDecision, thresholdEffect, thresholdHistory } from './moderation-part.js'
import {
  AUDIENCE_LABEL, STATUS_CHIP, announcementStatus, campusLifeData, crewSummary, diningData, disclosureSummary, fineSummary, gateSample,
  housingData, parkingData, roommateSummary, safetyData,
} from './data.js'

const errorsOf = (list) => list.length > 0 && html`<div class="notice notice--warn" role="alert"><ul class="plain">${list.map((item) => html`<li>${item}</li>`)}</ul></div>`
const money = (cents) => `$${(cents / 100).toFixed(2)}`
const SAMPLE_NOTE = 'Sample records for demonstration; a college publishes its own.'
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
    ${button({ label: 'Save', kind: 'primary', type: 'submit' })}
  </form>`
  : html`<div class="card"><p class="small muted">Only the owning office changes this setting.</p></div>`)

const roommateCard = (state) => {
  const matches = roommateSummary(state.roommateRule)
  return html`<div class="card" data-card="roommates">
    <h3>Roommate matches</h3>
    <dl class="impact">
      <div><dt>Pairs proposed</dt><dd>${matches.pairs}</dd></div>
      <div><dt>Left unmatched</dt><dd>${matches.unmatched}</dd></div>
      <div><dt>Best score</dt><dd>${matches.best ?? 'none'}</dd></div>
      <div><dt>Minimum to match</dt><dd>${state.roommateRule.minScore}</dd></div>
    </dl>
    <p class="small muted">Counts only. Smoking and accessible-room needs are matched first and are never traded for score. ${SAMPLE_NOTE}</p>
  </div>`
}

const repairsCard = () => {
  const load = crewSummary()
  return html`<div class="card" data-card="repairs">
    <h3>Repair crews on ${load.day}</h3>
    <ul class="plain">${load.crews.map((crew) => html`<li class="row row--between"><span>${label(crew.trade)} · ${crew.booked} of ${crew.capacity} booked</span>${crew.full ? statusPill({ label: 'Full', tone: 'warn' }) : statusPill({ label: 'Room', tone: 'ok' })}</li>`)}</ul>
    <p class="small muted">${load.waiting} approved ${load.waiting === 1 ? 'request is' : 'requests are'} waiting for a crew. ${SAMPLE_NOTE}</p>
  </div>`
}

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
    ${roommateCard(state)}
    ${repairsCard()}
    ${ruleForm({ form: 'roommate-rule', id: 'roommate-min', title: 'Roommate match minimum', field: 'minScore', limit: ROOMMATE_RULE_LIMITS.minScore, value: state.roommateRule.minScore, unit: 'Lowest score that counts as a match', note: 'Pairs below this are left unmatched.', owner: state.role === 'housing-coordinator' })}
    ${ruleForm({ form: 'housing-rule', id: 'housing-reserve', title: 'Accessible reserve', field: 'accessibleReserveBeds', limit: HOUSING_RULE_LIMITS.accessibleReserveBeds, value: rule.accessibleReserveBeds, unit: 'Accessible beds held back', note: 'These beds are kept from general assignment.', owner: state.role === 'housing-coordinator' })}
  </section>`
}

export const renderDining = (state) => {
  const m = (id, values) => diningMessage(state, id, values)
  const format = createFormatters(state.preferences)
  const n = (value) => (typeof value === 'number' ? plainOf(format.number(value)) : String(value))
  const pct = (value) => plainOf(format.number(value / 100, { style: 'percent', maximumFractionDigits: 0 }))
  const rule = state.diningRule
  const limit = DINING_RULE_LIMITS.paceTolerancePct
  const pace = diningData().pace(rule)
  const preview = state.diningPreview != null && state.diningPreview !== rule.paceTolerancePct ? diningData().pace({ paceTolerancePct: state.diningPreview }) : null
  const owner = state.role === 'dining-manager'
  return html`<section aria-labelledby="dining-h">
    <h2 id="dining-h">${m('title')}</h2>
    ${pausedNote(state)}
    ${errorsOf(state.diningRuleErrors)}
    <div class="card">
      <h3>${m('pace.title')}</h3>
      <dl class="impact">
        <div><dt>${m('pace.accounts')}</dt><dd>${n(pace.accounts)}</dd></div>
        <div><dt>${m('pace.term')}</dt><dd>${pct(pace.termProgressPct)}</dd></div>
        <div><dt>${m('pace.low', { tolerance: pct(pace.paceTolerancePct) })}</dt><dd>${n(pace.runningLow)}</dd></div>
        <div><dt>${m('pace.under', { tolerance: pct(pace.paceTolerancePct) })}</dt><dd>${n(pace.underused)}</dd></div>
        <div><dt>${m('pace.on')}</dt><dd>${n(pace.onPace)}</dd></div>
      </dl>
      <p class="small muted">${m('pace.note')}</p>
    </div>
    ${owner ? html`<form class="card" data-form="dining-rule">
      <h3>${m('rule.title')}</h3>
      <div class="fields"><div class="field"><label for="dining-tolerance">${m('rule.label')}</label>
        <input id="dining-tolerance" name="paceTolerancePct" type="number" min="${limit.min}" max="${limit.max}" step="1" value="${state.diningPreview ?? rule.paceTolerancePct}" data-change="dining-preview" /></div></div>
      <p class="small muted">${m('rule.help', { min: n(limit.min), max: n(limit.max) })}</p>
      ${preview ? html`<div class="notice" role="status"><strong>${m('preview.title', { tolerance: pct(state.diningPreview) })}</strong><p>${m('preview.counts', { low: n(preview.runningLow), under: n(preview.underused), on: n(preview.onPace) })}</p></div>` : ''}
      ${button({ label: m('rule.save'), kind: 'primary', type: 'submit' })}
    </form>
    <form class="card" data-form="dining-reminder">
      <h3>${m('reminder.title')}</h3>
      <p>${m('reminder.draft')}</p>
      <div class="field"><label for="dining-audience">${m('reminder.audience')}</label>
        <select id="dining-audience" name="audience"><option value="running-low">${m('reminder.low')}</option><option value="underused">${m('reminder.under')}</option></select></div>
      <p class="small muted">${m('reminder.consent')}</p>
      <label><input type="checkbox" name="confirm" value="yes" required /> ${m('reminder.confirm')}</label>
      ${state.diningReminder ? html`<p role="status">${m('reminder.done', { audience: plainOf(m(`reminder.${state.diningReminder.audience === 'running-low' ? 'low' : 'under'}`)) })}</p>` : ''}
      ${button({ label: m('reminder.request'), kind: 'primary', type: 'submit' })}
    </form>` : html`<div class="card"><p class="small muted">${m('rule.owner')}</p></div>`}
  </section>`
}

const gateCard = () => html`<div class="card" data-card="gate">
    <h3>Gate check</h3>
    <ul class="plain">${gateSample().map((check) => html`<li class="row row--between"><span>${check.lot} · ${label(check.reason)}</span>${check.allowed ? statusPill({ label: 'Let in', tone: 'ok' }) : statusPill({ label: 'Turned away', tone: 'warn' })}</li>`)}</ul>
    <p class="small muted">The same permit checked at two lots. The gate answers yes or no with a reason, never a name.</p>
  </div>`

const fineCard = (state) => {
  const fines = fineSummary(state.fineRule)
  return html`<div class="card" data-card="fines">
    <h3>Fines</h3>
    <dl class="impact">
      <div><dt>Citations</dt><dd>${fines.citations}</dd></div>
      <div><dt>Late (past ${state.fineRule.lateAfterDays} days)</dt><dd>${fines.late}</dd></div>
      <div><dt>Owed</dt><dd>${money(fines.owedCents)}</dd></div>
      <div><dt>Of which late fees (${state.fineRule.lateFeePct}%)</dt><dd>${money(fines.lateFeeCents)}</dd></div>
    </dl>
    <p class="small muted">Totals only. A payment posts to the student’s account and the ledger. ${SAMPLE_NOTE}</p>
  </div>`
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
      <ul class="plain">${view.lots.map((lot) => html`<li class="row row--between" data-lot="${lot.id}"><span>${lot.name} · ${lot.permitType} · ${lot.occupancyPct}% full · ${lot.spacesLeft} spaces left</span>${lot.crowded ? statusPill({ label: 'Crowded', tone: 'warn' }) : statusPill({ label: 'Space', tone: 'ok' })}</li>`)}</ul>
      <p class="small muted">${view.crowded} of ${view.lots.length} lots are at or over ${view.crowdedPct}% full. Occupancy is a sample reading, not a live count.</p>
    </div>
    ${gateCard()}
    ${fineCard(state)}
    ${ruleForm({ form: 'fine-rule', id: 'fine-late', title: 'When a fine is late', field: 'lateAfterDays', limit: FINE_RULE_LIMITS.lateAfterDays, value: state.fineRule.lateAfterDays, unit: 'Days after the fine is issued', note: 'An unpaid fine past this adds the late fee.', owner: state.role === 'parking-manager' })}
    ${ruleForm({ form: 'parking-rule', id: 'parking-crowded', title: 'When a lot is crowded', field: 'crowdedPct', limit: PARKING_RULE_LIMITS.crowdedPct, value: rule.crowdedPct, unit: 'Percent full', note: 'A lot at or over this is called crowded.', owner: state.role === 'parking-manager' })}
  </section>`
}

const disclosureCard = () => {
  const view = disclosureSummary()
  return html`<div class="card" data-card="disclosures">
    <h3>Disclosure requests</h3>
    <ul class="plain">${view.requests.map((request) => html`<li class="row row--between"><span>${label(request.to)} · ${request.fields.length} fields · ${request.status}</span>${request.active ? statusPill({ label: 'Open', tone: 'ok' }) : statusPill({ label: 'Closed', tone: 'muted' })}</li>`)}</ul>
    <p class="small muted">Who asked for how many fields, and whether the grant is still open. The reasons and the incidents stay in the restricted record. ${SAMPLE_NOTE}</p>
  </div>`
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
    ${disclosureCard()}
    ${ruleForm({ form: 'disclosure-rule', id: 'disclosure-hours', title: 'How long a disclosure lasts', field: 'validHours', limit: DISCLOSURE_RULE_LIMITS.validHours, value: state.disclosureRule.validHours, unit: 'Hours a granted disclosure stays open', note: 'After this the recipient can no longer read the fields.', owner: state.role === 'safety-responder' })}
    ${ruleForm({ form: 'safety-rule', id: 'safety-hours', title: 'When an overdue follow-up is escalated', field: 'escalateAfterHours', limit: SAFETY_RULE_LIMITS.escalateAfterHours, value: rule.escalateAfterHours, unit: 'Hours overdue', note: 'A follow-up this far past due goes to the on-call lead.', owner: state.role === 'safety-responder' })}
  </section>`
}

export const renderEvents = (state) => {
  const m = (id, values) => eventMessage(state, id, values)
  const format = createFormatters(state.preferences)
  const n = (value) => plainOf(format.number(value))
  const rows = eventRows()
  const summary = campusLifeData().eventSummary()
  const group = state.evGroup ?? null
  const answer = state.evAnswer ?? null
  const proposal = state.evProposal ?? null
  const recorded = state.evRecorded ?? null
  const byId = (id) => rows.find((row) => row.id === id)
  const names = (ids) => plainOf(format.list(ids.map((id) => byId(id)?.name ?? id)))
  const answerText = !answer ? '' : answer.kind === 'full'
    ? (answer.ids.length ? m('answer.full.some', { count: answer.ids.length, names: names(answer.ids) }) : m('answer.full.none'))
    : answer.kind === 'stale' ? (answer.ids.length ? m('answer.stale.some', { count: answer.ids.length, names: names(answer.ids) }) : m('answer.stale.none')) : m('answer.unknown')
  const mark = (row) => row.status === 'full'
    ? html`<span data-event-mark="full">${m('mark.full')}</span>`
    : row.stale ? html`<span data-event-mark="stale">${row.days < 0 ? m('mark.past') : m('mark.near', { days: row.days })}</span>` : ''
  const proposeButton = (row) => (row.status === 'draft' || row.status === 'full')
    ? button({ label: m(row.status === 'draft' ? 'propose.open' : 'propose.capacity', { name: row.name }), data: { action: 'event-propose', event: row.id, change: row.status === 'draft' ? 'open' : 'capacity' } }) : ''
  return html`<section aria-labelledby="events-h">
    <h2 id="events-h">${m('title')}</h2>
    ${pausedNote(state)}
    <div class="card" data-events-counts>
      <h3>${m('counts.title')}</h3>
      <div class="row">${EVENT_GROUPS.map((name) => button({ label: m(`filter.${name}`, { count: n(summary[name]) }), kind: group === name ? 'primary' : 'secondary', data: { action: 'event-group', group: name }, attributes: { 'aria-pressed': group === name ? 'true' : 'false' } }))}</div>
      <p class="small muted">${m('counts.note')}</p>
      <p class="small muted">${m('filter.draftNote')}</p>
    </div>
    <div class="card" data-events-list>
      ${group === null ? html`<p class="small muted">${m('list.choose')}</p>` : html`<h3>${m(`list.${group}`)}</h3>
      ${rows.filter((row) => row.status === group).length === 0 ? html`<p class="small muted">${m('list.empty')}</p>` : html`<ul class="plain">${rows.filter((row) => row.status === group).map((row) => html`<li data-event="${row.id}">
        <strong>${row.name}</strong>
        <div class="small">${m('row.date', { when: plainOf(format.dateTime(row.startsAt)) })} · ${m('row.numbers', { registered: n(row.registered), capacity: n(row.capacity) })}</div>
        ${mark(row)}</li>`)}</ul>`}`}
      <p class="small muted">${m('gap.note', { days: n(STALE_DRAFT_DAYS) })}</p>
    </div>
    <form class="card" data-form="event-question">
      <h3>${m('assist.title')}</h3>
      <div class="fields"><div class="field"><label for="event-question">${m('assist.label')}</label><input id="event-question" name="question" type="text" maxlength="200" autocomplete="off" /></div></div>
      <div class="row">${button({ label: m('assist.q.full'), data: { action: 'event-ask', question: 'full' } })}${button({ label: m('assist.q.stale'), data: { action: 'event-ask', question: 'stale' } })}${button({ label: m('assist.button'), kind: 'primary', type: 'submit' })}</div>
      <p class="small muted">${m('assist.note')}</p>
      ${answer ? html`<div class="notice" role="status" data-event-answer><p>${answerText}</p>
        ${answer.ids.length ? html`<div class="row">${answer.ids.map((id) => proposeButton(byId(id)))}</div>` : ''}</div>` : ''}
      ${proposal ? html`<div class="notice" role="status" data-event-proposal><p>${m(`propose.summary.${proposal.change}`, { name: byId(proposal.eventId)?.name ?? proposal.eventId })}</p>
        <div class="row">${button({ label: m('propose.confirm'), kind: 'primary', data: { action: 'event-confirm' } })}${button({ label: m('propose.cancel'), data: { action: 'event-cancel' } })}</div></div>` : ''}
      ${recorded ? html`<div class="notice" role="status" data-event-recorded><p>${m(`propose.recorded.${recorded.change}`, { name: byId(recorded.eventId)?.name ?? recorded.eventId })}</p></div>` : ''}
    </form>
  </section>`
}

export const renderAnnouncements = (state) => {
  const m = (id, values) => announcementMessage(state, id, values)
  const format = createFormatters(state.preferences)
  const n = (value) => plainOf(format.number(value))
  const when = (value) => plainOf(format.dateTime(value))
  const author = state.role === 'events-moderator'
  const service = campusLifeData()
  const total = service.reach('all-students')
  const draft = state.annDraft ?? { title: '', body: '', audience: 'all-students' }
  const screened = draft.title.trim() !== '' || draft.body.trim() !== '' ? service.screenAnnouncement({ title: draft.title, body: draft.body }) : null
  const terms = screened ? plainOf(format.list(screened.hits)) : ''
  const assist = state.annAssist
  const timeline = (item) => {
    const proposal = state.proposals.find((entry) => entry.id === item.proposalId)
    const decided = proposal?.decision
    const closed = proposal && proposal.status !== 'pending'
    return html`<ol class="plain" data-announcement-timeline aria-label="${m('timeline.label')}">
      <li>${m('timeline.sent', { when: proposal?.requestedAt ? when(proposal.requestedAt) : '' })}</li>
      ${closed
    ? html`<li>${m(proposal.status === 'approved' ? 'timeline.approved' : 'timeline.declined', { by: decided?.by ?? '', when: decided?.at ? when(decided.at) : '' })}</li>
      ${proposal.status === 'approved' ? '' : html`<li data-decline-reason>${decided?.reason ? m('timeline.reason', { reason: decided.reason }) : m('timeline.noReason')}</li>`}`
    : html`<li>${m('timeline.awaiting')}</li>`}
    </ol>`
  }
  return html`<section aria-labelledby="ann-h">
    <h2 id="ann-h">${m('title')}</h2>
    ${pausedNote(state)}
    ${errorsOf(state.announceErrors)}
    ${author ? html`<form class="card" data-form="announcement-assist">
      <h3>${m('assist.title')}</h3>
      <div class="fields"><div class="field"><label for="ann-sentence">${m('assist.label')}</label><textarea id="ann-sentence" name="sentence" rows="2" maxlength="${ANNOUNCEMENT_LIMITS.bodyMax}">${draft.sentence ?? ''}</textarea></div></div>
      <p class="small muted">${m('assist.note')}</p>
      ${assist ? html`<div class="notice" role="status" data-assist-result>${assist.empty ? m('assist.empty') : html`<strong>${m('assist.proposed')}</strong><p>${m(`assist.reason.${assist.audience}`, { count: n(assist.count), total: n(assist.total) })}</p>`}</div>` : ''}
      ${button({ label: m('assist.button'), type: 'submit' })}
    </form>
    <form class="card" data-form="announcement">
      <h3>${m('draft.title')}</h3>
      <div class="fields">
        <div class="field"><label for="ann-title">${m('draft.heading')}</label><input id="ann-title" name="title" type="text" maxlength="${ANNOUNCEMENT_LIMITS.titleMax}" autocomplete="off" value="${draft.title}" data-change="announcement-draft" /></div>
        <div class="field"><label for="ann-body">${m('draft.body')}</label><textarea id="ann-body" name="body" rows="4" maxlength="${ANNOUNCEMENT_LIMITS.bodyMax}" data-change="announcement-draft">${draft.body}</textarea></div>
        <div class="field"><label for="ann-audience">${m('draft.audience')}</label>
          <select id="ann-audience" name="audience" data-change="announcement-draft">${ANNOUNCEMENT_AUDIENCES.map((audience) => html`<option value="${audience}" ${audience === draft.audience ? 'selected' : ''}>${m(`audience.${audience}`)}</option>`)}</select></div>
      </div>
      <p class="small muted" data-audience-reach>${m('draft.reach', { count: n(service.reach(draft.audience)), total: n(total) })}</p>
      <div class="notice" data-screening role="status">
        <strong>${m('screen.title')}</strong>
        <p class="small">${m('screen.checked')}</p>
        <p data-screening-result>${screened === null ? m('screen.waiting') : screened.risk === 'none' ? m('screen.none') : m(screened.risk === 'high' ? 'screen.high' : 'screen.low', { terms })}</p>
        <p class="small muted">${m('screen.note')}</p>
      </div>
      <div class="notice" data-preview>
        <strong>${m('preview.title')}</strong>
        ${screened === null ? html`<p class="small muted">${m('preview.empty')}</p>` : html`<p><strong>${draft.title}</strong></p><p>${draft.body}</p><p class="small muted">${m('preview.audience', { audience: plainOf(m(`audience.${draft.audience}`)) })}</p>`}
      </div>
      <p class="small muted">${m('draft.note')}</p>
      ${button({ label: m('draft.send'), kind: 'primary', type: 'submit' })}
    </form>` : ''}
    <div class="card">
      <h3>${m('list.title')}</h3>
      ${state.announcements.length === 0
    ? html`<p class="small muted">${m('list.empty')}</p>`
    : html`<ul class="plain">${state.announcements.map((item) => {
      const status = announcementStatus(state, item.proposalId)
      return html`<li data-announcement="${item.id}"><div class="row row--between"><span>${item.title} · ${m('list.reaches', { audience: plainOf(m(`audience.${item.audience}`)), count: n(item.reach) })}</span>${statusPill({ label: m(`status.${status}`), tone: STATUS_CHIP[status][1] })}</div>${timeline(item)}</li>`
    })}</ul>`}
    </div>
  </section>`
}

/** Reported posts: what waits, in words, one post opened for a proposed decision, and the threshold with its effect and history. */
export const renderModeration = (state) => {
  const m = (id, values) => moderationMessage(state, id, values)
  const format = createFormatters(state.preferences)
  const n = (value) => plainOf(format.number(value))
  const rule = state.moderationRule
  const limit = MODERATION_RULE_LIMITS.reviewAfterReports
  const owner = state.role === 'events-moderator'
  const rows = reportRows(rule)
  const kindOf = (row) => plainOf(m(`kind.${row.targetKind}`))
  const reasonsOf = (row) => plainOf(format.list(row.reasons.map((reason) => plainOf(m(`reason.${reason}`)))))
  const open = state.modOpen ? rows.find((row) => row.targetKind === state.modOpen.targetKind && row.targetId === state.modOpen.targetId) : null
  const proposal = state.modProposal ?? null
  const recorded = state.modRecorded ?? null
  const decisionOf = (value) => plainOf(m(`decision.${value}`))
  const idsOf = (value) => ({ kind: plainOf(m(`kind.${value.targetKind}`)), id: value.targetId })
  const suggestion = open ? suggestDecision(open, rule) : null
  const effect = owner && state.modPreview != null && state.modPreview !== rule.reviewAfterReports ? thresholdEffect(rule, state.modPreview) : null
  const history = thresholdHistory(state.ledger)
  const count = (kind, urgent) => n(rows.filter((row) => (kind ? row.targetKind === kind : true) && (!urgent || row.urgent)).length)
  return html`<section aria-labelledby="mod-h">
    <h2 id="mod-h">${m('title')}</h2>
    ${pausedNote(state)}
    ${errorsOf(state.moderationRuleErrors)}
    <div class="card" data-moderation-counts>
      <h3>${m('counts.title')}</h3>
      <dl class="impact">
        <div><dt>${m('counts.waiting')}</dt><dd>${count()}</dd></div>
        <div><dt>${m('counts.urgent')}</dt><dd>${count(null, true)}</dd></div>
        <div><dt>${m('counts.messages')}</dt><dd>${count('message')}</dd></div>
        <div><dt>${m('counts.events')}</dt><dd>${count('event')}</dd></div>
      </dl>
      <p class="small muted">${m('counts.note')}</p>
      ${rows.length === 0 ? html`<p class="small muted">${m('list.empty')}</p>` : html`<ul class="plain">${rows.map((item) => html`<li data-report="${item.targetId}"><div class="row row--between"><span>${m('row.line', { kind: kindOf(item), id: item.targetId, reports: item.reports, reasons: reasonsOf(item) })}</span>${item.urgent ? statusPill({ label: m('badge.urgent'), tone: 'danger' }) : statusPill({ label: m('badge.review'), tone: 'warn' })}</div>
        ${owner ? html`<div class="row">${button({ label: m(open && open.targetId === item.targetId && open.targetKind === item.targetKind ? 'open.close' : 'open.button', { kind: kindOf(item), id: item.targetId }), attributes: { 'aria-expanded': open && open.targetId === item.targetId && open.targetKind === item.targetKind ? 'true' : 'false' }, data: { action: 'report-open', kind: item.targetKind, target: item.targetId } })}</div>` : ''}</li>`)}</ul>`}
      <p class="small muted">${m('rule.note', { count: rule.reviewAfterReports })} ${m('sample.note')}</p>
    </div>
    ${open ? html`<div class="card" data-report-detail="${open.targetId}">
      <h3>${m('detail.title', { kind: kindOf(open), id: open.targetId })}</h3>
      <p>${m('detail.reasons', { reasons: reasonsOf(open) })}</p>
      <p>${m('detail.reports', { reports: open.reports })}</p>
      <p>${open.urgent ? m('detail.urgent') : m('detail.due')}</p>
      <p class="small muted">${m('detail.noText')}</p>
      <div class="notice" data-report-suggestion><strong>${m('assist.title')}</strong>
        <p>${m(`assist.${suggestion}`)}</p>
        <p class="small">${m('assist.reply', { decision: decisionOf(suggestion), ...idsOf(open) })}</p>
        <p class="small muted">${m('assist.note')}</p></div>
      <div class="row">${REPORT_DECISIONS.map((decision) => button({ label: m(`propose.${decision}`), kind: suggestion === decision ? 'primary' : 'secondary', data: { action: 'report-propose', decision } }))}</div>
      ${proposal ? html`<div class="notice" role="status" data-report-proposal><p>${m('propose.summary', { decision: decisionOf(proposal.decision), ...idsOf(proposal) })}</p>
        <div class="row">${button({ label: m('propose.confirm'), kind: 'primary', data: { action: 'report-confirm' } })}${button({ label: m('propose.cancel'), data: { action: 'report-cancel' } })}</div></div>` : ''}
      <p class="small muted">${m('gap.note')}</p>
    </div>` : ''}
    ${recorded ? html`<div class="notice" role="status" data-report-recorded><p>${m('propose.recorded', { decision: decisionOf(recorded.decision), ...idsOf(recorded) })}</p></div>` : ''}
    ${owner ? html`<form class="card" data-form="moderation-rule">
      <h3>${m('threshold.title')}</h3>
      <div class="fields"><div class="field"><label for="moderation-after">${m('threshold.label')}</label>
        <input id="moderation-after" name="reviewAfterReports" type="number" min="${limit.min}" max="${limit.max}" step="1" value="${state.modPreview ?? rule.reviewAfterReports}" data-change="moderation-preview" /></div></div>
      <p class="small muted">${m('threshold.hint', { min: n(limit.min), max: n(limit.max) })}</p>
      ${effect ? html`<div class="notice" role="status" data-threshold-effect><strong>${m('effect.title', { count: state.modPreview })}</strong>
        <p>${m('effect.counts', { waiting: effect.waiting, now: n(effect.now) })}</p>
        <p>${effect.added > 0 ? m('effect.added', { count: effect.added }) : effect.removed > 0 ? m('effect.removed', { count: effect.removed }) : m('effect.same')}</p></div>` : ''}
      ${button({ label: m('threshold.save'), kind: 'primary', type: 'submit' })}
    </form>
    <div class="card" data-threshold-history>
      <h3>${m('history.title')}</h3>
      ${history.length === 0 ? html`<p class="small muted">${m('history.none')}</p>` : html`<ul class="plain">${history.map((item) => html`<li>${item.from == null ? m('history.unknown', { by: item.by, when: plainOf(format.dateTime(item.at)) }) : m('history.row', { by: item.by, when: plainOf(format.dateTime(item.at)), from: n(item.from), to: n(item.to) })}</li>`)}</ul>`}
    </div>` : html`<div class="card"><p class="small muted">${m('threshold.owner')}</p></div>`}
  </section>`
}
