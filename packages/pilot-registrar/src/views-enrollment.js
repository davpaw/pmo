import { html } from '@highered/shared-ui'
import { PROGRAM, SEATS, TERM, matriculation, stageChip } from '@highered/pilot-lifecycle'

export const renderEnrollment = (state) => {
  const apps = state.applications.filter((app) => ['admitted', 'waitlisted', 'enrolled', 'registered'].includes(app.stage))
  const count = (stage) => state.applications.filter((app) => app.stage === stage).length
  return html`<div class="stack">
    <header><h1>Enrollment</h1><p class="muted">${PROGRAM}, ${TERM}. Holds are kept apart from a student’s stage so the cause and owner stay clear.</p></header>
    <dl class="stats">
      <div class="stat"><dt>Seats left</dt><dd>${state.seatsLeft}</dd><small>of ${SEATS}</small></div>
      <div class="stat"><dt>Offers out</dt><dd>${count('admitted')}</dd></div>
      <div class="stat"><dt>Waitlisted</dt><dd>${count('waitlisted')}</dd></div>
      <div class="stat stat--ok"><dt>Enrolled</dt><dd>${count('enrolled')}</dd></div>
      <div class="stat stat--ok"><dt>Registered</dt><dd>${count('registered')}</dd></div>
    </dl>
    <section class="card" aria-labelledby="pipe-title">
      <h2 id="pipe-title">Pipeline</h2>
      ${apps.length ? html`<ul class="plain">${apps.map((app) => {
        const list = matriculation(app)
        return html`<li class="card" data-app="${app.id}">
          <div class="row row--between"><strong>${app.name}</strong>${stageChip(app)}</div>
          <p class="muted">Checklist ${list.items.filter((item) => item.done).length} of ${list.items.length}${app.registration.status === 'registered' ? ' · registered' : ''}</p>
          ${app.holds.map((hold) => html`<form data-form="clear-hold" data-id="${app.id}" data-hold="${hold.id}" class="decide">
            <p class="notice notice--warn"><strong>Hold: ${hold.label}.</strong> Owner: ${hold.owner}. The student cannot register until it is cleared.</p>
            <label for="hold-${hold.id}">Reason for clearing (the student sees it)</label>
            <textarea id="hold-${hold.id}" name="reason" rows="2" maxlength="500" required></textarea>
            <div class="row"><button type="submit" class="btn btn--primary">Clear the hold</button></div>
          </form>`)}
        </li>`
      })}</ul>` : html`<p class="muted">Nobody has been admitted yet.</p>`}
    </section>
  </div>`
}
