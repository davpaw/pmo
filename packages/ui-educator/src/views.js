import { html } from '@highered/shared-ui'
import { educatorText as T, errorText, listOf, numberOf } from './educator-copy.js'
import { rosterOf } from './data.js'
import { GRADES, lockOf, summaryOf } from './gradebook.js'
import { METHODS, confirmable } from './intake.js'

/** Where a class's gradebook stands: the server's answer in the composed suite, the registrar's decisions in the standalone module. */
const lockFor = (state, id) => (state.serverLock?.[id] ? { state: state.serverLock[id], reason: null } : lockOf(state.finalRequests[id], state.proposals))
const classOf = (state, id) => state.classes.find((item) => item.id === id)
const titleOf = (state, item) => state.classNames[item.id] ?? item.title

const AUDIT_KEYS = { 'lms-grade': 'audit.gradeLms', intake: 'audit.intake', setup: 'audit.setup', report: 'audit.report', grade: 'audit.grade', finalize: 'audit.finalize', unlock: 'audit.unlock' }
const intakeLine = (state, entry) => (entry.defaultGrade
  ? T(state, 'audit.intakeDefault', { who: entry.who, count: entry.count, grade: entry.defaultGrade, exceptions: entry.exceptions.length ? listOf(state, entry.exceptions.map((item) => `${item.name} ${item.grade}`)) : T(state, 'audit.intakeNoExceptions') })
  : T(state, 'audit.intake', { who: entry.who, count: entry.count, method: T(state, `intake.method.${entry.method}`) }))
const auditLine = (state, entry) => entry.kind === 'intake' ? intakeLine(state, entry) : T(state, AUDIT_KEYS[entry.kind], { who: entry.who, title: entry.title ?? '', note: entry.note ?? '', grade: entry.note ?? '', via: entry.via ? T(state, `lms.via.${entry.via}`) : '' })
const gradeLabel = (state, grade) => (['P', 'NP', 'I'].includes(grade) ? T(state, `grade.${grade}`) : grade)

/** A class's graded count and lock state, derived from the stored grades and the registrar's decisions. */
const classStatus = (state, item) => {
  if (state.composed) {
    const known = state.classProgress?.[item.id]
    return known ? html`<p class="small" data-class-status="${item.id}" data-lock="${known.lock}"><span class="ds-pill ds-pill--${LOCK_TONE[known.lock]}">${T(state, `gb.lock.${known.lock}`)}</span> ${T(state, 'classes.progress', { graded: known.summary.graded, total: known.summary.total })}</p>` : ''
  }
  const read = rosterOf(state.person, item.id)
  if (!read.ok) return ''
  const summary = summaryOf(read.roster, state.grades[item.id] ?? {})
  const lock = lockFor(state, item.id)
  return html`<p class="small" data-class-status="${item.id}" data-lock="${lock.state}"><span class="ds-pill ds-pill--${LOCK_TONE[lock.state]}">${T(state, `gb.lock.${lock.state}`)}</span> ${T(state, 'classes.progress', { graded: summary.graded, total: summary.total })}</p>`
}

/** The records privacy panel: the framework that applies to these records and the controls this screen keeps. */
export const renderPrivacy = (state) => html`<section class="card" aria-labelledby="privacy-h" data-educator-privacy>
  <h3 id="privacy-h">${T(state, 'privacy.title')}</h3>
  <p class="small muted">${T(state, 'privacy.intro')}</p>
  <h4>${T(state, 'privacy.frameworks')}</h4>
  <ul class="plain small" data-privacy-frameworks><li>${T(state, 'privacy.ferpa')}</li></ul>
  <h4>${T(state, 'privacy.controls')}</h4>
  <ul class="plain small" data-privacy-controls>${['access', 'confirm', 'registrar', 'export', 'audit', 'model', 'retention'].map((key) => html`<li data-control="${key}">${T(state, `privacy.control.${key}`)}</li>`)}</ul>
  <p class="small muted">${T(state, 'privacy.review')}</p>
</section>`

export const renderClasses = (state) => {
  const active = classOf(state, state.activeClassId)
  return html`<section aria-labelledby="classes-h" data-educator-classes>
    <h2 id="classes-h">${T(state, 'classes.title')}</h2>
    ${state.composed ? '' : html`<p class="small muted" data-synthetic>${T(state, 'classes.synthetic')}</p>`}
    ${state.problem && html`<div class="notice notice--warn" role="alert" data-educator-problem>${errorText(state, state.problem)}</div>`}
    ${state.classes.length === 0 ? html`<p class="muted" data-classes-empty>${T(state, 'classes.none')}</p>` : state.classes.map((item) => html`<article class="card" data-class="${item.id}" data-selected="${item.id === state.activeClassId ? 'yes' : 'no'}">
      <h3>${titleOf(state, item)}</h3>
      <p class="small muted">${T(state, 'classes.card', { term: item.term, sections: item.sections.length, size: item.size })}</p>
      ${classStatus(state, item)}
      <button type="button" class="btn ${item.id === state.activeClassId ? 'btn--primary' : ''}" aria-label="${T(state, 'classes.open', { title: titleOf(state, item) })}" data-action="select-class" data-id="${item.id}" aria-pressed="${item.id === state.activeClassId ? 'true' : 'false'}">${item.id === state.activeClassId ? T(state, 'classes.selected') : T(state, 'classes.openShort')}</button>
    </article>`)}
    ${active ? html`<section aria-labelledby="roster-h" data-roster="${active.id}">
      <h2 id="roster-h">${T(state, 'roster.title', { title: titleOf(state, active) })}</h2>
      <p class="small muted" data-roster-access>${T(state, 'roster.access')}</p>
      <div class="table-wrap" style="overflow-x:auto;inline-size:0;min-inline-size:100%"><table class="table" data-roster-table>
        <caption class="sr-only">${T(state, 'roster.caption')}</caption>
        <thead><tr><th scope="col">${T(state, 'roster.colName')}</th><th scope="col">${T(state, 'roster.colSection')}</th></tr></thead>
        <tbody>${state.roster.map((student) => html`<tr data-student="${student.id}"><th scope="row">${student.name}</th><td>${student.section}</td></tr>`)}</tbody>
      </table></div>
      ${state.composed ? '' : html`<form class="card" data-form="roster-report">
        <div class="field" style="min-inline-size:0"><label for="roster-note">${T(state, 'roster.reportLabel')}</label><input id="roster-note" name="note" maxlength="200" style="inline-size:100%;min-inline-size:0" required /></div>
        <button type="submit" class="btn">${T(state, 'roster.reportSend')}</button>
      </form>`}
    </section>` : html`<p class="muted" data-roster-empty>${T(state, 'roster.empty')}</p>`}
    <p data-educator-boundaries>${T(state, 'privacy.short')}</p>
    ${state.composed ? html`<details><summary class="btn">${T(state, 'privacy.title')}</summary>${renderPrivacy(state)}</details>` : html`
      <button type="button" class="btn" data-action="educator-privacy" aria-expanded="${Boolean(state.privacyDetails)}">${T(state, 'privacy.title')}</button>
      ${state.privacyDetails ? renderPrivacy(state) : ''}`}
  </section>`
}

export const renderSetup = (state) => {
  const active = classOf(state, state.activeClassId)
  return html`<section aria-labelledby="setup-h" data-educator-setup>
    <h2 id="setup-h">${T(state, 'setup.title')}</h2>
    <p class="small muted">${T(state, 'setup.intro')}</p>
    ${state.problem && html`<div class="notice notice--warn" role="alert" data-educator-problem>${errorText(state, state.problem)}</div>`}
    ${active ? html`<form class="card" data-form="class-setup" data-id="${active.id}">
      <div class="field" style="min-inline-size:0"><label for="setup-teacher">${T(state, 'setup.teacher')}</label><input id="setup-teacher" name="teacher" maxlength="80" value="${state.teacherNames[active.id] ?? state.person}" style="inline-size:100%;min-inline-size:0" required /></div>
      <div class="field" style="min-inline-size:0"><label for="setup-class">${T(state, 'setup.class')}</label><input id="setup-class" name="title" maxlength="80" value="${titleOf(state, active)}" style="inline-size:100%;min-inline-size:0" required /></div>
      <button type="submit" class="btn btn--primary">${T(state, 'setup.save')}</button>
    </form>` : html`<p class="muted" data-setup-none>${T(state, 'setup.none')}</p>`}
    <h3>${T(state, 'setup.audit')}</h3>
    ${state.changes.length === 0 ? html`<p class="muted" data-audit-empty>${T(state, 'setup.auditEmpty')}</p>` : html`<ol class="plain small" data-educator-audit>${state.changes.map((entry) => html`<li>${auditLine(state, entry)}</li>`)}</ol>`}
  </section>`
}

const LOCK_TONE = { open: 'ok', 'pending-finalize': 'warn', final: 'info', 'pending-unlock': 'warn' }

/** The part of every gradebook route that says whose class it is, whether it is locked, and what went wrong. */
const gradebookHead = (state, active, lock, open, kind) => html`<h2 id="gb-h">${T(state, kind === 'gradebook' ? 'gb.heading' : `gb.heading.${kind}`, { title: titleOf(state, active) })}</h2>
    <p class="small muted">${T(state, kind === 'gradebook' ? 'gb.intro' : `gb.intro.${kind}`)}</p>
    ${state.problem && html`<div class="notice notice--warn" role="alert" data-educator-problem>${errorText(state, state.problem)}${state.problem === 'GRADES_MISSING' && state.missingNames.length ? ` ${listOf(state, state.missingNames)}` : ''}</div>`}
    <p data-gb-lock><span class="ds-pill ds-pill--${LOCK_TONE[lock.state]}">${T(state, `gb.lock.${lock.state}`)}</span> ${open ? T(state, 'gb.access') : T(state, 'gb.lockedNote')}</p>
    ${lock.reason && lock.state === 'open' && state.finalRequests[active.id]?.length ? html`<p class="small" data-gb-declined>${T(state, 'gb.declined', { reason: lock.reason })}</p>` : ''}`

const gradebookContext = (state) => {
  const active = classOf(state, state.activeClassId)
  if (!active) return null
  const grades = state.grades[active.id] ?? {}
  const lock = lockFor(state, active.id)
  return { active, grades, lock, open: lock.state === 'open', summary: summaryOf(state.roster, grades) }
}
const pickAClass = (state, kind) => html`<section aria-labelledby="gb-h" data-educator-${kind}><h2 id="gb-h">${T(state, kind === 'gradebook' ? 'gb.title' : `gb.title.${kind}`)}</h2><p class="muted" data-gb-none>${T(state, 'gb.pick')}</p></section>`

/** Gradebook: the summary, the filters, guided entry, the grades, the finalize check and the unlock request. */
export const renderGradebook = (state) => {
  const context = gradebookContext(state)
  if (!context) return pickAClass(state, 'gradebook')
  const { active, grades, lock, open, summary } = context
  const filter = state.gradeFilter ?? {}
  const search = (filter.search ?? '').trim().toLowerCase()
  const shown = state.roster.filter((student) => (!filter.section || student.section === filter.section) && (!search || student.name.toLowerCase().includes(search)))
  const current = shown.find((student) => student.id === state.activeStudentId) ?? shown[0] ?? null
  const entry = current ? grades[current.id] : null
  const previous = current ? shown[shown.findIndex((student) => student.id === current.id) - 1] ?? null : null
  const missing = state.missingNames.length ? state.missingNames : summary.missing
  return html`<section aria-labelledby="gb-h" data-educator-gradebook data-lock="${lock.state}">
    ${gradebookHead(state, active, lock, open, 'gradebook')}
    <dl class="small" data-gb-summary>
      <dt>${T(state, 'gb.cardRoster')}</dt><dd data-card="roster">${summary.total}</dd>
      <dt>${T(state, 'gb.cardGraded')}</dt><dd data-card="graded">${T(state, 'gb.gradedOf', { graded: summary.graded, total: summary.total })}</dd>
      <dt>${T(state, 'gb.cardAverage')}</dt><dd data-card="average">${summary.average === null ? T(state, 'gb.averageNone') : numberOf(state, summary.average)}</dd>
    </dl>
    <p class="small muted">${T(state, 'gb.averageNote')}</p>
    <form class="card" data-form="grade-filter" aria-label="${T(state, 'gb.filterTitle')}">
      <div class="fields">
        <div class="field" style="min-inline-size:0"><label for="gb-section">${T(state, 'gb.section')}</label><select id="gb-section" name="section" style="inline-size:100%;min-inline-size:0"><option value="">${T(state, 'gb.any')}</option>${active.sections.map((section) => html`<option value="${section}" ${filter.section === section ? 'selected' : ''}>${section}</option>`)}</select></div>
        <div class="field field--grow" style="min-inline-size:0"><label for="gb-search">${T(state, 'gb.search')}</label><input id="gb-search" name="search" maxlength="60" value="${filter.search ?? ''}" style="inline-size:100%;min-inline-size:0" /></div>
      </div>
      <button type="submit" class="btn">${T(state, 'gb.filter')}</button>
    </form>
    <section class="card" aria-labelledby="gb-guided-h" data-gb-guided>
      <h3 id="gb-guided-h">${T(state, 'gb.guidedTitle')}</h3>
      ${current ? html`<form class="stack" data-form="grade-entry" data-id="${active.id}" data-student="${current.id}">
        <p data-gb-current><strong>${T(state, 'gb.current')}</strong> ${current.name}</p>
        <div class="field" style="min-inline-size:0"><label for="gb-grade">${T(state, 'gb.grade')}</label><select id="gb-grade" name="grade" ${open ? '' : 'disabled'} style="inline-size:100%;min-inline-size:0"><option value="">${T(state, 'gb.chooseGrade')}</option>${GRADES.map((grade) => html`<option value="${grade}" ${entry?.grade === grade ? 'selected' : ''}>${gradeLabel(state, grade)}</option>`)}</select></div>
        <div class="field" style="min-inline-size:0"><label for="gb-comment">${T(state, 'gb.comment')}</label><input id="gb-comment" name="comment" maxlength="200" value="${entry?.comment ?? ''}" ${open ? '' : 'disabled'} style="inline-size:100%;min-inline-size:0" /></div>
        <div class="row"><button type="button" class="btn" data-action="prev-student" data-id="${previous?.id ?? ''}" ${previous ? '' : 'disabled'}>${T(state, 'gb.previous')}</button><button type="submit" class="btn" name="advance" value="stay" ${open ? '' : 'disabled'}>${T(state, 'gb.save')}</button><button type="submit" class="btn btn--primary" name="advance" value="next" ${open ? '' : 'disabled'}>${T(state, 'gb.saveNext')}</button></div>
      </form>` : html`<p class="muted" data-gb-no-student>${T(state, 'gb.noStudent')}</p>`}
    </section>
    <div class="table-wrap" style="overflow-x:auto;inline-size:0;min-inline-size:100%"><table class="table" data-gb-table>
      <caption class="sr-only">${T(state, 'gb.listCaption')}</caption>
      <thead><tr><th scope="col">${T(state, 'gb.colName')}</th><th scope="col">${T(state, 'gb.colSection')}</th><th scope="col">${T(state, 'gb.colGrade')}</th><th scope="col">${T(state, 'gb.colComment')}</th></tr></thead>
      <tbody>${shown.map((student) => html`<tr data-student="${student.id}" data-graded="${grades[student.id]?.grade ? 'yes' : 'no'}"><th scope="row"><button type="button" class="btn btn--link" data-action="select-student" data-id="${student.id}" aria-label="${T(state, 'gb.open', { name: student.name })}">${student.name}</button></th><td>${student.section}</td><td>${grades[student.id]?.grade ? gradeLabel(state, grades[student.id].grade) : T(state, 'gb.noGrade')}</td><td>${grades[student.id]?.comment ?? ''}</td></tr>`)}</tbody>
    </table></div>
    <section class="card" aria-labelledby="gb-final-h" data-gb-finalize>
      <h3 id="gb-final-h">${T(state, 'gb.finalizeTitle')}</h3>
      ${missing.length > 0 ? html`<p data-gb-missing>${T(state, 'gb.finalizeMissing', { count: missing.length, names: listOf(state, missing) })}</p>` : html`<p data-gb-ready>${T(state, 'gb.finalizeReady')}</p>`}
      ${lock.state === 'pending-finalize' ? html`<p class="muted" data-gb-waiting>${T(state, 'gb.finalizeWaiting')}</p>` : html`<button type="button" class="btn btn--primary" data-action="finalize-class" data-id="${active.id}" ${open && missing.length === 0 ? '' : 'disabled'}>${T(state, 'gb.finalizeButton')}</button>`}
    </section>
    ${lock.state === 'final' ? html`<form class="card" data-form="unlock-request" data-id="${active.id}">
      <h3>${T(state, 'gb.unlockTitle')}</h3>
      <div class="field" style="min-inline-size:0"><label for="gb-unlock">${T(state, 'gb.unlockReason')}</label><input id="gb-unlock" name="reason" maxlength="300" required style="inline-size:100%;min-inline-size:0" /></div>
      <button type="submit" class="btn">${T(state, 'gb.unlockSend')}</button>
    </form>` : lock.state === 'pending-unlock' ? html`<p class="muted" data-gb-unlock-pending>${T(state, 'gb.unlockPending')}</p>` : ''}
    ${renderPrivacy(state)}
  </section>`
}

/** Intake: read pasted text into proposed rows and confirm them row by row. */
export const renderIntakeRoute = (state) => {
  const context = gradebookContext(state)
  if (!context) return pickAClass(state, 'intake')
  const { active, lock, open } = context
  return html`<section aria-labelledby="gb-h" data-educator-intake data-lock="${lock.state}">
    ${gradebookHead(state, active, lock, open, 'intake')}
    ${open ? renderIntake(state, active) : html`<p class="muted" data-gb-intake-locked>${T(state, 'gb.intakeLocked')}</p>`}
    ${renderPrivacy(state)}
  </section>`
}

/** History: every grade, intake, finalize and unlock entry for the class. */
export const renderHistory = (state) => {
  const context = gradebookContext(state)
  if (!context) return pickAClass(state, 'history')
  const { active, lock, open } = context
  const trail = state.changes.filter((item) => item.classId === active.id && ['grade', 'lms-grade', 'finalize', 'unlock', 'intake'].includes(item.kind))
  return html`<section aria-labelledby="gb-h" data-educator-history data-lock="${lock.state}">
    ${gradebookHead(state, active, lock, open, 'history')}
    <h3>${T(state, 'gb.auditTitle')}</h3>
    ${trail.length === 0 ? html`<p class="muted" data-gb-audit-empty>${T(state, 'gb.auditEmpty')}</p>` : html`<ol class="plain small" data-gb-audit>${trail.map((entry) => html`<li>${auditLine(state, entry)}</li>`)}</ol>`}
    ${renderPrivacy(state)}
  </section>`
}

const reasonText = (state, row, code) => T(state, `intake.reason.${code}`, { grade: row.suggestion ?? '' })

const renderIntake = (state, active) => {
  const intake = state.intake?.classId === active.id ? state.intake : null
  const method = intake?.method ?? 'csv'
  const confirmed = intake ? intake.rows.filter((row) => row.confirmed).length : 0
  return html`<section class="card" aria-labelledby="gb-intake-h" data-gb-intake>
    <h3 id="gb-intake-h">${T(state, 'intake.title')}</h3>
    <p class="small muted">${T(state, 'intake.intro')}</p>
    <form class="stack" data-form="intake-stage" data-id="${active.id}">
      <div class="field" style="min-inline-size:0"><label for="gb-method">${T(state, 'intake.method')}</label><select id="gb-method" name="method" style="inline-size:100%;min-inline-size:0">${METHODS.map((item) => html`<option value="${item}" ${item === method ? 'selected' : ''}>${T(state, `intake.method.${item}`)}</option>`)}</select></div>
      <div class="field" style="min-inline-size:0"><label for="gb-default">${T(state, 'intake.defaultGrade')}</label><select id="gb-default" name="defaultGrade" style="inline-size:100%;min-inline-size:0"><option value="">${T(state, 'intake.defaultNone')}</option>${GRADES.map((grade) => html`<option value="${grade}" ${intake?.defaultGrade === grade ? 'selected' : ''}>${grade}</option>`)}</select></div>
      <div class="field" style="min-inline-size:0"><label for="gb-text">${T(state, 'intake.text')}</label><textarea id="gb-text" name="text" rows="5" maxlength="20000" style="inline-size:100%;min-inline-size:0"></textarea></div>
      <ul class="small muted plain">${METHODS.map((item) => html`<li>${T(state, `intake.method.${item}`)}: ${T(state, `intake.hint.${item}`)}</li>`)}</ul>
      <button type="submit" class="btn">${T(state, 'intake.read')}</button>
    </form>
    ${intake ? html`<div data-gb-review>
      <h4>${T(state, 'intake.review', { count: intake.rows.length })}</h4>
      <div class="table-wrap" style="overflow-x:auto;inline-size:0;min-inline-size:100%"><table class="table" data-intake-table>
        <caption class="sr-only">${T(state, 'intake.caption')}</caption>
        <thead><tr><th scope="col">${T(state, 'intake.col.line')}</th><th scope="col">${T(state, 'intake.col.read')}</th><th scope="col">${T(state, 'intake.col.student')}</th><th scope="col">${T(state, 'intake.col.grade')}</th><th scope="col">${T(state, 'intake.col.status')}</th><th scope="col">${T(state, 'intake.col.confirm')}</th></tr></thead>
        <tbody>${intake.rows.map((row) => html`<tr data-intake-row="${row.key}" data-status="${row.status}" data-confirmed="${row.confirmed ? 'yes' : 'no'}">
          <td>${row.source === 'default' ? T(state, 'intake.source.default') : row.line}</td><td style="overflow-wrap:anywhere">${row.input}${row.raw && row.source !== 'default' ? ` — ${row.raw}` : ''}</td><td style="overflow-wrap:anywhere">${row.name ?? ''}</td><td>${row.grade ?? ''}</td>
          <td>${T(state, `intake.status.${row.status}`)} ${row.reasons.map((code) => html`<span class="small" style="display:block">${reasonText(state, row, code)}</span>`)}</td>
          <td>${confirmable(row) ? html`<button type="button" class="btn" data-action="intake-row" data-key="${row.key}" aria-pressed="${row.confirmed ? 'true' : 'false'}">${row.confirmed ? T(state, 'intake.confirmed', { name: row.name }) : T(state, 'intake.confirm', { name: row.name })}</button>` : T(state, 'intake.cannot')}</td>
        </tr>`)}</tbody>
      </table></div>
      <p data-intake-count>${T(state, 'intake.confirmedCount', { count: confirmed })}</p>
      <div class="row"><button type="button" class="btn btn--primary" data-action="apply-intake" data-id="${active.id}" ${confirmed ? '' : 'disabled'}>${T(state, 'intake.apply')}</button><button type="button" class="btn" data-action="discard-intake">${T(state, 'intake.discard')}</button></div>
    </div>` : ''}
  </section>`
}
