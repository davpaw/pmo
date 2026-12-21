import { createFormatters, html, raw } from '@highered/shared-ui'
import { chip } from '@highered/ui-kernel'
import { formatText, say, sayPlain, preferencesOf } from './enrollment-copy.js'
import { PIPELINE_STAGES, checklistCount, checklistOf, countsOf, depositOf, enrollmentUiOf, holdAgeDays, holdsOf, ownedElsewhere, selectionOf, stageOf } from './enrollment-model.js'

/**
 * The registrar Enrollment screen: a program and term switcher, counts with their meaning, each student's checklist with
 * its items and owners, a holds-only filter with the age of each hold, and clearing a hold in two steps (a reason the
 * student sees, then a confirmation that states the effect). A hold another office owns has no clear action. Words are in
 * enrollment-copy.js; dates, numbers and money use the shared formatters (G-036). Clearing is the existing `clearHold` action.
 */
const checked = (on) => (on ? raw('checked') : '')
const selected = (on) => (on ? raw('selected') : '')

const switcher = (state, say_, selection, ui) => html`<div class="row" role="group" data-enrollment-switch aria-label="${say_('switch.label')}">
  <label for="enrollment-program">${say_('switch.program')}</label>
  <select id="enrollment-program" name="program" data-change="enrollment-select">${selection.programs.map((program) => html`<option value="${program}" ${selected(program === selection.program)}>${program}</option>`)}</select>
  <label for="enrollment-term">${say_('switch.term')}</label>
  <select id="enrollment-term" name="term" data-change="enrollment-select">${selection.terms.map((term) => html`<option value="${term}" ${selected(term === selection.term)}>${term}</option>`)}</select>
  <label class="row"><input type="checkbox" name="holdsOnly" data-change="enrollment-holds-only" ${checked(ui.holdsOnly)} /> <span>${say_('filter.holdsOnly')}</span></label>
</div>`

const stats = (state, say_, selection, counts, f) => html`<dl class="stats" aria-label="${say_('stats.label')}" data-enrollment-counts>
  <div class="stat"><dt>${say_('stat.seats')}</dt><dd data-stat="seats">${selection.seatsKnown ? f.number(selection.seatsLeft) : say_('stat.notLoaded')}</dd>${selection.seatsKnown ? html`<small>${say_('stat.seatsOf', { total: formatText(state).number(selection.seats) })}</small>` : ''}</div>
  <div class="stat"><dt>${say_('stat.offers')}</dt><dd data-stat="offers">${f.number(counts.offers)}</dd></div>
  <div class="stat"><dt>${say_('stat.waitlisted')}</dt><dd data-stat="waitlisted">${f.number(counts.waitlisted)}</dd></div>
  <div class="stat stat--ok"><dt>${say_('stat.enrolled')}</dt><dd data-stat="enrolled">${f.number(counts.enrolled)}</dd></div>
  <div class="stat stat--ok"><dt>${say_('stat.registered')}</dt><dd data-stat="registered">${f.number(counts.registered)}</dd></div>
</dl>`

const itemLabel = (state, say_, app, item) => (item.id === 'offer' ? say_('item.offer', { deposit: formatText(state).money(depositOf(app)) }) : ['aid', 'health', 'orientation'].includes(item.id) ? say_(`item.${item.id}`) : item.label)

const checklist = (state, say_, app, f, open) => {
  const count = checklistCount(app)
  return html`<p class="muted">${say_('checklist.count', { done: formatText(state).number(count.done), total: formatText(state).number(count.total) })}</p>
  ${open ? html`<ul class="plain" aria-label="${say_('checklist.items', { name: app.name })}" data-checklist="${app.id}">${checklistOf(app).map((item) => html`<li data-item="${item.id}" data-done="${String(item.done)}">
    ${chip(say_(item.done ? 'checklist.done' : 'checklist.open'), item.done ? 'ok' : 'warn', preferencesOf(state))} ${itemLabel(state, say_, app, item)} <small class="muted">${say_('checklist.owner', { owner: item.owner ?? sayPlain(state)('owner.student') })}</small></li>`)}</ul>` : ''}`
}

const isOpen = (ui, app) => ui.open === app.id || ui.pending?.appId === app.id
const clearable = (app) => (app.holds ?? []).some((hold) => !ownedElsewhere(hold))
/** One control per student: it opens the checklist and, for a hold this office may clear, the reason form. */
const openButton = (say_, app, open) => html`<div class="row"><button type="button" class="btn${clearable(app) && !open ? ' btn--primary' : ''}" data-action="enrollment-open" data-id="${app.id}" aria-expanded="${String(open)}">${say_(open ? 'open.close' : clearable(app) ? 'open.clear' : 'open.checklist')}</button></div>`

const holdAge = (say_, hold, f, nowMs) => {
  const days = holdAgeDays(hold, nowMs)
  return days === null ? say_('hold.ageUnknown') : html`${say_('hold.age', { count: days })} (${f.date(hold.placedAt ?? hold.at)})`
}

const reasonForm = (state, say_, app, hold, ui) => {
  const error = ui.error?.holdId === hold.id && ui.error.code === 'reason'
  return html`<form data-form="clear-hold" data-id="${app.id}" data-hold="${hold.id}" class="decide">
    <label for="hold-${hold.id}">${say_('reason.label')}</label>
    <textarea id="hold-${hold.id}" name="reason" rows="3" maxlength="500" required ${error ? raw('aria-invalid="true" aria-describedby="hold-error-' + hold.id.replace(/[^A-Za-z0-9_-]/g, '') + '"') : ''}>${ui.drafts[hold.id] ?? ''}</textarea>
    ${error ? html`<p role="alert" class="notice notice--warn" id="hold-error-${hold.id.replace(/[^A-Za-z0-9_-]/g, '')}">${say_('error.reason')}</p>` : ''}
    <p class="muted">${say_('reason.draftNote')}</p>
    <div class="row"><button type="button" class="btn" data-action="enrollment-draft" data-id="${app.id}" data-hold="${hold.id}">${say_('reason.draft')}</button>
      <button type="submit" class="btn btn--primary">${say_('reason.review')}</button></div>
  </form>`
}

const confirmForm = (state, say_, app, hold, ui) => {
  const effect = ui.error?.holdId === hold.id && ui.error.code === 'effect'
  const failed = ui.error?.holdId === hold.id && ui.error.code === 'unavailable'
  return html`<form data-form="confirm-clear-hold" data-id="${app.id}" data-hold="${hold.id}" class="decide card" aria-labelledby="confirm-title-${app.id}">
    <h3 id="confirm-title-${app.id}">${say_('confirm.title', { name: app.name })}</h3>
    <p><strong>${say_('confirm.reason')}</strong></p>
    <blockquote data-confirm-reason>${ui.pending.reason}</blockquote>
    <p data-confirm-effect>${say_('confirm.effect', { label: hold.label, name: app.name })}</p>
    <label class="row"><input type="checkbox" name="effect" required /> <span>${say_('confirm.checkbox')}</span></label>
    ${effect ? html`<p role="alert" class="notice notice--warn">${say_('error.effect')}</p>` : ''}
    ${failed ? html`<p role="alert" class="notice notice--warn">${say_('error.unavailable')}</p>` : ''}
    <div class="row"><button type="submit" class="btn btn--primary">${say_('confirm.submit')}</button>
      <button type="button" class="btn" data-action="enrollment-back">${say_('confirm.back')}</button></div>
  </form>`
}

const holdBlock = (state, say_, app, hold, ui, f, nowMs, open) => {
  const owner = hold.owner ? hold.owner : sayPlain(state)('hold.ownerNone')
  const pending = ui.pending?.appId === app.id && ui.pending.holdId === hold.id
  return html`<div class="stack" data-hold-row="${hold.id}" data-hold-owner-elsewhere="${String(ownedElsewhere(hold))}">
    <p class="notice notice--warn"><strong>${say_('hold.summary', { label: hold.label, owner })}</strong></p>
    <p class="muted" data-hold-age>${holdAge(say_, hold, f, nowMs)}</p>
    ${ownedElsewhere(hold) ? html`<p data-hold-readonly>${say_('hold.readonly', { owner })}</p>` : pending ? confirmForm(state, say_, app, hold, ui) : open ? reasonForm(state, say_, app, hold, ui) : ''}
  </div>`
}

export const renderEnrollment = (state) => {
  const say_ = say(state), ui = enrollmentUiOf(state), selection = selectionOf(state)
  const f = createFormatters(preferencesOf(state)), nowMs = state.enrollmentNow ? Date.parse(state.enrollmentNow) : Date.now()
  const header = html`<header><h1>${say_('title')}</h1></header>${switcher(state, say_, selection, ui)}`
  if (!selection.loaded) {
    return html`<div class="stack" data-enrollment>${header}<section class="card" role="status" data-enrollment-state="not-loaded"><h2>${say_('notLoaded.title')}</h2><p>${say_('notLoaded.body', { program: selection.program, term: selection.term })}</p></section></div>`
  }
  const all = selection.applications, counts = countsOf(all)
  const apps = all.filter((app) => PIPELINE_STAGES.includes(app.stage))
  const holds = holdsOf(apps)
  const shown = ui.holdsOnly ? apps.filter((app) => (app.holds ?? []).length) : apps
  return html`<div class="stack" data-enrollment data-program="${selection.program}" data-term="${selection.term}">
    ${header}
    ${stats(state, say_, selection, counts, f)}
    ${selection.seatsKnown ? '' : html`<p class="notice notice--warn" role="status" data-seats-not-loaded>${say_('seats.notLoaded')}</p>`}
    <section class="card" aria-labelledby="pipe-title">
      <h2 id="pipe-title">${say_('pipeline.title')}</h2>
      <p class="muted" data-holds-summary>${say_('filter.summary', { count: holds.length })}</p>
      ${shown.length ? html`<ul class="plain">${shown.map((app) => {
        const stage = stageOf(app), open = isOpen(ui, app)
        return html`<li class="card" data-app="${app.id}">
          <div class="row row--between"><strong>${app.name}</strong>${chip(say_(`stage.${stage.id}`), stage.tone, preferencesOf(state))}</div>
          ${checklist(state, say_, app, f, open)}
          ${(app.holds ?? []).map((hold) => holdBlock(state, say_, app, hold, ui, f, nowMs, open))}
          ${openButton(say_, app, open)}
        </li>`
      })}</ul>` : html`<p class="muted">${say_(ui.holdsOnly && apps.length ? 'pipeline.noHolds' : 'pipeline.empty')}</p>`}
    </section>
  </div>`
}
