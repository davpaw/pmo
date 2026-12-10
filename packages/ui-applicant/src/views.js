import { eyebrow, html, raw, statusPill } from '@highered/shared-ui'
import { REQUEST_LANGUAGES, copyFor, deadlineLine, draftRequest, fill, messagesFor } from './copy.js'
import { money, renderTimeline, when } from '@highered/ui-kernel'
import { FILE_ITEMS, FIRST_TERM_OPTIONS, JOURNEY_STEPS, OFFER_DEADLINE, PROGRAM, STAGES, TERM, journeyIndex, matriculation, missingItems, nextStepFor, stageChip, mineOf, CHANNEL_LABEL, renderPackage } from '@highered/ui-lifecycle'

const pill = ([label, tone = 'neutral']) => statusPill({ label, tone })

export const renderSteps = (app, t = copyFor()) => {
  const current = journeyIndex(app)
  const total = JOURNEY_STEPS.length
  return html`<ol class="steps" aria-label="${t.progress}">
    ${JOURNEY_STEPS.map((_, index) => html`<li class="${index < current ? 'is-done' : index === current ? 'is-current' : ''}" ${index === current ? raw('aria-current="step"') : ''}>${index < current ? '✓ ' : ''}${t.stages[index]}${index === current ? html`<span class="sr-only"> ${fill(t.stepOf, { n: index + 1, total, label: t.stages[index] })}</span>` : ''}<small class="muted"> · ${t.stageHints[index]}</small></li>`)}
  </ol>`
}

const renderRecommenderForm = (app, state, t) => {
  const preferred = String(state?.preferences?.language || 'en').split('-')[0]
  const language = REQUEST_LANGUAGES.includes(preferred) ? preferred : 'en'
  return html`<form class="card" data-form="recommender-request" aria-labelledby="rec-title">
    <h3 id="rec-title">${t.recTitle}</h3>
    <p class="muted">${t.recIntro} ${statusPill({ label: t.recStatusDraft, tone: 'warn' })}</p>
    <div style="display:grid;gap:var(--space-1, .25rem);margin-block:.5rem"><label for="rec-name">${t.recName}</label><input id="rec-name" name="name" dir="auto" autocomplete="off" required maxlength="200" /></div>
    <div style="display:grid;gap:var(--space-1, .25rem);margin-block:.5rem"><label for="rec-email">${t.recEmail}</label><input id="rec-email" name="email" type="email" dir="auto" autocomplete="off" required maxlength="254" /></div>
    <div style="display:grid;gap:var(--space-1, .25rem);margin-block:.5rem"><label for="rec-language">${t.recLanguage}</label><select id="rec-language" name="language">${REQUEST_LANGUAGES.map((code) => html`<option value="${code}" lang="${code}" ${code === language ? raw('selected') : ''}>${messagesFor(code).languages[code]}</option>`)}</select></div>
    <div style="display:grid;gap:var(--space-1, .25rem);margin-block:.5rem"><label for="rec-message">${t.recMessage}</label><textarea id="rec-message" name="message" dir="auto" rows="8" required maxlength="2000">${draftRequest({ language, program: PROGRAM, term: TERM, applicant: app.name })}</textarea></div>
    <p class="muted" role="status">${t.recStatusUnavailable}</p>
    <button type="submit" class="btn">${t.recSend}</button>
  </form>`
}

export const renderFile = (app, state = {}) => {
  const t = copyFor(state)
  const missing = missingItems(app)
  const editable = ['prospect', 'more_info_needed'].includes(app.stage)
  const rows = [...FILE_ITEMS.map((item) => ({ id: item.id, label: item.label, done: app.file[item.id] })),
    ...(app.request ? [{ id: 'requested', label: app.request.label, done: app.request.done }] : [])]
  return html`<section class="card" aria-labelledby="file-title">
    <h2 id="file-title">${t.fileTitle}</h2>
    <p class="muted">${deadlineLine(t, app, state, new Date(state.now || Date.now()))}</p>
    <ul class="plain">${rows.map((row) => html`<li class="request-row" data-item="${row.id}"><span>${row.label}</span>
      <span class="row">${statusPill({ label: row.done ? t.received : t.missing, tone: row.done ? 'ok' : 'warn' })}
      ${!row.done && editable && row.id !== 'recommendation' && html`<button type="button" class="btn" data-action="upload-item" data-item="${row.id}">${t.add[row.id] || t.add.requested}</button>`}</span></li>`)}</ul>
    ${!app.file.recommendation && editable && renderRecommenderForm(app, state, t)}
    ${app.stage === 'prospect' && html`<div class="row"><button type="button" class="btn btn--primary" data-action="submit-application">${t.submit}</button>
      ${missing.length > 0 && html`<span class="muted">${t.submitHint}</span>`}</div>
      <p class="muted">${t.afterSubmit}</p>`}
  </section>`
}

export const renderDecision = (app) => {
  if (!app.decision) return ''
  return html`<section class="card" aria-labelledby="decision-title">
    <h2 id="decision-title">Your decision</h2>
    <p>${pill(STAGES[app.stage === 'enrolled' || app.stage === 'registered' ? 'admitted' : app.stage])} <span class="muted">${app.decision.by}, ${when(app.decision.at)}</span></p>
    <p>${app.decision.reason}</p>
  </section>`
}

export const renderOffer = (app) => app.stage === 'admitted' && app.offer.status === 'open' && html`<section class="card card--hero" aria-labelledby="offer-title">
  <h2 id="offer-title">Your offer</h2>
  <p>A seat in ${PROGRAM}, ${TERM}. Accept by ${OFFER_DEADLINE} with a ${money(app.offer.deposit)} deposit.</p>
  <div class="row">
    <button type="button" class="btn btn--primary" data-action="accept-offer">Accept and pay the deposit (demo)</button>
    <button type="button" class="btn" data-action="decline-offer">Decline and release the seat</button>
  </div>
</section>`

export const renderAid = (app) => {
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
    body = html`<p>${statusPill({ label: 'Being prepared', tone: 'info' })} The aid office is building your package. You will get a notice.</p>`
  }
  return html`<section class="card" aria-labelledby="aid-title"><h2 id="aid-title">Financial aid</h2>${body}
    <p class="muted">Amounts show only here. Email and text never include them.</p></section>`
}

export const renderMatriculation = (app) => {
  if (!(app.stage === 'enrolled' || app.stage === 'registered' || (app.stage === 'admitted' && app.offer.status === 'accepted'))) return ''
  const list = matriculation(app)
  return html`<section class="card" aria-labelledby="matric-title">
    <h2 id="matric-title">Enrollment checklist</h2>
    <ul class="plain">${list.items.map((item) => html`<li class="request-row" data-step="${item.id}"><span>${item.label}</span>
      <span class="row">${statusPill({ label: item.done ? 'Done' : 'To do', tone: item.done ? 'ok' : 'warn' })}
      ${!item.done && item.manual && app.stage === 'admitted' && html`<button type="button" class="btn" data-action="complete-step" data-step="${item.id}">${item.id === 'health' ? 'Send form (demo)' : 'Sign up (demo)'}</button>`}</span></li>`)}</ul>
    ${list.complete ? html`<p class="notice">Every item is done. You are enrolled.</p>` : html`<p class="muted">You are enrolled as soon as every item is done.</p>`}
  </section>`
}

export const renderRegistration = (app) => {
  if (!['enrolled', 'registered'].includes(app.stage)) return ''
  return html`<section class="card" aria-labelledby="reg-title">
    <h2 id="reg-title">Register for ${TERM}</h2>
    ${app.holds.map((hold) => html`<p class="notice notice--warn" role="alert" data-hold="${hold.id}"><strong>Hold: ${hold.label}.</strong> ${hold.owner} clears it. You cannot register until then.</p>`)}
    <div class="grid">${FIRST_TERM_OPTIONS.map((option) => {
      const chosen = app.registration.option === option.id
      return html`<article class="card option ${chosen ? 'is-selected' : ''}" aria-labelledby="first-${option.id}">
        <h3 id="first-${option.id}">${option.name}</h3><p class="muted">${option.credits} credits</p>
        <ul class="plain">${option.courses.map((course) => html`<li class="today"><strong>${course.code}</strong><span>${course.title}<small>${course.time}</small></span></li>`)}</ul>
        ${app.stage === 'registered' ? (chosen ? statusPill({ label: 'Your schedule', tone: 'ok' }) : '') : html`<button type="button" class="btn btn--primary" data-action="register" data-option="${option.id}">Register for this schedule</button>`}
      </article>`
    })}</div>
  </section>`
}

export const renderJourney = (state) => {
  const app = mineOf(state)
  const step = nextStepFor(app)
  return html`<div class="stack">
    <header><h1>My application</h1><p class="muted">${PROGRAM}, ${TERM}. ${stageChip(app)}</p></header>
    ${renderSteps(app, copyFor(state))}
    <section class="card card--hero" aria-labelledby="step-title">${eyebrow({ text: 'Your next step' })}<h2 id="step-title">${step.title}</h2><p>${step.detail}</p></section>
    ${['prospect', 'more_info_needed', 'applicant'].includes(app.stage) && renderFile(app, state)}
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

export const renderNotices = (state) => {
  const app = mineOf(state)
  const own = state.notices.filter((notice) => notice.appId === app.id)
  const unread = own.filter((notice) => !notice.read).length
  return html`<div class="stack">
    <header><h1>Notices <span class="count" aria-label="${unread} unread">${unread}</span></h1>
      <p class="muted">Every update is here. Decisions and aid amounts are never sent by email or text.</p></header>
    <section class="card" aria-labelledby="prefs-title">
      <h2 id="prefs-title">How we reach you</h2>
      <ul class="plain consent-list">
        <li class="consent"><div><strong>In your account</strong><p class="muted">Always on. This is where the details live.</p></div>${statusPill({ label: 'Always on', tone: 'ok' })}</li>
        ${prefSwitch(state, 'email', 'Email', 'A short note for every update. Details of decisions and aid stay in your account.')}
        ${prefSwitch(state, 'sms', 'Text message', 'Only for urgent items such as a deadline. Needs your opt-in.')}
      </ul>
    </section>
    <section class="card" aria-labelledby="inbox-title">
      <div class="row row--between"><h2 id="inbox-title">Inbox</h2>${unread > 0 && html`<button type="button" class="btn btn--quiet" data-action="read-notices">Mark all read</button>`}</div>
      ${own.length ? html`<ol class="log">${own.map((notice) => html`<li data-notice="${notice.event}">
        <div class="row row--between"><strong>${notice.title}</strong>${!notice.read && statusPill({ label: 'New', tone: 'info' })}</div>
        <p>${notice.body}</p>
        <p class="muted"><time datetime="${notice.at}">${when(notice.at)}</time> · Sent: ${notice.channels.map((channel) => CHANNEL_LABEL[channel]).join(', ')}${notice.withheld ? '. Email and text carry no details.' : ''}</p>
      </li>`)}</ol>` : html`<p class="muted">Nothing yet. Submit your application and updates appear here.</p>`}
    </section>
  </div>`
}

