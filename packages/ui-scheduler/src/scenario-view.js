import { html } from '@highered/shared-ui'
import { chip, pausedNote } from '@highered/ui-kernel'
import { DEMAND_RANGE, STATUS_CHIP, TERM, baselineView, currentView, evaluateGate, roomsOf, scenarioStatus, scheduleData } from './data.js'
import { assumptionText, checkedOf } from './gate-model.js'
import { compare, moveProposal, newlyShort, newlyUnassigned } from './scenario-model.js'
import { formattersFor, numberText, percentText, plainOf, sayFor } from './copy.js'

/**
 * The scheduler's Scenario screen: assumptions (demand, and several rooms from a searchable list with building and capacity), a
 * sentence that fills them as a draft, the current schedule and the what-if side by side with the difference, the sections it
 * affects, proposals for the sections that lose a room, and the approval with a confirmation before anything is sent. Words are
 * whole messages in scenario-copy.js (G-036). The assistant only drafts and proposes; Update and Send are the scheduler's (G-037).
 */
const signed = (state, value, digits = 1) => plainOf(formattersFor(state).number(value, { signDisplay: 'exceptZero', maximumFractionDigits: digits }))

export const diffCell = (state, say, row) => {
  if (row.id === 'unassigned') return row.diff === 0 && row.diffPct === 0 ? say('result.same') : say('result.unassignedValue', { count: signed(state, row.diff, 0), pct: say('result.points', { value: signed(state, row.diffPct) }) })
  if (row.diff === 0) return say('result.same')
  return row.percent ? say('result.points', { value: signed(state, row.diff) }) : signed(state, row.diff, 0)
}
const valueCell = (state, say, row, which) => {
  const value = row[which]
  if (row.id === 'unassigned') return say('result.unassignedValue', { count: numberText(state, value), pct: percentText(state, row[`${which}Pct`]) })
  return row.percent ? percentText(state, value) : numberText(state, value)
}

/** The comparison table, shared by the demonstration screen and the connected one. */
export const comparisonTable = (state, baseline, what) => {
  const say = sayFor(state)
  return html`<div class="table-wrap" role="region" tabindex="0" aria-label="${say('result.scroll')}"><table class="data" data-compare style="min-inline-size:28rem" aria-label="${say('result.title')}">
    <thead><tr><th scope="col" style="text-align:start">${say('result.col.measure')}</th><th scope="col" style="text-align:start">${say('result.col.base')}</th><th scope="col" style="text-align:start">${say('result.col.what')}</th><th scope="col" style="text-align:start">${say('result.col.diff')}</th></tr></thead>
    <tbody>${compare(baseline, what).map((row) => html`<tr data-metric="${row.id}"><th scope="row" style="text-align:start">${say(`metric.${row.id}`)}</th><td style="text-align:start" data-base>${valueCell(state, say, row, 'base')}</td><td style="text-align:start" data-what>${valueCell(state, say, row, 'what')}</td><td style="text-align:start" data-diff><bdi>${diffCell(state, say, row)}</bdi></td></tr>`)}</tbody>
  </table></div>`
}

const unassignedList = (state, say, baseline, view) => {
  const listed = newlyUnassigned(baseline, view), total = view.unassigned - baseline.unassigned
  if (total <= 0) return ''
  return html`<div data-affected="unassigned"><h3>${say('affected.unassigned')}</h3>
    <ul class="plain">${listed.slice(0, 8).map((item) => html`<li data-section="${item.id}"><strong>${item.courseId}</strong> <small>${item.id}</small> ${say(`sent.reason.${item.reason}`)}</li>`)}</ul>
    <p class="small muted">${say('affected.unassignedShown', { shown: Math.min(listed.length, 8), total })}</p></div>`
}

const shortList = (state, say, demandPct) => {
  if (demandPct === 100) return ''
  const { total, shown } = newlyShort(demandPct)
  if (total === 0) return ''
  return html`<div data-affected="short"><h3>${say('affected.short')}</h3>
    <ul class="plain">${shown.map((item) => html`<li data-section="${item.id}"><strong>${item.courseId}</strong> <small>${item.id}</small> ${say('affected.shortLine', { count: item.short })}</li>`)}</ul>
    <p class="small muted">${say('affected.shortShown', { shown: shown.length, total })}</p></div>`
}

const proposals = (state, say, baseline, view) => {
  const listed = newlyUnassigned(baseline, view).slice(0, 3)
  return html`<section class="card" aria-labelledby="fix-h" data-fixes><h2 id="fix-h">${say('fix.title')}</h2><p class="small muted">${say('fix.intro')}</p>
    ${listed.length === 0 ? html`<p>${say('fix.nothing')}</p>` : html`<ul class="plain stack">${listed.map((item) => {
      const move = moveProposal(item.id, roomsOf(state.whatIf))
      return html`<li data-fix="${item.id}">${move?.room ? say('fix.move', { section: item.id, course: item.courseId, room: move.room, building: move.building, seats: move.capacity }) : say('fix.none', { section: item.id, course: item.courseId })}</li>`
    })}</ul>`}</section>`
}

/** Rooms listed with no search (the screen stays short), and when a search narrows the list. */
const ROOMS_LISTED = 3, ROOMS_SEARCHED = 30
const roomPicker = (state, say) => {
  const draft = state.draft, rooms = scheduleData().rooms().sort((a, b) => a.id.localeCompare(b.id)), search = (draft?.search ?? '').trim().toLowerCase()
  const ticked = draft?.rooms ?? roomsOf(state.whatIf), pinned = rooms.filter((room) => ticked.includes(room.id))
  const matching = rooms.filter((room) => !search || room.id.toLowerCase().includes(search) || room.building.toLowerCase().includes(search))
  const cap = search ? ROOMS_SEARCHED : ROOMS_LISTED, rest = matching.filter((room) => !ticked.includes(room.id)), shown = [...pinned, ...rest.slice(0, cap)]
  return html`<fieldset class="stack" data-room-picker style="min-inline-size:0;max-inline-size:100%"><legend>${say('assume.rooms')}</legend>
    <div class="field"><label for="room-search">${say('assume.search')}</label>
      <input id="room-search" type="search" name="roomSearch" value="${draft?.search ?? ''}" data-change="room-search" maxlength="80" autocomplete="off" /></div>
    <p class="small" data-room-count role="status">${say('assume.selected', { count: ticked.length })} ${!search ? '' : say('assume.showing', { shown: Math.min(rest.length, cap), total: matching.length })}</p>
    ${shown.length === 0 ? html`<p class="muted">${say('assume.noMatch')}</p>` : html`<div class="stack" role="group" tabindex="0" aria-label="${say('assume.rooms')}" style="max-block-size:16rem;overflow-y:auto">${shown.map((room) => html`<label class="row" data-room="${room.id}"><input type="checkbox" name="roomOutage" value="${room.id}" form="what-if-form" data-room-option ${ticked.includes(room.id) ? 'checked' : ''} /> <span title="${room.building}"><strong>${room.id}</strong> <small>${say('room.seats', { seats: room.capacity })}</small></span></label>`)}</div>`}
  </fieldset>`
}

const builder = (state, say) => {
  const draft = state.draft
  return html`<section class="card stack" data-scenario-builder aria-labelledby="assume-h">
    <h2 id="assume-h">${say('assume.title')}</h2>
    <form class="stack" data-form="what-if-sentence" aria-label="${say('sentence.title')}">
      <div class="field"><label for="what-sentence">${say('sentence.label')}</label>
        <input id="what-sentence" name="sentence" type="text" maxlength="400" value="${draft?.sentence ?? ''}" placeholder="${say('sentence.example')}" autocomplete="off" /></div>
      <div><button type="submit" class="btn">${say('sentence.fill')}</button></div>
      ${draft?.understood?.length ? html`<p class="notice" role="status" data-draft-note>${say('sentence.understood', { assumptions: assumptionText(state, say, percentText, { demandPct: draft.demandPct ?? state.whatIf.demandPct, roomOutages: draft.rooms ?? roomsOf(state.whatIf) }) })}</p>` : ''}
      ${draft && 'sentence' in draft && !draft.understood?.length && !draft.demandRejected ? html`<p class="notice notice--warn" role="status">${say('sentence.nothing')}</p>` : ''}
      ${draft?.demandRejected ? html`<p class="notice notice--warn" role="status">${say('sentence.rejected', { min: numberText(state, DEMAND_RANGE.min), max: numberText(state, DEMAND_RANGE.max) })}</p>` : ''}
    </form>
    ${roomPicker(state, say)}
    <form class="stack" id="what-if-form" data-form="what-if" aria-label="${say('assume.title')}">
      <div class="field"><label for="what-demand">${say('assume.demand')}</label>
        <input id="what-demand" name="demandPct" type="number" min="${DEMAND_RANGE.min}" max="${DEMAND_RANGE.max}" step="1" value="${draft?.demandPct ?? state.whatIf.demandPct}" aria-describedby="what-demand-help" /></div>
      <p id="what-demand-help" class="small muted">${say('assume.demandHelp', { min: numberText(state, DEMAND_RANGE.min), max: numberText(state, DEMAND_RANGE.max) })}</p>
      ${draft?.returnedDraft ? html`<p role="status">${say('decisions.drafted')}</p>` : ''}
      ${draft ? html`<p class="small muted" data-draft-pending>${say('assume.draftNote')}</p>` : ''}
      <div><button type="submit" class="btn btn--primary">${say('assume.update')}</button></div>
    </form>
  </section>`
}

const BLOCKER_KEY = (blocker) => (blocker.startsWith('hard-violations') ? 'approve.blocker.hard' : blocker.startsWith('unassigned') ? 'approve.blocker.unassigned' : 'approve.blocker.other')

const approval = (state, say, view) => {
  const gate = evaluateGate(view, state.scenarioGate), mine = state.role === 'scheduler' && !state.draft?.returnedDraft
  return html`<section class="card stack" aria-labelledby="approve-h" data-approval>
    <h2 id="approve-h">${say('approve.title')}</h2>
    <p>${chip(say(gate.allowed ? 'approve.ready' : 'approve.notReady'), gate.allowed ? 'ok' : 'warn', state.preferences)}${gate.allowed ? '' : html` <span class="small muted">${say('approve.rule', { limit: percentText(state, state.scenarioGate.maxUnassignedPct) })}</span>`}</p>
    ${!gate.allowed ? html`<ul class="plain">${gate.blockers.map((item) => html`<li class="small muted">${say(BLOCKER_KEY(item))}</li>`)}</ul>` : ''}
    ${mine && gate.allowed && !state.sendPending ? html`<div><button type="button" class="btn btn--primary" data-action="request-approval">${say('approve.send')}</button></div>` : ''}
    ${!mine ? html`<p class="small muted">${say('approve.byScheduler')}</p>` : ''}
    ${mine && gate.allowed && state.sendPending ? html`<div class="card stack" role="group" aria-labelledby="send-h" data-send-confirm>
      <h3 id="send-h">${say('send.title')}</h3>
      <p>${say('send.effect', { assumptions: assumptionText(state, say, percentText, { demandPct: state.whatIf.demandPct, roomOutages: roomsOf(state.whatIf) }), pct: percentText(state, view.unassignedPct), limit: percentText(state, state.scenarioGate.maxUnassignedPct) })}</p>
      <div class="row"><button type="button" class="btn btn--primary" data-action="confirm-send">${say('send.yes')}</button><button type="button" class="btn" data-action="cancel-send">${say('send.no')}</button></div>
    </div>` : ''}
  </section>`
}

const mine = (state, say) => html`<section class="card stack" aria-labelledby="mine-h" data-mine><h2 id="mine-h">${say('mine.title')}</h2>
  ${state.scenarios.length === 0 ? html`<p class="muted">${say('mine.none')}</p>` : html`<ul class="plain stack">${state.scenarios.map((scenario) => {
    const status = scenarioStatus(state, scenario)
    return html`<li class="row row--between" data-scenario="${scenario.id}"><span>${scenario.term} · ${assumptionText(state, say, percentText, scenario)}</span>${chip(say(`mine.status.${status}`), STATUS_CHIP[status][1], state.preferences)}</li>`
  })}</ul>`}</section>`

export const renderScenario = (state) => {
  const say = sayFor(state), baseline = baselineView(), view = currentView(state)
  const changed = !(state.whatIf.demandPct === 100 && roomsOf(state.whatIf).length === 0)
  const affected = changed && (view.unassigned > baseline.unassigned || newlyShort(state.whatIf.demandPct).total > 0)
  return html`<div class="stack" data-scenario-screen>
    <header><h1 id="scenario-h">${say('scenario.title')}</h1></header>
    ${pausedNote(state)}
    ${builder(state, say)}
    <section class="card stack" aria-labelledby="result-h" data-result>
      <div class="row row--between"><h2 id="result-h">${say('result.title')}</h2><span class="chips">${chip(say('result.basisBase'), 'info', state.preferences)}${changed ? chip(say('result.basisWhat'), 'warn', state.preferences) : ''}</span></div>
      ${changed ? html`<p class="muted" data-assumptions>${TERM} · ${assumptionText(state, say, percentText, { demandPct: state.whatIf.demandPct, roomOutages: roomsOf(state.whatIf) })}</p>
        <p class="muted">${say('result.modeled')}</p>
        ${comparisonTable(state, baseline, view)}` : html`<p class="muted" data-assumptions>${say('result.basisSame')}</p>`}
    </section>
    ${changed ? html`<section class="card stack" aria-labelledby="affected-h" data-affected-sections><h2 id="affected-h">${say('affected.title')}</h2>
      ${affected ? html`${unassignedList(state, say, baseline, view)}${shortList(state, say, state.whatIf.demandPct)}` : html`<p class="muted">${say('affected.none')}</p>`}
    </section>
    ${proposals(state, say, baseline, view)}` : ''}
    ${approval(state, say, view)}
    ${mine(state, say)}
  </div>`
}

const NUMERIC = ['sections', 'unassigned', 'unassignedPct', 'hardViolations', 'seatsShort', 'seatUtilisationPct']
/** Whether a server scenario carries every number the comparison needs. A partial read is never shown as if it were whole. */
export const completeScenario = (data) => Boolean(data) && NUMERIC.every((key) => Number.isFinite(data[key]))

/**
 * The connected comparison: the server's observed scenario against its modeled one, drawn only from returned fields.
 * The server lists the sections that lose their room (capped), but not sections short of seats. The connected API view owns
 * the separate service-room picker and explicit submission confirmation.
 */
export const renderScenarioConnected = (state, baseline, modeled) => {
  const say = sayFor(state), what = completeScenario(modeled) ? modeled : baseline
  const listed = newlyUnassigned(baseline, what), total = what.unassigned - baseline.unassigned
  return html`<div class="stack" data-scenario-screen="connected">
    <p class="muted">${baseline.term} · ${what === baseline ? say('result.basisSame') : say('result.modeled')}</p>
    ${comparisonTable(state, baseline, what)}
    <h3>${say('affected.title')}</h3>
    ${total > 0 ? html`<div data-affected="unassigned"><h4>${say('affected.unassigned')}</h4><ul class="plain">${listed.slice(0, 8).map((item) => html`<li data-section="${item.id}"><strong>${item.courseId}</strong> <small>${item.id}</small> ${say(`sent.reason.${item.reason === 'room-unavailable' ? 'room-unavailable' : 'no-room'}`)}</li>`)}</ul>
      <p class="small muted">${say('affected.unassignedShown', { shown: Math.min(listed.length, 8), total })}</p></div>` : html`<p class="muted">${say('affected.none')}</p>`}
    <p class="small muted">${say('affected.noList')}</p>
  </div>`
}
