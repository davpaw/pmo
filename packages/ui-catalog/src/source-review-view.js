import { createFormatters, html } from '@highered/shared-ui'
import { pausedNote } from '@highered/ui-kernel'
import { catalogData, conflictDecision, isConflictOpen } from './data.js'
import { conflictRow } from './releases-view.js'
import { SOURCE_REVIEW_MESSAGES, reviewMessage } from './source-review-copy.js'
import { plainOf } from './gate-copy.js'

/** A credit value this high for one course is flagged for a second look. It is a prompt, never a decision. */
export const UNUSUAL_CREDITS = 8

const REGISTRAR = 'Registrar import'
const DEPARTMENT = 'Department submission'
const gapOf = (row) => { const list = row.values.map((value) => Number(value.value)); return list.every(Number.isFinite) ? Math.abs(Math.max(...list) - Math.min(...list)) : null }

/** The assistant's draft for one conflict, from the two held values only: a proposed source, the size of the gap, and a possible typo. It decides nothing. */
export const proposalFor = (row) => {
  const proposed = row.values.find((value) => value.source === REGISTRAR) ?? row.values[0]
  const typo = row.field === 'credits' ? row.values.find((value) => Number(value.value) >= UNUSUAL_CREDITS) ?? null : null
  return { proposed, gap: gapOf(row), typo }
}

/** Waiting conflicts that share a field and the same gap between the sources: the identical patterns a bulk decision may cover. */
export const bulkGroups = (rows) => {
  const groups = new Map()
  for (const row of rows) {
    const gap = gapOf(row)
    if (gap === null) continue
    const key = `${row.field}|${gap}`
    groups.set(key, { field: row.field, gap, rows: [...(groups.get(key)?.rows ?? []), row] })
  }
  return [...groups.values()].filter((group) => group.rows.length >= 2)
}

export const renderSourceReview = (state) => {
  const m = (id, values) => reviewMessage(state, id, values)
  const format = createFormatters(state.preferences)
  const n = (value) => plainOf(format.number(value))
  const english = SOURCE_REVIEW_MESSAGES['en-US']
  const named = (prefix, value) => (`${prefix}.${value}` in english ? plainOf(m(`${prefix}.${value}`)) : String(value))
  const mine = state.role === 'catalog-manager'
  const all = catalogData().conflicts({ status: 'review-required' }).map(conflictRow)
  const waiting = all.filter((row) => !conflictDecision(state, row.id))
  const openCount = all.filter((row) => isConflictOpen(state, row)).length
  const decisions = state.sourceDecisions ?? []
  const selected = waiting.find((row) => row.id === state.reviewConflictId) ?? waiting[0] ?? null
  const courseOf = (row) => (row.title ? `${row.code} ${row.title}` : row.code)
  const valueOf = (row, source) => n(row.values.find((value) => value.source === source)?.value)
  const groups = bulkGroups(waiting)
  const courseById = new Map(all.map((row) => [row.id, row]))
  const sources = (row) => row.values.map((value) => value.source)

  const compare = (row) => {
    const proposal = proposalFor(row)
    const field = named('field', row.field)
    const course = courseOf(row)
    const difference = n(proposal.gap ?? 0)
    const reasonApprove = plainOf(m('assist.reasonApprove', { source: named('source', proposal.proposed.source), value: n(proposal.proposed.value), course, difference }))
    const reasonSendBack = plainOf(m('assist.reasonSendBack', { field, course, difference }))
    return html`<section class="card" data-compare="${row.id}" aria-labelledby="compare-h">
      <h2 id="compare-h">${m('compare.heading', { course })}</h2>
      <div class="table-wrap"><table>
        <caption class="small muted">${m('compare.caption', { course })}</caption>
        <thead><tr><th scope="col">${m('compare.field')}</th>${row.values.map((value) => html`<th scope="col" data-source="${value.source}">${named('source', value.source)}</th>`)}</tr></thead>
        <tbody><tr><th scope="row">${field}</th>${row.values.map((value) => html`<td>${n(value.value)}</td>`)}</tr></tbody>
      </table></div>
      <ul class="plain">${row.values.map((value) => html`<li class="small muted">${m('compare.uses', { source: named('source', value.source), value: n(value.value), field, course })}</li>`)}</ul>
      <div data-assistant-proposal>
        <h3>${m('assist.heading')}</h3>
        <p class="small muted">${m('assist.draft')}</p>
        <p>${m('assist.proposal', { source: named('source', proposal.proposed.source), value: n(proposal.proposed.value) })}</p>
        ${proposal.gap !== null && html`<p class="small">${m('assist.evidence', { difference })}</p>`}
        ${proposal.typo && html`<p class="notice notice--warn" role="status">${m('assist.typo', { value: n(proposal.typo.value) })}</p>`}
        <p class="small muted">${m('assist.sendBack', { reason: reasonSendBack })}</p>
      </div>
      ${mine ? html`<form data-form="source-decision" data-id="${row.id}">
        <h3>${m('decide.heading')}</h3>
        <input type="hidden" name="conflict" value="${row.id}" />
        <fieldset>
          <legend>${m('decide.choice')}</legend>
          ${sources(row).map((source) => html`<label><input type="radio" name="choice" value="approve:${source}" required /> ${m('decide.approve', { source: named('source', source), value: valueOf(row, source) })}</label><br />`)}
          <label><input type="radio" name="choice" value="send-back" required /> ${m('decide.sendBack')}</label>
        </fieldset>
        <div class="field"><label for="decide-reason-${row.id}">${m('decide.reason')}</label>
          <textarea id="decide-reason-${row.id}" name="reason" required rows="3" maxlength="500">${reasonApprove}</textarea></div>
        <label><input type="checkbox" name="confirm" value="yes" required /> ${m('decide.confirm')}</label>
        <button type="submit" class="btn btn--primary">${m('decide.submit')}</button>
      </form>` : html`<p class="small muted">${m('viewOnly')}</p>`}
    </section>`
  }

  return html`<section aria-labelledby="review-h" data-source-review>
    <h1 id="review-h">${m('title')}</h1>
    ${pausedNote(state)}
    <p>${m('intro')}</p>
    <p><button type="button" class="btn" data-action="navigate" data-route="releases">${m(openCount === 0 ? 'back.clear' : 'back.blocked', { count: openCount })}</button></p>
    <div class="card" data-queue>
      <h2>${m('queue.heading')}</h2>
      <p data-queue-count>${m('queue.count', { count: waiting.length })}${decisions.length > 0 && html` ${m('queue.decided', { count: decisions.length })}`}</p>
      <p class="small muted">${m('queue.dates')}</p>
      <ul class="plain">${waiting.map((row) => html`<li data-conflict="${row.id}">
        <strong>${row.code}</strong>${row.title && html` · ${row.title}`}<br />
        <span>${m('queue.values', { field: named('field', row.field), registrar: `${named('source', REGISTRAR)} ${valueOf(row, REGISTRAR)}`, department: `${named('source', DEPARTMENT)} ${valueOf(row, DEPARTMENT)}` })}</span><br />
        ${selected?.id === row.id ? html`<span class="small muted" aria-current="true">${m('queue.selected')}</span>`
          : html`<button type="button" class="btn" data-action="review-conflict" data-id="${row.id}" aria-label="${plainOf(m('queue.compareFor', { course: courseOf(row) }))}">${m('queue.compare')}</button>`}
      </li>`)}</ul>
    </div>
    ${selected ? compare(selected) : html`<p class="small muted">${m('compare.none')}</p>`}
    ${mine && groups.map((group) => html`<form class="card" data-form="source-decision" data-bulk="${group.field}|${group.gap}" aria-labelledby="bulk-h-${group.field}">
      <h2 id="bulk-h-${group.field}">${m('bulk.heading')}</h2>
      <p class="small muted">${m('bulk.help', { count: group.rows.length, field: named('field', group.field), difference: n(group.gap), courses: group.rows.map((row) => row.code).join(', ') })}</p>
      ${group.rows.map((row) => html`<input type="hidden" name="conflict" value="${row.id}" />`)}
      <fieldset>
        <legend>${m('decide.choice')}</legend>
        ${sources(group.rows[0]).map((source) => html`<label><input type="radio" name="choice" value="approve:${source}" required /> ${m('bulk.approve', { source: named('source', source) })}</label><br />`)}
        <label><input type="radio" name="choice" value="send-back" required /> ${m('bulk.sendBack')}</label>
      </fieldset>
      <div class="field"><label for="bulk-reason-${group.field}">${m('bulk.reason')}</label>
        <textarea id="bulk-reason-${group.field}" name="reason" required rows="3" maxlength="500"></textarea></div>
      <label><input type="checkbox" name="confirm" value="yes" required /> ${m('bulk.confirm')}</label>
      <button type="submit" class="btn btn--primary">${m('bulk.submit', { count: group.rows.length })}</button>
    </form>`)}
    <div class="card" data-decided>
      <h2>${m('decided.heading')}</h2>
      ${decisions.length === 0 ? html`<p class="small muted">${m('decided.none')}</p>` : html`<ul class="plain">${decisions.map((item) => {
        const row = courseById.get(item.conflictId)
        const shared = { course: row ? courseOf(row) : item.courseId, date: plainOf(format.date(item.at)), person: item.by, reason: item.reason }
        return html`<li data-decision="${item.conflictId}">${item.decision === 'approve'
          ? m('decided.approved', { ...shared, source: named('source', item.source), value: n(item.value), field: named('field', item.field) })
          : m('decided.sentBack', shared)}</li>`
      })}</ul>`}
    </div>
  </section>`
}
