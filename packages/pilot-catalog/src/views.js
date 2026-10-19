import { html } from '@highered/shared-ui'
import { chip, pausedNote } from '@highered/pilot-kernel'
import { PUBLICATION_CEILINGS } from '@highered/catalog'
import { STATUS_CHIP, catalogData, releaseStatus } from './data.js'

const BLOCKER_TEXT = (blocker) => {
  if (blocker.startsWith('open-conflicts')) return 'There are more open source conflicts than the registrar allows.'
  if (blocker.startsWith('course-drop')) return 'The draft has lost more courses than the registrar allows.'
  if (blocker.startsWith('release-is-')) return 'This release is no longer a draft.'
  return 'This draft cannot be sent yet.'
}

export const renderReleases = (state) => {
  const releases = catalogData().releases()
  const conflicts = catalogData().conflicts({ status: 'review-required' })
  const mine = state.role === 'catalog-manager'
  return html`<section aria-labelledby="releases-h">
    <h2 id="releases-h">Releases</h2>
    ${pausedNote(state)}
    <div class="card">
      <ul class="plain">
        ${releases.map((release) => {
          const status = releaseStatus(state, release)
          const [label, tone] = STATUS_CHIP[status]
          const gate = catalogData().publicationGate(release.id, state.publicationRules)
          return html`<li class="row row--between" data-release="${release.id}">
            <span><strong>${release.id}</strong><br /><span class="small muted">${release.source} · ${release.courseCount} courses</span></span>
            ${chip(label, tone)}
            ${status === 'draft' && (gate.allowed
              ? (mine && html`<button type="button" class="btn btn--primary" data-action="request-publication" data-id="${release.id}">Send to the registrar</button>`)
              : html`<span class="small muted">${gate.blockers.map(BLOCKER_TEXT)[0]}</span>`)}
            ${status === 'awaiting-registrar' && html`<span class="small muted">Waiting for a decision.</span>`}
          </li>`
        })}
      </ul>
    </div>
    <div class="card">
      <h3>Open source conflicts</h3>
      ${conflicts.length === 0 ? html`<p class="small muted">No conflicts are waiting for review.</p>`
        : html`<ul class="plain">${conflicts.map((item) => html`<li data-conflict="${item.id}"><strong>${item.courseId}</strong> · ${item.field}: ${item.values.map((value) => `${value.source} says ${value.value}`).join('; ')}</li>`)}</ul>`}
      <p class="small muted">A draft goes to the registrar only when open conflicts are within the gate (${state.publicationRules.maxOpenConflicts} allowed now).</p>
    </div>
  </section>`
}

export const renderPublicationRules = (state) => {
  const rules = state.publicationRules
  const registrar = state.role === 'registrar'
  return html`<section aria-labelledby="gate-h">
    <h2 id="gate-h">Publication gate</h2>
    ${pausedNote(state)}
    ${state.publicationRuleErrors.length > 0 && html`<div class="notice notice--warn" role="alert"><ul class="plain">${state.publicationRuleErrors.map((item) => html`<li>${item}</li>`)}</ul></div>`}
    ${registrar ? html`<form class="card" data-form="publication-rules">
        <h3>When a draft may come to you</h3>
        <div class="fields">
          <div class="field"><label for="rule-conflicts">Open source conflicts allowed</label>
            <input id="rule-conflicts" name="maxOpenConflicts" type="number" min="0" max="${PUBLICATION_CEILINGS.maxOpenConflicts}" step="1" value="${rules.maxOpenConflicts}" /></div>
          <div class="field"><label for="rule-drop">Courses the draft may lose, in percent</label>
            <input id="rule-drop" name="maxCourseDropPct" type="number" min="0" max="${PUBLICATION_CEILINGS.maxCourseDropPct}" step="1" value="${rules.maxCourseDropPct}" /></div>
        </div>
        <p class="small muted">The most allowed is ${PUBLICATION_CEILINGS.maxOpenConflicts} conflicts and ${PUBLICATION_CEILINGS.maxCourseDropPct}%. It applies to new requests; one already sent keeps what it was checked against.</p>
        <button type="submit" class="btn btn--primary">Save</button>
      </form>`
      : html`<div class="card">
        <h3>When a draft may come to the registrar</h3>
        <p>A draft may carry ${rules.maxOpenConflicts} open source conflicts and lose up to ${rules.maxCourseDropPct}% of its courses.</p>
        <p class="small muted">Only the registrar changes this, so the catalog manager cannot loosen the check on their own work.</p>
      </div>`}
  </section>`
}
