import { renderCommitteeReview } from './committee-review.js'
import { html, raw, toHtml } from '@highered/shared-ui'
import { OUTCOME, chip, renderTimeline } from '@highered/ui-kernel'
import { FILE_ITEMS, PROGRAM, SEATS, TERM, reviewTrace, suggestDecision, stageChipFor, noticesFor } from '@highered/ui-lifecycle'
import { GRADE_SCALE, admissionsMessage as m, listOf, numberOf } from './admissions-copy.js'
import { ADMISSIONS_EVALUATION_RUBRIC, admissionsCohortAnalytics, admissionsSchoolFor, runAdmissionsEvaluationWorkflow } from './evaluation.js'

const QUEUE_GROUPS = Object.freeze([
  ['queue.group.ready', (app) => app.stage === 'applicant'],
  ['queue.group.waitlist', (app) => app.stage === 'waitlisted'],
  ['queue.group.waiting', (app) => app.stage === 'more_info_needed'],
  ['queue.group.decided', (app) => ['admitted', 'denied', 'enrolled', 'registered'].includes(app.stage)],
])
const itemLabel = (state, item) => { const text = toHtml(m(state, `item.${item.id}`)); return text.startsWith('item.') ? item.label : text }
const plain = (state, id, values) => toHtml(m(state, id, values))
const stageLabel = (state, app) => chip(app.offer.status === 'declined' ? plain(state, 'stage.offerDeclined') : plain(state, `stage.${app.stage}`), stageChipFor(app)[1])
/** A queue row; the same markup as the lifecycle queue button, with the stage named in the person's language. */
const queueRow = (state, app, detail) => html`<li><button type="button" class="queue-item" data-action="select-application" data-id="${app.id}" ${app.id === state.selectedApplicationId ? raw('aria-current="true"') : ''}>
  <span><strong>${app.name}</strong><small>${detail}</small></span>${stageLabel(state, app)}</button></li>`
/** The finding for one rule, whole and in the person's language; item names and numbers are formatted for the locale. */
const ruleNote = (state, app, item) => {
  if (!item.noteKey) return ''
  if (item.id === 'file' && item.values.missing.length) {
    const names = item.values.missing.map((id) => id === 'requested' ? app.request.label : itemLabel(state, FILE_ITEMS.find((file) => file.id === id)))
    return m(state, item.noteKey, { items: listOf(state, names) })
  }
  if (item.id === 'grades') return m(state, item.noteKey, { value: numberOf(state, item.values.value), min: numberOf(state, item.values.min) })
  return m(state, item.noteKey, item.values)
}
const gradeText = (state, app) => plain(state, 'queue.gpa', { value: numberOf(state, app.gpa), scale: numberOf(state, GRADE_SCALE) })

export const renderApplicationDetail = (state, app) => {
  const trace = reviewTrace(app, state.seatsLeft, state.admissionsCriteria)
  const suggestion = suggestDecision(app, state.seatsLeft, state.admissionsCriteria)
  const open = ['applicant', 'waitlisted'].includes(app.stage)
  const received = FILE_ITEMS.filter((item) => app.file[item.id])
  const lacking = FILE_ITEMS.filter((item) => !app.file[item.id])
  // The request is drafted from what is missing, for the officer to edit; it is sent only by the officer's own button press.
  const draft = app.stage === 'applicant' && lacking.length ? plain(state, 'form.draft', { items: listOf(state, lacking.map((item) => itemLabel(state, item))) }) : ''
  return html`<article class="card" aria-labelledby="app-title">
    <div class="row row--between"><h2 id="app-title">${app.name}</h2>${stageLabel(state, app)}</div>
    <p class="muted">${app.program}, ${app.term} · ${gradeText(state, app)}</p>
    ${composedOfferView(app)}
    <h3>${m(state, 'detail.file')}</h3>
    <ul class="plain">${FILE_ITEMS.map((item) => html`<li class="request-row"><span>${itemLabel(state, item)}</span><span>${chip(plain(state, app.file[item.id] ? 'detail.received' : 'detail.missing'), app.file[item.id] ? 'ok' : 'warn')} ${app.file[item.id] ? html`<button type="button" class="btn btn--quiet" data-action="open-admissions-attachment" data-id="${app.id}" data-item="${item.id}">Review attachment</button>` : ''}</span></li>`)}
      ${app.request && html`<li class="request-row"><span>${m(state, 'detail.requested', { label: app.request.label })}</span>${chip(plain(state, app.request.done ? 'detail.received' : 'detail.waiting'), app.request.done ? 'ok' : 'warn')}</li>`}</ul>
    <h3>${m(state, 'detail.rules')}</h3>
    <ul class="plain">${trace.map((item) => { const note = ruleNote(state, app, item); return html`<li data-rule="${item.id}">${chip(...OUTCOME[item.outcome])} ${m(state, item.ruleKey)}${note && html`<small>${note}</small>`}</li>` })}</ul>
    ${open && html`<div class="notice" data-suggestion="${suggestion.decision}"><p><strong>${m(state, 'suggest.title', { decision: plain(state, `suggest.${suggestion.decision}`) })}</strong> ${m(state, `suggest.why.${suggestion.decision}`)}</p>
      <p>${m(state, 'suggest.criteria', { met: trace.filter((item) => item.outcome === 'pass').length, total: trace.length })}</p>
      <p>${received.length ? m(state, 'suggest.evidence', { items: listOf(state, received.map((item) => itemLabel(state, item))) }) : m(state, 'suggest.evidenceNone')}</p>
      <p>${lacking.length ? m(state, 'suggest.notSeen', { items: listOf(state, lacking.map((item) => itemLabel(state, item))) }) : m(state, 'suggest.notSeenNone')}</p>
      <p>${m(state, 'suggest.only')}</p></div>`}
    ${app.decision && html`<div class="notice"><strong>${m(state, 'detail.decided', { by: app.decision.by })}</strong> ${app.decision.reason}</div>`}
    ${open ? html`<form data-form="application-decision" data-id="${app.id}" class="decide">
      <label for="app-reason-${app.id}">${m(state, 'form.reason')}</label>
      ${draft && html`<p class="muted" id="app-draft-${app.id}">${m(state, 'form.draftNote')}</p>`}
      <textarea id="app-reason-${app.id}" name="reason" rows="3" maxlength="500" required aria-describedby="${draft ? `app-draft-${app.id}` : ''}">${draft}</textarea>
      <div class="row">
        ${app.stage === 'applicant' ? html`<button type="submit" class="btn btn--primary" name="decision" value="admit">${m(state, 'form.admit')}</button>
          <button type="submit" class="btn" name="decision" value="waitlist">${m(state, 'form.waitlist')}</button>
          <button type="submit" class="btn" name="decision" value="request-info">${m(state, 'form.request')}</button>` : html`<button type="submit" class="btn btn--primary" name="decision" value="admit">${m(state, 'form.offer')}</button>`}
        <button type="submit" class="btn btn--quiet" name="decision" value="deny">${m(state, 'form.deny')}</button>
      </div>
    </form>` : ''}
    ${noticesFor(state, app)}
    ${renderTimeline(app.timeline)}
  </article>`
}

const bucketLines = (items) => items.map((item) => `${item.label}: ${item.suppressed ? 'suppressed' : item.count}`).join(', ')
const evaluationPanel = (state) => {
  const evaluation = state.admissionsEvaluation
  const runs = evaluation?.runs || []
  const analytics = evaluation?.analytics
  const ranked = evaluation?.ranked || []
  return html`<section class="panel" aria-labelledby="evaluation-title">
    <div class="row row--between"><div><h2 id="evaluation-title">Admissions evaluation</h2><p class="muted">Policy-bound proposal only. A person confirms admissions decisions.</p></div><button type="button" class="btn btn--primary" data-action="run-admissions-evaluation">Run scheduled admissions workflow</button></div>
    <details><summary>Scoring rubric v${ADMISSIONS_EVALUATION_RUBRIC.version}</summary><ul class="plain">${ADMISSIONS_EVALUATION_RUBRIC.components.map((item) => html`<li>${item.id}: ${item.weight} points</li>`)}</ul></details>
    ${runs.length ? html`<h3>Scheduled workflow runs</h3><ul class="plain">${runs.map((run) => html`<li>${run.school}: ${run.applicantCount} applicants · ${run.cadence} · ${run.runId}</li>`)}</ul>` : ''}
    ${ranked.length ? html`<h3>Applicant ranking by score</h3><ol>${ranked.slice(0, 10).map((row) => html`<li><strong>${row.applicationId}</strong> · ${row.score}/130 · ${row.school}</li>`)}</ol>` : ''}
    ${analytics ? html`<h3>Cohort counts</h3><p class="muted">Buckets with fewer than ${analytics.minimumVisibleCount} applicants are suppressed.</p><dl>
      <dt>Score</dt><dd>${Object.entries(analytics.scoreBands).map(([label, count]) => `${label}: ${count === null ? 'suppressed' : count}`).join(', ')}</dd>
      <dt>Sex</dt><dd>${bucketLines(analytics.sex)}</dd><dt>Race</dt><dd>${bucketLines(analytics.race)}</dd><dt>Location</dt><dd>${bucketLines(analytics.location)}</dd></dl>` : ''}
  </section>`
}

const composedOfferStatus = (app) => app.stage === 'waitlisted' ? 'Wait-listed' : app.stage === 'deferred' ? 'Deferred' : app.offer?.status === 'declined' ? 'Offer declined' : app.stage === 'applicant' ? 'Pending decision' : 'Admitted'

const composedOfferView = (app) => {
  const status = composedOfferStatus(app)
  const school = admissionsSchoolFor(app)
  const steps = app.stage === 'waitlisted' || app.stage === 'deferred' ? [] : ['Deposit', 'Dorm selection', 'Meal plan', 'Parking', 'Student ID', 'Registration', 'Financial aid']
  return html`<section class="card" aria-labelledby="composed-offer-title" data-composed-offer="${app.id}">
    <h3 id="composed-offer-title">Personalized admissions offer</h3>
    <p><strong>Congratulations, ${app.name}</strong></p>
    <p>Office of Admissions · <strong>${school}</strong></p>
    <dl class="impact"><div><dt>Program</dt><dd>${app.program}</dd></div><div><dt>Term</dt><dd>${app.term}</dd></div><div><dt>Status</dt><dd>${status}</dd></div><div><dt>Enrollment</dt><dd>${app.attendance || 'Full-time'}</dd></div></dl>
    <p class="muted">From the dean/chancellor: “We look forward to welcoming you to ${school}.”</p>
    ${app.offer?.deadline ? html`<p><strong>Response deadline:</strong> ${app.offer.deadline}</p>` : ''}
    ${app.offer?.depositCents !== undefined ? html`<p><strong>Enrollment deposit:</strong> $${(app.offer.depositCents / 100).toFixed(2)}</p>` : ''}
    ${steps.length ? html`<h4>Next steps</h4><ul class="plain">${steps.map((step) => html`<li>${step}</li>`)}</ul>` : html`<p class="muted">No enrollment next steps are shown while the admission status is wait-listed or deferred.</p>`}
    <p class="small muted">Sources: admissions applicant record · admissions school/program · enrollment offer · office boilerplate · leadership copy · next-step availability.</p>
    <button type="button" class="btn" data-action="print-composed-offer" data-id="${app.id}">Print or save offer</button>
  </section>`
}

export const renderApplications = (state) => {
  const apps = state.applications.filter((app) => app.stage !== 'prospect').map((app, index) => ({
    ...app,
    sex: app.sex || ['female', 'male', 'not-specified'][index % 3],
    race: app.race || ['asian', 'black-african-american', 'white'][index % 3],
    location: app.location || ['Western PA', 'Central PA', 'Out of state'][index % 3],
  }))
  const selected = apps.find((app) => app.id === state.selectedApplicationId)
  const ready = apps.filter((app) => app.stage === 'applicant').length
  return html`${evaluationPanel(state)}${renderCommitteeReview(state)}<div class="split">
    <section class="queue" aria-labelledby="queue-title">
      <h1 id="queue-title">${m(state, 'queue.title')}</h1>
      <p><strong>${m(state, 'queue.readyCount', { count: ready })}</strong> <span class="muted">· ${m(state, 'queue.total', { count: apps.length })}</span></p>
      <p class="muted">${chip(plain(state, 'queue.seats', { left: state.seatsLeft, total: SEATS }), state.seatsLeft > 0 ? 'ok' : 'warn')} ${PROGRAM}, ${TERM}</p>
      ${QUEUE_GROUPS.map(([label, test]) => {
        const group = apps.filter(test)
        return group.length > 0 && html`<h2 class="small">${m(state, label)}</h2><ul class="plain">${group.map((app) => queueRow(state, app, gradeText(state, app)))}</ul>`
      })}
    </section>
    <section class="detail" aria-label="${plain(state, 'queue.detail')}">${selected ? renderApplicationDetail(state, selected) : html`<div class="card"><p class="muted">${m(state, 'queue.select')}</p></div>`}</section>
  </div>`
}
