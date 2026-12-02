import { html, raw } from '@highered/shared-ui'
import {
  FILE_ITEMS, FIRST_TERM_OPTIONS, JOURNEY_STEPS, OFFER_DEADLINE, PROGRAM, SEATS, STAGES, TERM,
  COST_OF_ATTENDANCE, journeyIndex, matriculation, missingItems, nextStepFor, packageAid, reviewTrace, stageChipFor, suggestDecision,
} from './lifecycle.js'
import { OUTCOME, chip, renderTimeline, when } from './ui.js'

const money = (amount) => `$${amount.toLocaleString('en-US')}`
const stageChip = (app) => chip(...stageChipFor(app))
const mineOf = (state) => state.applications.find((app) => app.isYou)
const CHANNEL_LABEL = Object.freeze({ 'in-app': 'In your account', email: 'Email', sms: 'Text' })

/* ---------- Applicant ---------- */

const renderSteps = (app) => {
  const current = journeyIndex(app)
  return html`<ol class="steps" aria-label="Your progress">
    ${JOURNEY_STEPS.map((label, index) => html`<li class="${index < current ? 'is-done' : index === current ? 'is-current' : ''}" ${index === current ? raw('aria-current="step"') : ''}>${index < current ? '✓ ' : ''}${label}</li>`)}
  </ol>`
}

const renderFile = (app) => {
  const missing = missingItems(app)
  const editable = ['prospect', 'more_info_needed'].includes(app.stage)
  const rows = [...FILE_ITEMS.map((item) => ({ id: item.id, label: item.label, done: app.file[item.id] })),
    ...(app.request ? [{ id: 'requested', label: app.request.label, done: app.request.done }] : [])]
  return html`<section class="card" aria-labelledby="file-title">
    <h2 id="file-title">Your file</h2>
    <ul class="plain">${rows.map((row) => html`<li class="request-row" data-item="${row.id}"><span>${row.label}</span>
      <span class="row">${chip(row.done ? 'Received' : 'Missing', row.done ? 'ok' : 'warn')}
      ${!row.done && editable && html`<button type="button" class="btn" data-action="upload-item" data-item="${row.id}">Add it (demo)</button>`}</span></li>`)}</ul>
    ${app.stage === 'prospect' && html`<div class="row"><button type="button" class="btn btn--primary" data-action="submit-application">Submit application</button>
      ${missing.length > 0 && html`<span class="muted">You can submit now and add the rest after.</span>`}</div>`}
  </section>`
}

const renderDecision = (app) => {
  if (!app.decision) return ''
  return html`<section class="card" aria-labelledby="decision-title">
    <h2 id="decision-title">Your decision</h2>
    <p>${chip(...STAGES[app.stage === 'enrolled' || app.stage === 'registered' ? 'admitted' : app.stage])} <span class="muted">${app.decision.by}, ${when(app.decision.at)}</span></p>
    <p>${app.decision.reason}</p>
  </section>`
}

const renderOffer = (app) => app.stage === 'admitted' && app.offer.status === 'open' && html`<section class="card card--hero" aria-labelledby="offer-title">
  <h2 id="offer-title">Your offer</h2>
  <p>A seat in ${PROGRAM}, ${TERM}. Accept by ${OFFER_DEADLINE} with a ${money(app.offer.deposit)} deposit.</p>
  <div class="row">
    <button type="button" class="btn btn--primary" data-action="accept-offer">Accept and pay the deposit (demo)</button>
    <button type="button" class="btn" data-action="decline-offer">Decline and release the seat</button>
  </div>
</section>`

const renderPackage = (pkg) => html`<ul class="plain">${pkg.items.map((item) => html`<li class="request-row"><span>${item.label}${item.optional ? ' (optional, you repay it)' : ''}</span><strong>${money(item.amount)}</strong></li>`)}</ul>
  <dl class="impact">
    <div><dt>You do not repay</dt><dd>${money(pkg.free)}</dd></div>
    <div><dt>You pay yourself</dt><dd>${money(pkg.netCost)}</dd></div>
    <div><dt>If you take the loan</dt><dd>${money(pkg.netCostWithLoan)}</dd></div>
  </dl>`

const renderAid = (app) => {
  if (app.aid.status === 'none' || app.offer.status === 'declined') return ''
  let body
  if (app.aid.status === 'offered') {
    body = html`${renderPackage(app.aid.package)}
      <div class="row">
        <button type="button" class="btn btn--primary" data-action="respond-aid" data-mode="free">Accept the grant and scholarship</button>
        <button type="button" class="btn" data-action="respond-aid" data-mode="all">Accept everything, including the loan</button>
        <button type="button" class="btn btn--quiet" data-action="respond-aid" data-mode="decline">Decline aid</button>
      </div>`
  } else if (['accepted', 'declined'].includes(app.aid.status)) {
    body = html`<p>${app.aid.status === 'declined' ? 'You declined aid.' : app.aid.loanAccepted ? 'You accepted everything, including the loan.' : 'You accepted the grant and scholarship, not the loan.'}</p>
      ${app.aid.package && renderPackage(app.aid.package)}`
  } else {
    body = html`<p>${chip('Being prepared', 'info')} The aid office is building your package. You will get a notice.</p>`
  }
  return html`<section class="card" aria-labelledby="aid-title"><h2 id="aid-title">Financial aid</h2>${body}
    <p class="muted">Amounts show only here. Email and text never include them.</p></section>`
}

const renderMatriculation = (app) => {
  if (!(app.stage === 'enrolled' || app.stage === 'registered' || (app.stage === 'admitted' && app.offer.status === 'accepted'))) return ''
  const list = matriculation(app)
  return html`<section class="card" aria-labelledby="matric-title">
    <h2 id="matric-title">Enrollment checklist</h2>
    <ul class="plain">${list.items.map((item) => html`<li class="request-row" data-step="${item.id}"><span>${item.label}</span>
      <span class="row">${chip(item.done ? 'Done' : 'To do', item.done ? 'ok' : 'warn')}
      ${!item.done && item.manual && app.stage === 'admitted' && html`<button type="button" class="btn" data-action="complete-step" data-step="${item.id}">${item.id === 'health' ? 'Send form (demo)' : 'Sign up (demo)'}</button>`}</span></li>`)}</ul>
    ${list.complete ? html`<p class="notice">Every item is done. You are enrolled.</p>` : html`<p class="muted">You are enrolled as soon as every item is done.</p>`}
  </section>`
}

const renderRegistration = (app) => {
  if (!['enrolled', 'registered'].includes(app.stage)) return ''
  return html`<section class="card" aria-labelledby="reg-title">
    <h2 id="reg-title">Register for ${TERM}</h2>
    ${app.holds.map((hold) => html`<p class="notice notice--warn" role="alert" data-hold="${hold.id}"><strong>Hold: ${hold.label}.</strong> ${hold.owner} clears it. You cannot register until then.</p>`)}
    <div class="grid">${FIRST_TERM_OPTIONS.map((option) => {
      const chosen = app.registration.option === option.id
      return html`<article class="card option ${chosen ? 'is-selected' : ''}" aria-labelledby="first-${option.id}">
        <h3 id="first-${option.id}">${option.name}</h3><p class="muted">${option.credits} credits</p>
        <ul class="plain">${option.courses.map((course) => html`<li class="today"><strong>${course.code}</strong><span>${course.title}<small>${course.time}</small></span></li>`)}</ul>
        ${app.stage === 'registered' ? (chosen ? chip('Your schedule', 'ok') : '') : html`<button type="button" class="btn btn--primary" data-action="register" data-option="${option.id}">Register for this schedule</button>`}
      </article>`
    })}</div>
  </section>`
}

const renderJourney = (state) => {
  const app = mineOf(state)
  const step = nextStepFor(app)
  return html`<div class="stack">
    <header><h1>My application</h1><p class="muted">${PROGRAM}, ${TERM}. ${stageChip(app)}</p></header>
    ${renderSteps(app)}
    <section class="card card--hero" aria-labelledby="step-title"><p class="eyebrow">Your next step</p><h2 id="step-title">${step.title}</h2><p>${step.detail}</p></section>
    ${['prospect', 'more_info_needed', 'applicant'].includes(app.stage) && renderFile(app)}
    ${renderDecision(app)}
    ${renderOffer(app)}
    ${renderAid(app)}
    ${renderMatriculation(app)}
    ${renderRegistration(app)}
    ${app.timeline.length > 0 && html`<section class="card" aria-labelledby="hist-title"><h2 id="hist-title">History</h2>${renderTimeline(app.timeline)}</section>`}
  </div>`
}

const prefSwitch = (state, channel, label, detail) => {
  const on = Boolean(state.noticePrefs[channel])
  return html`<li class="consent"><div><strong id="pref-${channel}">${label}</strong><p class="muted">${detail}</p></div>
    <button type="button" class="switch" role="switch" aria-checked="${String(on)}" aria-labelledby="pref-${channel}" data-action="toggle-notice" data-channel="${channel}"><span class="switch-text">${on ? 'On' : 'Off'}</span></button></li>`
}

const renderNotices = (state) => {
  const app = mineOf(state)
  const own = state.notices.filter((notice) => notice.appId === app.id)
  const unread = own.filter((notice) => !notice.read).length
  return html`<div class="stack">
    <header><h1>Notices <span class="count" aria-label="${unread} unread">${unread}</span></h1>
      <p class="muted">Every update is here. Decisions and aid amounts are never sent by email or text.</p></header>
    <section class="card" aria-labelledby="prefs-title">
      <h2 id="prefs-title">How we reach you</h2>
      <ul class="plain consent-list">
        <li class="consent"><div><strong>In your account</strong><p class="muted">Always on. This is where the details live.</p></div>${chip('Always on', 'ok')}</li>
        ${prefSwitch(state, 'email', 'Email', 'A short note for every update. Details of decisions and aid stay in your account.')}
        ${prefSwitch(state, 'sms', 'Text message', 'Only for urgent items such as a deadline. Needs your opt-in.')}
      </ul>
    </section>
    <section class="card" aria-labelledby="inbox-title">
      <div class="row row--between"><h2 id="inbox-title">Inbox</h2>${unread > 0 && html`<button type="button" class="btn btn--quiet" data-action="read-notices">Mark all read</button>`}</div>
      ${own.length ? html`<ol class="log">${own.map((notice) => html`<li data-notice="${notice.event}">
        <div class="row row--between"><strong>${notice.title}</strong>${!notice.read && chip('New', 'info')}</div>
        <p>${notice.body}</p>
        <p class="muted"><time datetime="${notice.at}">${when(notice.at)}</time> · Sent: ${notice.channels.map((channel) => CHANNEL_LABEL[channel]).join(', ')}${notice.withheld ? '. Email and text carry no details.' : ''}</p>
      </li>`)}</ol>` : html`<p class="muted">Nothing yet. Submit your application and updates appear here.</p>`}
    </section>
  </div>`
}

/* ---------- Admissions ---------- */

const QUEUE_GROUPS = Object.freeze([
  ['Ready to decide', (app) => app.stage === 'applicant'],
  ['Waitlist', (app) => app.stage === 'waitlisted'],
  ['Waiting on the applicant', (app) => app.stage === 'more_info_needed'],
  ['Decided', (app) => ['admitted', 'denied', 'enrolled', 'registered'].includes(app.stage)],
])

const queueButton = (state, app, action, detail) => html`<li><button type="button" class="queue-item" data-action="${action}" data-id="${app.id}" ${app.id === state.selectedApplicationId ? raw('aria-current="true"') : ''}>
  <span><strong>${app.name}</strong><small>${detail}</small></span>${stageChip(app)}</button></li>`

const noticesFor = (state, app) => {
  const sent = state.notices.filter((notice) => notice.appId === app.id)
  return sent.length ? html`<h3>Notices sent</h3><ul class="plain">${sent.map((notice) => html`<li><strong>${notice.title}</strong>
    <small>${notice.channels.map((channel) => CHANNEL_LABEL[channel]).join(', ')}${notice.withheld ? ', details withheld from email and text' : ''}</small></li>`)}</ul>` : ''
}

const renderApplicationDetail = (state, app) => {
  const trace = reviewTrace(app, state.seatsLeft)
  const suggestion = suggestDecision(app, state.seatsLeft)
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

const renderApplications = (state) => {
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

/* ---------- Financial aid ---------- */

const AID_GROUPS = Object.freeze([
  ['To package', (app) => ['needs-package', 'on-hold'].includes(app.aid.status)],
  ['Offered', (app) => app.aid.status === 'offered'],
  ['Decided', (app) => ['accepted', 'declined'].includes(app.aid.status)],
])

const renderAidDetail = (state, app) => {
  const pkg = app.aid.package || packageAid(app)
  const open = ['needs-package', 'on-hold'].includes(app.aid.status) && app.offer.status !== 'declined'
  return html`<article class="card" aria-labelledby="aid-detail-title">
    <div class="row row--between"><h2 id="aid-detail-title">${app.name}</h2>${stageChip(app)}</div>
    <dl class="impact">
      <div><dt>Cost of attendance</dt><dd>${money(COST_OF_ATTENDANCE)}</dd></div>
      <div><dt>Financial need</dt><dd>${money(app.need)}</dd></div>
      <div><dt>Grade average</dt><dd>${app.gpa.toFixed(1)}</dd></div>
    </dl>
    <h3>${app.aid.package ? 'Package released' : 'Proposed package'}</h3>
    ${renderPackage(pkg)}
    ${app.aid.status === 'on-hold' && html`<p class="notice notice--warn">Held: ${app.aid.note}</p>`}
    ${['accepted', 'declined'].includes(app.aid.status) && html`<p class="notice">The student ${app.aid.status === 'declined' ? 'declined aid' : app.aid.loanAccepted ? 'accepted everything, including the loan' : 'accepted the grant and scholarship, not the loan'}.</p>`}
    ${open ? html`<form data-form="aid-release" data-id="${app.id}" class="decide">
      <label for="aid-note-${app.id}">Reason (kept in the record)</label>
      <textarea id="aid-note-${app.id}" name="note" rows="3" maxlength="500" required></textarea>
      <div class="row">
        <button type="submit" class="btn btn--primary" name="decision" value="release">Release the package</button>
        <button type="submit" class="btn" name="decision" value="hold">Hold for review</button>
      </div>
    </form>` : ''}
    <p class="muted">Amounts reach the student only in their account. Email and text carry none.</p>
    ${renderTimeline(app.timeline)}
  </article>`
}

const renderAidQueue = (state) => {
  const apps = state.applications.filter((app) => app.aid.status !== 'none')
  const selected = apps.find((app) => app.id === state.selectedApplicationId)
  return html`<div class="split">
    <section class="queue" aria-labelledby="queue-title">
      <h1 id="queue-title">Aid packages <span class="count">${apps.filter((app) => ['needs-package', 'on-hold'].includes(app.aid.status) && app.offer.status !== 'declined').length}</span></h1>
      ${AID_GROUPS.map(([label, test]) => {
        const group = apps.filter(test)
        return group.length > 0 && html`<h2 class="small">${label}</h2><ul class="plain">${group.map((app) => queueButton(state, app, 'select-application', `Need ${money(app.need)}`))}</ul>`
      })}
      ${apps.length === 0 && html`<p class="muted">Nothing to package yet. Admitted applicants appear here.</p>`}
    </section>
    <section class="detail" aria-label="Aid detail">${selected ? renderAidDetail(state, selected) : html`<div class="card"><p class="muted">Select a student to review their proposed package.</p></div>`}</section>
  </div>`
}

/* ---------- Registrar: enrollment ---------- */

const renderEnrollment = (state) => {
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

export const LIFECYCLE_VIEWS = Object.freeze({
  journey: renderJourney, notices: renderNotices, applications: renderApplications, aid: renderAidQueue, enrollment: renderEnrollment,
})

export const LIFECYCLE_PLACEHOLDER = Object.freeze({
  applicant: 'Ask, e.g. “Where is my application?” or “What about my aid?”',
  admissions: 'Ask, e.g. “Show applications to review”',
  aid: 'Ask, e.g. “Which aid packages are waiting?”',
})
