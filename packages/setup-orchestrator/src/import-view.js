import { html } from '@highered/shared-ui'

const KIND_LABEL = Object.freeze({
  required: 'a required value is empty', bad_date: 'not a valid date', bad_number: 'not a number', bad_email: 'not an email address', bad_value: 'not one of the allowed words', out_of_range: 'below the lowest value allowed',
  duplicate_key: 'the same record appears twice',
  already_staged: 'this record is already waiting in another file',
})
const kindLabel = (code) => KIND_LABEL[code] || String(code).replaceAll('_', ' ')

const rejectLine = (item) => `Row ${item.row}: ${(item.errors || []).map((error) => `${error.column} ${kindLabel(error.code)}`).join('; ')}`

/** Counts by kind, as the platform reports them (never the values). */
export const describeSummary = (summary) => {
  const kinds = Object.entries(summary?.byError || {}).map(([code, count]) => `${count} ${kindLabel(code)}`)
  return `${summary.total} rows: ${summary.accepted} accepted, ${summary.rejected} rejected${kinds.length ? ` (${kinds.join(', ')})` : ''}`
}

/**
 * Loading a college's data: connect, choose what the file holds and the file, check what the platform
 * accepted, and have a second person publish it.
 *
 * `state`: { connected, baseUrl, entities, imports, reconciliation, notice, error, results, busy }
 */
export const renderImportView = (state = {}) => {
  const entities = state.entities || []
  const staged = (state.imports || []).filter((item) => item.status === 'staged')
  const titleOf = (entity) => entities.find((item) => item.entity === entity)?.title || entity
  return html`
    <section class="setup-shell import-shell">
      <header>
        <p class="eyebrow">New customer</p>
        <h1>Load the college's data</h1>
        <p class="muted">A file is checked by the platform and kept unpublished. A different person then publishes it, so no one loads data alone.</p>
      </header>

      ${state.notice ? html`<p class="notice" role="status">${state.notice}</p>` : ''}
      ${state.error ? html`<p class="notice plan-gap" role="alert">${state.error}</p>` : ''}

      <form class="decision-card" data-action="import-connect" autocomplete="off">
        <label>Platform address<input name="baseUrl" type="url" required placeholder="https://platform.college.edu" value="${state.baseUrl || ''}" /></label>
        <label>Your sign-in token<input name="token" type="password" required autocomplete="off" /></label>
        <p class="muted">The token stays in this page until it is closed. It is not saved.</p>
        <button type="submit">${state.connected ? 'Reconnect' : 'Connect'}</button>
      </form>

      ${state.connected ? html`
        <form class="decision-card" data-action="import-stage">
          <label>What is in the file
            <select name="entity" required>
              ${entities.map((item) => html`<option value="${item.entity}">${item.wave}. ${item.title}</option>`)}
            </select>
          </label>
          <label>CSV file<input name="file" type="file" accept=".csv,text/csv" required /></label>
          <p class="muted">Columns the platform expects are listed in the template for each entity. Load earlier entities first: terms, programs and courses, then sections and staff, then students, then enrollments and aid.</p>
          <button type="submit" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Checking' : 'Check and stage'}</button>
        </form>

        ${(state.results || []).map((item) => html`
          <div class="plan-summary" role="status">
            <p><strong>${titleOf(item.entity)}</strong>: ${describeSummary(item.summary)}</p>
            ${(item.rejected || []).slice(0, 10).map((reject) => html`<p class="muted">${rejectLine(reject)}</p>`)}
            ${item.rejectedTruncated || (item.rejected || []).length > 10 ? html`<p class="muted">Only the first rejects are listed.</p>` : ''}
          </div>
        `)}

        <section>
          <h2>Waiting to be published</h2>
          ${staged.length ? staged.map((item) => html`
            <form class="decision-card" data-action="import-decide" data-id="${item.id}">
              <p><strong>${titleOf(item.entity)}</strong> staged by ${item.stagedBy}${item.source ? html` from ${item.source}` : ''}</p>
              <p class="muted">${describeSummary(item.summary)}</p>
              ${item.updatesPublished ? html`<p class="muted">${item.updatesPublished} of the accepted rows replace records that are already published.</p>` : ''}
              <label>What you checked<input name="rationale" required maxlength="500" placeholder="Counts match the registrar's file" /></label>
              ${item.summary.rejected ? html`<label class="check"><input name="acknowledgeRejected" type="checkbox" /> The ${item.summary.rejected} rejected rows will not be loaded</label>` : ''}
              <button type="submit" name="decision" value="publish">Publish</button>
              <button type="submit" name="decision" value="discard">Discard</button>
            </form>
          `) : html`<p class="muted">Nothing is waiting.</p>`}
        </section>

        <section>
          <h2>What has been loaded</h2>
          <table class="plan-table">
            <thead><tr><th>Entity</th><th>Received</th><th>Rejected</th><th>Waiting</th><th>Published</th></tr></thead>
            <tbody>
              ${(state.reconciliation || []).map((row) => html`
                <tr><td>${titleOf(row.entity)}</td><td>${row.received}</td><td>${row.rejected}</td><td>${row.staged}</td><td>${row.publishedRows}</td></tr>
              `)}
            </tbody>
          </table>
          <p class="muted">Published counts records, so a file that updates records already loaded does not add to it. Discarded files are left out of the waiting and rejected counts.</p>
        </section>
      ` : ''}
    </section>
  `
}
