import { createFormatters, html, statusPill, button } from '@highered/shared-ui'
import { pausedNote } from '@highered/ui-kernel'
import { HOUSING_RULE_LIMITS, ROOMMATE_RULE_LIMITS, SMALL_HOUSING_COUNT } from '@highered/dorms'
import { DINING_RULE_LIMITS } from '@highered/food-plans'
import { FINE_RULE_LIMITS, PARKING_RULE_LIMITS } from '@highered/parking'
import { DISCLOSURE_RULE_LIMITS, SAFETY_RULE_LIMITS, createSafetyReadHandlers } from '@highered/safety'
import { ANNOUNCEMENT_AUDIENCES, ANNOUNCEMENT_LIMITS, MODERATION_RULE_LIMITS } from '@highered/campus-life'
import { diningMessage, plainOf } from './dining-copy.js'
import { renderDiningTrend } from './dining-trend.js'
import { announcementMessage } from './announcements-copy.js'
import { announcementRequests, approvedThisWeek } from './announcements-part.js'
import { decisionMessage } from './decisions-copy.js'
import { waitingDecisions } from './decisions-part.js'
import { renderDecisionInbox } from '@highered/ui-requests'
import { eventMessage } from './events-copy.js'
import { EVENT_GROUPS, STALE_DRAFT_DAYS, eventRows } from './events-part.js'
import { HOUSING_MESSAGES, housingMessage } from './housing-copy.js'
import { coverHalls, minimumDraft, minimumEffect, reserveDraft, reserveEffect, settingHistory } from './housing-part.js'
import { PARKING_MESSAGES, parkingMessage } from './parking-copy.js'
import { crowdedDraft, crowdedEffect, crowdedWithAlternatives, fineAgeing, fineEffect, parkingHistory } from './parking-part.js'
import { SAFETY_MESSAGES, safetyMessage } from './safety-copy.js'
import { disclosureEffect, escalationDraft, escalationEffect, grantCounts, safetyHistory } from './safety-part.js'
import { campusResources } from './api.js'
import { moderationMessage } from './moderation-copy.js'
import { REPORT_DECISIONS, escalationFor, reportRows, suggestDecision, thresholdEffect, thresholdHistory } from './moderation-part.js'
import {
  AUDIENCE_LABEL, STATUS_CHIP, announcementStatus, campusLifeData, crewSummary, diningData, disclosureSummary, fineSummary, gateSample,
  housingData, parkingData, roommateSummary, safetyData,
} from './data.js'

const errorsOf = (list) => list.length > 0 && html`<div class="notice notice--warn" role="alert"><ul class="plain">${list.map((item) => html`<li>${item}</li>`)}</ul></div>`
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

const FLOOR_NUMBER = /^fewer than (\d+)$/

export const renderHousing = (state) => {
  const m = (id, values) => housingMessage(state, id, values)
  const format = createFormatters(state.preferences)
  const n = (value) => plainOf(format.number(value))
  const rule = state.housingRule
  const owner = state.role === 'housing-coordinator'
  const view = housingData().availability(rule)
  const arrivals = housingData().arrivals()
  const matches = roommateSummary(state.roommateRule)
  const load = crewSummary()
  const reserveLimit = HOUSING_RULE_LIMITS.accessibleReserveBeds
  const minimumLimit = ROOMMATE_RULE_LIMITS.minScore
  // A count under the privacy floor stays a floor in every language.
  const counted = (value) => (typeof value === 'number' ? n(value) : plainOf(m('floor', { count: n(Number(FLOOR_NUMBER.exec(value)?.[1] ?? SMALL_HOUSING_COUNT)) })))
  const kindOf = (kind) => (`hall.kind.${kind}` in HOUSING_MESSAGES['en-US'] ? plainOf(m(`hall.kind.${kind}`)) : kind.replace(/-/g, ' '))
  const hallLine = (hall) => m('hall.row', { name: hall.name, kind: kindOf(hall.kind), open: hall.open })
  const cover = coverHalls(rule)
  const hall = state.hsHall ? view.byBuilding.find((item) => item.name === state.hsHall) : null
  const assist = state.hsAssist ?? null
  const proposal = state.hsProposal ?? null
  const saved = state.hsSaved ?? null
  const reserveNow = state.hsPreviewReserve != null && state.hsPreviewReserve !== rule.accessibleReserveBeds ? state.hsPreviewReserve : null
  const minimumNow = state.hsPreviewMinimum != null && state.hsPreviewMinimum !== state.roommateRule.minScore ? state.hsPreviewMinimum : null
  const reserveFx = owner && reserveNow != null ? reserveEffect(rule, reserveNow) : null
  const minimumFx = owner && minimumNow != null ? minimumEffect(state.roommateRule, minimumNow) : null
  const reserveSuggestion = assist === 'reserve' ? reserveDraft(rule) : null
  const minimumSuggestion = assist === 'minimum' ? minimumDraft(state.roommateRule) : null
  const history = settingHistory(state.ledger)
  const exceptionName = (name) => (`exception.${name}` in HOUSING_MESSAGES['en-US'] ? plainOf(m(`exception.${name}`)) : name)
  const tradeName = (trade) => (`trade.${trade}` in HOUSING_MESSAGES['en-US'] ? plainOf(m(`trade.${trade}`)) : label(trade))
  return html`<section aria-labelledby="housing-h">
    <h2 id="housing-h">${m('title')}</h2>
    ${pausedNote(state)}
    ${errorsOf(state.housingRuleErrors)}
    <div class="card" data-housing-beds>
      <h3>${m('beds.title')}</h3>
      <dl class="impact">
        <div><dt>${m('beds.open')}</dt><dd>${m('beds.ofTotal', { open: n(view.open), beds: n(view.beds) })}</dd></div>
        <div><dt>${m('beds.accessible')}</dt><dd>${n(view.openAccessible)}</dd></div>
        <div><dt>${m('beds.reserve')}</dt><dd>${n(view.reserve)}</dd></div>
        <div><dt>${m('beds.short')}</dt><dd>${n(view.reserveShort)}</dd></div>
        <div><dt>${m('beds.general')}</dt><dd>${n(view.generalOpen)}</dd></div>
      </dl>
      <p class="small muted">${m('beds.note')}</p>
      ${view.reserveShort > 0 ? html`<div class="notice notice--warn" role="status" data-reserve-short><p>${m('beds.shortNote', { reserve: view.reserve, open: view.openAccessible, short: n(view.reserveShort) })}</p>
        <p><strong>${m('cover.title')}</strong></p>
        <p>${cover.length > 0 ? m('cover.list', { halls: plainOf(format.list(cover.map((item) => item.name))) }) : m('cover.none')}</p></div>` : ''}
    </div>
    <div class="card" data-housing-halls>
      <h3>${m('halls.title')}</h3>
      <ul class="plain">${view.byBuilding.map((item) => html`<li data-hall="${item.name}"><div class="row row--between"><span>${hallLine(item)}</span></div>
        ${owner ? html`<div class="row">${button({ label: m(hall && hall.name === item.name ? 'hall.close' : 'hall.open', { name: item.name }), attributes: { 'aria-expanded': hall && hall.name === item.name ? 'true' : 'false' }, data: { action: 'hall-open', hall: item.name } })}</div>` : ''}</li>`)}</ul>
      ${hall ? html`<div class="notice" data-hall-detail="${hall.name}"><strong>${m('hall.detail.title', { name: hall.name })}</strong>
        <p>${hall.open > 0 ? m('hall.detail.beds', { open: n(hall.open), total: n(view.open) }) : m('hall.detail.none')}</p>
        ${hall.open > 0 && view.reserveShort > 0 ? html`<p>${m('hall.detail.cover')}</p>` : ''}
        <p class="small muted">${m('hall.detail.data')}</p></div>` : ''}
    </div>
    <div class="card" data-housing-arrivals>
      <h3>${m('arrivals.title')}</h3>
      <dl class="impact">
        <div><dt>${m('arrivals.assigned')}</dt><dd>${counted(arrivals.assigned)}</dd></div>
        <div><dt>${m('arrivals.need')}</dt><dd>${counted(arrivals.needAccessibleRoom)}</dd></div>
        ${Object.entries(arrivals.arrivalExceptions).map(([name, count]) => html`<div><dt>${exceptionName(name)}</dt><dd>${counted(count)}</dd></div>`)}
      </dl>
      <p class="small muted">${m('arrivals.note', { count: n(SMALL_HOUSING_COUNT) })}</p>
    </div>
    <div class="card" data-card="roommates">
      <h3>${m('roommates.title')}</h3>
      <dl class="impact">
        <div><dt>${m('roommates.pairs')}</dt><dd>${n(matches.pairs)}</dd></div>
        <div><dt>${m('roommates.unmatched')}</dt><dd>${n(matches.unmatched)}</dd></div>
        <div><dt>${m('roommates.best')}</dt><dd>${matches.best == null ? m('roommates.none') : n(matches.best)}</dd></div>
        <div><dt>${m('roommates.min')}</dt><dd>${n(state.roommateRule.minScore)}</dd></div>
      </dl>
      <p class="small muted">${m('roommates.note')} ${m('sample.note')}</p>
    </div>
    <div class="card" data-card="repairs">
      <h3>${m('repairs.title', { day: plainOf(format.date(load.day)) })}</h3>
      <ul class="plain">${load.crews.map((crew) => html`<li class="row row--between"><span>${m('crew.booked', { trade: tradeName(crew.trade), booked: n(crew.booked), capacity: n(crew.capacity) })}</span>${crew.full ? statusPill({ label: m('crew.full'), tone: 'warn' }) : statusPill({ label: m('crew.room'), tone: 'ok' })}</li>`)}</ul>
      <p class="small muted">${m('crew.waiting', { count: load.waiting })} ${m('sample.note')}</p>
      ${owner && load.waiting > 0 ? html`<div class="row">${button({ label: m('crew.ask'), data: { action: 'crew-propose' } })}</div>` : ''}
      ${state.hsCrewRecorded ? html`<div class="notice" role="status" data-crew-recorded><p>${m('crew.recorded')}</p></div>` : ''}
    </div>
    ${owner ? html`<div class="card" data-housing-assistant>
      <h3>${m('assist.title')}</h3>
      <div class="row">${button({ label: m('assist.reserve.button'), attributes: { 'aria-expanded': assist === 'reserve' ? 'true' : 'false' }, data: { action: 'housing-ask', topic: 'reserve' } })}${button({ label: m('assist.minimum.button'), attributes: { 'aria-expanded': assist === 'minimum' ? 'true' : 'false' }, data: { action: 'housing-ask', topic: 'minimum' } })}</div>
      ${assist === 'reserve' ? html`<div class="notice" data-assist-answer><p>${view.reserveShort > 0 ? m('assist.reserve.answer', { reserve: view.reserve, open: view.openAccessible, short: n(view.reserveShort) }) : m('assist.reserve.none')}</p>
        ${reserveSuggestion != null ? html`<p>${m('assist.reserve.draft', { value: n(reserveSuggestion) })}</p>` : ''}</div>` : ''}
      ${assist === 'minimum' ? html`<div class="notice" data-assist-answer><p>${m('assist.minimum.answer', { min: n(state.roommateRule.minScore) })}</p>
        <p>${minimumSuggestion != null ? m('assist.minimum.draft', { value: n(minimumSuggestion) }) : m('assist.minimum.none')}</p></div>` : ''}
      ${assist && (reserveSuggestion != null || minimumSuggestion != null) ? html`<div class="row">${button({ label: m('propose.button'), kind: 'primary', data: { action: 'housing-propose' } })}</div>` : ''}
      <p class="small muted">${m('assist.note')}</p>
    </div>` : ''}
    ${proposal ? html`<div class="card" role="status" data-housing-proposal>
      <p>${proposal.kind === 'crew' ? m('crew.summary') : m(`propose.${proposal.setting}`, { value: proposal.value })}</p>
      <div class="row">${button({ label: m('propose.confirm'), kind: 'primary', data: { action: 'housing-confirm' } })}${button({ label: m('propose.cancel'), data: { action: 'housing-cancel' } })}</div></div>` : ''}
    ${saved ? html`<div class="notice" role="status" data-housing-saved><p>${m(`saved.${saved.setting}`, { value: saved.value })}</p></div>` : ''}
    ${owner ? html`<form class="card" data-form="roommate-rule">
      <h3>${m('minimum.title')}</h3>
      <div class="fields"><div class="field"><label for="roommate-min">${m('minimum.label')}</label>
        <input id="roommate-min" name="minScore" type="number" min="${minimumLimit.min}" max="${minimumLimit.max}" step="1" value="${state.hsPreviewMinimum ?? state.roommateRule.minScore}" data-change="roommate-preview" /></div></div>
      <p class="small muted">${m('minimum.hint', { min: n(minimumLimit.min), max: n(minimumLimit.max) })}</p>
      ${minimumFx ? html`<div class="notice" role="status" data-minimum-effect><strong>${m('effect.minimum.title', { value: n(minimumNow) })}</strong>
        <p>${m(`effect.minimum.${minimumFx.direction === 'more' ? 'more' : minimumFx.direction === 'less' ? 'less' : 'same'}`)}</p>
        <p class="small muted">${m('effect.minimum.floor', { count: n(SMALL_HOUSING_COUNT) })} ${m('effect.note')}</p></div>` : ''}
      ${button({ label: m('save'), kind: 'primary', type: 'submit' })}
    </form>
    <form class="card" data-form="housing-rule">
      <h3>${m('reserve.title')}</h3>
      <div class="fields"><div class="field"><label for="housing-reserve">${m('reserve.label')}</label>
        <input id="housing-reserve" name="accessibleReserveBeds" type="number" min="${reserveLimit.min}" max="${reserveLimit.max}" step="1" value="${state.hsPreviewReserve ?? rule.accessibleReserveBeds}" data-change="housing-preview" /></div></div>
      <p class="small muted">${m('reserve.hint', { min: n(reserveLimit.min), max: n(reserveLimit.max) })}</p>
      ${reserveFx ? html`<div class="notice" role="status" data-reserve-effect><strong>${m('effect.reserve.title', { value: reserveNow })}</strong>
        <p>${m('effect.reserve.short', { short: n(reserveFx.short), now: n(reserveFx.shortNow) })}</p>
        <p>${m('effect.reserve.general', { general: n(reserveFx.general), now: n(reserveFx.generalNow) })}</p>
        <p class="small muted">${m('effect.note')}</p></div>` : ''}
      ${button({ label: m('save'), kind: 'primary', type: 'submit' })}
    </form>
    <div class="card" data-housing-history>
      <h3>${m('history.title')}</h3>
      ${history.length === 0 ? html`<p class="small muted">${m('history.none')}</p>` : html`<ul class="plain">${history.map((item) => html`<li>${m(`history.${item.setting}`, { by: item.by, when: plainOf(format.dateTime(item.at)), from: n(item.from ?? 0), to: n(item.to ?? 0) })}</li>`)}</ul>`}
    </div>` : html`<div class="card"><p class="small muted">${m('owner', { role: plainOf(m('role.coordinator')) })}</p></div>`}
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
    ${renderDiningTrend(state, rule)}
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

export const renderParking = (state) => {
  const m = (id, values) => parkingMessage(state, id, values)
  const format = createFormatters(state.preferences)
  const n = (value) => plainOf(format.number(value))
  const pct = (value) => plainOf(format.number(value / 100, { style: 'percent', maximumFractionDigits: 0 }))
  const money = (cents) => plainOf(format.currency(cents / 100))
  const has = (id) => id in PARKING_MESSAGES['en-US']
  const permitName = (type) => (has(`permit.${type}`) ? plainOf(m(`permit.${type}`)) : label(type))
  const owner = state.role === 'parking-manager'
  const rule = state.parkingRule
  const fineRule = state.fineRule
  const view = parkingData().availability(rule)
  const fines = fineSummary(fineRule)
  const ageing = fineAgeing(fineRule)
  const crowdedLimit = PARKING_RULE_LIMITS.crowdedPct
  const fineLimit = FINE_RULE_LIMITS.lateAfterDays
  const crowdedNow = state.pkPreviewCrowded != null && state.pkPreviewCrowded !== rule.crowdedPct ? state.pkPreviewCrowded : null
  const fineNow = state.pkPreviewFine != null && state.pkPreviewFine !== fineRule.lateAfterDays ? state.pkPreviewFine : null
  const crowdedFx = owner && crowdedNow != null ? crowdedEffect(rule, crowdedNow) : null
  const fineFx = owner && fineNow != null ? fineEffect(fineRule, fineNow) : null
  const assist = state.pkAssist ?? null
  const proposal = state.pkProposal ?? null
  const recorded = state.pkRecorded ?? null
  const saved = state.pkSaved ?? null
  const crowdedLots = crowdedWithAlternatives(rule)
  const draft = assist === 'threshold' ? crowdedDraft(rule) : null
  const lotName = (id) => view.lots.find((lot) => lot.id === id)?.name ?? id
  const lotType = (id) => permitName(view.lots.find((lot) => lot.id === id)?.permitType ?? '')
  const history = parkingHistory(state.ledger)
  const lotLine = (lot) => m('lot.row', { name: lot.name, permit: permitName(lot.permitType), pct: pct(lot.occupancyPct), spaces: lot.spacesLeft })
  const canPropose = (assist === 'lot' && crowdedLots.some((item) => item.alternative)) || (assist === 'threshold' && draft != null)
  return html`<section aria-labelledby="parking-h">
    <h2 id="parking-h">${m('title')}</h2>
    ${pausedNote(state)}
    ${errorsOf(state.parkingRuleErrors)}
    <div class="card" data-card="lots">
      <h3>${m('lots.title')}</h3>
      <ul class="plain">${view.lots.map((lot) => html`<li data-lot="${lot.id}"><div class="row row--between"><span>${lotLine(lot)}</span>${lot.crowded ? statusPill({ label: m('tag.crowded'), tone: 'warn' }) : statusPill({ label: m('tag.space'), tone: 'ok' })}</div>
        ${lot.crowded ? (() => { const alt = crowdedLots.find((item) => item.lot.id === lot.id)?.alternative; return html`<p class="small muted" data-lot-alternative="${lot.id}">${alt ? m('lot.alt', { alt: alt.name, spaces: alt.spacesLeft }) : m('lot.noalt')}</p>` })() : ''}</li>`)}</ul>
      <p class="small muted" data-crowded-summary>${m('lots.summary', { pct: pct(view.crowdedPct), crowded: n(view.crowded), total: n(view.lots.length) })}</p>
      <p class="small muted">${m('lots.note')}</p>
    </div>
    <div class="card" data-card="gate">
      <h3>${m('gate.title')}</h3>
      <ul class="plain">${gateSample().map((check) => html`<li class="row row--between"><span>${m('gate.row', { lot: check.lot, reason: has(`gate.reason.${check.reason}`) ? plainOf(m(`gate.reason.${check.reason}`)) : label(check.reason) })}</span>${check.allowed ? statusPill({ label: m('gate.in'), tone: 'ok' }) : statusPill({ label: m('gate.out'), tone: 'warn' })}</li>`)}</ul>
      <p class="small muted">${m('gate.note')}</p>
    </div>
    <div class="card" data-card="fines">
      <h3>${m('fines.title')}</h3>
      <dl class="impact">
        <div><dt>${m('fines.citations')}</dt><dd>${n(fines.citations)}</dd></div>
        <div><dt>${m('fines.late', { days: n(fineRule.lateAfterDays) })}</dt><dd>${n(fines.late)}</dd></div>
        <div><dt>${m('fines.owed')}</dt><dd>${money(fines.owedCents)}</dd></div>
        <div><dt>${m('fines.fee', { pct: pct(fineRule.lateFeePct) })}</dt><dd>${money(fines.lateFeeCents)}</dd></div>
      </dl>
      <p class="small muted">${m('fines.note')} ${m('sample.note')}</p>
    </div>
    <div class="card" data-card="ageing">
      <h3>${m('ageing.title')}</h3>
      <dl class="impact">
        <div><dt>${m('ageing.within30')}</dt><dd>${n(ageing.within30)}</dd></div>
        <div><dt>${m('ageing.within60')}</dt><dd>${n(ageing.within60)}</dd></div>
        <div><dt>${m('ageing.over60')}</dt><dd>${n(ageing.over60)}</dd></div>
      </dl>
      <p class="small muted">${m('ageing.note')}</p>
    </div>
    ${owner ? html`<div class="card" data-parking-assistant>
      <h3>${m('assist.title')}</h3>
      <div class="row">${button({ label: m('assist.lot.button'), attributes: { 'aria-expanded': assist === 'lot' ? 'true' : 'false' }, data: { action: 'parking-ask', topic: 'lot' } })}${button({ label: m('assist.threshold.button'), attributes: { 'aria-expanded': assist === 'threshold' ? 'true' : 'false' }, data: { action: 'parking-ask', topic: 'threshold' } })}</div>
      ${assist === 'lot' ? html`<div class="notice" data-assist-answer>${crowdedLots.length === 0 ? html`<p>${m('assist.lot.none')}</p>` : crowdedLots.map((item) => html`<p>${item.alternative ? m('assist.lot.answer', { lot: item.lot.name, pct: pct(item.lot.occupancyPct), permit: permitName(item.lot.permitType), alt: item.alternative.name, spaces: item.alternative.spacesLeft }) : m('assist.lot.noalt', { lot: item.lot.name, permit: permitName(item.lot.permitType) })}</p>`)}</div>` : ''}
      ${assist === 'threshold' ? html`<div class="notice" data-assist-answer><p>${m('assist.threshold.answer', { pct: pct(rule.crowdedPct), crowded: n(view.crowded), total: n(view.lots.length) })}</p>
        <p>${draft != null ? m('assist.threshold.draft', { pct: pct(draft) }) : m('assist.threshold.none')}</p></div>` : ''}
      ${canPropose ? html`<div class="row">${button({ label: m('propose.button'), kind: 'primary', data: { action: 'parking-propose' } })}</div>` : ''}
      <p class="small muted">${m('assist.note')}</p>
    </div>` : ''}
    ${proposal ? html`<div class="card" role="status" data-parking-proposal>
      <p>${proposal.kind === 'alternative' ? m('propose.alternative', { to: lotName(proposal.to), from: lotName(proposal.from), permit: lotType(proposal.from) }) : m('propose.crowded', { pct: pct(proposal.value) })}</p>
      <div class="row">${button({ label: m('propose.confirm'), kind: 'primary', data: { action: 'parking-confirm' } })}${button({ label: m('propose.cancel'), data: { action: 'parking-cancel' } })}</div></div>` : ''}
    ${saved ? html`<div class="notice" role="status" data-parking-saved><p>${m('saved.crowded', { pct: pct(saved.value) })}</p></div>` : ''}
    ${recorded ? html`<div class="notice" role="status" data-parking-recorded><p>${m('recorded', { to: lotName(recorded.to), from: lotName(recorded.from) })}</p></div>` : ''}
    ${owner ? html`<form class="card" data-form="fine-rule">
      <h3>${m('fine.title')}</h3>
      <div class="fields"><div class="field"><label for="fine-late">${m('fine.label')}</label>
        <input id="fine-late" name="lateAfterDays" type="number" min="${fineLimit.min}" max="${fineLimit.max}" step="1" value="${state.pkPreviewFine ?? fineRule.lateAfterDays}" data-change="fine-preview" /></div></div>
      <p class="small muted">${m('fine.hint', { min: n(fineLimit.min), max: n(fineLimit.max) })}</p>
      ${fineFx ? html`<div class="notice" role="status" data-fine-effect><strong>${m('effect.fine.title', { days: n(fineNow) })}</strong>
        <p>${m('effect.fine.late', { late: fineFx.late, now: n(fineFx.lateNow) })}</p>
        <p>${m('effect.fine.owed', { owed: money(fineFx.owedCents), owedNow: money(fineFx.owedNowCents), fee: money(fineFx.feeCents), feeNow: money(fineFx.feeNowCents) })}</p>
        <p class="small muted">${m('effect.note')}</p></div>` : ''}
      ${button({ label: m('save'), kind: 'primary', type: 'submit' })}
    </form>
    <form class="card" data-form="parking-rule">
      <h3>${m('crowded.title')}</h3>
      <div class="fields"><div class="field"><label for="parking-crowded">${m('crowded.label')}</label>
        <input id="parking-crowded" name="crowdedPct" type="number" min="${crowdedLimit.min}" max="${crowdedLimit.max}" step="1" value="${state.pkPreviewCrowded ?? rule.crowdedPct}" data-change="parking-preview" /></div></div>
      <p class="small muted">${m('crowded.hint', { min: n(crowdedLimit.min), max: n(crowdedLimit.max) })}</p>
      ${crowdedFx ? html`<div class="notice" role="status" data-crowded-effect><strong>${m('effect.crowded.title', { pct: pct(crowdedNow) })}</strong>
        <p>${m('effect.crowded.count', { next: crowdedFx.next, now: n(crowdedFx.now) })}</p>
        ${crowdedFx.added.length > 0 ? html`<p>${m('effect.crowded.added', { lots: plainOf(format.list(crowdedFx.added)) })}</p>` : ''}
        ${crowdedFx.removed.length > 0 ? html`<p>${m('effect.crowded.removed', { lots: plainOf(format.list(crowdedFx.removed)) })}</p>` : ''}
        <p class="small muted">${m('effect.note')}</p></div>` : ''}
      ${button({ label: m('save'), kind: 'primary', type: 'submit' })}
    </form>
    <div class="card" data-parking-history>
      <h3>${m('history.title')}</h3>
      ${history.length === 0 ? html`<p class="small muted">${m('history.none')}</p>` : html`<ul class="plain">${history.map((item) => html`<li>${m(`history.${item.setting}`, { by: item.by, when: plainOf(format.dateTime(item.at)), from: item.setting === 'crowded' ? pct(item.from ?? 0) : n(item.from ?? 0), to: item.setting === 'crowded' ? pct(item.to ?? 0) : n(item.to ?? 0) })}</li>`)}</ul>`}
    </div>` : html`<div class="card"><p class="small muted">${m('owner', { role: plainOf(m('role.manager')) })}</p></div>`}
  </section>`
}

export const renderSafety = (state) => {
  const m = (id, values) => safetyMessage(state, id, values)
  const format = createFormatters(state.preferences)
  const n = (value) => plainOf(format.number(value))
  const has = (id) => id in SAFETY_MESSAGES['en-US']
  // A count under the privacy floor stays a floor in every language.
  const counted = (value) => (typeof value === 'number' ? n(value) : plainOf(m('floor', { count: n(Number(FLOOR_NUMBER.exec(value)?.[1] ?? 5)) })))
  const owner = state.role === 'safety-responder'
  const rule = state.safetyRule
  const validHours = state.disclosureRule.validHours
  const brief = safetyData().brief(rule)
  const disclosures = disclosureSummary()
  const lead = plainOf(m('role.lead'))
  const escLimit = SAFETY_RULE_LIMITS.escalateAfterHours
  const discLimit = DISCLOSURE_RULE_LIMITS.validHours
  const escNow = state.sfPreviewHours != null && state.sfPreviewHours !== rule.escalateAfterHours ? state.sfPreviewHours : null
  const discNow = state.sfPreviewValid != null && state.sfPreviewValid !== validHours ? state.sfPreviewValid : null
  const escFx = owner && escNow != null ? escalationEffect(rule, escNow) : null
  const discFx = owner && discNow != null ? disclosureEffect() : null
  const assist = state.sfAssist ?? null
  const pending = state.sfPending ?? null
  const saved = state.sfSaved ?? null
  const draft = assist === 'overdue' ? escalationDraft(rule) : null
  const counts = grantCounts()
  const history = safetyHistory(state.ledger)
  const readRoles = createSafetyReadHandlers()['highered.safety.disclosure-requests'].roles ?? []
  const recordPath = campusResources['safety-responder'].safety.find((read) => read.id === 'campus-disclosures')?.path
  const canRead = readRoles.includes(state.role) && recordPath != null
  const recipient = (to) => (has(`disc.to.${to}`) ? plainOf(m(`disc.to.${to}`)) : label(to))
  const when = (value) => plainOf(format.dateTime(value))
  const grantRow = (request) => {
    const status = has(`disc.status.${request.status}`) ? m(`disc.status.${request.status}`) : label(request.status)
    const detail = request.status === 'approved' ? (request.active ? m('disc.open', { when: when(request.expiresAt) }) : m('disc.expired', { when: when(request.expiresAt) }))
      : request.status === 'requested' ? m('disc.pending', { hours: validHours }) : m('disc.denied')
    return html`<li data-grant data-access="${request.active ? 'open' : 'closed'}"><div class="row row--between"><span>${m('disc.row', { to: recipient(request.to), fields: request.fields.length })}</span>
      <span class="row">${statusPill({ label: status, tone: 'muted' })}${request.active ? statusPill({ label: m('disc.access.open'), tone: 'ok' }) : statusPill({ label: m('disc.access.closed'), tone: 'muted' })}</span></div>
      <p class="small muted">${detail}</p></li>`
  }
  return html`<section aria-labelledby="safety-h">
    <h2 id="safety-h">${m('title')}</h2>
    ${pausedNote(state)}
    ${errorsOf(state.safetyRuleErrors)}
    ${errorsOf(state.disclosureRuleErrors)}
    <p class="notice" data-safety-emergency>${m('emergency')}</p>
    <div class="card" data-card="brief">
      <h3>${m('brief.title')}</h3>
      <dl class="impact">
        <div><dt>${m('brief.open')}</dt><dd>${counted(brief.open)}</dd></div>
        ${Object.entries(brief.bySeverity).map(([severity, count]) => html`<div><dt>${has(`sev.${severity}`) ? m(`sev.${severity}`) : label(severity)}</dt><dd>${counted(count)}</dd></div>`)}
        <div><dt>${m('brief.overdue')}</dt><dd>${counted(brief.overdueFollowUps)}</dd></div>
        <div><dt>${m('brief.escalated', { hours: brief.escalateAfterHours })}</dt><dd>${counted(brief.escalated)}</dd></div>
        <div><dt>${m('brief.responders')}</dt><dd>${counted(brief.responders)}</dd></div>
      </dl>
      <p class="small muted" data-escalation-rule>${m('brief.escalation', { lead, hours: brief.escalateAfterHours })}</p>
      <p class="small muted">${m('brief.note')} ${m('brief.noclock')}</p>
    </div>
    <div class="card" data-card="record">
      <h3>${m('record.title')}</h3>
      ${canRead ? html`<p><a href="${recordPath}" data-restricted-record>${m('record.link')}</a></p><p class="small muted">${m('record.allowed')}</p>` : html`<p class="small muted" data-record-denied>${m('record.denied')}</p>`}
    </div>
    <div class="card" data-card="disclosures">
      <h3>${m('disc.title')}</h3>
      <ul class="plain">${disclosures.requests.map(grantRow)}</ul>
      <p class="small muted" data-grant-counts>${m('disc.counts', { open: n(counts.open), waiting: n(counts.waiting) })}</p>
      <p class="small muted">${m('disc.note')}</p>
    </div>
    ${owner ? html`<div class="card" data-safety-assistant>
      <h3>${m('assist.title')}</h3>
      <div class="row">${button({ label: m('assist.overdue.button'), attributes: { 'aria-expanded': assist === 'overdue' ? 'true' : 'false' }, data: { action: 'safety-ask', topic: 'overdue' } })}${button({ label: m('assist.grants.button'), attributes: { 'aria-expanded': assist === 'grants' ? 'true' : 'false' }, data: { action: 'safety-ask', topic: 'grants' } })}</div>
      ${assist === 'overdue' ? html`<div class="notice" data-assist-answer><p>${m('assist.overdue.answer', { overdue: counted(brief.overdueFollowUps), escalated: counted(brief.escalated), hours: rule.escalateAfterHours })}</p>
        <p>${draft != null ? m('assist.overdue.draft', { hours: draft, lead }) : m('assist.overdue.none')}</p></div>` : ''}
      ${assist === 'grants' ? html`<div class="notice" data-assist-answer><p>${m('assist.grants.answer', { open: counts.open, waiting: counts.waiting })}</p><p>${m('assist.grants.none')}</p></div>` : ''}
      ${assist === 'overdue' && draft != null ? html`<div class="row">${button({ label: m('propose.button'), kind: 'primary', data: { action: 'safety-propose' } })}</div>` : ''}
      <p class="small muted">${m('assist.note')}</p>
    </div>` : ''}
    ${pending ? html`<div class="card" role="status" data-safety-pending>
      <p>${m(`pending.${pending.setting}`, { hours: pending.value })}</p>
      <div class="row">${button({ label: m('propose.confirm'), kind: 'primary', data: { action: 'safety-confirm' } })}${button({ label: m('propose.cancel'), data: { action: 'safety-cancel' } })}</div></div>` : ''}
    ${saved ? html`<div class="notice" role="status" data-safety-saved><p>${m(`saved.${saved.setting}`, { hours: saved.value })}</p></div>` : ''}
    ${owner ? html`<form class="card" data-form="disclosure-window">
      <h3>${m('disclosure.title')}</h3>
      <div class="fields"><div class="field"><label for="disclosure-hours">${m('disclosure.label')}</label>
        <input id="disclosure-hours" name="validHours" type="number" min="${discLimit.min}" max="${discLimit.max}" step="1" value="${state.sfPreviewValid ?? validHours}" data-change="disclosure-preview" /></div></div>
      <p class="small muted">${m('disclosure.hint', { min: n(discLimit.min), max: n(discLimit.max) })}</p>
      ${discFx ? html`<div class="notice" role="status" data-disclosure-effect><strong>${m('effect.disclosure.title', { hours: discNow })}</strong>
        <p>${m('effect.disclosure.count', { open: discFx.open })}</p><p class="small muted">${m('effect.note')}</p></div>` : ''}
      ${button({ label: m('review'), kind: 'primary', type: 'submit' })}
    </form>
    <form class="card" data-form="safety-escalation">
      <h3>${m('escalation.title')}</h3>
      <div class="fields"><div class="field"><label for="safety-hours">${m('escalation.label')}</label>
        <input id="safety-hours" name="escalateAfterHours" type="number" min="${escLimit.min}" max="${escLimit.max}" step="1" value="${state.sfPreviewHours ?? rule.escalateAfterHours}" data-change="safety-preview" /></div></div>
      <p class="small muted">${m('escalation.hint', { min: n(escLimit.min), max: n(escLimit.max), lead })}</p>
      ${escFx ? html`<div class="notice" role="status" data-escalation-effect><strong>${m('effect.escalation.title', { hours: escNow })}</strong>
        <p>${m('effect.escalation.count', { next: counted(escFx.next), now: counted(escFx.now) })}</p><p class="small muted">${m('effect.note')}</p></div>` : ''}
      ${button({ label: m('review'), kind: 'primary', type: 'submit' })}
    </form>
    <div class="card" data-safety-history>
      <h3>${m('history.title')}</h3>
      ${history.length === 0 ? html`<p class="small muted">${m('history.none')}</p>` : html`<ul class="plain">${history.map((item) => html`<li>${m(`history.${item.setting}`, { by: item.by, when: when(item.at), from: n(item.from ?? 0), to: n(item.to ?? 0) })}</li>`)}</ul>`}
    </div>` : html`<div class="card"><p class="small muted">${m('owner', { role: plainOf(m('role.responder')) })}</p></div>`}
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

/** Student affairs: the announcement requests the server returned, with status, audience, reach and screening; a decision is made only in Decisions. */
const renderApproverAnnouncements = (state) => {
  const m = (id, values) => announcementMessage(state, id, values)
  const format = createFormatters(state.preferences)
  const n = (value) => plainOf(format.number(value))
  const when = (value) => (value ? plainOf(format.dateTime(value)) : '')
  const rows = announcementRequests(state)
  const count = (status) => rows.filter((row) => row.status === status).length
  const ask = state.saAsk ?? null
  const flagged = rows.filter((row) => row.status === 'awaiting' && row.risk && row.risk !== 'none')
  const waiting = rows.filter((row) => row.status === 'awaiting')
  const told = ask?.topic === 'told' ? approvedThisWeek(rows, ask.now) : []
  const screening = (row) => (row.risk == null ? '' : row.risk === 'none' ? m('sa.screen.none') : m(row.risk === 'high' ? 'sa.screen.high' : 'sa.screen.low', { terms: row.terms }))
  const card = (row) => html`<li data-announcement="${row.id}" data-status="${row.status}">
    <div class="row row--between"><strong>${row.title}</strong>${statusPill({ label: m(`status.${row.status}`), tone: STATUS_CHIP[row.status][1] })}</div>
    <p class="small" data-reach>${row.reach == null ? row.audience : m('sa.reach', { audience: row.audience, count: n(row.reach) })}</p>
    <p class="small" data-screening-result>${screening(row)}</p>
    <p class="small muted">${m('sa.requested', { when: when(row.requestedAt) })}</p>
    <div class="notice" data-preview><strong>${m('sa.preview')}</strong>${row.body == null ? html`<p class="small muted">${m('sa.preview.missing')}</p>` : html`<p><strong>${row.title}</strong></p><p>${row.body}</p>`}</div>
    ${row.status === 'awaiting' ? html`<div class="row">${button({ label: m('sa.open'), kind: 'primary', data: { action: 'navigate', route: 'inbox' } })}</div>`
    : html`<p class="small" data-decided>${m('sa.decided', { decision: plainOf(m(`sa.decision.${row.status}`)), by: row.decision?.by ?? '', when: when(row.decision?.at) })}</p>
      ${row.status === 'declined' ? html`<p class="small" data-decline-reason>${row.decision?.reason ? m('sa.reason', { reason: row.decision.reason }) : m('sa.noReason')}</p>` : ''}`}
  </li>`
  return html`<section aria-labelledby="ann-h">
    <h2 id="ann-h">${m('title')}</h2>
    ${pausedNote(state)}
    <p data-role-lead>${m('sa.lead')}</p>
    <div class="card" data-announcement-assistant>
      <h3>${m('sa.assist.title')}</h3>
      <div class="row">${button({ label: m('sa.assist.waiting'), attributes: { 'aria-expanded': ask?.topic === 'waiting' ? 'true' : 'false' }, data: { action: 'announcement-ask', topic: 'waiting' } })}${button({ label: m('sa.assist.told'), attributes: { 'aria-expanded': ask?.topic === 'told' ? 'true' : 'false' }, data: { action: 'announcement-ask', topic: 'told' } })}</div>
      ${ask?.topic === 'waiting' ? html`<div class="notice" role="status" data-assist-answer>
        ${waiting.length === 0 ? html`<p>${m('sa.assist.waiting.none')}</p>` : html`<p>${m('sa.assist.waiting.answer', { waiting: waiting.length, flagged: flagged.length })}</p>
        <ul class="plain">${flagged.map((row) => html`<li><p>${m('sa.assist.waiting.item', { title: row.title, audience: row.audience, terms: row.terms })}</p><p class="small muted" data-suggested-reason>${m('sa.assist.waiting.reason', { title: row.title, terms: row.terms })}</p></li>`)}</ul>`}</div>` : ''}
      ${ask?.topic === 'told' ? html`<div class="notice" role="status" data-assist-answer>
        ${told.length === 0 ? html`<p>${m('sa.assist.told.none')}</p>` : html`<p>${m('sa.assist.told.answer', { count: told.length })}</p>
        <ul class="plain">${told.map((row) => html`<li>${m('sa.assist.told.item', { title: row.title, audience: row.audience, count: n(row.reach ?? 0), when: when(row.decision.at) })}</li>`)}</ul>`}
        <p class="small muted">${m('sa.assist.told.note')}</p></div>` : ''}
      <p class="small muted">${m('sa.assist.note')}</p>
    </div>
    <div class="card" data-card="requests">
      <h3>${m('sa.list.title')}</h3>
      ${rows.length === 0 ? html`<p class="small muted" data-empty>${m('sa.empty')}</p>` : html`<p class="small muted" data-announcement-counts>${m('sa.counts', { waiting: count('awaiting'), approved: count('approved'), declined: count('declined') })}</p>
      <ul class="plain">${rows.map(card)}</ul>
      <p class="small muted">${m('sa.open.note')}</p>`}
    </div>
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
  if (state.role === 'student-affairs') return renderApproverAnnouncements(state)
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
  const sa = state.role === 'student-affairs'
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
  const sOpen = sa && state.saModOpen ? rows.find((row) => row.targetKind === state.saModOpen.targetKind && row.targetId === state.saModOpen.targetId) : null
  const sProposal = sa ? state.saModProposal ?? null : null
  const sRecorded = sa ? state.saModRecorded ?? null : null
  const isOpen = (item) => sOpen && sOpen.targetKind === item.targetKind && sOpen.targetId === item.targetId
  const routeOf = (item) => {
    if (!item.urgent) return m('sa.route.due')
    const sent = escalationFor(state.ledger, item)
    return html`${m('sa.route.urgent')} ${sent ? m('sa.route.sent', { by: sent.by, when: plainOf(format.dateTime(sent.at)) }) : m('sa.route.none')}`
  }
  const urgentRows = rows.filter((row) => row.urgent)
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
        ${sa ? html`<p class="small" data-route>${routeOf(item)}</p><div class="row">${button({ label: m(isOpen(item) ? 'sa.open.close' : 'sa.open.button', { kind: kindOf(item), id: item.targetId }), attributes: { 'aria-expanded': isOpen(item) ? 'true' : 'false' }, data: { action: 'sa-report-open', kind: item.targetKind, target: item.targetId } })}</div>` : ''}
        ${owner ? html`<div class="row">${button({ label: m(open && open.targetId === item.targetId && open.targetKind === item.targetKind ? 'open.close' : 'open.button', { kind: kindOf(item), id: item.targetId }), attributes: { 'aria-expanded': open && open.targetId === item.targetId && open.targetKind === item.targetKind ? 'true' : 'false' }, data: { action: 'report-open', kind: item.targetKind, target: item.targetId } })}</div>` : ''}</li>`)}</ul>`}
      <p class="small muted">${m('rule.note', { count: rule.reviewAfterReports })} ${m('sample.note')}</p>
    </div>
    ${sOpen ? html`<div class="card" data-report-detail="${sOpen.targetId}">
      <h3>${m('detail.title', { kind: kindOf(sOpen), id: sOpen.targetId })}</h3>
      <p>${m('sa.detail.summary', { kind: kindOf(sOpen), id: sOpen.targetId, reports: sOpen.reports, reasons: reasonsOf(sOpen) })}</p>
      <p>${sOpen.urgent ? m('detail.urgent') : m('detail.due')}</p>
      <p class="small">${sOpen.urgent ? m('sa.policy.safety') : m('sa.policy.threshold', { count: rule.reviewAfterReports })}</p>
      <p class="small" data-route>${routeOf(sOpen)}</p>
      <p class="small muted">${m('detail.noText')}</p>
      <div class="row">${button({ label: m('sa.handoff.propose'), kind: 'primary', data: { action: 'sa-handoff-propose' } })}</div>
      ${sProposal ? html`<div class="notice" role="status" data-report-proposal><p>${m('sa.handoff.summary', { kind: kindOf(sProposal), id: sProposal.targetId })}</p>
        <div class="row">${button({ label: m('propose.confirm'), kind: 'primary', data: { action: 'sa-handoff-confirm' } })}${button({ label: m('propose.cancel'), data: { action: 'sa-handoff-cancel' } })}</div></div>` : ''}
    </div>` : ''}
    ${sRecorded ? html`<div class="notice" role="status" data-report-recorded><p>${m('sa.handoff.recorded', { kind: kindOf(sRecorded), id: sRecorded.targetId })}</p></div>` : ''}
    ${sa ? html`<div class="card" data-moderation-assistant>
      <h3>${m('sa.assist.title')}</h3>
      <div class="row">${button({ label: m('sa.assist.ask'), attributes: { 'aria-expanded': state.saModAsk ? 'true' : 'false' }, data: { action: 'sa-report-ask' } })}</div>
      ${state.saModAsk ? html`<div class="notice" role="status" data-assist-answer>
        ${urgentRows.length === 0 ? html`<p>${m('sa.assist.none')}</p>` : html`<p>${m('sa.assist.answer', { urgent: urgentRows.length, waiting: rows.length })}</p>
        <ul class="plain">${urgentRows.map((item) => html`<li data-urgent-item><p>${m('row.line', { kind: kindOf(item), id: item.targetId, reports: item.reports, reasons: reasonsOf(item) })}</p><p class="small">${routeOf(item)}</p></li>`)}</ul>`}
        <p class="small muted">${m('sa.assist.waited')}</p></div>` : ''}
      <p class="small muted">${m('sa.assist.note')}</p>
    </div>` : ''}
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
    </div>` : html`<div class="card" data-threshold-owner><h3>${m('sa.owner.title')}</h3>
      <p>${m('sa.owner.note')}</p>
      <p data-threshold-current><strong>${m('sa.owner.current', { count: rule.reviewAfterReports })}</strong></p></div>`}
  </section>`
}

/**
 * Student affairs Decisions: the shared inbox (the one place a request is approved or declined, with a reason) and, under it,
 * what the approver needs to decide in place: kinds, due time, audience size and screening from the server's fields, and an
 * assistant that summarises and drafts a decline reason. The assistant decides nothing.
 */
export const renderStudentAffairsDecisions = (state) => {
  const m = (id, values) => decisionMessage(state, id, values)
  const format = createFormatters(state.preferences)
  const n = (value) => plainOf(format.number(value))
  const when = (value) => (value ? plainOf(format.dateTime(value)) : '')
  const rows = waitingDecisions(state)
  const dueOf = (row) => (row.due ? plainOf(m(`due.${row.due.unit}`, { n: row.due.n })) : row.dueText)
  const reachOf = (row) => (row.reach == null ? plainOf(m('item.reach.none')) : plainOf(m('item.reach', { count: n(row.reach) })))
  const screening = (row) => (row.risk == null ? m('item.screen.none.stated') : row.risk === 'none' ? m('item.screen.none') : m(row.risk === 'high' ? 'item.screen.high' : 'item.screen.low', { terms: row.terms }))
  const flagged = rows.filter((row) => row.risk && row.risk !== 'none')
  const reasonOf = (row) => plainOf(row.risk && row.risk !== 'none' ? m('assist.reason.flagged', { terms: row.terms }) : m('assist.reason.plain'))
  const kinds = [...new Set(rows.map((row) => row.kind))]
  const card = (row) => html`<li data-waiting="${row.id}" data-kind="${row.kind}">
    <div class="row row--between"><strong>${row.title}</strong>${statusPill({ label: m(`kind.${row.kind}`), tone: 'info' })}</div>
    <p class="small" data-due>${row.dueText === '' ? '' : m('item.due', { due: dueOf(row) })}</p>
    <p class="small" data-reach>${row.audience === '' ? '' : html`${m('item.audience', { audience: row.audience })} · `}${reachOf(row)}</p>
    <p class="small" data-screening-result>${screening(row)}</p>
    <p class="small muted">${m('item.requested', { when: when(row.requestedAt) })}</p>
    <div class="row">${button({ label: m('item.draft'), attributes: { 'aria-label': plainOf(m('item.draft.for', { title: row.title })) }, data: { action: 'decisions-draft-reason', id: row.id, text: reasonOf(row) } })}</div>
  </li>`
  return html`<div>${renderDecisionInbox(state)}
  <section aria-labelledby="sad-h" data-decisions-panel>
    <h2 id="sad-h">${m('title')}</h2>
    <p data-role-lead>${m('lead')}</p>
    ${rows.length === 0 ? html`<p class="small muted" data-empty>${m('empty')}</p>` : html`<div class="card" data-card="waiting">
      <h3>${m('counts.title')}</h3>
      <ul class="plain" data-kind-counts>${kinds.map((kind) => html`<li data-kind-count="${kind}">${m('counts.item', { kind: plainOf(m(`kind.${kind}`)), count: rows.filter((row) => row.kind === kind).length })}</li>`)}</ul>
      <ul class="plain">${rows.map(card)}</ul>
      <p class="small muted">${m('item.decider')}</p>
    </div>`}
    <div class="card" data-decisions-assistant>
      <h3>${m('assist.title')}</h3>
      <div class="row">${button({ label: m('assist.summary'), attributes: { 'aria-expanded': state.saDecAsk ? 'true' : 'false' }, data: { action: 'decisions-ask' } })}</div>
      ${state.saDecAsk ? html`<div class="notice" role="status" data-assist-answer>
        ${rows.length === 0 ? html`<p>${m('assist.none')}</p>` : html`<p>${m('assist.answer', { waiting: rows.length, flagged: flagged.length })}</p>
        <ul class="plain">${rows.map((row) => html`<li><p>${m('assist.item', { title: row.title, kind: plainOf(m(`kind.${row.kind}`)), due: dueOf(row), reach: reachOf(row) })}</p></li>`)}</ul>
        ${flagged.length ? html`<ul class="plain" data-risks>${flagged.map((row) => html`<li class="small">${m('assist.risk', { title: row.title, terms: row.terms })}</li>`)}</ul>` : ''}`}</div>` : ''}
      <p class="small muted">${m('assist.note')}</p>
    </div>
  </section></div>`
}
