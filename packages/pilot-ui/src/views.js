import { html, raw, toHtml } from '@highered/shared-ui'
import {
  CONSENT_SCOPES, ERRORS, QUESTIONS, ROLES, ROUTES, THEME_OPTIONS, TODAY, scheduleGroupFor, selectedOptionFor,
} from './data.js'
import { minimizationFor, nextMoveFor, statusLine } from './store.js'
import { OUTCOME, chip, renderImpact, renderTimeline, statusChip, when } from './ui.js'
import { STAFF_VIEWS } from './views-staff.js'
import { STUDENT_VIEWS } from './views-student.js'
import { LIFECYCLE_PLACEHOLDER, LIFECYCLE_VIEWS } from './views-lifecycle.js'

const scopeLabel = (id) => CONSENT_SCOPES.find((scope) => scope.id === id)?.label || id

const consentChip = (scopes = []) => html`<button type="button" class="chip chip--consent" data-action="navigate" data-route="trust">
  <span aria-hidden="true">◐</span>
  ${scopes.length ? `Used: ${scopes.map(scopeLabel).join(', ')}` : 'No personal data used'}
</button>`

const ROLE_PLACEHOLDER = Object.freeze({
  student: 'Ask or tell me anything, e.g. “What do I owe?”',
  advisor: 'Ask, e.g. “What needs my decision?”',
  registrar: 'Ask, e.g. “What needs my decision?” or “Show policy drafts”',
  policy: 'Ask, e.g. “Show policy drafts”',
  auditor: 'Ask, e.g. “Verify the ledger”',
  admin: 'Ask, e.g. “Is the platform healthy?”',
  executive: 'Ask, e.g. “Show the enrollment forecast”',
  ...LIFECYCLE_PLACEHOLDER,
})

const renderTopbar = (state) => html`<header class="topbar">
  <div class="brand"><span class="brand-mark" aria-hidden="true">H</span><span>HigherEd <small>Pilot</small></span></div>
  <form class="intent" data-form="ask" role="search">
    <label class="sr-only" for="intent-input">Ask or tell me anything</label>
    <input id="intent-input" name="utterance" type="text" maxlength="280" autocomplete="off"
      placeholder="${ROLE_PLACEHOLDER[state.role]}" />
    <button type="submit" class="btn btn--primary">Ask</button>
  </form>
  <ul class="channels" aria-label="Channels" title="SMS and voice give the same answers. Approving there needs a one-time code.">
    <li class="channel is-active">Web</li><li class="channel">SMS</li><li class="channel">Voice</li>
  </ul>
  <div class="role-switch">
    <label for="role-select">View as</label>
    <select id="role-select" data-change="role">
      ${Object.values(ROLES).map((role) => html`<option value="${role.id}" ${state.role === role.id ? raw('selected') : ''}>${role.label}</option>`)}
    </select>
  </div>
</header>`

const renderBanner = (state) => state.platform.mode === 'degraded' && html`<div class="banner" role="alert">
  <p><strong>Changes are paused.</strong> The audit record failed its integrity check. You can still read, and turn permissions off.</p>
  ${state.role === 'admin' ? html`<button type="button" class="btn" data-action="navigate" data-route="ops">Open Operations</button>` : html`<span class="muted">Operations has been alerted.</span>`}
</div>`

const renderRail = (state) => html`<nav class="rail" aria-label="Main">
  <p class="rail-who">${ROLES[state.role].person}<small>${ROLES[state.role].title}</small></p>
  ${ROUTES[state.role].map((item) => html`<button type="button" class="rail-item" data-action="navigate" data-route="${item.id}"
    ${state.route === item.id ? raw('aria-current="page"') : ''}><span aria-hidden="true">${item.icon}</span>${item.label}</button>`)}
</nav>`

const renderAnswer = (state) => {
  const answer = state.answer
  if (!answer) return ''
  if (answer.kind === 'blocked') {
    const error = ERRORS[answer.code] || ERRORS.POLICY_DENIED
    return html`<section class="card answer answer--blocked" role="alert" aria-label="Answer blocked">
      <p class="eyebrow">You asked: “${answer.utterance}”</p>
      <h2>${error.title}</h2>
      <p>${error.message}</p>
      <p class="muted">${error.action}</p>
      <div class="row">
        ${(answer.missing || []).map((scope) => html`<button type="button" class="btn btn--primary" data-action="grant-and-ask" data-scope="${scope}" data-text="${answer.utterance}">Turn on ${scopeLabel(scope)} and ask again</button>`)}
        <button type="button" class="btn" data-action="dismiss-answer">Dismiss</button>
      </div>
    </section>`
  }
  return html`<section class="card answer" role="region" aria-label="Answer">
    <p class="eyebrow">You asked: “${answer.utterance}”</p>
    <h2>${answer.title}</h2>
    ${(answer.lines || []).map((line) => html`<p>${line}</p>`)}
    ${answer.note && html`<p class="muted">${answer.note}</p>`}
    <div class="row">
      ${answer.proposalId && html`<button type="button" class="btn btn--primary" data-action="navigate" data-route="requests">View request</button>`}
      ${answer.action?.route && html`<button type="button" class="btn btn--primary" data-action="navigate" data-route="${answer.action.route}">${answer.action.label}</button>`}
      ${answer.action?.ask && html`<button type="button" class="btn btn--primary" data-action="ask-preset" data-text="${answer.action.ask}">${answer.action.label}</button>`}
      ${consentChip(answer.scopesUsed)}
      <button type="button" class="btn btn--quiet" data-action="open-drawer" data-topic="answer">What did the assistant see?</button>
      <button type="button" class="btn btn--quiet" data-action="dismiss-answer">Dismiss</button>
    </div>
  </section>`
}

const renderHome = (state) => {
  const move = nextMoveFor(state)
  const mine = state.proposals.filter((p) => p.subjectIsYou)
  return html`<div class="stack">
    <section class="card card--hero" aria-labelledby="next-title">
      <p class="eyebrow">Your next move</p>
      <h1 id="next-title">${move.title}</h1>
      <p>${move.detail}</p>
      <div class="row">
        ${move.action?.route && html`<button type="button" class="btn btn--primary" data-action="navigate" data-route="${move.action.route}">${move.action.label}</button>`}
        ${move.action?.ask && html`<button type="button" class="btn btn--primary" data-action="ask-preset" data-text="${move.action.ask}">${move.action.label}</button>`}
        <button type="button" class="btn" data-action="open-drawer" data-topic="next-move">Why this first?</button>
        ${consentChip(move.scopes)}
      </div>
    </section>
    <div class="grid">
      <section class="card" aria-labelledby="q-title">
        <h2 id="q-title">Ask a question</h2>
        <ul class="questions">
          ${QUESTIONS.map((question) => html`<li><button type="button" class="question" data-action="ask-preset" data-text="${question.text}">
            ${question.text}
            ${!state.consent[question.needs] && question.needs !== 'ai-context:guidance' && html`<span class="chip chip--warn">Needs ${scopeLabel(question.needs)} permission</span>`}
          </button></li>`)}
        </ul>
      </section>
      <section class="card" aria-labelledby="today-title">
        <h2 id="today-title">Today</h2>
        <ul class="plain">${TODAY.map((item) => html`<li class="today"><strong>${item.time}</strong><span>${item.title}<small>${item.place}</small></span></li>`)}</ul>
      </section>
    </div>
    <section class="card" aria-labelledby="open-title">
      <h2 id="open-title">Open requests</h2>
      ${mine.length ? html`<ul class="plain">${mine.map((p) => html`<li class="request-row">
        <span><strong>${p.title}</strong><small>${statusLine(p)}</small></span>${statusChip(p)}
      </li>`)}</ul>` : html`<p class="muted">Nothing waiting on anyone. Try asking to switch programs.</p>`}
    </section>
  </div>`
}

const renderSchedule = (state) => {
  const group = scheduleGroupFor(state)
  const selected = selectedOptionFor(state)
  return html`<div class="stack">
  <header><h1>${group.title}</h1><p class="muted">${group.intro}</p>${group.generated && html`<p>${chip('New: generated after your advisor approved the change', 'ok')}</p>`}</header>
  <div class="grid grid--3">
    ${group.options.map((option) => html`<article class="card option ${selected === option.id ? 'is-selected' : ''}" aria-labelledby="opt-${option.id}">
      <h2 id="opt-${option.id}">Option ${option.id} · ${option.name}</h2>
      <p class="muted">${option.credits} credits</p>
      <ul class="plain">${option.courses.map((course) => html`<li class="today"><strong>${course.code}</strong><span>${course.title}<small>${course.time}</small></span></li>`)}</ul>
      <div class="chips">${option.met.map((text) => chip(text, 'ok'))}${option.tradeoffs.map((text) => chip(text, 'warn'))}</div>
      <details><summary>Rule trace</summary>
        <ul class="plain">${option.trace.map((item) => html`<li>${chip(...OUTCOME[item.outcome])} ${item.rule}${item.note && html`<small>${item.note}</small>`}</li>`)}</ul>
      </details>
      <button type="button" class="btn ${selected === option.id ? 'btn--primary' : ''}" data-action="choose-option" data-option="${option.id}" aria-pressed="${String(selected === option.id)}">
        ${selected === option.id ? 'Saved as your plan' : `Use option ${option.id}`}
      </button>
    </article>`)}
  </div>
</div>`
}

const renderRequests = (state) => {
  const mine = state.proposals.filter((p) => p.subjectIsYou).slice().reverse()
  return html`<div class="stack">
    <header><h1>Your requests</h1><p class="muted">Anything that needs a person to approve appears here, with the reason and the effect.</p></header>
    ${mine.length ? mine.map((p) => html`<article class="card" aria-labelledby="req-${p.id}">
      <div class="row row--between"><h2 id="req-${p.id}">${p.title}</h2>${statusChip(p)}</div>
      <p>${statusLine(p)}</p>
      ${p.closedReason && html`<p class="notice notice--warn">${ERRORS[p.closedReason].message} ${ERRORS[p.closedReason].action}</p>`}
      <h3>Plan</h3><ul>${p.plan.map((step) => html`<li>${step}</li>`)}</ul>
      <h3>Effect</h3>${renderImpact(p.impact)}
      <h3>Timeline</h3>${renderTimeline(p.timeline)}
      <div class="row">
        <button type="button" class="btn" data-action="open-drawer" data-topic="proposal" data-ref="${p.id}">Why does this need approval?</button>
        ${p.status === 'pending' && html`<button type="button" class="btn btn--quiet" data-action="withdraw" data-id="${p.id}">Withdraw request</button>`}
      </div>
    </article>`) : html`<section class="card"><p>No requests yet.</p>
      <button type="button" class="btn btn--primary" data-action="ask-preset" data-text="Switch me to computer science and graduate by May 2029">Try: switch to computer science</button></section>`}
  </div>`
}

const fieldChips = (fields, tone) => fields.length ? fields.map((field) => chip(field, tone)) : html`<span class="muted">none</span>`

const renderTrust = (state) => html`<div class="stack">
  <header><h1>Privacy and permissions</h1>
    <p class="muted">You decide what the assistant can use and who can open your record. Changes apply right away.</p></header>
  <section class="card" aria-labelledby="consent-title">
    <h2 id="consent-title">What the assistant may use</h2>
    <ul class="plain consent-list">
      ${CONSENT_SCOPES.map((scope) => {
        const on = Boolean(state.consent[scope.id])
        return html`<li class="consent">
          <div><strong id="label-${scope.id.replace(/[^a-z]/g, '-')}">${scope.label}</strong>
            <p>${scope.releases}</p><p class="muted">Never shared: ${scope.hidden}</p></div>
          <button type="button" class="switch" role="switch" aria-checked="${String(on)}" aria-labelledby="label-${scope.id.replace(/[^a-z]/g, '-')}" data-action="toggle-consent" data-scope="${scope.id}">
            <span class="switch-text">${on ? 'On' : 'Off'}</span></button>
        </li>`
      })}
    </ul>
    ${state.consentHistory.length > 0 && html`<details><summary>Permission history</summary>
      <ul class="plain">${state.consentHistory.map((item) => html`<li>${when(item.at)} · ${scopeLabel(item.scope)} turned ${item.enabled ? 'on' : 'off'}</li>`)}</ul></details>`}
  </section>
  <section class="card" aria-labelledby="saw-title">
    <h2 id="saw-title">What the assistant saw last time</h2>
    ${state.lastAI ? html`<p>Question: “${state.lastAI.question}”</p>
      <h3>Sent</h3><div class="chips">${fieldChips(state.lastAI.sent, 'ok')}</div>
      <h3>Held back</h3><div class="chips">${fieldChips(state.lastAI.withheld, 'neutral')}</div>`
      : html`<p class="muted">Ask a question and the exact fields used will appear here.</p>`}
  </section>
  <section class="card" aria-labelledby="log-title">
    <h2 id="log-title">Who opened your record</h2>
    <ol class="log">
      ${state.accessLog.map((entry) => html`<li>
        <div class="row row--between"><strong>${entry.actor}</strong>${chip(entry.outcome, entry.outcome.startsWith('denied') ? 'danger' : 'ok')}</div>
        <p>${entry.what}</p><p class="muted">Reason: ${entry.reason} · <time datetime="${entry.at}">${when(entry.at)}</time></p>
      </li>`)}
    </ol>
    <p class="notice">Health records are kept apart. Advisors, administrators and auditors cannot open them.</p>
  </section>
</div>`

const renderInbox = (state) => {
  const mine = state.proposals.filter((p) => p.approverRole === state.role)
  const pending = mine.filter((p) => p.status === 'pending')
  const decided = mine.filter((p) => p.status !== 'pending')
  const selected = mine.find((p) => p.id === state.selectedProposalId)
  const queueItem = (p) => html`<li><button type="button" class="queue-item" data-action="select-proposal" data-id="${p.id}" ${p.id === state.selectedProposalId ? raw('aria-current="true"') : ''}>
    <span><strong>${p.title}</strong><small>${p.subjectName}</small></span>${p.status === 'pending' ? chip(`Due ${p.due}`, 'warn') : statusChip(p)}
  </button></li>`
  return html`<div class="split">
    <section class="queue" aria-labelledby="queue-title">
      <h1 id="queue-title">Needs your decision <span class="count">${pending.length}</span></h1>
      ${pending.length ? html`<ul class="plain">${pending.map(queueItem)}</ul>` : html`<p class="muted">Nothing is waiting. New requests appear here by due time.</p>`}
      ${decided.length > 0 && html`<h2 class="small">Decided</h2><ul class="plain">${decided.map(queueItem)}</ul>`}
    </section>
    <section class="detail" aria-label="Request detail">${selected ? renderDetail(state, selected) : html`<div class="card"><p class="muted">Select a request to review it. Opening a student’s plan is logged and the student can see it.</p></div>`}</section>
  </div>`
}

const renderDetail = (state, p) => {
  if (state.access?.proposalId === p.id && state.access.outcome === 'denied') {
    const error = ERRORS[state.access.code]
    return html`<div class="card answer--blocked" role="alert"><h2>${error.title}</h2>
      <p>${state.access.code === 'CONSENT_REQUIRED' ? `${p.subjectName} has not allowed staff to open their academic plan.` : error.message}</p>
      <p class="muted">${state.access.code === 'CONSENT_REQUIRED' ? 'The attempt was logged and the student can see it.' : error.action}</p></div>`
  }
  return html`<article class="card" aria-labelledby="detail-title">
    <div class="row row--between"><h2 id="detail-title">${p.title}</h2>${statusChip(p)}</div>
    <p class="muted">${p.subjectName} · requested ${when(p.requestedAt)}</p>
    ${p.closedReason && html`<p class="notice notice--warn">${ERRORS[p.closedReason].message}</p>`}
    <h3>Plan</h3><ul>${p.plan.map((step) => html`<li>${step}</li>`)}</ul>
    <h3>Why</h3><ul>${p.rationale.map((line) => html`<li>${line}</li>`)}</ul>
    <h3>If you approve</h3>${renderImpact(p.impact)}
    <h3>Policy</h3>
    <ul class="plain">${p.trace.map((item) => html`<li>${chip(...OUTCOME[item.outcome])} ${item.rule}</li>`)}</ul>
    <p class="muted">Sources: ${p.citations.join(' · ')}</p>
    ${p.status === 'pending' ? html`<form data-form="decide" data-id="${p.id}" class="decide">
      <label for="reason">Reason (the student can see it)</label>
      <textarea id="reason" name="reason" rows="3" maxlength="500" required></textarea>
      <div class="row">
        <button type="submit" class="btn btn--primary" name="decision" value="approve">Approve</button>
        <button type="submit" class="btn" name="decision" value="reject">Decline</button>
        <button type="button" class="btn btn--quiet" data-action="open-drawer" data-topic="proposal" data-ref="${p.id}">Full policy trace</button>
      </div>
    </form>` : html`<div class="notice">${p.decision ? html`<strong>${p.decision.by} ${p.decision.decision === 'approve' ? 'approved' : 'declined'}:</strong> ${p.decision.reason}` : statusLine(p)}</div>`}
    ${renderTimeline(p.timeline)}
  </article>`
}

const renderDrawer = (state) => {
  const drawer = state.drawer
  if (!drawer) return ''
  let title = ''
  let body = ''
  if (drawer.topic === 'next-move') {
    const move = nextMoveFor(state)
    title = 'Why this is first'
    body = html`<ol>${move.why.map((line) => html`<li>${line}</li>`)}</ol>
      <h3>Data used</h3>${consentChip(move.scopes)}
      <p class="muted">Turn a permission off in Privacy and this ranking changes to match.</p>`
  } else if (drawer.topic === 'proposal') {
    const p = state.proposals.find((item) => item.id === drawer.ref)
    title = 'Policy trace'
    body = p ? html`<ul class="plain">${p.trace.map((item) => html`<li>${chip(...OUTCOME[item.outcome])} ${item.rule}</li>`)}</ul>
      <h3>Consent</h3><p>Staff record access: ${state.consent['records-release'] ? 'on' : 'off'}</p>
      <h3>Sources</h3><ul>${p.citations.map((c) => html`<li>${c}</li>`)}</ul>
      <h3>History</h3>${renderTimeline(p.timeline)}` : html`<p>Not found.</p>`
  } else {
    const ai = state.lastAI || { question: '', ...minimizationFor([]) }
    title = 'What the assistant saw'
    body = html`<p>${ai.question ? `Question: “${ai.question}”` : 'Nothing has been asked yet.'}</p>
      <h3>Sent</h3><div class="chips">${fieldChips(ai.sent, 'ok')}</div>
      <h3>Held back</h3><div class="chips">${fieldChips(ai.withheld, 'neutral')}</div>`
  }
  return html`<div class="scrim" data-action="close-drawer"></div>
  <aside class="drawer" aria-labelledby="drawer-title">
    <div class="row row--between"><h2 id="drawer-title">${title}</h2><button type="button" id="drawer-close" class="btn btn--quiet" data-action="close-drawer" aria-label="Close">Close</button></div>
    ${body}
  </aside>`
}

const renderFooter = (state) => html`<footer class="proto-foot">
  <p><strong>Prototype.</strong> Fixture data, no network. Nothing here changes a real record.</p>
  <div class="row">
    <div class="theme-pick field"><label for="theme-select">Theme</label>
      <select id="theme-select" data-change="theme">${THEME_OPTIONS.map((theme) => html`<option value="${theme.id}" ${state.theme === theme.id ? raw('selected') : ''}>${theme.label}</option>`)}</select></div>
    <button type="button" class="btn btn--quiet" data-action="reset">Reset demo</button>
  </div>
  <details class="tour"><summary>Demo path</summary><ol>
    <li>As Student, ask “Switch me to computer science and graduate by May 2029”.</li>
    <li>Switch to Advisor, open the request, add a reason and approve.</li>
    <li>Switch back to Student: the request is approved. Open Privacy to see who opened your record.</li>
    <li>Turn off Staff record access, repeat the request, and watch the advisor get blocked.</li>
    <li>As Policy author, start a draft that raises the transfer limit, simulate it, and submit. It needs two reviewers.</li>
    <li>As Registrar approve, then as Operations approve, then back as Policy author publish.</li>
    <li>As Operations, inject a ledger fault. Every role sees changes paused. Recover with a reason.</li>
    <li>As Auditor, verify the chain and read the ledger. As Executive, move the scenario and send an action to the registrar.</li>
    <li>Application path: as Applicant, submit and add the missing item. As Admissions, admit with a reason. As Applicant, accept the offer. As Financial aid, release the package. As Applicant, accept aid, send the health form and sign up for orientation. As Registrar, clear the hold if one shows. Register as Applicant.</li>
  </ol></details>
</footer>`

const VIEWS = Object.freeze({
  home: renderHome, schedule: renderSchedule, requests: renderRequests, trust: renderTrust, inbox: renderInbox, ...STUDENT_VIEWS, ...STAFF_VIEWS, ...LIFECYCLE_VIEWS,
})

export const renderApp = (state) => html`<a class="skip" href="#main">Skip to content</a>
${renderTopbar(state)}
${renderBanner(state)}
<div class="layout ${state.drawer ? 'has-drawer' : ''}">
  ${renderRail(state)}
  <main id="main" tabindex="-1">${renderAnswer(state)}${(VIEWS[state.route] || renderHome)(state)}${renderFooter(state)}</main>
  ${renderDrawer(state)}
</div>
<div class="live" role="status" aria-live="polite">${state.flash && html`<p class="toast toast--${state.flash.tone}">${state.flash.text}</p>`}</div>`

export const renderAppHtml = (state) => toHtml(renderApp(state))
