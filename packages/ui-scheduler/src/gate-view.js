import { html } from '@highered/shared-ui'
import { chip, pausedNote } from '@highered/ui-kernel'
import { SCENARIO_GATE_CEILINGS } from '@highered/schedule-optimizer'
import { STATUS_CHIP, scenarioStatus } from './data.js'
import { assumptionText, checkedOf, suggestionLines } from './gate-model.js'
import { dateTimeText, percentText, sayFor } from './copy.js'

/**
 * The registrar's Scenario gate screen. It says what the gate is in plain words, shows the limit in force and every change to
 * it, and lists each scenario the scheduler sent with what it was checked against when it was sent (the share left without a
 * room against the limit, the hard violations, who sent it) and where it stands. A new limit is a proposal until the registrar
 * confirms it, and the assistant only explains and proposes (G-037). Words are whole messages in gate-copy.js (G-036).
 */
const definitions = (say) => html`<section class="card" aria-labelledby="gate-defs" data-gate-defs>
  <h2 id="gate-defs">${say('defs.title')}</h2>
  <dl class="stack">${['gate', 'unassigned', 'hard', 'handoff'].map((key) => html`<div data-def="${key}"><dt><strong>${say(`defs.${key}.term`)}</strong></dt><dd>${say(`defs.${key}.text`)}</dd></div>`)}</dl>
</section>`

const history = (state, say) => html`<section class="card" aria-labelledby="gate-history" data-gate-history>
  <h2 id="gate-history">${say('history.title')}</h2>
  ${state.gateHistory.length === 0 ? html`<p class="muted">${say('history.none', { limit: percentText(state, state.scenarioGate.maxUnassignedPct) })}</p>`
    : html`<ol class="plain stack">${state.gateHistory.map((item) => html`<li><time datetime="${item.at}">${dateTimeText(state, item.at)}</time> ${say('history.line', { by: item.by, from: percentText(state, item.from), to: percentText(state, item.to) })}</li>`)}</ol>`}
</section>`

const confirmation = (state, say) => {
  const to = state.gatePending
  if (to === null || to === undefined) return ''
  return html`<section class="card stack" role="group" aria-labelledby="gate-confirm-title" data-gate-confirm="${to}">
    <h2 id="gate-confirm-title">${say('gate.confirmTitle', { to: percentText(state, to) })}</h2>
    <p>${say('gate.confirmEffect', { from: percentText(state, state.scenarioGate.maxUnassignedPct), to: percentText(state, to) })}</p>
    <p class="muted">${say('gate.confirmSent', { count: state.scenarios.length })}</p>
    <div class="row"><button type="button" class="btn btn--primary" data-action="gate-confirm">${say('gate.confirmYes')}</button>
      <button type="button" class="btn" data-action="gate-cancel">${say('gate.confirmNo')}</button></div>
  </section>`
}

const assistant = (state, say) => html`<section class="card" aria-labelledby="gate-assist" data-gate-assist>
  <h2 id="gate-assist">${say('assist.title')}</h2>
  ${suggestionLines(state, say, percentText).map((line) => html`<p>${line}</p>`)}
  <p class="small muted">${say('assist.note')}</p>
</section>`

const reasonList = (state, say, checked) => html`<details data-why><summary>${say('sent.whySummary')}</summary>
  ${checked.unassigned === 0 ? html`<p class="muted">${say('sent.whyNone')}</p>`
    : html`<ul class="plain">${checked.unassignedSections.map((item) => html`<li data-section="${item.id}"><strong>${item.courseId}</strong> <small>${item.id}</small> ${say(`sent.reason.${item.reason}`)}</li>`)}</ul>
      <p class="small muted">${say('sent.whyShown', { shown: checked.unassignedSections.length, total: checked.unassigned })}</p>`}
</details>`

const sentCard = (state, say, scenario) => {
  const status = scenarioStatus(state, scenario), tone = STATUS_CHIP[status][1], checked = checkedOf(state, scenario)
  const proposal = state.proposals.find((item) => item.id === scenario.proposalId), decision = proposal?.decision
  const within = checked.unassignedPct <= checked.limitPct
  return html`<li class="card stack" data-scenario="${scenario.id}" data-status="${status}">
    <div class="row row--between"><h3>${scenario.term} · ${assumptionText(state, say, percentText, scenario)}</h3>${chip(say(`status.${status}`), tone, state.preferences)}</div>
    <dl class="impact">
      <div><dt>${say('sent.unassigned')}</dt><dd data-unassigned>${say('sent.unassignedValue', { pct: percentText(state, checked.unassignedPct), sections: checked.sections, limit: percentText(state, checked.limitPct) })} ${chip(say(within ? 'sent.withinLimit' : 'sent.overLimit'), within ? 'ok' : 'warn', state.preferences)}</dd></div>
      <div><dt>${say('sent.hard')}</dt><dd data-hard>${say('sent.hardValue', { count: checked.hardViolations })}</dd></div>
      <div><dt>${say('sent.by')}</dt><dd data-sent-by>${scenario.sentBy ?? ''}${scenario.sentAt ? html` <small class="muted">${say('sent.sentAt', { date: dateTimeText(state, scenario.sentAt) })}</small>` : ''}</dd></div>
    </dl>
    ${decision ? html`<p data-decision>${say(decision.decision === 'approve' ? 'sent.decisionApprove' : 'sent.decisionReject', { by: decision.by, date: dateTimeText(state, decision.at), reason: decision.reason })}</p>` : ''}
    ${reasonList(state, say, checked)}
    ${status === 'awaiting-registrar' ? html`<p><button type="button" class="btn" data-action="navigate" data-route="inbox">${say('sent.openDecisions')}</button></p>` : ''}
    ${status === 'approved' ? html`<p><button type="button" class="btn btn--primary" data-action="prepare-handoff" data-id="${scenario.id}">${say('sent.prepare')}</button></p>` : ''}
  </li>`
}

const sentList = (state, say) => {
  const waiting = state.scenarios.filter((item) => scenarioStatus(state, item) === 'awaiting-registrar')
  const decided = state.scenarios.filter((item) => scenarioStatus(state, item) !== 'awaiting-registrar')
  const group = (id, title, list, none) => html`<div data-sent-group="${id}"><h3>${say(title)}</h3>${list.length ? html`<ul class="plain stack">${list.map((item) => sentCard(state, say, item))}</ul>` : html`<p class="muted">${say(none)}</p>`}</div>`
  return html`<section class="stack" aria-labelledby="gate-sent" data-gate-sent>
    <div><h2 id="gate-sent">${say('sent.title')}</h2><p class="muted">${say('sent.intro')}</p></div>
    ${state.scenarios.length === 0 ? html`<p class="muted">${say('sent.none')}</p>` : html`${group('waiting', 'sent.waiting', waiting, 'sent.noneWaiting')}${group('decided', 'sent.decided', decided, 'sent.noneDecided')}`}
  </section>`
}

export const renderScheduleGate = (state) => {
  const say = sayFor(state), gate = state.scenarioGate, registrar = state.role === 'registrar'
  const limit = percentText(state, gate.maxUnassignedPct)
  return html`<div class="stack" data-gate-screen="${registrar ? 'registrar' : 'scheduler'}">
    <header><h1 id="gate-h">${say('gate.title')}</h1><p class="muted">${say('gate.intro')}</p></header>
    ${pausedNote(state)}
    ${state.scheduleRuleErrors.length > 0 && html`<div class="notice notice--warn" role="alert"><ul class="plain">${state.scheduleRuleErrors.map((item) => html`<li>${item}</li>`)}</ul></div>`}
    ${registrar ? html`<form class="card stack" data-form="scenario-gate" aria-labelledby="gate-limit-title">
        <h2 id="gate-limit-title">${say('gate.limitTitle')}</h2>
        <p data-gate-current>${say('gate.current', { limit })}</p>
        <div class="fields">
          <div class="field"><label for="rule-unassigned">${say('gate.field')}</label>
            <input id="rule-unassigned" name="maxUnassignedPct" type="number" min="0" max="${SCENARIO_GATE_CEILINGS.maxUnassignedPct}" step="0.5" value="${state.gatePending ?? gate.maxUnassignedPct}" aria-describedby="rule-unassigned-help" /></div>
        </div>
        <p id="rule-unassigned-help" class="small muted">${say('gate.fieldHelp', { ceiling: percentText(state, SCENARIO_GATE_CEILINGS.maxUnassignedPct) })}</p>
        <div><button type="submit" class="btn btn--primary">${say('gate.save')}</button></div>
      </form>
      ${confirmation(state, say)}
      ${assistant(state, say)}
      ${sentList(state, say)}
      ${history(state, say)}
      ${definitions(say)}`
      : html`<section class="card stack" aria-labelledby="gate-scheduler-title">
        <h2 id="gate-scheduler-title">${say('gate.scheduler.title')}</h2>
        <p>${say('gate.scheduler.rule', { limit })}</p>
        <p class="muted">${say('gate.scheduler.owner')}</p>
      </section>
      ${definitions(say)}`}
  </div>`
}

const KNOWN_STATUS = new Set(['awaiting_approval', 'approved', 'executed', 'rejected', 'expired', 'observed', 'rolled_back'])
const KIND_OF = (item) => ((item.workUnitIds || item.steps?.map((step) => step.workUnitId) || []).some((id) => id.endsWith('.scheduler-handoff')) ? 'handoff' : 'scenario')

const connectedItem = (state, say, item) => {
  const step = item.steps?.find((entry) => typeof entry.payload?.term === 'string'), payload = step?.payload
  const kind = KIND_OF(item), sender = item.facts?.requestedBy?.id, approval = item.approvals?.at(-1)
  const status = say(`connected.status.${KNOWN_STATUS.has(item.status) ? item.status : 'other'}`)
  const unrecorded = say('connected.unrecorded')
  return html`<li class="card stack" data-request="${item.id}" data-status="${item.status ?? ''}">
    <div class="row row--between"><h4>${say(`connected.kind.${kind}`)}${payload ? html` · ${payload.term} · ${assumptionText(state, say, percentText, { demandPct: payload.demandPct ?? 100, roomOutage: payload.roomOutage || '' })}` : ''}</h4>${chip(status, item.status === 'approved' || item.status === 'executed' ? 'ok' : item.status === 'rejected' ? 'danger' : 'warn', state.preferences)}</div>
    <dl class="impact">
      <div><dt>${say('sent.unassigned')}</dt><dd data-unassigned>${unrecorded}</dd></div>
      <div><dt>${say('sent.hard')}</dt><dd data-hard>${unrecorded}</dd></div>
      <div><dt>${say('connected.by')}</dt><dd data-sent-by>${sender ?? say('connected.unknown')}${item.createdAt ? html` <small class="muted">${say('sent.sentAt', { date: dateTimeText(state, item.createdAt) })}</small>` : ''}</dd></div>
    </dl>
    ${approval ? html`<p data-decision>${approval.rationale ? say('connected.decidedBy', { by: approval.actorId, reason: approval.rationale }) : say('connected.decidedNoReason', { by: approval.actorId })}</p>` : ''}
  </li>`
}

/**
 * The connected Scenario gate screen. It draws only what the platform returns: each scheduling request with its assumptions,
 * who sent it, when, where it stands and who decided it. The server holds the limit and does not return it, and it does not record the
 * unassigned share or hard violations on the request, so the screen says so and invents nothing. The kernel supplies the
 * card and its heading.
 */
export const renderGateConnected = (state, requests) => {
  const say = sayFor(state)
  const waiting = requests.filter((item) => item.status === 'awaiting_approval'), decided = requests.filter((item) => item.status !== 'awaiting_approval')
  const group = (id, title, list) => (list.length ? html`<div data-sent-group="${id}"><h3>${say(title)}</h3><ul class="plain stack">${list.map((item) => connectedItem(state, say, item))}</ul></div>` : '')
  return html`<div class="stack" data-gate-screen="connected">
    <p>${say('connected.limitUnread')}</p>
    ${requests.length === 0 ? html`<p class="muted">${say('connected.none')}</p>` : html`${group('waiting', 'connected.waitingTitle', waiting)}${group('decided', 'connected.decidedTitle', decided)}`}
    <p class="small muted">${say('connected.handoffNote')}</p>
    ${definitions(say)}
  </div>`
}
