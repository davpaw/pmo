import { html } from '@highered/shared-ui'
import { chip, pausedNote } from '@highered/pilot-kernel'
import { SUPPORT_RULE_LIMITS } from '@highered/student-support'
import { ACCESS_SYSTEMS, issueReadiness } from '@highered/student-id'
import { PROTECTED_SEPARATIONS } from '@highered/people'
import { STATUS_CHIP, departments, idData, peopleData, requestStatus, supportData } from './data.js'

const errorsOf = (list) => list.length > 0 && html`<div class="notice notice--warn" role="alert"><ul class="plain">${list.map((item) => html`<li>${item}</li>`)}</ul></div>`
const label = (value) => String(value).replace(/-/g, ' ')
const pairKey = (pair) => [...pair].sort().join('|')
const isProtected = (pair) => PROTECTED_SEPARATIONS.some((item) => pairKey(item) === pairKey(pair))

export const renderCaseload = (state) => {
  const load = supportData().caseload(state.supportRule)
  const { min, max } = SUPPORT_RULE_LIMITS.staleAfterDays
  return html`<section aria-labelledby="case-h">
    <h2 id="case-h">Caseload</h2>
    ${pausedNote(state)}
    ${errorsOf(state.supportRuleErrors)}
    <div class="card">
      <h3>Open cases</h3>
      <dl class="impact">
        <div><dt>Open</dt><dd>${load.open}</dd></div>
        <div><dt>Waiting more than ${load.staleAfterDays} days</dt><dd>${load.waitingTooLong}</dd></div>
        <div><dt>Need a consent check before sharing</dt><dd>${load.consentNeeded}</dd></div>
        ${Object.entries(load.byCategory).map(([category, count]) => html`<div><dt>${label(category)}</dt><dd>${count}</dd></div>`)}
      </dl>
      <p class="small muted">Counts only. Groups under five are shown as a floor, and no case, student or coach is named. A student’s own cases open in the platform with a stated reason.</p>
    </div>
    <form class="card" data-form="support-rule">
      <h3>How long a case may wait</h3>
      <div class="fields">
        <div class="field"><label for="support-days">Days before a case is flagged</label>
          <input id="support-days" name="staleAfterDays" type="number" min="${min}" max="${max}" step="1" value="${state.supportRule.staleAfterDays}" /></div>
      </div>
      <p class="small muted">Between ${min} and ${max} whole days. Each change is recorded.</p>
      <button type="submit" class="btn btn--primary">Save</button>
    </form>
  </section>`
}

export const renderCredentials = (state) => {
  const readiness = issueReadiness(idData(), state.issueRule)
  return html`<section aria-labelledby="cred-h">
    <h2 id="cred-h">Credentials</h2>
    ${pausedNote(state)}
    ${errorsOf(state.issueRuleErrors)}
    <div class="card">
      <h3>Cards</h3>
      <dl class="impact">
        <div><dt>Ready to issue</dt><dd>${readiness.readyToIssue}</dd></div>
        <div><dt>Held by an access sync</dt><dd>${readiness.heldBySync}</dd></div>
        <div><dt>Photo rejected</dt><dd>${readiness.photoRejected}</dd></div>
        ${Object.entries(readiness.syncExceptionsBySystem).map(([system, count]) => html`<div><dt>${system} sync exceptions</dt><dd>${count}</dd></div>`)}
      </dl>
      <p class="small muted">Counts only. Groups under five are shown as a floor, and no card number is shown.</p>
    </div>
    <form class="card" data-form="issue-rule">
      <h3>Systems that must be in sync before a card is issued</h3>
      <fieldset class="fields">
        <legend class="small muted">A card is held until each ticked system is in sync.</legend>
        ${ACCESS_SYSTEMS.map((system) => html`<label class="row"><input type="checkbox" name="system" value="${system}" ${state.issueRule.requiredSystems.includes(system) ? 'checked' : ''} /> ${system}</label>`)}
      </fieldset>
      <button type="submit" class="btn btn--primary">Save</button>
    </form>
  </section>`
}

const renderRequests = (state) => (state.roleRequests.length === 0
  ? html`<p class="small muted">No role change has been requested yet.</p>`
  : html`<ul class="plain">${state.roleRequests.map((request) => {
    const [text, tone] = STATUS_CHIP[requestStatus(state, request.proposalId)]
    return html`<li class="row row--between" data-request="${request.id}"><span>${request.action === 'grant' ? 'Grant' : 'Remove'} ${request.role} · ${request.staffId}</span>${chip(text, tone)}</li>`
  })}</ul>`)

const renderReviews = (state) => (state.accessReviews.length === 0
  ? html`<p class="small muted">No access review has been opened yet.</p>`
  : html`<ul class="plain">${state.accessReviews.map((review) => {
    const [text, tone] = STATUS_CHIP[requestStatus(state, review.proposalId)]
    return html`<li class="row row--between" data-review="${review.id}"><span>${review.scope}</span>${chip(text, tone)}</li>`
  })}</ul>`)

export const renderAccess = (state) => {
  const people = peopleData()
  const summary = people.reviewSummary(state.separationRules)
  const roles = people.knownRoles()
  const requester = state.role === 'department-admin'
  const owner = state.role === 'access-admin'
  return html`<section aria-labelledby="access-h">
    <h2 id="access-h">Access</h2>
    ${pausedNote(state)}
    ${errorsOf(state.accessErrors)}
    <div class="card">
      <h3>Role assignments</h3>
      <dl class="impact">
        <div><dt>Assignments</dt><dd>${summary.assignments}</dd></div>
        <div><dt>Waiting for approval</dt><dd>${summary.pendingApproval}</dd></div>
        <div><dt>Staff holding a separated pair</dt><dd>${summary.separationConflicts}</dd></div>
      </dl>
      <p class="small muted">Counts only. A request is checked against the separation rules before it is sent.</p>
    </div>
    ${requester ? html`<form class="card" data-form="role-request">
      <h3>Ask for a role change</h3>
      <div class="fields">
        <div class="field"><label for="req-staff">Staff id</label><input id="req-staff" name="staffId" type="text" maxlength="12" autocomplete="off" /></div>
        <div class="field"><label for="req-role">Role</label>
          <select id="req-role" name="role">${roles.map((role) => html`<option value="${role}">${label(role)}</option>`)}</select></div>
        <div class="field"><label for="req-action">Change</label>
          <select id="req-action" name="action"><option value="grant">Grant</option><option value="remove">Remove</option></select></div>
      </div>
      <button type="submit" class="btn btn--primary">Send to the access administrator</button>
    </form>` : ''}
    ${owner ? html`<form class="card" data-form="access-review">
      <h3>Open an access review</h3>
      <div class="fields">
        <div class="field"><label for="review-scope">Department</label>
          <select id="review-scope" name="scope">${departments().map((scope) => html`<option value="${scope}">${scope}</option>`)}</select></div>
      </div>
      <p class="small muted">The department’s administrator certifies it. You cannot certify a review you opened.</p>
      <button type="submit" class="btn btn--primary">Send for certification</button>
    </form>
    <div class="card"><h3>Reviews</h3>${renderReviews(state)}</div>` : ''}
    <div class="card"><h3>Requests</h3>${renderRequests(state)}</div>
  </section>`
}

export const renderSeparation = (state) => {
  const people = peopleData()
  const rules = state.separationRules
  const owner = state.role === 'access-admin'
  const roles = people.knownRoles()
  const removable = rules.filter((pair) => !isProtected(pair))
  return html`<section aria-labelledby="sep-h">
    <h2 id="sep-h">Separation of duties</h2>
    ${pausedNote(state)}
    ${errorsOf(state.accessErrors)}
    <div class="card">
      <h3>Roles one person may not hold together</h3>
      <ul class="plain">${rules.map((pair) => html`<li class="row row--between"><span>${label(pair[0])} and ${label(pair[1])}</span>${isProtected(pair) ? chip('Protected', 'info') : chip('Added', 'ok')}</li>`)}</ul>
      <p class="small muted">${people.reviewSummary(rules).separationConflicts} staff hold a pair these rules keep apart. The protected rules stay; others can be added or removed.</p>
    </div>
    ${owner ? html`<form class="card" data-form="separation-add">
      <h3>Keep two roles apart</h3>
      <div class="fields">
        <div class="field"><label for="sep-a">First role</label><select id="sep-a" name="roleA">${roles.map((role) => html`<option value="${role}">${label(role)}</option>`)}</select></div>
        <div class="field"><label for="sep-b">Second role</label><select id="sep-b" name="roleB">${roles.map((role) => html`<option value="${role}">${label(role)}</option>`)}</select></div>
      </div>
      <button type="submit" class="btn btn--primary">Add the rule</button>
    </form>
    ${removable.length > 0 ? html`<form class="card" data-form="separation-remove">
      <h3>Lift a rule you added</h3>
      <div class="field"><label for="sep-remove">Rule</label>
        <select id="sep-remove" name="pair">${removable.map((pair) => html`<option value="${pair.join('|')}">${label(pair[0])} and ${label(pair[1])}</option>`)}</select></div>
      <button type="submit" class="btn">Remove the rule</button>
    </form>` : ''}` : html`<div class="card"><p class="small muted">Only the access administrator changes these rules, so the department that asks for a role cannot loosen the check on its own request.</p></div>`}
  </section>`
}
