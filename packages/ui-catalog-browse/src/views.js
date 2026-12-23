import { courseDescription, html, raw } from '@highered/shared-ui'
import { DAY_CODES, DELIVERY_MODES, UNSUPPORTED_CONSTRAINTS } from '../../../src/contracts/catalog-browse.js'
import { renderAssist } from './assist-view.js'
import {
  browseText as T, dateText, dateTimeText, dayText, deliveryText, languageText, listText, numberText, reasonText, timeText, zoneText,
} from './copy.js'
import { RESOURCE_IDS, browseOf, outcomeOf, payloadOf, provenanceOf, readsOf, releaseKeyOf } from './model.js'
import { COMPARE_LIMIT, SORT_CHOICES, STARTERS, canGoPrevious, chipsOf, filterCount, hasClassConstraint, pageNumber } from './query.js'

/**
 * The browse screens (step 8.83.4), built to the approved prototype (docs/prototypes/academic-catalog-browse.html, revision 2):
 * filters, result count and sort, results and the selected course side by side on wide screens and stacked on narrow ones,
 * the class schedule under the description, and a three-course comparison. Every value shown is what the server stated;
 * a missing value is said to be missing. Course descriptions are untrusted and are drawn only by the shared safe Markdown
 * component. There is no edit, publish, assign or enrol control anywhere in this file.
 */

const narrow = () => Boolean(globalThis.matchMedia?.('(max-width: 767.98px)')?.matches)

// ---------------------------------------------------------------------------------------------------------------------
// States

const STATE_KEYS = Object.freeze({
  loading: ['state.loading.title', 'state.loading.body', 'status'], empty: ['state.empty.title', 'state.empty.body', 'status'],
  unavailable: ['state.unavailable.title', 'state.unavailable.body', 'status'], 'stale-cursor': ['state.stale.title', 'state.stale.body', 'status'],
  'release-changed': ['state.release.title', 'state.release.body', 'status'], unsupported: ['state.unsupported.title', 'state.unsupported.body', 'alert'],
  invalid: ['state.invalid.title', 'state.invalid.body', 'alert'], denied: ['state.denied.title', 'state.denied.body', 'alert'],
  error: ['state.error.title', 'state.error.body', 'alert'], 'not-connected': ['state.notConnected.title', 'state.notConnected.body', 'status'],
  session: ['state.session.title', 'state.session.body', 'alert'], 'time-zone': ['state.timeZone.title', 'state.timeZone.body', 'status'],
  'not-found': ['state.notFound.title', 'state.notFound.body', 'status'],
})
const ACTIONS = Object.freeze({
  'stale-cursor': ['cb-restart', 'state.stale.action'], 'release-changed': ['cb-restart', 'state.stale.action'], empty: ['cb-clear', 'filters.clear'],
  unsupported: ['cb-clear', 'filters.clear'], invalid: ['cb-clear', 'filters.clear'], 'time-zone': ['cb-clear', 'filters.clear'],
  unavailable: ['cb-retry', 'state.retry'], error: ['cb-retry', 'state.retry'], denied: null, 'not-connected': null, session: null, loading: null, 'not-found': null,
})

/** One distinct state, with its own words and its own way out. `scope` names where it is drawn so a screen reader and a test can tell them apart. */
export const renderState = (state, kind, { scope = 'results', outcome = {} } = {}) => {
  const [title, body, role] = STATE_KEYS[kind] ?? STATE_KEYS.error
  const action = ACTIONS[kind]
  const reason = kind === 'unavailable' ? reasonText(state, outcome.reason) : ''
  const field = kind === 'unsupported' ? (outcome.field || '') : ''
  return html`<div class="cb-state" role="${role}" data-cb-state="${kind}" data-cb-scope="${scope}">
    <h3>${T(state, title)}</h3>
    <p>${kind === 'unsupported' ? T(state, body, { field: field || '?' }) : T(state, body)}</p>
    ${reason ? html`<p data-cb-reason="${outcome.reason || 'unknown'}">${reason}</p>` : ''}
    ${action ? html`<button type="button" class="btn" data-action="${action[0]}">${T(state, action[1])}</button>` : ''}
  </div>`
}

// ---------------------------------------------------------------------------------------------------------------------
// Filters

const valuesOf = (ui) => ({ ...ui.query, ...(ui.draft ?? {}) })
const field = (id, label, control) => html`<div class="cb-field"><label for="${id}">${label}</label>${control}</div>`
const optionList = (items) => items.map((item) => html`<option value="${item.value}" ${item.selected ? raw('selected') : ''}>${item.label}</option>`)

const checkGroup = (state, name, legend, options, selected) => html`<fieldset class="cb-group" data-cb-group="${name}">
  <legend>${legend}</legend>
  <div class="cb-checks">${options.map((option) => html`<label class="cb-check"><input type="checkbox" name="${name}" value="${option.value}" ${selected.includes(option.value) ? raw('checked') : ''}><span>${option.label}</span></label>`)}</div>
</fieldset>`

const instructorOptions = (state, ui, query, outcome) => {
  const rows = outcome.kind === 'ok' ? outcome.payload.instructors ?? [] : []
  const chosen = query.instructor
  const items = rows.map((row) => ({
    value: row.id, selected: row.id === chosen,
    label: T(state, row.ambiguousName ? 'instructor.optionSameName' : 'instructor.option', { name: row.name ?? row.id, id: row.id, sections: row.sections }),
  }))
  // A chosen instructor the current list no longer shows stays chosen, by the name the person picked.
  if (chosen && !rows.some((row) => row.id === chosen)) items.unshift({ value: chosen, selected: true, label: query.instructorName || chosen })
  return { items, more: outcome.kind === 'ok' && Boolean(outcome.payload.page?.hasMore), count: rows.length }
}

const renderFilters = (state, ui, capsOutcome, instructorOutcome) => {
  const query = valuesOf(ui)
  const caps = capsOutcome.kind === 'ok' ? capsOutcome.payload : null
  const open = ui.filtersOpen ?? !narrow()
  const advancedOpen = ui.advancedOpen === true || Boolean(query.timeFrom || query.timeTo || query.dateFrom || query.dateTo || query.building || query.instructor || query.period || ui.query.meetings === 'all')
  const count = filterCount(ui.query)
  const subjects = caps?.facets?.subject ?? [], buildings = caps?.facets?.building ?? [], periods = caps?.periods ?? []
  const deliveryChoices = (caps?.facets?.delivery?.length ? DELIVERY_MODES.filter((mode) => caps.facets.delivery.includes(mode) || query.delivery.includes(mode)) : DELIVERY_MODES)
  const instructors = instructorOptions(state, ui, query, instructorOutcome)
  const timeZone = caps?.timeZone?.zone ?? null
  const unavailable = (caps?.unavailable ?? Object.entries(UNSUPPORTED_CONSTRAINTS).map(([name]) => ({ field: name }))).map((item) => item.field).filter((name) => Object.hasOwn(UNSUPPORTED_CONSTRAINTS, name))
  return html`<section class="cb-panel" aria-labelledby="cb-filters-h" data-container="catalog-browse.filters" data-cb-filters>
    <div class="cb-panel__head">
      <h2 id="cb-filters-h">${T(state, 'filters.title')}</h2>
      <button type="button" class="btn cb-toggle" data-action="cb-toggle-filters" aria-expanded="${open ? 'true' : 'false'}" aria-controls="cb-filters-body">${T(state, 'filters.toggle', { count })}</button>
    </div>
    <div id="cb-filters-body" class="cb-panel__body" ${open ? '' : raw('hidden')}>
      <form id="cb-filters-form" data-form="cb-filters" novalidate>
        <div class="cb-grid">
          ${field('cb-q', T(state, 'field.q'), html`<input id="cb-q" name="q" type="search" maxlength="120" value="${query.q}" placeholder="${T(state, 'field.q.placeholder')}" autocomplete="off">`)}
          ${field('cb-subject', T(state, 'field.subject'), html`<input id="cb-subject" name="subject" maxlength="40" value="${query.subject}" list="cb-subject-options" placeholder="${T(state, 'field.subject.placeholder')}" autocomplete="off"><datalist id="cb-subject-options">${subjects.map((subject) => html`<option value="${subject}"></option>`)}</datalist>`)}
          ${field('cb-credits-min', T(state, 'field.creditsMin'), html`<input id="cb-credits-min" name="creditsMin" type="number" inputmode="decimal" min="0" max="1000" step="0.5" value="${query.creditsMin}">`)}
          ${field('cb-credits-max', T(state, 'field.creditsMax'), html`<input id="cb-credits-max" name="creditsMax" type="number" inputmode="decimal" min="0" max="1000" step="0.5" value="${query.creditsMax}">`)}
        </div>
        <div class="cb-grid cb-grid--groups">
          ${checkGroup(state, 'delivery', T(state, 'field.delivery'), deliveryChoices.map((mode) => ({ value: mode, label: deliveryText(state, mode) })), query.delivery)}
          ${checkGroup(state, 'days', T(state, 'field.days'), DAY_CODES.map((day) => ({ value: day, label: dayText(state, day) })), query.days)}
        </div>
        <div class="cb-more">
          <button type="button" class="btn cb-toggle" data-action="cb-toggle-advanced" aria-expanded="${advancedOpen ? 'true' : 'false'}" aria-controls="cb-advanced">${T(state, 'filters.more')}</button>
          <div id="cb-advanced" class="cb-advanced" ${advancedOpen ? '' : raw('hidden')}>
            <div class="cb-grid">
              ${field('cb-time-from', T(state, 'field.timeFrom'), html`<input id="cb-time-from" name="timeFrom" type="time" value="${query.timeFrom}">`)}
              ${field('cb-time-to', T(state, 'field.timeTo'), html`<input id="cb-time-to" name="timeTo" type="time" value="${query.timeTo}">`)}
              ${field('cb-time-match', T(state, 'field.timeMatch'), html`<select id="cb-time-match" name="timeMatch">${optionList(['within', 'overlap'].map((value) => ({ value, selected: query.timeMatch === value, label: T(state, `timeMatch.${value}`) })))}</select>`)}
              ${field('cb-meetings', T(state, 'field.meetings'), html`<select id="cb-meetings" name="meetings">${optionList(['any', 'all'].map((value) => ({ value, selected: query.meetings === value, label: T(state, `meetings.${value}`) })))}</select>`)}
              ${field('cb-date-from', T(state, 'field.dateFrom'), html`<input id="cb-date-from" name="dateFrom" type="date" value="${query.dateFrom}">`)}
              ${field('cb-date-to', T(state, 'field.dateTo'), html`<input id="cb-date-to" name="dateTo" type="date" value="${query.dateTo}">`)}
              ${field('cb-building', T(state, 'field.building'), html`<input id="cb-building" name="building" maxlength="120" value="${query.building}" list="cb-building-options" placeholder="${T(state, 'field.building.placeholder')}" autocomplete="off"><datalist id="cb-building-options">${buildings.map((building) => html`<option value="${building}"></option>`)}</datalist>`)}
              ${field('cb-period', T(state, 'field.period'), html`<select id="cb-period" name="period"><option value="">${T(state, 'field.period.latest')}</option>${optionList(periods.map((period) => ({ value: period.code, selected: query.period === period.code, label: period.name || period.code })))}</select>`)}
              ${field('cb-instructor-find', T(state, 'field.instructor.find'), html`<input id="cb-instructor-find" name="instructorText" maxlength="60" value="${ui.instructorText}" autocomplete="off" aria-describedby="cb-instructor-hint"><small id="cb-instructor-hint" class="muted">${T(state, 'field.instructor.hint')}</small>`)}
              ${field('cb-instructor', T(state, 'field.instructor'), html`<select id="cb-instructor" name="instructor"><option value="">${T(state, 'field.instructor.any')}</option>${optionList(instructors.items)}</select>${instructors.more ? html`<small class="muted">${T(state, 'instructor.more', { count: numberText(state, instructors.count) })}</small>` : ''}${instructorOutcome.kind === 'ok' && !instructors.count && !query.instructor ? html`<small class="muted">${T(state, 'instructor.none')}</small>` : ''}`)}
            </div>
            ${timeZone ? html`<p class="muted cb-zone" data-cb-zone="${timeZone}">${T(state, 'detail.zone')}: ${timeZone}</p>` : ''}
          </div>
        </div>
        <div class="cb-actions">
          <button type="submit" class="btn btn--primary">${T(state, 'filters.apply')}</button>
          <button type="button" class="btn" data-action="cb-clear" ${count ? '' : raw('disabled')}>${T(state, 'filters.clear')}</button>
        </div>
      </form>
      <div class="cb-starters" role="group" aria-label="${T(state, 'starters.title')}">
        <p class="cb-eyebrow">${T(state, 'starters.title')}</p>
        <ul class="cb-pills">${Object.keys(STARTERS).map((id) => html`<li><button type="button" class="btn" data-action="cb-starter" data-id="${id}">${T(state, `starters.${id}`)}</button></li>`)}</ul>
      </div>
      <details class="cb-unavailable" data-cb-unavailable><summary>${T(state, 'unavailable.title')}</summary>
        <ul>${unavailable.map((name) => html`<li data-cb-unavailable-field="${name}">${T(state, `unavailable.${name}`)}</li>`)}</ul>
      </details>
    </div>
  </section>`
}

// ---------------------------------------------------------------------------------------------------------------------
// Active filters and facets

const chipLabel = (state, chip) => {
  const v = chip.values
  switch (chip.id) {
    case 'q': case 'subject': case 'building': case 'instructor': case 'period': return T(state, `chip.${chip.id}`, { value: v.value })
    case 'credits': return v.min && v.max ? T(state, 'chip.credits', { min: v.min, max: v.max }) : v.min ? T(state, 'chip.creditsMin', { min: v.min }) : T(state, 'chip.creditsMax', { max: v.max })
    case 'delivery': return T(state, 'chip.delivery', { values: listText(state, v.values.map((mode) => deliveryText(state, mode))) })
    case 'days': return T(state, 'chip.days', { values: listText(state, v.values.map((day) => dayText(state, day))) })
    case 'time': return v.from && v.to ? T(state, 'chip.time', { from: timeText(state, v.from), to: timeText(state, v.to) }) : v.from ? T(state, 'chip.timeFrom', { from: timeText(state, v.from) }) : T(state, 'chip.timeTo', { to: timeText(state, v.to) })
    case 'dates': return v.from && v.to ? T(state, 'chip.dates', { from: dateText(state, v.from), to: dateText(state, v.to) }) : v.from ? T(state, 'chip.datesFrom', { from: dateText(state, v.from) }) : T(state, 'chip.datesTo', { to: dateText(state, v.to) })
    default: return T(state, `chip.${chip.id}`)
  }
}
const renderChips = (state, ui) => {
  const chips = chipsOf(ui.query)
  if (!chips.length) return ''
  return html`<ul class="cb-chips" aria-label="${T(state, 'filters.chips')}" data-cb-chips>${chips.map((chip) => {
    const label = chipLabel(state, chip)
    return html`<li><button type="button" class="btn cb-chip" data-action="cb-remove" data-field="${chip.id}" aria-label="${T(state, 'chip.remove', { label })}">${label} <span aria-hidden="true">×</span></button></li>`
  })}</ul>`
}
const renderFacets = (state, payload) => {
  const groups = [['subject', payload.facets?.subject], ['delivery', payload.facets?.delivery], ['building', payload.facets?.building]].filter(([, list]) => list?.length > 1).slice(0, 3)
  if (!groups.length) return ''
  return html`<div class="cb-facets" data-cb-facets>${groups.map(([name, list]) => html`<div role="group" aria-label="${T(state, `facet.${name}`)}"><p class="cb-eyebrow">${T(state, `facet.${name}`)}</p><ul class="cb-pills">${list.slice(0, 6).map((item) => html`<li><button type="button" class="btn" data-action="cb-facet" data-id="${name}:${item.value}">${T(state, 'facet.option', { value: name === 'delivery' ? deliveryText(state, item.value) || item.value : item.value, count: numberText(state, item.count) })}</button></li>`)}</ul></div>`)}</div>`
}

// ---------------------------------------------------------------------------------------------------------------------
// Results

const creditsText = (state, credits) => (credits === null || credits === undefined ? T(state, 'course.creditsUnknown') : T(state, 'course.credits', { credits }))
const periodLabel = (code, sections = []) => sections.find((section) => section.term?.code === code)?.term?.name || code || ''
const classesLine = (state, row, active) => {
  const classes = row.classes
  if (!classes?.total) return T(state, 'course.classesNone')
  return active ? T(state, 'course.classesMatching', { matching: numberText(state, classes.matching), total: numberText(state, classes.total) }) : T(state, 'course.classes', { count: classes.total, period: periodLabel(classes.period, classes.shown) })
}
const deliveryLine = (state, row) => listText(state, [...new Set((row.classes?.shown ?? []).map((section) => deliveryText(state, section.delivery?.id)).filter(Boolean))])

const renderResults = (state, ui, outcome) => {
  if (outcome.kind !== 'ok') return renderState(state, outcome.kind, { scope: 'results', outcome })
  const { payload } = outcome
  const rows = payload.results
  const active = hasClassConstraint(ui.query)
  if (!rows.length) return renderState(state, 'empty', { scope: 'results' })
  return html`<ul class="cb-list" aria-label="${T(state, 'results.list')}" data-container="catalog-browse.results" data-cb-results>${rows.map((row) => {
    const selected = row.courseId === ui.courseId
    const delivery = deliveryLine(state, row)
    return html`<li><button type="button" class="cb-course" data-action="cb-select" data-id="${row.courseId}" ${selected ? raw('aria-current="true"') : ''} aria-label="${T(state, 'results.open', { code: row.code, title: row.title })}">
      <span class="cb-code">${row.code}</span><strong>${row.title}</strong>
      <small>${[creditsText(state, row.credits), row.subject, delivery, classesLine(state, row, active)].filter(Boolean).join(' · ')}</small>
    </button></li>`
  })}</ul>`
}

const renderPaging = (state, ui, outcome) => {
  if (outcome.kind !== 'ok' || !outcome.payload.results.length) return ''
  const { page } = outcome.payload
  const previous = canGoPrevious(ui), next = page.hasMore && page.nextCursor, back = ui.pages.length > 0
  if (!previous && !next && !back) return ''
  return html`<nav class="cb-paging" aria-label="${T(state, 'page.nav')}" data-cb-paging>
    ${previous ? html`<button type="button" class="btn" data-action="cb-previous">${T(state, 'page.previous')}</button>` : ''}
    ${back && !previous ? html`<button type="button" class="btn" data-action="cb-first">${T(state, 'page.first')}</button>` : ''}
    <span class="cb-page" data-cb-page="${pageNumber(ui)}">${T(state, 'results.page', { page: numberText(state, pageNumber(ui)) })}</span>
    ${next ? html`<button type="button" class="btn" data-action="cb-next" data-cursor="${page.nextCursor}">${T(state, 'page.next')}</button>` : ''}
  </nav>`
}

// ---------------------------------------------------------------------------------------------------------------------
// Course and classes

const kindPill = (state, kind) => html`<span class="ds-pill ${kind === 'scheduled' ? '' : 'ds-pill--warn'}" data-cb-kind="${kind}">${T(state, `section.kind.${kind}`)}</span>`
const meetingGroups = (meetings) => {
  const groups = new Map()
  for (const meeting of meetings) { const key = `${meeting.start}-${meeting.end}`; groups.set(key, { start: meeting.start, end: meeting.end, days: [...(groups.get(key)?.days ?? []), meeting.day] }) }
  return [...groups.values()]
}
const scheduleLines = (state, section) => {
  const schedule = section.schedule
  if (schedule.kind === 'scheduled') {
    const zone = zoneText(state, schedule.timeZone?.zone, section.term?.startDate)
    return meetingGroups(schedule.meetings).map((group) => {
      const values = { days: listText(state, group.days.map((day) => dayText(state, day))), from: timeText(state, group.start), to: timeText(state, group.end), zone }
      return html`<p><strong>${zone ? T(state, 'section.meeting', values) : T(state, 'section.meetingNoZone', values)}</strong></p>`
    })
  }
  if (schedule.kind === 'arranged') return html`<p><strong>${T(state, 'section.arranged')}</strong></p>`
  if (schedule.kind === 'self_paced') return html`<p><strong>${T(state, 'section.selfPaced')}</strong></p>`
  if (schedule.kind === 'unresolved') {
    const published = [schedule.published?.days, schedule.published?.start, schedule.published?.end].filter(Boolean).join(' · ')
    return html`<p><strong>${T(state, 'section.unresolved')}</strong></p>${published ? html`<p class="muted">${T(state, 'section.published', { text: published })}</p>` : ''}`
  }
  return html`<p><strong>${T(state, 'section.unavailable')}</strong></p>`
}
const locationLine = (state, location) => {
  if (!location || (!location.building && !location.room)) return T(state, 'section.locationUnknown')
  return T(state, 'section.location', { value: location.building && location.room ? T(state, 'section.locationBoth', { building: location.building, room: location.room }) : location.building || T(state, 'section.locationRoom', { room: location.room }) })
}
const seatsLine = (state, seats) => (seats?.known && Number.isInteger(seats.open) && Number.isInteger(seats.capacity) ? T(state, 'section.seats', { open: seats.open, capacity: numberText(state, seats.capacity) }) : T(state, 'section.seatsUnknown'))
const instructorLine = (state, instructor) => (!instructor?.name ? T(state, 'section.instructorUnknown') : T(state, instructor.identified ? 'section.instructor' : 'section.instructorNameOnly', { name: instructor.name }))

export const renderSection = (state, section) => {
  const term = section.term ?? {}
  const delivery = section.delivery?.id ? deliveryText(state, section.delivery.id) : section.delivery?.published
  return html`<article class="cb-section" data-section="${section.sectionId}" data-cb-section>
    <h4>${T(state, 'section.code', { code: section.code })}</h4>
    <p>${term.startDate && term.endDate ? T(state, 'section.dates', { from: dateText(state, term.startDate), to: dateText(state, term.endDate) }) : T(state, 'section.datesUnknown')}${term.name ? html` <span class="muted">· ${term.name}</span>` : ''}</p>
    ${scheduleLines(state, section)}
    <p>${delivery ? T(state, 'section.delivery', { value: delivery }) : T(state, 'section.deliveryUnknown')}</p>
    <p>${locationLine(state, section.location)}</p>
    <p>${instructorLine(state, section.instructor)}</p>
    <p class="cb-facts">${kindPill(state, section.schedule.kind)} <span class="ds-pill ${section.seats?.known ? '' : 'ds-pill--warn'}">${seatsLine(state, section.seats)}</span> <span class="ds-pill ${section.price?.known ? '' : 'ds-pill--warn'}">${section.price?.known && Number.isFinite(section.price.amount) && /^[A-Z]{3}$/.test(section.price.currency ?? '') ? new Intl.NumberFormat(state.preferences?.locale ?? 'en-US', { style: 'currency', currency: section.price.currency }).format(section.price.amount) : T(state, 'section.priceUnknown')}</span></p>
  </article>`
}

const renderClasses = (state, ui, payload) => {
  const classes = payload.classes
  const active = hasClassConstraint(ui.query)
  const period = periodLabel(classes.period ?? payload.provenance?.period ?? '', classes.items)
  const hidden = classes.otherSections ?? 0
  const others = (payload.periodsWithClasses ?? []).filter((code) => code !== period)
  return html`<section class="cb-classes" aria-labelledby="cb-classes-h" data-cb-classes>
    <h3 id="cb-classes-h">${T(state, 'classes.title')}</h3>
    <p class="muted">${active ? T(state, 'classes.matching', { period, matching: numberText(state, classes.matching), total: numberText(state, classes.total) }) : T(state, 'classes.summary', { period, count: classes.total })}</p>
    ${classes.items.length ? classes.items.map((section) => renderSection(state, section)) : html`<p data-cb-no-classes>${classes.total ? T(state, 'classes.noneMatching') : T(state, 'classes.none')}</p>`}
    ${active && hidden ? html`<p class="muted" data-cb-hidden>${T(state, 'classes.hidden', { count: hidden })}</p>` : ''}
    ${classes.excludedCancelled ? html`<p class="muted">${T(state, 'classes.cancelled', { count: classes.excludedCancelled })}</p>` : ''}
    ${!classes.total && others.length ? html`<p class="muted">${T(state, 'classes.otherPeriods', { periods: listText(state, others) })}</p>` : ''}
  </section>`
}

const renderDescription = (state, course) => {
  const description = course.description
  const format = description?.present && description.format === 'markdown' ? 'markdown' : 'plain-text'
  const language = description?.language && /^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(description.language) ? description.language : undefined
  const interfaceLanguage = String(state.preferences?.language ?? 'en-US').split('-')[0].toLowerCase()
  return html`<div class="cb-description" data-cb-description="${description?.present ? description.format : 'missing'}">
    ${courseDescription({ content: description?.present ? description.text : null, format, language, headingBase: 3, missingLabel: T(state, 'detail.descriptionMissing'), tableLabel: T(state, 'detail.tableLabel') })}
    ${language && language.split('-')[0].toLowerCase() !== interfaceLanguage ? html`<p class="muted" data-cb-language>${T(state, 'detail.language', { language: languageText(state, language) })}</p>` : ''}
    ${description?.truncated ? html`<p class="muted">${T(state, 'detail.truncated')}</p>` : ''}
  </div>`
}

const renderSource = (state, payload) => {
  const description = payload.course.description
  const provenance = payload.provenance
  const rows = [
    ['detail.release', provenance.catalogReleaseId], ['detail.decision', provenance.releaseDecisionId], ['detail.snapshot', String(provenance.snapshotDigest).slice(0, 16)],
    ['detail.period', provenance.period], ['detail.verified', dateTimeText(state, provenance.verifiedAt)], ['detail.zone', provenance.timeZone?.zone ?? T(state, 'detail.zoneNone')], ['detail.courseId', payload.course.courseId],
  ]
  return html`<details class="cb-source" data-cb-source><summary>${T(state, 'detail.sourceTitle')}</summary>
    <dl class="cb-dl">${rows.map(([label, value]) => html`<div><dt>${T(state, label)}</dt><dd><bdi>${value}</bdi></dd></div>`)}</dl>
    <h4>${T(state, description?.present ? (description.format === 'markdown' ? 'detail.source.markdown' : 'detail.source.plain') : 'detail.source.none')}</h4>
    ${description?.present ? html`<pre class="cb-pre" data-cb-source-text>${description.text}</pre>` : ''}
  </details>`
}

const renderDetail = (state, ui, rows, resultsOutcome, detailOutcome) => {
  if (resultsOutcome.kind !== 'ok' || !rows.length) return ''
  const wrap = (body, attrs = '') => html`<article id="cb-detail" class="cb-detail" tabindex="-1" aria-label="${T(state, 'detail.label')}" data-container="catalog-browse.detail" data-cb-detail ${raw(attrs)}>${body}</article>`
  if (!ui.courseId || !rows.some((row) => row.courseId === ui.courseId)) return wrap(html`<p class="muted">${T(state, 'detail.empty')}</p>`)
  const back = html`<button type="button" class="btn cb-back" data-action="cb-back" data-id="${ui.courseId}">${T(state, 'detail.back')}</button>`
  if (detailOutcome.kind !== 'ok' || detailOutcome.payload.course?.courseId !== ui.courseId) {
    if (detailOutcome.kind === 'ok' || detailOutcome.kind === 'idle' || detailOutcome.kind === 'loading') return wrap(html`${back}<p role="status" data-cb-state="loading" data-cb-scope="detail">${T(state, 'state.detailLoading')}</p>`)
    return wrap(html`${back}${renderState(state, detailOutcome.kind, { scope: 'detail', outcome: detailOutcome })}`)
  }
  const { payload } = detailOutcome
  const course = payload.course
  const provenance = provenanceOf(payload)
  const compared = ui.compare.some((item) => item.courseId === course.courseId)
  const identity = `data-course-id="${String(course.courseId).replace(/[^A-Za-z0-9]/g, '')}" data-release-id="${String(provenance.catalogReleaseId).replace(/[^A-Za-z0-9._:-]/g, '')}"`
  return wrap(html`${back}
    <p class="cb-eyebrow"><bdi>${T(state, 'detail.eyebrow', { code: course.code, release: provenance.catalogReleaseId })}</bdi></p>
    <h2 id="cb-detail-h">${course.title}</h2>
    <p class="cb-facts"><span class="ds-pill">${creditsText(state, course.credits)}</span>${course.subject ? html` <span class="ds-pill">${course.subject}</span>` : ''}</p>
    ${renderDescription(state, course)}
    ${renderClasses(state, ui, payload)}
    <p><button type="button" class="btn" data-action="cb-compare" data-id="${course.courseId}" aria-pressed="${compared ? 'true' : 'false'}">${T(state, compared ? 'compare.remove' : 'compare.add')}</button></p>
    ${renderSource(state, payload)}`, identity)
}

// ---------------------------------------------------------------------------------------------------------------------
// Screens

const notice = (state, ui) => {
  const item = ui.notice
  if (!item) return html`<p class="sr-only" role="status" aria-live="polite" data-cb-status></p>`
  const values = { code: item.code ?? '', count: item.count ?? 0 }
  return html`<p class="cb-notice" role="status" aria-live="polite" data-cb-status="${item.id}">${T(state, item.id, values)} <button type="button" class="btn" data-action="cb-dismiss">${T(state, 'notice.dismiss')}</button></p>`
}

const header = (state, payload, fixture) => {
  const provenance = payload?.provenance
  return html`<div class="cb-head"><p class="cb-eyebrow">${T(state, 'page.eyebrow')}</p>
    <div class="cb-badges">${provenance ? html`<span class="ds-pill ds-pill--info" data-cb-release="${provenance.catalogReleaseId}"><bdi>${T(state, 'page.release', { release: provenance.catalogReleaseId })}</bdi></span>` : ''}${fixture ? html` <span class="ds-pill" data-cb-fixture>${T(state, 'page.fixture')}</span>` : ''}</div></div>`
}

export const renderBrowse = (state) => {
  const ui = browseOf(state)
  const reads = readsOf(state)
  const caps = outcomeOf(reads.capabilities), results = outcomeOf(reads.results), instructors = outcomeOf(reads.instructors)
  const selected = Boolean(ui.courseId)
  const detail = outcomeOf(reads.detail, { requested: selected })
  const payload = results.kind === 'ok' ? results.payload : caps.kind === 'ok' ? caps.payload : null
  const rows = results.kind === 'ok' ? results.payload.results : []
  const sort = ui.query.sort || (ui.query.q ? 'relevance' : 'code')
  const total = results.kind === 'ok' ? results.payload.page.total : 0
  const page = results.kind === 'ok' ? results.payload.page : null
  return html`<div class="cb" data-catalog-browse data-container="catalog-browse.page">
    <h1 id="page-title" class="page-title">${T(state, 'route.browse')}</h1>
    ${header(state, payload, Boolean(state.catalogBrowseFixture))}
    ${notice(state, ui)}
    ${renderAssist(state, ui)}
    ${renderFilters(state, ui, caps, instructors)}
    <section class="cb-panel" aria-labelledby="cb-results-h">
      <div class="cb-results-head">
        <h2 id="cb-results-h" aria-live="polite" data-cb-count>${results.kind === 'ok' ? T(state, 'results.count', { total }) : T(state, `state.${results.kind === 'loading' ? 'loading' : 'error'}.title`)}</h2>
        ${results.kind === 'ok' && page.returned ? html`<p class="muted" data-cb-range>${T(state, 'results.range', { from: numberText(state, page.offset + 1), to: numberText(state, page.offset + page.returned), total: numberText(state, total) })}</p>` : ''}
        <div class="cb-field cb-sort"><label for="cb-sort">${T(state, 'field.sort')}</label><select id="cb-sort" data-change="cb-sort">${optionList(SORT_CHOICES.map((value) => ({ value, selected: value === sort, label: T(state, `sort.${value}`) })))}</select></div>
      </div>
      ${results.kind === 'ok' && results.stale ? html`<p class="notice notice--warn" role="status" data-cb-stale>${T(state, 'state.stale.results')}</p>` : ''}
      ${renderChips(state, ui)}
      ${results.kind === 'ok' ? renderFacets(state, results.payload) : ''}
      <div class="cb-browser ${rows.length ? '' : 'cb-browser--single'}">
        <div class="cb-results">${renderResults(state, ui, results)}${renderPaging(state, ui, results)}</div>
        ${renderDetail(state, ui, rows, results, detail)}
      </div>
    </section>
    <p class="muted cb-foot">${T(state, 'page.readOnly')}</p>
  </div>`
}

const FIELD_ROWS = ['credits', 'subject', 'delivery', 'classes', 'schedules', 'instructors', 'description', 'release']
const compareValue = (state, entry, name) => {
  const none = T(state, 'compare.none')
  const kinds = (entry.classes?.kinds ?? []).map((kind) => T(state, `section.kind.${kind}`))
  switch (name) {
    case 'credits': return entry.credits === null ? none : T(state, 'course.credits', { credits: entry.credits })
    case 'subject': return entry.subject ?? none
    case 'delivery': return entry.classes?.delivery?.length ? listText(state, entry.classes.delivery.map((id) => deliveryText(state, id))) : none
    case 'classes': return entry.classes?.total ? T(state, 'course.classes', { count: entry.classes.total, period: entry.classes.period ?? '' }) : T(state, 'course.classesNone')
    case 'schedules': return kinds.length ? listText(state, kinds) : none
    case 'instructors': {
      const names = entry.classes?.instructors ?? []
      return !names.length ? none : names.length > 3 ? T(state, 'compare.moreInstructors', { names: listText(state, names.slice(0, 3)), count: names.length - 3 }) : listText(state, names)
    }
    case 'description': return entry.description?.present ? (entry.description.summary || none) : T(state, 'detail.descriptionMissing')
    default: return entry.catalogReleaseId ?? none
  }
}

export const renderCompare = (state) => {
  const ui = browseOf(state)
  const reads = readsOf(state)
  const current = releaseKeyOf(provenanceOf(payloadOf(reads.results) ?? payloadOf(reads.capabilities)))
  // A comparison belongs to the release it was made in; once another release is read, its courses are not shown as current.
  const items = ui.compare.filter((entry) => !current || entry.releaseKey === current)
  return html`<div class="cb" data-catalog-compare data-container="catalog-browse.comparison">
    <h1 id="page-title" class="page-title">${T(state, 'route.compare')}</h1>
    ${header(state, payloadOf(reads.results) ?? payloadOf(reads.capabilities), Boolean(state.catalogBrowseFixture))}
    ${notice(state, ui)}
    <section class="cb-panel" aria-labelledby="cb-compare-h">
      <div class="cb-panel__head"><h2 id="cb-compare-h">${T(state, 'compare.title')}</h2>${items.length ? html`<button type="button" class="btn" data-action="cb-compare-clear">${T(state, 'compare.clear')}</button>` : ''}</div>
      ${items.length ? html`<ul class="cb-compare" aria-label="${T(state, 'compare.items')}" data-cb-compare-count="${items.length}" data-cb-compare-limit="${COMPARE_LIMIT}">${items.map((entry) => html`<li><article class="cb-compared" data-course="${entry.courseId}">
        <h3><bdi>${entry.code}</bdi> · ${entry.title}</h3>
        <dl class="cb-dl">${FIELD_ROWS.map((name) => html`<div><dt>${T(state, `compare.field.${name}`)}</dt><dd>${compareValue(state, entry, name)}</dd></div>`)}</dl>
        <p class="cb-actions"><button type="button" class="btn" data-action="cb-open" data-id="${entry.courseId}">${T(state, 'compare.open', { code: entry.code })}</button> <button type="button" class="btn" data-action="cb-compare-remove" data-id="${entry.courseId}">${T(state, 'compare.remove')}</button></p>
      </article></li>`)}</ul>` : html`<p data-cb-compare-empty>${T(state, 'compare.empty')}</p><p><button type="button" class="btn" data-action="navigate" data-route="browse">${T(state, 'compare.back')}</button></p>`}
    </section>
  </div>`
}

export { RESOURCE_IDS }
