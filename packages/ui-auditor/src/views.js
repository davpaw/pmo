import { html, raw, statusPill } from '@highered/shared-ui'
import { LEDGER_FILTERS, filterLedger, pausedNote, when } from '@highered/ui-kernel'
import { RETENTION } from './data.js'

const number = (value) => new Intl.NumberFormat('en-US').format(value)
const isDegraded = (state) => state.platform.mode === 'degraded'

const shortHash = (hash) => `${hash.slice(0, 8)}…`

const integrityChip = (state) => {
  if (!state.verification) return statusPill({ label: 'Not verified yet', tone: 'neutral' })
  return state.verification.ok ? statusPill({ label: 'Chain intact', tone: 'ok' }) : statusPill({ label: `Chain broken at entry ${state.verification.brokenAt}`, tone: 'danger' })
}

export const renderAudit = (state) => {
  const entries = filterLedger(state.ledger, state.auditFilter).slice().reverse()
  const access = state.ledger.filter((entry) => entry.action.startsWith('access.'))
  const denials = access.filter((entry) => entry.action === 'access.denied').length
  const preview = state.retentionPreview
  const verifiedAt = state.verification ? when(state.verification.at) : 'Never'
  return html`<div class="stack">
    <header class="page-head"><div><h1>Audit</h1>
      <p class="muted">Read-only. You see summaries of what happened, never the contents of student records.</p></div></header>
    ${pausedNote(state)}
    <section class="card" aria-labelledby="integrity-title">
      <div class="row row--between"><h2 id="integrity-title">Ledger integrity</h2>${integrityChip(state)}</div>
      <dl class="stats">
        <div class="stat ${isDegraded(state) ? 'stat--danger' : 'stat--ok'}"><dt>Platform</dt><dd>${isDegraded(state) ? 'Paused' : 'Normal'}</dd></div>
        <div class="stat"><dt>Entries</dt><dd>${state.ledger.length}</dd></div>
        <div class="stat"><dt>Last verified</dt><dd style="font-size:1rem">${verifiedAt}</dd></div>
        <div class="stat"><dt>Chain head</dt><dd class="mono">${state.verification?.head ? shortHash(state.verification.head) : 'Unknown'}</dd></div>
      </dl>
      <div class="row"><button type="button" class="btn btn--primary" data-action="verify-ledger">Verify chain</button>
        <span class="muted">Recomputes every entry’s fingerprint and checks it links to the one before.</span></div>
    </section>
    <section class="card" aria-labelledby="ledger-title">
      <div class="row row--between"><h2 id="ledger-title">Ledger</h2>
        <div class="field"><label for="audit-filter">Show</label>
          <select id="audit-filter" data-change="audit-filter">${LEDGER_FILTERS.map((filter) => html`<option value="${filter}" ${state.auditFilter === filter ? raw('selected') : ''}>${filter === 'all' ? 'Everything' : filter}</option>`)}</select></div></div>
      <div class="table-wrap"><table class="data">
        <caption class="sr-only">Audit ledger, newest first</caption>
        <thead><tr><th scope="col">#</th><th scope="col">When</th><th scope="col">Who</th><th scope="col">Action</th><th scope="col">What happened</th><th scope="col">Fingerprint</th></tr></thead>
        <tbody>
          ${entries.map((entry) => html`<tr class="${isDegraded(state) && entry.seq === state.platform.brokenAt ? 'is-broken' : ''}">
            <td>${entry.seq}</td><td>${when(entry.at)}</td><td>${entry.actor}</td><td>${entry.action}</td>
            <td>${entry.restricted ? html`${statusPill({ label: 'Restricted', tone: 'warn' })} Details withheld for your role.` : entry.summary}</td>
            <td class="mono">${shortHash(entry.hash)}</td></tr>`)}
        </tbody></table></div>
    </section>
    <section class="card" aria-labelledby="access-title">
      <h2 id="access-title">Access review</h2>
      <dl class="stats">
        <div class="stat"><dt>Access events</dt><dd>${access.length}</dd></div>
        <div class="stat ${denials ? 'stat--warn' : ''}"><dt>Denied</dt><dd>${denials}</dd></div>
      </dl>
      <p class="notice">Every opening of a student record needs a reason, and the student can see it. Health records are in a restricted workspace and are never shown here.</p>
    </section>
    <section class="card" aria-labelledby="ret-title">
      <h2 id="ret-title">Retention</h2>
      <div class="table-wrap"><table class="data">
        <caption class="sr-only">Retention rules by dataset</caption>
        <thead><tr><th scope="col">Dataset</th><th scope="col">Kept for</th><th scope="col" class="num">Records</th><th scope="col" class="num">Due to expire</th></tr></thead>
        <tbody>${RETENTION.map((item) => {
          const due = preview?.items.find((entry) => entry.id === item.id)
          return html`<tr><td><strong>${item.dataset}</strong><small>${item.note}</small></td><td>${item.keep}</td>
            <td class="num">${item.restricted ? statusPill({ label: 'Restricted', tone: 'warn' }) : number(item.records)}</td>
            <td class="num">${!due ? '–' : due.restricted ? 'Not visible' : number(due.expiring)}</td></tr>`
        })}</tbody></table></div>
      <div class="row"><button type="button" class="btn" data-action="preview-retention">Preview expiry</button>
        <span class="muted">${preview ? `Previewed ${when(preview.at)}. Nothing was deleted.` : 'A preview only counts records. It never deletes.'}</span></div>
    </section>
  </div>`
}

