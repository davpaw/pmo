import { html, lookupInput, statusPill } from '@highered/shared-ui'
import { pausedNote } from '@highered/ui-kernel'
import { DIMENSIONS, METRIC_SOURCES, describeDefinition, describeSchedule, formatCell, nextOccurrence } from '@highered/reports'
import { METRIC_CHIP, METRIC_OPS, METRIC_TABLES, STATE_CHIP, catalogFor, libraryFor, registryFor, reportsFor } from './data.js'

const errorsOf = (list) => list.length > 0 && html`<div class="notice notice--warn" role="alert"><ul class="plain">${list.map((item) => html`<li>${item}</li>`)}</ul></div>`
const BASIS_TEXT = Object.freeze({ observed: 'observed', modeled: 'modeled', mixed: 'part modeled' })
const uniqueSorted = (items) => [...new Set(items.map((item) => String(item ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b))
const METRIC_ID_SUGGESTIONS = Object.freeze([
  'housing.occupancy_rate',
  'housing.accessible_rooms',
  'incidents.open_count',
  'enrollment.headcount',
])
const metricLookupCatalog = () => {
  const fieldOptions = uniqueSorted(METRIC_TABLES.flatMap((table) => METRIC_SOURCES[table]?.fields || []))
  const numericOptions = uniqueSorted(METRIC_TABLES.flatMap((table) => METRIC_SOURCES[table]?.numeric || []))
  const dimensionOptions = uniqueSorted(Object.keys(DIMENSIONS))
  return {
    fieldOptions,
    numericOptions,
    synonyms: [...dimensionOptions, ...fieldOptions].slice(0, 40),
  }
}

/** A report result as a table. A hidden cell says so; it is never shown as a small number. */
const resultTable = (result) => {
  if (!result.ok) return html`<p class="notice notice--warn">${result.errors.join(' ')}</p>`
  const metrics = result.columns.filter((column) => column.kind === 'metric')
  const dimensions = result.columns.filter((column) => column.kind === 'dimension')
  return html`<div class="table-wrap"><table class="data">
    <caption class="sr-only">${result.title}, counts and rates only</caption>
    <thead><tr>${dimensions.map((column) => html`<th scope="col">${column.label}</th>`)}${metrics.map((column) => html`<th scope="col" class="num">${column.label}</th>`)}</tr></thead>
    <tbody>${result.rows.map((row) => html`<tr>${dimensions.map((column) => html`<td>${row.dims[column.id]}</td>`)}${metrics.map((column) => html`<td class="num">${formatCell(row.values[column.id], column.unit)}${row.basis[column.id] !== 'observed' ? html` <small class="muted">${BASIS_TEXT[row.basis[column.id]]}</small>` : ''}${row.change?.[column.id] !== null && row.change?.[column.id] !== undefined ? html` <small class="muted">(${row.change[column.id] >= 0 ? '+' : ''}${row.change[column.id]})</small>` : ''}</td>`)}</tr>`)}</tbody>
  </table></div>
  <p class="small muted">As of ${result.asOf.slice(0, 10)}${result.stale ? ' · older than the report allows, so agents hold it back' : ''}. Groups under ${result.minCell} are hidden${result.suppressedCells ? ` (${result.suppressedCells} hidden here)` : ''}. No person is named.</p>`
}

const definitionCard = (definition) => html`<ul class="plain">${describeDefinition(definition).map((line) => html`<li>${line}</li>`)}</ul>`

const runLine = (run) => `${run.at.slice(0, 16).replace('T', ' ')} UTC · ${run.trigger} · ${!run.ok ? 'not run' : run.stale ? 'data too old, held back' : run.delivered.length ? `queued for ${run.delivered.length}` : run.met ? 'condition met, held by cooldown' : 'ran, nothing to send'}`

export const renderDesigner = (state) => {
  const design = state.design
  const outcome = design?.outcome
  const problems = outcome?.status === 'refused' ? outcome.refusals.map((item) => item.reason) : outcome?.status === 'needs_review' ? outcome.problems : []
  const catalog = catalogFor(state)
  const preview = outcome?.status === 'ok' ? reportsFor(catalog).run(outcome.definition) : null
  return html`<section aria-labelledby="design-h">
    <h2 id="design-h">Design a report</h2>
    ${pausedNote(state)}
    ${errorsOf(state.reportErrors)}
    <form class="card" data-form="report-design">
      <h3>Describe it</h3>
      <div class="fields">
        <div class="field"><label for="report-question">What should the report show, how often, and when should someone be told?</label>
          <textarea id="report-question" name="question" rows="3" maxlength="500" placeholder="Alert me when housing occupancy by building goes above 95%, checked daily">${design?.question || ''}</textarea></div>
      </div>
      <p class="small muted">The designer sees only the names of ${catalog.metrics.length} governed metrics, never a row. It cannot list or describe a person.</p>
      <button type="submit" class="btn btn--primary">Design</button>
    </form>
    ${problems.length > 0 ? html`<div class="notice notice--warn" role="status"><p><strong>${outcome.status === 'refused' ? 'Not something a report can show.' : 'The draft needs changes.'}</strong></p><ul class="plain">${problems.map((item) => html`<li>${item}</li>`)}</ul></div>` : ''}
    ${outcome?.status === 'ok' ? html`<div class="card" data-design="ok">
      <h3>${outcome.definition.title}</h3>
      <p class="small muted">Drafted by the built-in reader. No model is connected, so AIRouter was not asked; for a ${outcome.kind} report it would be asked for a ${outcome.preferredModel} model.</p>
      ${definitionCard(outcome.definition)}
      ${outcome.warnings.length > 0 ? html`<ul class="plain">${outcome.warnings.map((item) => html`<li class="notice notice--warn">${item}</li>`)}</ul>` : ''}
      <h4>Preview today</h4>
      ${resultTable(preview)}
      <p class="small muted">Saving keeps this definition, not the numbers. Agents re-run it from the definition. A data steward publishes it before they do.</p>
      <button type="button" class="btn btn--primary" data-action="report-send">Save and send to the data steward</button>
    </div>` : ''}
    <div class="card"><h3>What you can build from</h3>
      <ul class="plain">${catalog.metrics.map((item) => html`<li class="row row--between"><span>${item.label}${item.dimensions.length ? html` · by ${item.dimensions.map((id) => catalog.dimensions[id].label.toLowerCase()).join(', ')}` : ''}</span>${item.basis === 'observed' ? '' : statusPill({ label: BASIS_TEXT[item.basis], tone: 'warn' })}</li>`)}</ul>
    </div>
  </section>`
}

export const renderLibrary = (state) => {
  const library = libraryFor(state)
  const reports = library.list()
  const analyst = state.role === 'institutional-research'
  return html`<section aria-labelledby="library-h">
    <h2 id="library-h">Reports</h2>
    ${pausedNote(state)}
    <div class="card">
      <h3>Agents</h3>
      <p class="small muted">Agents re-run every published report from its saved definition: on its schedule, or when its condition is met. No model is used to run a report. Delivery is queued for the GW MCP interface; nothing is sent from here.</p>
      <p class="small">Agent clock: ${state.agentNow ? `${state.agentNow.slice(0, 16).replace('T', ' ')} UTC` : 'not started'}</p>
      <div class="row">
        <button type="button" class="btn" data-action="report-agents-run" data-hours="0">Run agents now</button>
        <button type="button" class="btn" data-action="report-agents-run" data-hours="24">Move on a day and run</button>
      </div>
      ${state.agentLog.length > 0 ? html`<ul class="plain" data-agent-log>${state.agentLog.map((item) => html`<li>${item}</li>`)}</ul>` : html`<p class="small muted">Agents have not run yet.</p>`}
      ${state.outbox.length > 0 ? html`<h4>Queued for delivery</h4><ul class="plain" data-outbox>${state.outbox.map((item) => html`<li><strong>${item.title}</strong> to ${item.to} by ${item.channel} · ${item.reason}${item.alerts.length ? html`<br /><small class="muted">${item.alerts.join('; ')}</small>` : ''}</li>`)}</ul>` : ''}
    </div>
    ${reports.length === 0 ? html`<div class="card"><p class="small muted">No report has been saved yet.</p></div>` : reports.map((report) => {
    const [text, tone] = STATE_CHIP[report.state]
    const published = report.state === 'published'
    const next = published && report.definition.schedule ? nextOccurrence(report.definition.schedule, state.agentNow || report.publishedAt) : null
    const subscribed = library.published().find((item) => item.id === report.id)?.subscribers.some((item) => item.subscriber === state.role)
    return html`<div class="card" data-report="${report.id}">
      <div class="row row--between"><h3>${report.title}</h3>${statusPill({ label: text, tone })}</div>
      <p class="small muted">${report.id} · version ${report.version} · ${report.fingerprint}${report.approvedBy ? html` · published by ${report.approvedBy}` : ''}</p>
      ${definitionCard(report.definition)}
      ${next ? html`<p class="small muted">Next scheduled run: ${next.toISOString().slice(0, 16).replace('T', ' ')} UTC (${describeSchedule(report.definition.schedule)}).</p>` : ''}
      ${published ? resultTable(reportsFor(catalogFor(state)).run(report.definition)) : ''}
      ${published ? html`<div class="row row--between"><span class="small muted">${subscribed ? 'You get this report.' : 'Get this report from the agents.'}</span>${subscribed ? '' : html`<button type="button" class="btn" data-action="report-subscribe" data-id="${report.id}">Send me this report</button>`}</div>` : ''}
      ${analyst && report.state === 'rejected' ? html`<p class="notice notice--warn">Declined${report.decisionNote ? `: ${report.decisionNote}` : ''}. Design it again to change it.</p>` : ''}
      ${library.runs(report.id).length ? html`<h4>Recent runs</h4><ul class="plain">${library.runs(report.id).slice(0, 5).map((run) => html`<li class="small">${runLine(run)}</li>`)}</ul>` : ''}
    </div>`
  })}
  </section>`
}

const field = (id, label, control, hint = '') => html`<div class="field"><label for="${id}">${label}</label>${control}${hint ? html`<span class="small muted">${hint}</span>` : ''}</div>`
const clauseFields = (prefix, legend) => {
  const catalog = metricLookupCatalog()
  return html`<fieldset><legend>${legend}</legend>
  <div class="fields">
    ${field(`metric-${prefix}-field`, 'Field', lookupInput({ id: `metric-${prefix}-field`, name: `${prefix}-field`, maxlength: 40, autocomplete: 'on', options: catalog.fieldOptions, aiPrompt: 'Suggest a valid metric source field name for this report filter.' }), 'Leave blank for no condition.')}
    ${field(`metric-${prefix}-op`, 'Test', html`<select id="metric-${prefix}-op" name="${prefix}-op">${METRIC_OPS.map((op) => html`<option value="${op}">${op}</option>`)}</select>`)}
    ${field(`metric-${prefix}-value`, 'Value', lookupInput({ id: `metric-${prefix}-value`, name: `${prefix}-value`, maxlength: 80, autocomplete: 'on', options: catalog.synonyms, aiPrompt: 'Suggest filter values for the selected metric field.' }), 'Separate several values with commas for in and not_in.')}
  </div>
  </fieldset>`
}

const sourceLine = (table) => {
  const source = METRIC_SOURCES[table]
  return html`<li><strong>${table}</strong> · fields ${[...source.fields, ...source.numeric].join(', ')}${source.numeric.length ? html` · adds up ${source.numeric.join(', ')}` : ''} · splits ${Object.keys(source.dimensions).join(', ') || 'none'}</li>`
}

/** Propose a metric (analyst) and see every proposal with the steward's decision. */
export const renderMetrics = (state) => {
  const registry = registryFor(state)
  const records = registry.list()
  const analyst = state.role === 'institutional-research'
  const added = registry.catalog().metrics.filter((item) => item.governed?.proposalId)
  const catalog = metricLookupCatalog()
  return html`<section aria-labelledby="metrics-h">
    <h2 id="metrics-h">Metrics</h2>
    ${pausedNote(state)}
    ${errorsOf(state.reportErrors)}
    ${analyst ? html`<form class="card" data-form="metric-propose">
      <h3>Propose a metric</h3>
      <p class="small muted">A metric reads one table and counts, adds up or rates it. It cannot reach a name, an id or a contact field. A data steward decides it; you cannot approve your own.</p>
      <div class="fields">
        ${field('metric-id', 'Metric id', lookupInput({ id: 'metric-id', name: 'id', required: true, maxlength: 80, placeholder: 'housing.accessible_rooms', options: METRIC_ID_SUGGESTIONS, aiPrompt: 'Suggest a governed metric id using domain.name format.' }), 'domain.name, in lower case.')}
        ${field('metric-label', 'Label', lookupInput({ id: 'metric-label', name: 'label', required: true, maxlength: 80, options: ['Accessible rooms', 'Occupancy rate', 'Enrollment headcount', 'Open incidents'], aiPrompt: 'Suggest a concise metric label for the proposed id.' }))}
        ${field('metric-measure', 'How to total', html`<select id="metric-measure" name="measure"><option value="count">Count rows</option><option value="sum">Add up a number field</option><option value="ratio">Rate of rows meeting a condition</option></select>`)}
        ${field('metric-table', 'Table', html`<select id="metric-table" name="table">${METRIC_TABLES.map((table) => html`<option value="${table}">${table}</option>`)}</select>`)}
        ${field('metric-valueField', 'Number field to add up', lookupInput({ id: 'metric-valueField', name: 'valueField', maxlength: 40, options: catalog.numericOptions, aiPrompt: 'Suggest a numeric source field that can be summed.' }), 'Only for adding up.')}
      </div>
      ${clauseFields('where', 'Only rows where')}
      ${clauseFields('numerator', 'Counts toward the rate when (rates only)')}
      <fieldset><legend>Split by (at most two)</legend>
        <div class="row">${Object.entries(DIMENSIONS).map(([id, item]) => html`<label class="small"><input type="checkbox" name="dimensions" value="${id}" /> ${item.label}</label>`)}</div>
      </fieldset>
      <div class="fields">
        ${field('metric-synonyms', 'Other words for it', lookupInput({ id: 'metric-synonyms', name: 'synonyms', maxlength: 200, options: catalog.synonyms, aiPrompt: 'Suggest comma-separated synonyms users might use for this metric.' }), 'Separate with commas.')}
        ${field('metric-rationale', 'Why it is needed', html`<textarea id="metric-rationale" name="rationale" rows="3" maxlength="500" required></textarea>`)}
      </div>
      <button type="submit" class="btn btn--primary">Send to the data steward</button>
    </form>
    <div class="card"><h3>What a metric can read</h3><ul class="plain">${METRIC_TABLES.map(sourceLine)}</ul></div>` : html`<p class="notice" role="status">Only an analyst proposes a metric. You decide it in the inbox, with a reason, and you cannot decide one you proposed.</p>`}
    ${records.length === 0 ? html`<div class="card"><p class="small muted">No metric has been proposed yet.</p></div>` : records.map((record) => {
    const [text, tone] = METRIC_CHIP[record.state]
    return html`<div class="card" data-metric="${record.id}">
      <div class="row row--between"><h3>${record.proposal.label}</h3>${statusPill({ label: text, tone })}</div>
      <p class="small muted">${record.id} · ${record.proposal.id} · reads ${record.proposal.source.table} · proposed by ${record.proposer}</p>
      <p class="small">${record.proposal.rationale}</p>
      ${record.decidedBy ? html`<p class="small ${record.state === 'rejected' ? 'notice notice--warn' : 'muted'}">${record.state === 'approved' ? 'Approved' : 'Declined'} by ${record.decidedBy}${record.decisionNote ? `: ${record.decisionNote}` : ''}.</p>` : html`<p class="small muted">Waiting for a data steward. ${record.proposer} cannot decide it.</p>`}
    </div>`
  })}
    ${added.length > 0 ? html`<div class="card"><h3>Added to the catalog</h3><ul class="plain">${added.map((item) => html`<li>${item.label} · ${item.id} · from ${item.governed.proposalId}, approved by ${item.governed.approvedBy}</li>`)}</ul></div>` : ''}
  </section>`
}
