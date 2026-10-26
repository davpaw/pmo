import { html } from '@highered/shared-ui'
import { OUTCOME, chip, renderTimeline } from '@highered/pilot-kernel'
import { FILE_ITEMS, PROGRAM, SEATS, TERM, reviewTrace, suggestDecision, stageChip, queueButton, noticesFor } from '@highered/pilot-lifecycle'

const QUEUE_GROUPS = Object.freeze([
  ['Ready to decide', (app) => app.stage === 'applicant'],
  ['Waitlist', (app) => app.stage === 'waitlisted'],
  ['Waiting on the applicant', (app) => app.stage === 'more_info_needed'],
  ['Decided', (app) => ['admitted', 'denied', 'enrolled', 'registered'].includes(app.stage)],
])
export const renderApplicationDetail = (state, app) => {
  const trace = reviewTrace(app, state.seatsLeft, state.admissionsCriteria)
  const suggestion = suggestDecision(app, state.seatsLeft, state.admissionsCriteria)
  const SUGGEST = { admit: 'Admit', waitlist: 'Waitlist', 'request-info': 'Ask for more information', deny: 'Review for not admitting' }
  const open = ['applicant', 'waitlisted'].includes(app.stage)
  return html`<article class="card" aria-labelledby="app-title">
    <div class="row row--between"><h2 id="app-title">${app.name}</h2>${stageChip(app)}</div>
    <p class="muted">${app.program}, ${app.term} · Grade average ${app.gpa.toFixed(1)}</p>
    <h3>File</h3>
    <ul class="plain">${FILE_ITEMS.map((item) => html`<li class="request-row"><span>${item.label}</span>${chip(app.file[item.id] ? 'Received' : 'Missing', app.file[item.id] ? 'ok' : 'warn')}</li>`)}
      ${app.request && html`<li class="request-row"><span>Requested: ${app.request.label}</span>${chip(app.request.done ? 'Received' : 'Waiting', app.request.done ? 'ok' : 'warn')}</li>`}</ul>
    <h3>Rules</h3>
    <ul class="plain">${trace.map((item) => html`<li data-rule>${chip(...OUTCOME[item.outcome])} ${item.rule}${item.note && html`<small>${item.note}</small>`}</li>`)}</ul>
    ${open && html`<p class="notice" data-suggestion="${suggestion.decision}"><strong>Suggested: ${SUGGEST[suggestion.decision]}.</strong> ${suggestion.why} Only you can record the decision.</p>`}
    ${app.decision && html`<div class="notice"><strong>${app.decision.by} decided:</strong> ${app.decision.reason}</div>`}
    ${open ? html`<form data-form="application-decision" data-id="${app.id}" class="decide">
      <label for="app-reason-${app.id}">Reason (the applicant sees it)</label>
      <textarea id="app-reason-${app.id}" name="reason" rows="3" maxlength="500" required></textarea>
      <div class="row">
        ${app.stage === 'applicant' ? html`<button type="submit" class="btn btn--primary" name="decision" value="admit">Admit</button>
          <button type="submit" class="btn" name="decision" value="waitlist">Waitlist</button>
          <button type="submit" class="btn" name="decision" value="request-info">Ask for more information</button>` : html`<button type="submit" class="btn btn--primary" name="decision" value="admit">Offer a seat</button>`}
        <button type="submit" class="btn btn--quiet" name="decision" value="deny">Do not admit</button>
      </div>
    </form>` : ''}
    ${noticesFor(state, app)}
    ${renderTimeline(app.timeline)}
  </article>`
}

export const renderApplications = (state) => {
  const apps = state.applications.filter((app) => app.stage !== 'prospect')
  const selected = apps.find((app) => app.id === state.selectedApplicationId)
  return html`<div class="split">
    <section class="queue" aria-labelledby="queue-title">
      <h1 id="queue-title">Applications <span class="count">${apps.filter((app) => app.stage === 'applicant').length}</span></h1>
      <p class="muted">${chip(`${state.seatsLeft} of ${SEATS} seats left`, state.seatsLeft > 0 ? 'ok' : 'warn')} ${PROGRAM}, ${TERM}</p>
      ${QUEUE_GROUPS.map(([label, test]) => {
        const group = apps.filter(test)
        return group.length > 0 && html`<h2 class="small">${label}</h2><ul class="plain">${group.map((app) => queueButton(state, app, 'select-application', `Grade average ${app.gpa.toFixed(1)}`))}</ul>`
      })}
    </section>
    <section class="detail" aria-label="Application detail">${selected ? renderApplicationDetail(state, selected) : html`<div class="card"><p class="muted">Select an application. The assistant may suggest a decision, but only you record it.</p></div>`}</section>
  </div>`
}

