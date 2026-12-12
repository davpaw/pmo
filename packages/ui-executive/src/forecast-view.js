import { html, statusPill } from '@highered/shared-ui'

/**
 * The executive's enrollment aggregates as a designed view: one headline figure for the latest term with its change from the
 * term before, a small trend line, and the table of every term and metric. The figures are exactly the server's numbers, only
 * formatted; a suppressed or missing value stays hidden and is never estimated, and each figure keeps its reported basis.
 * Existing classes only (card, grid, stat, chip, data), so every colour is a token.
 */
const BASIS = ['observed', 'modeled']

const SEASON = { winter: 0, spring: 1, summer: 2, fall: 3, autumn: 3 }
/** Terms named year-season sort by calendar (2026-spring before 2026-fall); any other naming keeps the server's order. */
const termKey = (term) => {
  const match = /^(\d{4})[-\s]?(winter|spring|summer|fall|autumn)$/i.exec(term)
  return match ? Number(match[1]) * 10 + SEASON[match[2].toLowerCase()] : null
}
const inCalendarOrder = (rows) => {
  const keys = rows.map((row) => termKey(row.term))
  return keys.every((key) => key !== null) ? rows.map((row, index) => ({ row, key: keys[index], index })).sort((a, b) => a.key - b.key || a.index - b.index).map((item) => item.row) : rows
}

/** The metric columns and rows of the server's aggregate, with each cell either a number or hidden. */
export const forecastModel = (body) => {
  const data = body?.data ?? body ?? {}
  const columns = (Array.isArray(data.columns) ? data.columns : []).filter((column) => column?.kind === 'metric')
  const rows = inCalendarOrder((Array.isArray(data.rows) ? data.rows : []).map((row) => ({
    term: typeof row?.dims?.term === 'string' ? row.dims.term : '',
    cells: columns.map((column) => {
      const value = row?.values?.[column.id]
      const hidden = row?.suppressed?.[column.id] || typeof value !== 'number' || !Number.isFinite(value)
      return { id: column.id, label: column.label || column.id, value: hidden ? null : value, basis: BASIS.includes(row?.basis?.[column.id]) ? row.basis[column.id] : 'unknown' }
    }),
  })))
  return { title: data.title, asOf: data.asOf, stale: data.stale, columns, rows }
}

const sparkline = (points, label) => {
  if (points.length < 2) return ''
  const values = points.map((point) => point.value)
  const low = Math.min(...values), high = Math.max(...values), span = high - low || 1
  const x = (index) => (points.length === 1 ? 50 : (index / (points.length - 1)) * 100)
  const y = (value) => 26 - ((value - low) / span) * 22
  const line = points.map((point, index) => `${x(index).toFixed(1)},${y(point.value).toFixed(1)}`).join(' ')
  const last = points.at(-1)
  return html`<svg viewBox="0 0 100 30" width="100%" height="48" role="img" aria-label="${label}" preserveAspectRatio="none"><polyline points="${line}" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke" /><circle cx="${x(points.length - 1).toFixed(1)}" cy="${y(last.value).toFixed(1)}" r="1.8" fill="currentColor" /></svg>`
}

export const renderForecast = (body, state, t) => {
  const locale = state.preferences?.locale
  const number = new Intl.NumberFormat(locale)
  const signed = new Intl.NumberFormat(locale, { signDisplay: 'exceptZero' })
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' })
  const model = forecastModel(body)
  const basisLabel = (basis) => t[`basis_${basis}`] || t.basis_unknown
  const primary = model.columns[0]
  const series = primary ? model.rows.map((row) => ({ term: row.term, cell: row.cells[0] })).filter((item) => item.cell.value !== null) : []
  const latest = series.at(-1), before = series.at(-2)
  const delta = latest && before ? latest.cell.value - before.cell.value : null
  const asOf = model.asOf && Number.isFinite(Date.parse(model.asOf)) ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(model.asOf)) : ''
  const trendLabel = series.length > 1 ? t.trendLabel.replace('{metric}', primary.label || primary.id).replace('{from}', number.format(series[0].cell.value)).replace('{to}', number.format(latest.cell.value)) : ''
  return html`<section class="forecast" data-forecast>
    ${model.title ? html`<h3>${model.title}</h3>` : ''}
    ${asOf ? html`<p class="muted" data-forecast-basis>${latest ? html`${t.basis}: ${basisLabel(latest.cell.basis)} · ` : ''}${t.asOf} ${asOf}</p>` : ''}
    ${model.stale ? html`<p role="status">${statusPill({ label: t.stale, tone: 'warn' })}</p>` : ''}
    ${latest ? html`<div class="grid grid--3">
      <dl class="stat" data-forecast-headline><dt>${primary.label || primary.id}${latest.term ? html` · ${latest.term}` : ''}</dt><dd>${number.format(latest.cell.value)}</dd>
        <dd class="muted"><span class="chip ${latest.cell.basis === 'modeled' ? 'chip--warn' : 'chip--ok'}">${basisLabel(latest.cell.basis)}</span></dd></dl>
      ${delta !== null ? html`<dl class="stat" data-forecast-change><dt>${t.change} ${before.term}</dt><dd>${signed.format(delta)}${before.cell.value ? html` <span class="muted">(${percent.format(delta / before.cell.value)})</span>` : ''}</dd></dl>` : ''}
      ${series.length > 1 ? html`<div class="stat" data-forecast-trend><div class="muted">${t.trend}</div>${sparkline(series.map((item) => item.cell), trendLabel)}</div>` : ''}
    </div>` : ''}
    ${model.rows.length ? html`<div class="table-wrap" role="group" aria-label="${t.tableLabel}" tabindex="0"><table class="data">
      <thead><tr><th scope="col">${t.term}</th>${model.columns.map((column) => html`<th scope="col" class="num">${column.label || column.id}</th><th scope="col">${t.basis}</th>`)}</tr></thead>
      <tbody>${model.rows.map((row) => html`<tr><th scope="row">${row.term}</th>${row.cells.map((cell) => html`<td class="num">${cell.value === null ? html`<span class="muted">${t.hidden}</span>` : number.format(cell.value)}</td><td><span class="chip ${cell.basis === 'modeled' ? 'chip--warn' : cell.basis === 'observed' ? 'chip--ok' : ''}">${basisLabel(cell.basis)}</span></td>`)}</tr>`)}</tbody>
    </table></div>` : html`<p>${t.empty_forecast}</p>`}
  </section>`
}
