import { html } from '@highered/shared-ui'
import { educatorText as T, errorText } from './educator-copy.js'

const classOf = (state, id) => state.classes.find((item) => item.id === id)
const titleOf = (state, item) => state.classNames[item.id] ?? item.title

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
    ${state.changes.length === 0 ? html`<p class="muted" data-audit-empty>${T(state, 'setup.auditEmpty')}</p>` : html`<ol class="plain small" data-educator-audit>${state.changes.map((entry) => html`<li>${T(state, entry.kind === 'setup' ? 'audit.setup' : 'audit.report', { who: entry.who, title: entry.title ?? '', note: entry.note ?? '' })}</li>`)}</ol>`}
  </section>`
}
