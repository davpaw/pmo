import { html, raw } from '@highered/shared-ui'
import { CLARIFY_REASONS, UNSUPPORTED_CONSTRAINTS } from '../../../src/contracts/catalog-browse.js'
import { browseText as T, dateText, dayText, deliveryText, hasMessage, listText, numberText, timeText, zoneText } from './copy.js'

/**
 * The assistant on the browse screen (step 8.83.5): one question box, then whatever the server answered. A proposal lists the
 * changes in words, what was NOT applied and why, and the sources; only the person's Apply changes the search. A question offers its
 * choices. An answer quotes the catalog as written, with its citation. Every word is a whole message (G-036); nothing here builds
 * a query or reads the catalog, and no catalog text is drawn as markup.
 */

const timeWords = (state, value) => timeText(state, value)
const listOf = (state, items, one) => listText(state, items.map((item) => one(item)))

const FIELD_ONE = Object.freeze({ delivery: (state, id) => deliveryText(state, id) || id, days: (state, id) => dayText(state, id) })

/** One change, as a whole sentence in the person's language. */
export const changeText = (state, change) => {
  const { op, field } = change
  if (op === 'clear') return T(state, 'assist.change.clear')
  const values = Array.isArray(change.value) ? change.value : change.value === undefined ? [] : [change.value]
  const shown = Object.hasOwn(FIELD_ONE, field) ? listOf(state, values, (item) => FIELD_ONE[field](state, item)) : values.map(String).join(', ')
  const id = `assist.change.${op}.${field}`
  if (!hasMessage(id)) return T(state, 'assist.change.unknown', { field })
  const value = field === 'timeFrom' || field === 'timeTo' ? timeWords(state, values[0]) : field === 'dateFrom' || field === 'dateTo' ? dateText(state, values[0]) : field === 'instructor' ? (change.label || values[0]) : field === 'timeMatch' ? T(state, `timeMatch.${values[0]}`) : field === 'meetings' ? T(state, `meetings.${values[0]}`) : field === 'sort' ? T(state, `sort.${values[0]}`) : shown
  return T(state, id, { value, values: shown })
}

const unsupportedText = (state, item) => {
  if (Object.hasOwn(UNSUPPORTED_CONSTRAINTS, item.reason)) return T(state, `unavailable.${item.reason}`)
  if (item.reason === 'course_set_unavailable') return hasMessage(`assist.unsupported.${item.field}`) ? T(state, `assist.unsupported.${item.field}`) : T(state, 'assist.unsupported.course_set_unavailable')
  if (item.reason === 'negation_unsupported') return T(state, 'assist.unsupported.negation_unsupported', { values: listOf(state, String(item.text ?? '').split(',').filter(Boolean), (day) => dayText(state, day)) })
  return hasMessage(`assist.unsupported.${item.reason}`) ? T(state, `assist.unsupported.${item.reason}`) : T(state, 'assist.unsupported.invalid_value')
}

const sourceText = (state, source) => {
  if (source.type === 'catalog-release') return T(state, 'assist.source.release', { release: source.releaseId })
  if (source.type === 'published-instructor') return T(state, 'assist.source.instructor', { name: source.name, sections: source.sections ?? 0 })
  if (source.type === 'degree-plan') return T(state, source.auditId ? 'assist.source.plan' : 'assist.source.planNoAudit', { program: source.programCode, audit: source.auditId ?? '', date: source.asOf ? dateText(state, String(source.asOf).slice(0, 10)) : '' })
  return ''
}

const modelNote = (state, model) => {
  if (!model) return ''
  if (model.used) return html`<p class="muted" data-cb-assist-model="used">${T(state, 'assist.model.used')}</p>`
  return ['not_configured', 'agreement', 'unavailable', 'recording_missing', 'unreadable', 'restricted_text', 'consent'].includes(model.reason)
    ? html`<p class="muted" data-cb-assist-model="${model.reason}">${T(state, `assist.model.${model.reason}`)}</p>` : ''
}

const optionLabel = (state, option) => {
  if (option.kind === 'instructor') return T(state, option.identified === false ? 'assist.option.instructorNameOnly' : 'assist.option.instructor', { name: option.label, sections: option.sections ?? 0 })
  if (option.kind === 'major') return T(state, 'assist.option.major', { name: option.label })
  if (option.kind === 'elective') return T(state, 'assist.option.elective', { name: option.label, courses: option.courses ?? 0 })
  if (option.kind === 'learner') return T(state, 'assist.option.learner')
  if (option.kind === 'meridiem') return T(state, `assist.option.${option.id === 'am' ? 'am' : 'pm'}`)
  return ''
}

const renderProposal = (state, proposal) => {
  const { changes, unsupported, sources, context } = proposal
  return html`<section class="cb-assist__card" aria-labelledby="cb-assist-result-h" data-cb-assist-kind="proposal" data-cb-proposal="${proposal.proposalId ?? ''}">
    <h3 id="cb-assist-result-h">${T(state, 'assist.proposal.title')}</h3>
    ${changes.length ? html`<ul class="cb-assist__changes" data-cb-assist-changes>${changes.map((change) => html`<li data-cb-change="${change.op}.${change.field}">${changeText(state, change)}</li>`)}</ul>` : html`<p data-cb-assist-nothing>${T(state, 'assist.proposal.none')}</p>`}
    ${unsupported.length ? html`<div data-cb-assist-unsupported><h4>${T(state, 'assist.notApplied.title')}</h4><ul>${unsupported.map((item) => html`<li data-cb-unsupported="${item.field}" data-cb-reason="${item.reason}">${unsupportedText(state, item)}</li>`)}</ul></div>` : ''}
    ${context ? html`<div class="cb-assist__context" data-cb-assist-context><h4>${T(state, 'assist.context.title')}</h4>
      <p>${T(state, 'assist.context.major', { major: context.major?.name ?? context.major?.code ?? '' })}</p>
      ${context.electives?.length ? html`<p>${T(state, 'assist.context.electives', { groups: listText(state, context.electives.map((group) => group.label)) })}</p>` : ''}
      <p>${T(state, 'assist.context.courses', { count: context.courses ?? 0 })}</p></div>` : ''}
    <div data-cb-assist-sources><h4>${T(state, 'assist.sources.title')}</h4><ul>${sources.map((source) => html`<li data-cb-source-type="${source.type}">${sourceText(state, source)}</li>`)}</ul></div>
    ${modelNote(state, proposal.model)}
    <p class="cb-actions">${changes.length ? html`<button type="button" class="btn btn--primary" data-action="cb-assist-apply">${T(state, 'assist.apply')}</button> ` : ''}<button type="button" class="btn" data-action="cb-assist-dismiss">${T(state, 'assist.dismiss')}</button></p>
  </section>`
}

const renderClarify = (state, result) => {
  const { reason, options = [], detail } = result.clarify
  const known = Object.hasOwn(CLARIFY_REASONS, reason) && hasMessage(`assist.clarify.${reason}`)
  return html`<section class="cb-assist__card" aria-labelledby="cb-assist-result-h" data-cb-assist-kind="clarify" data-cb-clarify="${reason}">
    <h3 id="cb-assist-result-h">${T(state, 'assist.clarify.title')}</h3>
    <p>${T(state, known ? `assist.clarify.${reason}` : 'assist.clarify.request_unclear', { code: detail ?? '' })}</p>
    ${options.length ? html`<ul class="cb-pills" data-cb-assist-options>${options.map((option) => html`<li><button type="button" class="btn" data-action="cb-assist-choice" data-kind="${option.kind}" data-id="${option.id}">${optionLabel(state, option)}</button></li>`)}</ul>` : ''}
    ${modelNote(state, result.model)}
    <p class="cb-actions"><button type="button" class="btn" data-action="cb-assist-dismiss">${T(state, 'assist.dismiss')}</button></p>
  </section>`
}

const meetingText = (state, schedule) => {
  if (schedule?.kind !== 'scheduled') return T(state, `section.kind.${schedule?.kind ?? 'unavailable'}`)
  const zone = schedule.timeZone ? ` ${zoneText(state, schedule.timeZone, '')}` : ''
  return listText(state, schedule.meetings.map((meeting) => `${dayText(state, meeting.day)} ${timeText(state, meeting.start)}–${timeText(state, meeting.end)}`)) + zone
}

const renderAnswer = (state, result) => html`<section class="cb-assist__card" aria-labelledby="cb-assist-result-h" data-cb-assist-kind="answer">
  <h3 id="cb-assist-result-h">${T(state, `assist.answer.title.${result.question === 'compare' ? 'compare' : result.question === 'schedule' ? 'schedule' : 'describe'}`, { count: result.items.length })}</h3>
  <ul class="cb-assist__items">${result.items.map((item) => html`<li><article data-course-id="${item.courseId}">
    <h4><bdi>${item.code}</bdi> · ${item.title}</h4>
    <p class="muted">${item.credits === null ? T(state, 'compare.none') : T(state, 'course.credits', { credits: item.credits })}</p>
    ${item.description.excerpt ? html`<blockquote data-cb-quoted="untrusted"><p>${item.description.excerpt}${item.description.truncated ? '…' : ''}</p></blockquote><p class="muted">${T(state, 'assist.answer.quoted')}</p>` : html`<p>${T(state, 'detail.descriptionMissing')}</p>`}
    ${item.classes.sections.length ? html`<ul>${item.classes.sections.map((section) => html`<li data-section-id="${section.sectionId}">${T(state, section.instructor ? 'assist.section' : 'assist.sectionNoInstructor', { code: section.code, term: section.term ?? '', when: meetingText(state, section.schedule), delivery: section.delivery ? deliveryText(state, section.delivery) : T(state, 'compare.none'), instructor: section.instructor?.name ?? '' })}</li>`)}</ul>` : html`<p>${T(state, 'course.classesNone')}</p>`}
  </article></li>`)}</ul>
  ${result.passages?.length ? html`<div data-cb-assist-passages><h4>${T(state, 'assist.passages.title')}</h4><ul>${result.passages.map((passage) => html`<li><blockquote data-cb-quoted="untrusted"><p>${passage.excerpt}</p></blockquote><p class="muted"><bdi>${passage.title ?? passage.documentId}</bdi></p></li>`)}</ul></div>` : ''}
  ${result.retrievalLimit ? html`<p class="muted" data-cb-assist-limit="${result.retrievalLimit}">${T(state, `assist.retrieval.${result.retrievalLimit}`)}</p>` : ''}
  <div data-cb-assist-sources><h4>${T(state, 'assist.sources.title')}</h4><ul>${result.citations.map((citation) => html`<li data-cb-citation="${citation.type}">${citation.type === 'course' ? T(state, 'assist.cite.course', { release: citation.releaseId, code: citation.code }) : T(state, 'assist.cite.section', { release: citation.releaseId, code: citation.code, term: citation.term ?? '' })}</li>`)}</ul></div>
  ${modelNote(state, result.model)}
  <p class="cb-actions"><button type="button" class="btn" data-action="cb-assist-dismiss">${T(state, 'assist.dismiss')}</button></p>
</section>`

const renderUndo = (state, ui) => html`<section class="cb-assist__card" aria-labelledby="cb-assist-result-h" data-cb-assist-kind="undo">
  <h3 id="cb-assist-result-h">${T(state, 'assist.undo.title')}</h3>
  ${ui.assist.history.length ? html`<p>${T(state, 'assist.undo.body')}</p><p class="cb-actions"><button type="button" class="btn btn--primary" data-action="cb-assist-apply">${T(state, 'assist.undo.apply')}</button> <button type="button" class="btn" data-action="cb-assist-dismiss">${T(state, 'assist.dismiss')}</button></p>`
    : html`<p data-cb-assist-nothing>${T(state, 'assist.undo.none')}</p><p class="cb-actions"><button type="button" class="btn" data-action="cb-assist-dismiss">${T(state, 'assist.dismiss')}</button></p>`}
</section>`

const renderError = (state, error) => {
  const known = hasMessage(`assist.error.${error.code}`)
  return html`<div class="cb-assist__card" role="alert" data-cb-assist-kind="error" data-cb-assist-error="${error.code}">
    <h3>${T(state, 'assist.error.title')}</h3>
    <p>${T(state, known ? `assist.error.${error.code}` : 'assist.error.generic')}</p>
    ${error.handoff === 'registration' ? html`<p>${T(state, 'assist.error.registration')}</p>` : ''}
    <p class="muted">${T(state, 'assist.error.searchWorks')}</p>
    <p class="cb-actions"><button type="button" class="btn" data-action="cb-assist-dismiss">${T(state, 'assist.dismiss')}</button></p>
  </div>`
}

export const renderAssist = (state, ui) => {
  const a = ui.assist
  const body = a.status === 'asking' ? html`<p role="status" data-cb-assist-status="asking">${T(state, 'assist.asking')}</p>`
    : a.status === 'error' && a.error ? renderError(state, a.error)
      : a.result?.kind === 'proposal' ? renderProposal(state, a.result)
        : a.result?.kind === 'clarify' ? renderClarify(state, a.result)
          : a.result?.kind === 'answer' ? renderAnswer(state, a.result)
            : a.result?.kind === 'undo' ? renderUndo(state, ui) : ''
  return html`<section class="cb-panel cb-assist" aria-labelledby="cb-assist-h" data-container="catalog-browse.assistant" data-cb-assist>
    <div class="cb-panel__head"><h2 id="cb-assist-h" tabindex="-1">${T(state, 'assist.title')}</h2>
      ${a.history.length ? html`<button type="button" class="btn" data-action="cb-assist-undo">${T(state, 'assist.undo')}</button>` : ''}</div>
    <form data-form="cb-assist" novalidate>
      <div class="cb-field"><label for="cb-assist-q">${T(state, 'assist.label')}</label>
        <input id="cb-assist-q" name="text" maxlength="500" value="${a.text ?? ''}" autocomplete="off" placeholder="${T(state, 'assist.placeholder')}" aria-describedby="cb-assist-help" ${a.status === 'asking' ? raw('aria-busy="true"') : ''}></div>
      <p id="cb-assist-help" class="muted">${T(state, 'assist.help')}</p>
      <div class="cb-actions"><button type="submit" class="btn btn--primary" ${a.status === 'asking' ? raw('disabled') : ''}>${T(state, 'assist.ask')}</button></div>
    </form>
    <div class="cb-assist__result" aria-live="polite" data-cb-assist-result>${body}</div>
  </section>`
}
