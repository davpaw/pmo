import { html } from '@highered/shared-ui'
import { educatorText as T, errorText, listOf, numberOf } from './educator-copy.js'
import { GRADES, lockOf, summaryOf } from './gradebook.js'

const classOf = (state, id) => state.classes.find((item) => item.id === id)
const titleOf = (state, item) => state.classNames[item.id] ?? item.title

const AUDIT_KEYS = { setup: 'audit.setup', report: 'audit.report', grade: 'audit.grade', finalize: 'audit.finalize', unlock: 'audit.unlock' }
const auditLine = (state, entry) => T(state, AUDIT_KEYS[entry.kind], { who: entry.who, title: entry.title ?? '', note: entry.note ?? '', grade: entry.note ?? '' })
const gradeLabel = (state, grade) => (['P', 'NP', 'I'].includes(grade) ? T(state, `grade.${grade}`) : grade)

export const renderClasses = (state) => {
  const active = classOf(state, state.activeClassId)
  return html`<section aria-labelledby="classes-h" data-educator-classes>
    <h2 id="classes-h">${T(state, 'classes.title')}</h2>
    <p class="small muted">${T(state, 'classes.intro')}</p>
    <p class="small muted" data-synthetic>${T(state, 'classes.synthetic')}</p>
    ${state.problem && html`<div class="notice notice--warn" role="alert" data-educator-problem>${errorText(state, state.problem)}</div>`}
    ${state.classes.length === 0 ? html`<p class="muted" data-classes-empty>${T(state, 'classes.none')}</p>` : state.classes.map((item) => html`<article class="card" data-class="${item.id}" data-selected="${item.id === state.activeClassId ? 'yes' : 'no'}">
      <h3>${titleOf(state, item)}</h3>
      <p class="small muted">${T(state, 'classes.card', { term: item.term, sections: item.sections.length, size: item.size })}</p>
      <button type="button" class="btn ${item.id === state.activeClassId ? 'btn--primary' : ''}" data-action="select-class" data-id="${item.id}" aria-pressed="${item.id === state.activeClassId ? 'true' : 'false'}">${item.id === state.activeClassId ? T(state, 'classes.selected') : T(state, 'classes.open', { title: titleOf(state, item) })}</button>
    </article>`)}
    ${active ? html`<section aria-labelledby="roster-h" data-roster="${active.id}">
      <h2 id="roster-h">${T(state, 'roster.title', { title: titleOf(state, active) })}</h2>
      <p class="small muted" data-roster-access>${T(state, 'roster.access')}</p>
      <div class="table-wrap" style="overflow-x:auto;inline-size:0;min-inline-size:100%"><table class="table" data-roster-table>
        <caption class="sr-only">${T(state, 'roster.caption')}</caption>
        <thead><tr><th scope="col">${T(state, 'roster.colName')}</th><th scope="col">${T(state, 'roster.colSection')}</th></tr></thead>
        <tbody>${state.roster.map((student) => html`<tr data-student="${student.id}"><th scope="row">${student.name}</th><td>${student.section}</td></tr>`)}</tbody>
      </table></div>
      <form class="card" data-form="roster-report">
        <div class="field" style="min-inline-size:0"><label for="roster-note">${T(state, 'roster.reportLabel')}</label><input id="roster-note" name="note" maxlength="200" style="inline-size:100%;min-inline-size:0" required /></div>
        <button type="submit" class="btn">${T(state, 'roster.reportSend')}</button>
      </form>
    </section>` : html`<p class="muted" data-roster-empty>${T(state, 'roster.empty')}</p>`}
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

export const renderGradebook = (state) => {
  const active = classOf(state, state.activeClassId)
  if (!active) return html`<section aria-labelledby="gb-h" data-educator-gradebook><h2 id="gb-h">${T(state, 'gb.title')}</h2><p class="muted" data-gb-none>${T(state, 'gb.pick')}</p></section>`
  const grades = state.grades[active.id] ?? {}
  const lock = lockOf(state.finalRequests[active.id], state.proposals)
  const open = lock.state === 'open'
  const summary = summaryOf(state.roster, grades)
  const filter = state.gradeFilter ?? {}
  const search = (filter.search ?? '').trim().toLowerCase()
  const shown = state.roster.filter((student) => (!filter.section || student.section === filter.section) && (!search || student.name.toLowerCase().includes(search)))
  const current = shown.find((student) => student.id === state.activeStudentId) ?? shown[0] ?? null
  const entry = current ? grades[current.id] : null
  const missing = state.missingNames.length ? state.missingNames : summary.missing
  const trail = state.changes.filter((item) => item.classId === active.id && ['grade', 'finalize', 'unlock'].includes(item.kind))
  return html`<section aria-labelledby="gb-h" data-educator-gradebook data-lock="${lock.state}">
    <h2 id="gb-h">${T(state, 'gb.heading', { title: titleOf(state, active) })}</h2>
    <p class="small muted">${T(state, 'gb.intro')}</p>
    ${state.problem && html`<div class="notice notice--warn" role="alert" data-educator-problem>${errorText(state, state.problem)}${state.problem === 'GRADES_MISSING' && state.missingNames.length ? ` ${listOf(state, state.missingNames)}` : ''}</div>`}
    <p data-gb-lock><span class="ds-pill ds-pill--${LOCK_TONE[lock.state]}">${T(state, `gb.lock.${lock.state}`)}</span> ${open ? T(state, 'gb.access') : T(state, 'gb.lockedNote')}</p>
    ${lock.reason && lock.state === 'open' && state.finalRequests[active.id]?.length ? html`<p class="small" data-gb-declined>${T(state, 'gb.declined', { reason: lock.reason })}</p>` : ''}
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
        <div class="row"><button type="submit" class="btn" name="advance" value="stay" ${open ? '' : 'disabled'}>${T(state, 'gb.save')}</button><button type="submit" class="btn btn--primary" name="advance" value="next" ${open ? '' : 'disabled'}>${T(state, 'gb.saveNext')}</button></div>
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
    <h3>${T(state, 'gb.auditTitle')}</h3>
    ${trail.length === 0 ? html`<p class="muted" data-gb-audit-empty>${T(state, 'gb.auditEmpty')}</p>` : html`<ol class="plain small" data-gb-audit>${trail.map((entry) => html`<li>${auditLine(state, entry)}</li>`)}</ol>`}
  </section>`
}
