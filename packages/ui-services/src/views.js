import { html, statusPill } from '@highered/shared-ui'
import { pausedNote } from '@highered/ui-kernel'
import { SUPPORT_RULE_LIMITS } from '@highered/student-support'
import { ACCESS_SYSTEMS, CARD_STAGES, eventsFromCredentials, issueReadiness, productionQueue, waitTimes } from '@highered/student-id'
import { PROTECTED_SEPARATIONS, REVIEW_RULE_LIMITS } from '@highered/people'
import { STATUS_CHIP, departments, idData, peopleData, requestStatus, roleTableChanges, supportData } from './data.js'

const pill = ([label, tone = 'neutral']) => statusPill({ label, tone })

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
    return html`<li class="row row--between" data-request="${request.id}"><span>${request.action === 'grant' ? 'Grant' : 'Remove'} ${request.role} · ${request.staffId}</span>${statusPill({ label: text, tone: tone })}</li>`
  })}</ul>`)

const renderReviews = (state) => (state.accessReviews.length === 0
  ? html`<p class="small muted">No access review has been opened yet.</p>`
  : html`<ul class="plain">${state.accessReviews.map((review) => {
    const [text, tone] = STATUS_CHIP[requestStatus(state, review.proposalId)]
    return html`<li class="row row--between" data-review="${review.id}"><span>${review.scope}</span>${statusPill({ label: text, tone: tone })}</li>`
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
      <ul class="plain">${rules.map((pair) => html`<li class="row row--between"><span>${label(pair[0])} and ${label(pair[1])}</span>${isProtected(pair) ? statusPill({ label: 'Protected', tone: 'info' }) : statusPill({ label: 'Added', tone: 'ok' })}</li>`)}</ul>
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

const WAIT_LABELS = Object.freeze({ photo: 'Photo review', production: 'Printing', pickup: 'Waiting for pickup', sync: 'First access sync' })
const STATE_CHIP = Object.freeze({ current: ['Current', 'ok'], due: ['Due', 'warn'], overdue: ['Overdue', 'danger'], unscheduled: ['Not scheduled', 'warn'] })

/** Support coach: where open cases go, and how many are held for the student's consent. Counts only. */
export const renderRouting = (state) => {
  const routing = supportData().routing()
  return html`<section aria-labelledby="route-h">
    <h2 id="route-h">Case routing</h2>
    ${pausedNote(state)}
    <div class="card">
      <h3>Open cases</h3>
      <dl class="impact">
        <div><dt>Open</dt><dd>${routing.open}</dd></div>
        <div><dt>Ready to go to the owning office</dt><dd>${routing.readyToRoute}</dd></div>
        <div><dt>Waiting for the student’s consent</dt><dd>${routing.awaitingConsent}</dd></div>
        <div><dt>Staying with the coach</dt><dd>${routing.staysWithCoach}</dd></div>
        ${Object.entries(routing.byModule).map(([module, count]) => html`<div><dt>Going to ${label(module)}</dt><dd>${count}</dd></div>`)}
      </dl>
      <p class="small muted">Counts only. Groups under five are shown as a floor. A case is handed on only while it is open and the student’s latest consent is a yes; nothing the student told the coach goes with it.</p>
    </div>
  </section>`
}

/** ID office: cards at each production stage and how long people wait. Counts and days only. */
export const renderProduction = (state) => {
  const queue = productionQueue(idData())
  const waits = waitTimes(eventsFromCredentials(idData().tables.credentials), idData().asOf)
  return html`<section aria-labelledby="prod-h">
    <h2 id="prod-h">Card production</h2>
    ${pausedNote(state)}
    <div class="card">
      <h3>Cards by stage</h3>
      <dl class="impact">
        ${CARD_STAGES.map((stage) => html`<div><dt>${label(stage)}</dt><dd>${queue[stage]}</dd></div>`)}
      </dl>
    </div>
    <div class="card">
      <h3>How long people wait</h3>
      <dl class="impact">
        ${Object.entries(waits).map(([name, wait]) => (wait.recorded
    ? html`<div><dt>${WAIT_LABELS[name]}</dt><dd>${wait.medianDays === null ? 'median not shown' : `median ${wait.medianDays} days`}; ${wait.stillWaiting} still waiting</dd></div>`
    : html`<div><dt>${WAIT_LABELS[name]}</dt><dd>Not recorded</dd></div>`))}
      </dl>
      <p class="small muted">Counts and whole days only. Groups under five are shown as a floor, a wait with no events is shown as not recorded rather than zero, and no card number or person is named.</p>
    </div>
  </section>`
}

const renderRoleChanges = (state) => {
  const { changes, refused, certified } = roleTableChanges(state)
  if (changes.length === 0 && refused.length === 0) return html`<p class="small muted">No decision has produced a role-table change yet.</p>`
  return html`<ul class="plain">
    ${changes.map((change) => html`<li class="row row--between" data-change="${change.assignmentId}"><span>${label(change.role)} · ${change.scope} · ${change.staffId}</span>${statusPill({ label: `${label(change.from)} to ${label(change.to)}`, tone: change.to === 'revoked' ? 'danger' : 'ok' })}</li>`)}
    ${refused.map((item) => html`<li class="row row--between"><span>${item.errors[0]}</span>${statusPill({ label: 'Refused', tone: 'danger' })}</li>`)}
  </ul>
  ${certified.length > 0 ? html`<p class="small muted">${certified.length} certification${certified.length === 1 ? '' : 's'} stamp every kept assignment with its certification date.</p>` : ''}`
}

/** Access owner and department administrator: when each scope is next reviewed, the cadence, and what decisions write to the role table. */
export const renderReviewSchedule = (state) => {
  const people = peopleData()
  const schedule = people.schedule(undefined, state.reviewRule)
  const expiry = people.expiry()
  const { min: intervalMin, max: intervalMax } = REVIEW_RULE_LIMITS.intervalDays
  const { min: graceMin, max: graceMax } = REVIEW_RULE_LIMITS.graceDays
  return html`<section aria-labelledby="rev-h">
    <h2 id="rev-h">Review schedule</h2>
    ${pausedNote(state)}
    ${errorsOf(state.reviewRuleErrors)}
    <div class="card">
      <h3>When each department is next reviewed</h3>
      <ul class="plain">${schedule.map((item) => html`<li class="row row--between" data-scope="${item.scope}"><span>${item.scope}${item.dueOn ? ` · due ${item.dueOn}` : ''}</span>${pill(STATE_CHIP[item.state])}</li>`)}</ul>
      <dl class="impact">
        <div><dt>Assignments that have ended</dt><dd>${expiry.expired.length}</dd></div>
        <div><dt>Ending within 30 days</dt><dd>${expiry.expiring.length}</dd></div>
      </dl>
      <p class="small muted">Reviewed every ${state.reviewRule.intervalDays} days, overdue after ${state.reviewRule.graceDays} more. Scopes and dates only; no person is named.</p>
    </div>
    ${state.role === 'access-admin' ? html`<form class="card" data-form="review-rule">
      <h3>How often access is reviewed</h3>
      <div class="fields">
        <div class="field"><label for="review-days">Days between reviews</label>
          <input id="review-days" name="intervalDays" type="number" min="${intervalMin}" max="${intervalMax}" step="1" value="${state.reviewRule.intervalDays}" /></div>
        <div class="field"><label for="review-grace">Grace days before overdue</label>
          <input id="review-grace" name="graceDays" type="number" min="${graceMin}" max="${graceMax}" step="1" value="${state.reviewRule.graceDays}" /></div>
      </div>
      <p class="small muted">Between ${intervalMin} and ${intervalMax} days, with ${graceMin} to ${graceMax} grace days. Each change is recorded.</p>
      <button type="submit" class="btn btn--primary">Save</button>
    </form>` : ''}
    <div class="card"><h3>Ready for the role table</h3>${renderRoleChanges(state)}</div>
  </section>`
}
