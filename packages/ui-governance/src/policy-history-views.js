import { html, createFormatters, button, linkButton } from '@highered/shared-ui'
import { studioMessages } from './studio-copy.js'

/**
 * The auditor export and the as-of question on the connected History tab (8.20.22, G-003, G-037).
 *
 * Both read the version history the server already lets this person read. The export prepares a JSON or CSV file the person downloads;
 * the as-of question is answered from the same history by effective date. Neither changes a policy, and the answer never says whether
 * anyone complied. Server text (titles, reasons, identifiers, names) is shown as sent; only the fixed words are translated.
 */
export const HISTORY_EXPORT_PATH = (id, format) => `/v1/platform/policy-catalog/${encodeURIComponent(id)}/history-export?format=${format === 'csv' ? 'csv' : 'json'}`
export const AS_OF_PATH = '/v1/platform/policy-assistant/as-of'
export const isHistoryExportPath = (path) => /^\/v1\/platform\/policy-catalog\/[A-Za-z0-9_.-]{1,120}\/history-export(\?format=(json|csv))?$/.test(path)
const REFUSALS = ['EMPTY', 'NO_POLICY', 'AMBIGUOUS_POLICY', 'NO_DATE', 'AMBIGUOUS_DATE', 'DATE_INVALID', 'DATE_IN_FUTURE', 'NO_VERSION']

// Plain text for a calendar day. Effective dates are days; they are shown in UTC so the day does not move with the viewer's zone.
const dayText = (value, locale) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(String(value).slice(0, 10)))

/** The question box and the export buttons' help. The question box shows for anyone who may read policies. */
export const renderAsOfForm = (state) => {
  const sm = studioMessages(state.preferences)
  return html`<section class="card" aria-labelledby="asof-title" data-source="live"><h2 id="asof-title">${sm.m('asHeading')}</h2>
    <form class="fields" data-form="policy-history-asof"><div class="field"><label for="asof-input">${sm.m('asLabel')}</label><input id="asof-input" name="question" type="text" maxlength="300" required aria-describedby="asof-hint" autocomplete="off" /><p class="muted" id="asof-hint">${sm.m('asHint')}</p></div>${button({ label: sm.s('asButton'), type: 'submit' })}</form>
    <p class="muted">${sm.m('asNote')}</p></section>`
}

export const renderExportControls = (id, state) => {
  const sm = studioMessages(state.preferences)
  return html`<h3>${sm.m('ehExportHeading')}</h3><p class="muted">${sm.m('ehExportNote')}</p>
    <div class="row">${button({ label: sm.s('ehExportJson'), data: { action: 'policy-history-export', id, format: 'json' } })}${button({ label: sm.s('ehExportCsv'), data: { action: 'policy-history-export', id, format: 'csv' } })}</div>`
}

/** The prepared export: a count, the versions, and a download of the file exactly as the server built it. */
export const renderHistoryExport = (body, state) => {
  const sm = studioMessages(state.preferences), f = createFormatters(state.preferences)
  const csv = body.format === 'csv' && typeof body.csv === 'string'
  const name = csv ? String(body.filename || 'policy-history.csv') : `${String(body.policyId).replace(/[^A-Za-z0-9_.-]/g, '_')}-history.json`
  const href = csv ? `data:text/csv;charset=utf-8,${encodeURIComponent(body.csv)}` : `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify({ policyId: body.policyId, exportedAt: body.exportedAt, versions: body.rows }, null, 2))}`
  const none = sm.m('ehNone')
  const reviewers = (row) => row.reviewers?.length ? row.reviewers.map((r) => (r.name ? `${r.name} (${r.actorId})` : r.actorId)).join('; ') : none
  return html`<div data-history-export="${body.policyId}" data-format="${body.format}">
    <p role="status">${sm.m('ehExportReady', { count: body.count, id: body.policyId, date: dayText(body.exportedAt, f.locale) })}</p>
    ${body.truncated ? html`<p role="status">${sm.m('ehExportTrunc', { count: body.count })}</p>` : ''}
    <p>${linkButton({ label: sm.s('ehDownload', { name }), href, kind: 'primary', download: name })}</p>
    <p class="muted">${sm.m('ehNames')}</p>
    <div class="table-wrap"><table class="data"><caption>${sm.m('ehCaption')}</caption>
      <thead><tr><th scope="col">${sm.m('ehVersionId')}</th><th scope="col">${sm.m('hcEffective')}</th><th scope="col">${sm.m('histAuthor')}</th><th scope="col">${sm.m('histReviewers')}</th><th scope="col">${sm.m('histReason')}</th></tr></thead>
      <tbody>${body.rows.map((row) => html`<tr data-version="${row.version}"><th scope="row">${row.versionId}</th><td class="nowrap">${dayText(row.effectiveFrom, f.locale)} — ${row.effectiveUntil ? dayText(row.effectiveUntil, f.locale) : none}</td><td>${row.authorId || none}</td><td>${reviewers(row)}</td><td>${row.reason || none}</td></tr>`)}</tbody></table></div></div>`
}

/** The answer to an as-of question: the versions in force with their ids and effective dates, or the reason there is no answer. */
export const renderAsOfAnswer = (answer, state) => {
  const sm = studioMessages(state.preferences), f = createFormatters(state.preferences)
  if (!answer.answered) {
    const code = REFUSALS.includes(answer.code) ? answer.code : 'OTHER'
    return html`<div class="notice notice--warn" role="alert" data-as-of-answer="refused" data-reason="${code}"><p><strong>${sm.m('asRefusedHeading')}</strong></p><p>${sm.m(`asRefuse.${code}`)}</p><p class="muted">${sm.m('asRefusedNote')}</p></div>`
  }
  const lead = answer.kind === 'day'
    ? sm.m('asAnswerDay', { date: dayText(answer.from, f.locale), title: answer.title, id: answer.policyId })
    : sm.m('asAnswerRange', { from: dayText(answer.from, f.locale), to: dayText(answer.to, f.locale), title: answer.title, id: answer.policyId })
  return html`<div role="status" data-as-of-answer="answered" data-policy="${answer.policyId}"><p>${lead}</p>
    <ul class="plain">${answer.versions.map((v) => html`<li data-version="${v.version}" data-version-id="${v.versionId}"><span>${v.effectiveUntil
      ? sm.m('asVersion', { version: sm.number(v.version), versionId: v.versionId, from: dayText(v.effectiveFrom, f.locale), until: dayText(v.effectiveUntil, f.locale) })
      : sm.m('asVersionOpen', { version: sm.number(v.version), versionId: v.versionId, from: dayText(v.effectiveFrom, f.locale) })}</span>${v.statement ? html` <span class="muted">${sm.m('asStatement', { text: v.statement })}</span>` : ''}</li>`)}</ul>
    <p class="muted">${sm.m('asBasis')}</p></div>`
}

export const historyDetail = (body, state) => {
  if (body?.asOf && typeof body.asOf === 'object') return renderAsOfAnswer(body.asOf, state)
  if (body?.unit === 'policy-history-read' && Array.isArray(body.rows)) return renderHistoryExport(body, state)
  return undefined
}

export const historyBindings = {
  click: { 'policy-history-export': (store, el) => store.loadDetail(HISTORY_EXPORT_PATH(el.dataset.id, el.dataset.format)) },
  submit: { 'policy-history-asof': (store, form) => { const question = String(form.elements.namedItem('question')?.value || '').trim().slice(0, 300); if (question) return store.inspect(AS_OF_PATH, { question }) } },
}
