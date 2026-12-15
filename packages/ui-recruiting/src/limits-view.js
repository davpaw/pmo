import { html, raw } from '@highered/shared-ui'
import { pausedNote } from '@highered/ui-kernel'
import { approvalFor } from '@highered/recruiting'
import { audienceOf } from './data.js'
import { CAMPAIGN_MESSAGES, campaignText, codeText, dateOf, numberOf } from './campaign-copy.js'

/**
 * The approver's Targets screen is the approval limit: its unit and ceiling in plain words, who changed it last, how many
 * campaigns fell above and below it in 90 days, what a number would do to today's audiences before it is saved, a
 * confirmation before it is raised, and every kind in one table. The assistant suggests a number from past campaigns; the
 * approver enters or confirms it, and the cap and the audit are the domain's (G-037). Words are in limits-copy.js (G-036).
 */
const DAY = 86_400_000
const activeKind = (state) => state.targetKinds.find((kind) => kind.id === state.activeKindId) ?? state.targetKinds[0]
const limitText = (state, value) => (value === 0 ? campaignText(state, 'limits.valueAlways') : campaignText(state, 'limits.value', { count: value }))

/** The changes made to a kind's limit in this session, newest first. */
export const limitChangesOf = (state, kindId) => (state.limitHistory ?? []).filter((item) => item.kindId === kindId)

/** Campaigns of the kind in the last 90 days, counted above or below its limit (a campaign above it went to the approver). */
export const campaignCounts = (state, kind) => {
  const now = Date.parse(state.now), recent = state.campaigns.filter((item) => item.kindId === kind.id && now - Date.parse(item.createdAt) <= 90 * DAY)
  return { above: recent.filter((item) => item.proposalId).length, below: recent.filter((item) => !item.proposalId).length }
}

/** A number the assistant suggests, from campaigns that were approved unchanged. Null when the past gives nothing to go on. */
export const suggestedLimit = (state, kind) => {
  const approved = state.campaigns.filter((item) => item.kindId === kind.id && state.proposals.find((proposal) => proposal.id === item.proposalId)?.status === 'approved')
  if (!approved.length || kind.limits.autoSendBelow === 0) return null
  const size = Math.max(...approved.map((item) => item.audienceSize)), value = Math.min(kind.limits.autoSendBelow, size + 1)
  return { count: approved.length, size, value, capped: size + 1 > kind.limits.autoSendBelow, useful: value > kind.autoSendBelow }
}

const errorText = (state, item, kind) => {
  const key = `limit.error.${item.code}`
  return Object.hasOwn(CAMPAIGN_MESSAGES['en-US'], key) ? campaignText(state, key, { max: numberOf(state, kind.limits.autoSendBelow) }) : campaignText(state, 'limit.error.OTHER')
}

const tabs = (state) => html`<nav class="row" aria-label="${campaignText(state, 'limits.kinds')}">
  ${state.targetKinds.map((kind) => html`<button type="button" style="max-inline-size:100%;white-space:normal" class="btn ${kind.id === state.activeKindId ? 'btn--primary' : 'btn--quiet'}" data-action="select-target" data-id="${kind.id}" aria-pressed="${kind.id === state.activeKindId}">${kind.label}</button>`)}
</nav>`

const whatIf = (state, kind, value) => {
  const say = (id, values) => campaignText(state, id, values)
  const rows = kind.channels.map((channel) => {
    const size = audienceOf(kind, channel).size
    return { channel, size, now: approvalFor(kind, size).required, next: value === null ? null : approvalFor({ ...kind, autoSendBelow: value }, size).required }
  })
  const outcome = (required) => say(required ? 'whatif.needs' : 'whatif.sends')
  return html`<section class="card" aria-labelledby="whatif-h" data-limit-whatif>
    <h2 id="whatif-h">${say('whatif.title')}</h2>
    ${value === null && html`<p class="muted">${say('whatif.intro')}</p>`}
    <div class="table-wrap" role="region" tabindex="0" aria-label="${say('whatif.caption')}"><table class="data">
      <caption class="sr-only">${say('whatif.caption')}</caption>
      <thead><tr><th scope="col" style="text-align:start">${say('whatif.channel')}</th><th scope="col" style="text-align:start">${say('whatif.size')}</th><th scope="col" style="text-align:start">${say('whatif.now')}</th>${value !== null && html`<th scope="col" style="text-align:start">${say('whatif.next', { value: numberOf(state, value) })}</th>`}</tr></thead>
      <tbody>${rows.map((row) => html`<tr data-channel="${row.channel}"><th scope="row" style="text-align:start">${codeText(state, 'channel', row.channel)}</th><td style="text-align:start">${numberOf(state, row.size)}</td><td style="text-align:start">${outcome(row.now)}</td>${row.next !== null && html`<td style="text-align:start">${outcome(row.next)}</td>`}</tr>`)}</tbody>
    </table></div>
  </section>`
}

const confirmation = (state, kind, pending) => {
  const say = (id, values) => campaignText(state, id, values)
  const freed = kind.channels.filter((channel) => { const size = audienceOf(kind, channel).size; return approvalFor(kind, size).required && !approvalFor({ ...kind, autoSendBelow: pending.value }, size).required }).length
  return html`<section class="card notice notice--warn" role="alertdialog" aria-labelledby="confirm-h" aria-describedby="confirm-body" data-limit-confirm>
    <h2 id="confirm-h">${say('confirm.title', { kind: kind.label })}</h2>
    <p id="confirm-body">${say('confirm.body', { from: numberOf(state, kind.autoSendBelow), to: numberOf(state, pending.value) })}</p>
    <p>${say('confirm.effect', { channels: freed })}</p>
    <p class="muted">${say('confirm.audit')}</p>
    <div class="row"><button type="button" class="btn btn--primary" data-action="confirm-limit">${say('confirm.yes')}</button><button type="button" class="btn btn--quiet" data-action="cancel-limit">${say('confirm.no')}</button></div>
  </section>`
}

const limitForm = (state, kind) => {
  const say = (id, values) => campaignText(state, id, values)
  const max = kind.limits.autoSendBelow, changes = limitChangesOf(state, kind.id)
  const last = changes[0], counts = campaignCounts(state, kind), suggestion = suggestedLimit(state, kind)
  const shown = state.limitPreview?.kindId === kind.id ? state.limitPreview.value : kind.autoSendBelow
  return html`<form class="card" data-form="target-configure" data-id="${kind.id}" data-scope="limit" data-limit-form>
    <h2>${say('limit.title', { kind: kind.label })}</h2>
    <p class="muted">${kind.summary}</p>
    <dl class="impact">
      <div><dt>${say('limit.current')}</dt><dd>${kind.autoSendBelow === 0 ? say('limit.currentAlways') : say('limit.currentValue', { count: kind.autoSendBelow })}</dd></div>
      <div><dt>${say('limit.lastChange')}</dt><dd>${last ? say('limits.change.line', { from: numberOf(state, last.from), to: numberOf(state, last.to), who: last.by, date: dateOf(state, last.at) }) : say('limits.change.none')}</dd></div>
    </dl>
    <div class="fields"><div class="field">
      <label for="t-limit">${say('limit.label')}</label>
      <input id="t-limit" name="autoSendBelow" type="number" inputmode="numeric" min="0" max="${max}" step="1" value="${shown}" aria-describedby="t-limit-help" ${max === 0 ? raw('disabled') : ''} />
    </div></div>
    <p class="small muted" id="t-limit-help">${say('limit.unit')} ${say(max === 0 ? 'limit.maxZero' : 'limit.rule')} ${max > 0 ? say('limit.max', { max: numberOf(state, max) }) : ''}</p>
    ${max > 0 && html`<div class="row"><button type="submit" name="intent" value="save" class="btn btn--primary">${say('limit.save')}</button><button type="submit" name="intent" value="preview" class="btn btn--quiet" formnovalidate>${say('limit.preview')}</button></div>`}
    <section aria-labelledby="history-h" data-limit-history>
      <h3 id="history-h">${say('history.title')}</h3>
      <p>${say('history.below', { count: counts.below })} ${say('history.above', { count: counts.above })}</p>
      <p class="small muted">${say('history.note')}</p>
      ${changes.length ? html`<h4>${say('history.changes')}</h4><ul class="plain">${changes.map((item) => html`<li>${say('history.changeLine', { from: numberOf(state, item.from), to: numberOf(state, item.to), who: item.by, date: dateOf(state, item.at) })}</li>`)}</ul>` : html`<p class="small muted">${say('history.noChanges')}</p>`}
    </section>
    ${max > 0 && html`<section aria-labelledby="suggest-h" data-limit-suggestion>
      <h3 id="suggest-h">${say('suggest.title')}</h3><p class="small muted">${say('suggest.note')}</p>
      ${suggestion?.useful ? html`<p>${say('suggest.value', { size: numberOf(state, suggestion.size), count: suggestion.count, value: numberOf(state, suggestion.value) })}</p><p>${say('suggest.reason', { from: numberOf(state, kind.autoSendBelow), to: numberOf(state, suggestion.value), count: suggestion.count, size: numberOf(state, suggestion.size) })}</p>${suggestion.capped && html`<p class="small muted">${say('suggest.cap', { max: numberOf(state, max) })}</p>`}` : html`<p>${say('suggest.none')}</p>`}
    </section>`}
  </form>`
}

const table = (state) => {
  const say = (id, values) => campaignText(state, id, values)
  return html`<section class="card" aria-labelledby="limits-all-h" data-limit-table>
    <h2 id="limits-all-h">${say('limits.table.caption')}</h2>
    <div class="table-wrap" role="region" tabindex="0" aria-label="${say('limits.table.caption')}"><table class="data" style="min-inline-size:40rem">
      <caption class="sr-only">${say('limits.table.caption')}</caption>
      <thead><tr><th scope="col" style="text-align:start">${say('limits.table.kind')}</th><th scope="col" style="text-align:start">${say('limits.table.limit')}</th><th scope="col" style="text-align:start">${say('limits.table.max')}</th><th scope="col" style="text-align:start">${say('limits.table.approver')}</th><th scope="col" style="text-align:start">${say('limits.table.change')}</th></tr></thead>
      <tbody>${state.targetKinds.map((kind) => { const last = limitChangesOf(state, kind.id)[0]; return html`<tr data-kind="${kind.id}"><th scope="row" style="text-align:start">${kind.approverRole === state.role ? say('limits.table.you', { kind: kind.label }) : kind.label}</th><td style="text-align:start">${limitText(state, kind.autoSendBelow)}</td><td style="text-align:start">${limitText(state, kind.limits.autoSendBelow)}</td><td style="text-align:start">${say(`role.${kind.approverRole}`)}</td><td style="text-align:start">${last ? say('limits.change.line', { from: numberOf(state, last.from), to: numberOf(state, last.to), who: last.by, date: dateOf(state, last.at) }) : say('limits.change.none')}</td></tr>` })}</tbody>
    </table></div>
  </section>`
}

export const renderApprovalLimits = (state) => {
  const say = (id, values) => campaignText(state, id, values)
  const kind = activeKind(state), mine = kind.approverRole === state.role
  const pending = state.limitPending?.kindId === kind.id ? state.limitPending : null
  const preview = state.limitPreview?.kindId === kind.id ? state.limitPreview.value : null
  return html`<section aria-labelledby="targets-h" data-approval-limits>
    <h1 id="targets-h">${say('limits.title')}</h1>
    <p class="muted">${say('limits.intro')}</p>
    ${pausedNote(state)}
    ${tabs(state)}
    ${state.targetErrors.length > 0 && html`<div class="notice notice--warn" role="alert"><ul class="plain">${state.targetErrors.map((item) => html`<li>${errorText(state, item, kind)}</li>`)}</ul></div>`}
    ${pending && confirmation(state, kind, pending)}
    ${mine ? limitForm(state, kind) : html`<div class="card"><h2>${kind.label}</h2><p class="muted">${kind.summary}</p><p>${say('limit.notYours', { kind: kind.label, role: say(`role.${kind.approverRole}`) })}</p></div>`}
    ${whatIf(state, kind, pending ? pending.value : preview)}
    ${table(state)}
  </section>`
}
