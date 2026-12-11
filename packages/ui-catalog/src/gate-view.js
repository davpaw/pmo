import { createFormatters, html, statusPill } from '@highered/shared-ui'
import { pausedNote } from '@highered/ui-kernel'
import { PUBLICATION_CEILINGS } from '@highered/catalog'
import { catalogData, releaseStatus } from './data.js'
import { gateMessage, plainOf } from './gate-copy.js'

/** One draft measured against the gate: the numbers the rules compare, from the catalog records. */
export const draftAgainstGate = (state, release) => {
  const gate = catalogData().publicationGate(release.id, state.publicationRules)
  const published = gate.publishedRelease ? catalogData().releases().find((item) => item.id === gate.publishedRelease) : null
  const lost = published ? Math.max(0, published.courseCount - release.courseCount) : 0
  const dropPct = published ? (lost / published.courseCount) * 100 : 0
  return {
    release, gate, published, lost, total: published?.courseCount ?? 0, dropPct,
    conflictsOk: gate.openConflicts <= state.publicationRules.maxOpenConflicts,
    dropOk: !published || dropPct <= state.publicationRules.maxCourseDropPct,
  }
}

/** The latest change to the gate, from the ledger: when and by whom. */
const lastChange = (state) => [...(state.ledger ?? [])].reverse().find((entry) => entry.action === 'policy.publication_gate_changed') ?? null

export const renderPublicationRules = (state) => {
  const m = (id, values) => gateMessage(state, id, values)
  const format = createFormatters(state.preferences)
  const n = (value) => plainOf(format.number(value))
  const pct = (value) => plainOf(format.number(value / 100, { style: 'percent', maximumFractionDigits: 1 }))
  const rules = state.publicationRules
  const registrar = state.role === 'registrar'
  const manager = state.role === 'catalog-manager'
  const change = lastChange(state)
  const drafts = catalogData().releases().filter((release) => releaseStatus(state, release) === 'draft').map((release) => draftAgainstGate(state, release))
  const failing = drafts.find((item) => !item.conflictsOk || !item.dropOk)
  const asked = failing && (state.gateExceptions ?? []).find((item) => item.releaseId === failing.release.id)
  const lastLine = change ? m('lastSet.changed', { date: plainOf(format.date(change.at)), actor: change.actor }) : m('lastSet.default')
  const result = (ok) => statusPill({ label: m(ok ? 'status.pass' : 'status.fail'), tone: ok ? 'ok' : 'warn' })
  return html`<section aria-labelledby="gate-h">
    <h2 id="gate-h">${m('title')}</h2>
    ${pausedNote(state)}
    ${state.publicationRuleErrors.length > 0 && html`<div class="notice notice--warn" role="alert"><ul class="plain">${state.publicationRuleErrors.map((item) => html`<li>${item}</li>`)}</ul></div>`}
    ${registrar ? html`<form class="card" data-form="publication-rules">
        <h3>${m('registrar.heading')}</h3>
        <div class="fields">
          <div class="field"><label for="rule-conflicts">${m('registrar.conflicts')}</label>
            <input id="rule-conflicts" name="maxOpenConflicts" type="number" min="0" max="${PUBLICATION_CEILINGS.maxOpenConflicts}" step="1" value="${rules.maxOpenConflicts}" /></div>
          <div class="field"><label for="rule-drop">${m('registrar.drop')}</label>
            <input id="rule-drop" name="maxCourseDropPct" type="number" min="0" max="${PUBLICATION_CEILINGS.maxCourseDropPct}" step="1" value="${rules.maxCourseDropPct}" /></div>
        </div>
        <p class="small muted">${m('registrar.help', { conflicts: n(PUBLICATION_CEILINGS.maxOpenConflicts), drop: pct(PUBLICATION_CEILINGS.maxCourseDropPct) })}</p>
        <p class="small muted">${lastLine}</p>
        <button type="submit" class="btn btn--primary">${m('registrar.save')}</button>
      </form>`
      : html`<div class="card">
        <h3>${m('manager.heading')}</h3>
        <p>${m('manager.rule', { conflicts: n(rules.maxOpenConflicts), drop: pct(rules.maxCourseDropPct) })}</p>
        <p class="small muted">${m('manager.readonly')}</p>
        <p class="small muted">${lastLine}</p>
      </div>
      <div class="card" aria-labelledby="gate-status-h">
        <h3 id="gate-status-h">${m('status.heading')}</h3>
        ${drafts.length === 0 ? html`<p class="small muted">${m('status.none')}</p>` : html`<ul class="plain">${drafts.map((item) => html`<li data-draft="${item.release.id}"><strong>${m('status.draft', { id: item.release.id })}</strong>
          <ul class="plain">
            <li class="row row--between"><span>${m('status.conflicts', { found: n(item.gate.openConflicts), allowed: n(rules.maxOpenConflicts) })}</span>${result(item.conflictsOk)}
              ${!item.conflictsOk && html`<button type="button" class="btn" data-action="navigate" data-route="source-review">${m('status.fixConflicts')}</button>`}</li>
            <li class="row row--between"><span>${item.published ? m('status.drop', { lost: n(item.lost), total: n(item.total), pct: pct(item.dropPct), allowed: pct(rules.maxCourseDropPct) }) : m('status.noPublished')}</span>${result(item.dropOk)}
              ${!item.dropOk && html`<button type="button" class="btn" data-action="navigate" data-route="releases">${m('status.fixDrop')}</button>`}</li>
          </ul>
          ${item.conflictsOk && item.dropOk && html`<p class="small muted">${m('status.ready')}</p>`}</li>`)}</ul>`}
      </div>
      ${manager && failing ? (asked
        ? html`<div class="card"><p role="status">${m('exception.sent', { id: failing.release.id })}</p></div>`
        : html`<form class="card" data-form="gate-exception" data-id="${failing.release.id}">
          <h3>${m('exception.heading')}</h3>
          <p class="small muted">${m('exception.help')}</p>
          <label for="gate-exception-note">${m('exception.label')}</label>
          <textarea id="gate-exception-note" name="note" required rows="4" maxlength="500">${plainOf(m('exception.draft', { id: failing.release.id, found: n(failing.gate.openConflicts), allowed: n(rules.maxOpenConflicts), lost: n(failing.lost), total: n(failing.total), pct: pct(failing.dropPct), allowedPct: pct(rules.maxCourseDropPct) }))}</textarea>
          <label><input type="checkbox" name="confirm" value="yes" required /> ${m('exception.confirm')}</label>
          <button type="submit" class="btn btn--primary">${m('exception.send')}</button>
        </form>`) : ''}`}
  </section>`
}
