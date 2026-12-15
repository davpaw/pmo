import { createFormatters, html, statusPill } from '@highered/shared-ui'
import { pausedNote } from '@highered/ui-kernel'
import { PUBLICATION_CEILINGS } from '@highered/catalog'
import { catalogData, gateOf, releaseStatus } from './data.js'
import { gateMessage, plainOf } from './gate-copy.js'

/** One draft measured against the gate: the numbers the rules compare, from the catalog records. */
export const draftAgainstGate = (state, release) => {
  const gate = gateOf(state, release.id)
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
  const check = state.gateCheck
  const typed = (key) => check?.values?.[key] ?? String(rules[key])
  const problem = (key) => check?.errors?.[key]
  const ceilings = { conflicts: PUBLICATION_CEILINGS.maxOpenConflicts, drop: PUBLICATION_CEILINGS.maxCourseDropPct }
  const reason = (key) => problem(key) === 'whole' ? m('error.whole')
    : key === 'maxOpenConflicts' ? m('error.ceilingConflicts', { value: n(Number(typed(key))), max: n(ceilings.conflicts) })
      : m('error.ceilingDrop', { value: pct(Number(typed(key))), max: pct(ceilings.drop) })
  const candidate = check && Object.keys(check.errors).length === 0 ? { conflicts: Number(check.values.maxOpenConflicts), drop: Number(check.values.maxCourseDropPct) } : null
  const nowBlocked = drafts.filter((item) => !item.conflictsOk || !item.dropOk)
  const proposed = failing && !failing.conflictsOk ? failing : null
  const proposal = proposed && proposed.gate.openConflicts <= ceilings.conflicts ? proposed.gate.openConflicts : null
  const field = (id, key, labelId, rangeId, max) => html`<div class="field"><label for="${id}">${m(labelId)}</label>
    <input id="${id}" name="${key}" type="number" inputmode="numeric" min="0" max="${max}" step="1" value="${typed(key)}" aria-describedby="${problem(key) ? `${id}-range ${id}-error` : `${id}-range`}" aria-invalid="${problem(key) ? 'true' : 'false'}" />
    <p class="small muted" id="${id}-range">${m(rangeId, { max: n(max) })}</p>
    ${problem(key) && html`<p class="notice notice--warn" id="${id}-error" role="alert" data-error="${key}">${reason(key)}</p>`}</div>`
  const history = state.publicationGateHistory ?? []
  return html`<section aria-labelledby="gate-h">
    <h1 id="gate-h">${m('title')}</h1>
    ${pausedNote(state)}
    <div class="card" data-gate-current>
      <h2>${m('current.heading')}</h2>
      <p>${m('current.rule', { conflicts: n(rules.maxOpenConflicts), drop: pct(rules.maxCourseDropPct) })}</p>
      <p class="small muted">${lastLine}</p>
      <p class="small" data-define-conflict>${m('define.conflict')}</p>
      <p class="small muted">${m('define.over')}</p>
    </div>
    ${registrar ? html`<form class="card" data-form="publication-rules" novalidate>
        <h2>${m('registrar.heading')}</h2>
        <div class="fields">
          ${field('rule-conflicts', 'maxOpenConflicts', 'registrar.conflicts', 'registrar.range.conflicts', ceilings.conflicts)}
          ${field('rule-drop', 'maxCourseDropPct', 'registrar.drop', 'registrar.range.drop', ceilings.drop)}
        </div>
        <p class="small muted">${m('registrar.ceiling', { conflicts: n(ceilings.conflicts), drop: pct(ceilings.drop) })}</p>
        <p class="small muted" id="rule-ceiling-note">${m('registrar.applies')}</p>
        <label><input type="checkbox" name="confirm" value="yes" required aria-invalid="${check?.confirmMissing ? 'true' : 'false'}" aria-describedby="${check?.confirmMissing ? 'rule-confirm-error' : 'rule-ceiling-note'}" /> ${m('registrar.confirm')}</label>
        ${check?.confirmMissing && html`<p class="notice notice--warn" id="rule-confirm-error" role="alert" data-error="confirm">${m('error.confirm')}</p>`}
        <p><button type="submit" class="btn" name="intent" value="check">${m('registrar.check')}</button>
        <button type="submit" class="btn btn--primary" name="intent" value="save">${m('registrar.save')}</button></p>
      </form>
      <div class="card" data-gate-preview aria-live="polite">
        <h2>${m('preview.heading')}</h2>
        ${drafts.length === 0 ? html`<p class="small muted">${m('preview.none')}</p>` : html`
          <p data-held>${m('preview.held', { blocked: nowBlocked.length, courses: nowBlocked.reduce((total, item) => total + item.release.courseCount, 0) })}</p>
          ${candidate ? html`<ul class="plain">${drafts.map((item) => {
            const passes = item.gate.openConflicts <= candidate.conflicts && (!item.published || item.dropPct <= candidate.drop)
            return html`<li data-preview="${item.release.id}">${m(passes ? 'preview.passes' : 'preview.blocked', { id: item.release.id, found: item.gate.openConflicts, lost: n(item.lost), total: n(item.total), pct: pct(item.dropPct), conflicts: n(candidate.conflicts), drop: pct(candidate.drop) })}</li>`
          })}</ul>
          <p class="small muted">${m('preview.source', { releases: [...new Set(drafts.flatMap((item) => [item.release.id, item.published?.id].filter(Boolean)))].join(', ') })}</p>
          <p class="small muted">${m('preview.unsaved')}</p>` : html`<p class="small muted">${m('preview.prompt')}</p>`}
          ${proposed && html`<div data-assistant-proposal>
            <p>${proposal === null ? m('preview.noProposal', { max: n(ceilings.conflicts), id: proposed.release.id }) : m('preview.proposal', { value: n(proposal), id: proposed.release.id })}</p>
            ${proposal !== null && html`<form data-form="gate-use-proposal">
              <input type="hidden" name="maxOpenConflicts" value="${proposal}" />
              <input type="hidden" name="maxCourseDropPct" value="${typed('maxCourseDropPct')}" />
              <button type="submit" class="btn">${m('preview.use')}</button>
            </form>`}
          </div>`}`}
      </div>`
      : html`<div class="card">
        <h2>${m('manager.heading')}</h2>
        <p class="small muted">${m('manager.readonly')}</p>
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

    <div class="card" data-gate-history>
      <h2>${m('history.heading')}</h2>
      ${history.length === 0 ? html`<p class="small muted">${m('history.none')}</p>` : html`<ul class="plain">${history.map((item) => html`<li>${m('history.entry', { date: plainOf(format.date(item.at)), actor: item.by, conflicts: n(item.maxOpenConflicts), drop: pct(item.maxCourseDropPct) })}</li>`)}</ul>`}
    </div>
  </section>`
}
