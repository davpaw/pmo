import { html, raw } from '@highered/shared-ui'
import { ROLES } from './data.js'
import {
  AUTHORITY_LABEL, FORECAST_BASE, FUNNEL, INTERVENTIONS, LEDGER_FILTERS, OUTREACH_LEVELS, PLATFORM_FACTS, POLICIES, RETENTION, SCENARIO_LIMITS,
  SEGMENTS, filterLedger, forecast, policyById, reviewerReason, serviceHealth,
} from './governance.js'
import { chip, renderTimeline, when } from './ui.js'

const number = (value) => new Intl.NumberFormat('en-US').format(value)
const percentChange = (value, prior) => `${value >= prior ? '+' : ''}${(((value - prior) / prior) * 100).toFixed(1)}%`
const isDegraded = (state) => state.platform.mode === 'degraded'

const pausedNote = (state) => isDegraded(state) && html`<p class="notice notice--warn" role="status">Changes are paused because the audit record failed verification. You can still read everything here.</p>`

/* ---------- Policy studio ---------- */

const DRAFT_STEPS = Object.freeze(['Draft', 'Simulated', 'In review', 'Approved', 'Published'])
const DRAFT_INDEX = Object.freeze({ draft: 0, simulated: 1, 'in-review': 2, approved: 3, published: 4, rejected: 2 })
const DRAFT_CHIP = Object.freeze({
  draft: ['Draft', 'neutral'], simulated: ['Simulated', 'info'], 'in-review': ['In review', 'warn'],
  approved: ['Approved', 'ok'], published: ['Published', 'ok'], rejected: ['Rejected', 'danger'],
})
const DIRECTION_CHIP = Object.freeze({ looser: ['Looser: more cases get through', 'warn'], stricter: ['Stricter: fewer cases get through', 'info'], same: ['No change', 'neutral'] })

const renderStepper = (draft) => {
  const current = DRAFT_INDEX[draft.status]
  return html`<ol class="steps" aria-label="Draft progress">
    ${DRAFT_STEPS.map((label, index) => html`<li class="${index < current || draft.status === 'published' ? 'is-done' : index === current ? 'is-current' : ''}" ${index === current && draft.status !== 'published' ? raw('aria-current="step"') : ''}>
      ${index < current || draft.status === 'published' ? '✓ ' : ''}${label}</li>`)}
  </ol>`
}

const CHECK_CHIP = Object.freeze({
  pass: ['Holds', 'ok'], unaffected: ['Not touched', 'neutral'], fail: ['Broken', 'danger'], preexisting: ['Already broken before', 'warn'],
})

/** Safeguard checks and what depends on the rule: what a reviewer needs before deciding. */
const renderAssessment = (policy, draft) => {
  const report = draft.assessment
  if (!report) return ''
  const need = report.requalification
  return html`<section aria-label="Safeguard checks">
    <h3>Safeguard checks</h3>
    <p class="muted">${AUTHORITY_LABEL[policy.authority]}. Purpose: ${policy.objective}</p>
    <ul class="plain">
      ${report.results.map((result) => html`<li data-check="${result.id}" data-status="${result.status}"><div>${chip(...CHECK_CHIP[result.status])} <strong>${result.title}</strong>
        <p class="muted">${result.detail}</p></div></li>`)}
    </ul>
    ${report.blocking && html`<p class="notice notice--warn" role="alert">A safeguard check failed, so this change cannot be submitted. Change the value and simulate again.</p>`}
    <h3>What depends on this rule</h3>
    <dl class="compare">
      <div><dt>Work it governs</dt><dd>${need.workUnits.join(', ')}</dd></div>
      <div><dt>Approver queues</dt><dd>${need.roles.join(', ')}</dd></div>
      <div><dt>Open cases that would change</dt><dd>${need.reopen} of ${need.openTotal}</dd></div>
    </dl>
    ${need.artifacts.length > 0 && html`<ul>${need.artifacts.map((item) => html`<li>${item.type}: ${item.title}</li>`)}</ul>`}
    ${need.steps.length > 0 ? html`<ol>${need.steps.map((step) => html`<li>${step}</li>`)}</ol>` : html`<p class="muted">Nothing else needs re-checking.</p>`}
  </section>`
}

const renderSimulation = (policy, draft) => {
  const sim = draft.simulation
  if (!sim) return html`<p class="muted">Not simulated yet. Replay the change against past cases before it can go to review.</p>`
  return html`<h3>Replay on ${sim.total} ${policy.caseNoun}</h3>
    <dl class="compare">
      <div><dt>Now: ${policy.flagged}</dt><dd>${sim.before}</dd></div>
      <div><dt>After: ${policy.flagged}</dt><dd>${sim.after}</dd></div>
      <div><dt>Cases that differ</dt><dd>${sim.changed}</dd></div>
    </dl>
    <p>${chip(...DIRECTION_CHIP[sim.direction])} <span class="muted">Counts only. No names or records are shown.</span></p>
    <p><strong>Needs ${draft.required} ${draft.required === 1 ? 'reviewer' : 'reviewers'}.</strong> ${reviewerReason(policy, sim)}</p>`
}

const renderDraftActions = (state, draft, policy) => {
  const author = state.role === 'policy'
  const reviewer = ['registrar', 'admin'].includes(state.role)
  const reviewed = draft.approvals.some((entry) => entry.role === state.role)
  if (author && ['draft', 'simulated'].includes(draft.status)) {
    return html`<form class="fields" data-form="draft-value" data-id="${draft.id}">
        <div class="field"><label for="val-${draft.id}">${policy.param.label} (${policy.param.min} to ${policy.param.max} ${policy.param.unit})</label>
          <input id="val-${draft.id}" name="value" type="number" inputmode="numeric" step="1" min="${policy.param.min}" max="${policy.param.max}" value="${draft.newValue}" required /></div>
        <button type="submit" class="btn">Save value</button>
      </form>
      <div class="row">
        <button type="button" class="btn ${draft.status === 'draft' ? 'btn--primary' : ''}" data-action="simulate-draft" data-id="${draft.id}">${draft.status === 'draft' ? 'Run simulation' : 'Run simulation again'}</button>
        ${draft.status === 'simulated' && !draft.assessment?.blocking ? html`<button type="button" class="btn btn--primary" data-action="submit-draft" data-id="${draft.id}">Submit for review</button>` : html`<span class="muted">${draft.assessment?.blocking ? 'Fix the failed safeguard check to unlock review.' : 'Run the simulation to unlock review.'}</span>`}
      </div>`
  }
  if (author && draft.status === 'in-review') {
    return html`<p class="notice">Waiting for ${draft.required - draft.approvals.length} more ${draft.required - draft.approvals.length === 1 ? 'reviewer' : 'reviewers'}. You wrote this draft, so you cannot review it.</p>`
  }
  if (author && draft.status === 'approved') {
    return html`<div class="row"><button type="button" class="btn btn--primary" data-action="publish-draft" data-id="${draft.id}">Publish version ${state.policies.find((entry) => entry.id === draft.policyId).version + 1}</button></div>`
  }
  if (reviewer && draft.status === 'in-review') {
    if (reviewed) return html`<p class="notice">You have recorded your review. ${draft.required - draft.approvals.length} more needed.</p>`
    return html`<form data-form="review" data-id="${draft.id}" id="review-${draft.id}" class="decide">
      <label for="note-${draft.id}">Reason (the author and the ledger record it)</label>
      <textarea id="note-${draft.id}" name="note" rows="2" maxlength="500" required></textarea>
      <div class="row">
        <button type="submit" class="btn btn--primary" name="decision" value="approve">Approve</button>
        <button type="submit" class="btn" name="decision" value="reject">Reject</button>
      </div>
    </form>`
  }
  return ''
}

const renderDraft = (state, draft) => {
  const policy = policyById(draft.policyId)
  return html`<article class="card" aria-labelledby="draft-${draft.id}">
    <div class="row row--between"><h3 id="draft-${draft.id}" style="margin:0">${policy.name}: ${draft.currentValue} to ${draft.newValue} ${policy.param.unit}</h3>${chip(...DRAFT_CHIP[draft.status])}</div>
    ${renderStepper(draft)}
    ${renderSimulation(policy, draft)}
    ${renderAssessment(policy, draft)}
    ${draft.approvals.length > 0 && html`<h3>Reviews</h3><ul>${draft.approvals.map((entry) => html`<li>${entry.by} (${ROLES[entry.role].label}): ${entry.note}</li>`)}</ul>`}
    ${draft.rejection && html`<p class="notice notice--warn">${draft.rejection.by} rejected this: ${draft.rejection.note}</p>`}
    ${renderDraftActions(state, draft, policy)}
    <details><summary>History</summary>${renderTimeline(draft.timeline)}</details>
  </article>`
}

export const renderStudio = (state) => {
  const author = state.role === 'policy'
  const open = (policyId) => state.drafts.some((draft) => draft.policyId === policyId && ['draft', 'simulated', 'in-review', 'approved'].includes(draft.status))
  const sorted = state.drafts.slice().reverse()
  const needsReview = state.drafts.filter((draft) => draft.status === 'in-review' && !draft.approvals.some((entry) => entry.role === state.role)).length
  return html`<div class="stack">
    <header class="page-head"><div><h1>Policy studio</h1>
      <p class="muted">${author ? 'Draft a change, replay it on past cases, then send it for review.' : `Review changes written by others. ${needsReview} waiting for you.`}</p></div></header>
    ${pausedNote(state)}
    <section class="card" aria-labelledby="pol-title">
      <h2 id="pol-title">Policies in force</h2>
      <ul class="plain">
        ${POLICIES.map((policy) => {
          const current = state.policies.find((entry) => entry.id === policy.id)
          return html`<li class="reco">
            <div><strong>${policy.name}</strong> ${policy.guard && chip('Guard policy', 'warn')} ${chip(`Version ${current.version}`)}
              <p class="muted">${policy.summary}</p>
              <p class="muted">${AUTHORITY_LABEL[policy.authority]}. Purpose: ${policy.objective}</p>
              <p>${policy.param.label}: <strong>${current.value} ${policy.param.unit}</strong></p></div>
            ${author && !open(policy.id) && html`<form class="fields" data-form="new-draft" data-id="${policy.id}">
              <div class="field"><label for="new-${policy.id}">New value (${policy.param.min} to ${policy.param.max})</label>
                <input id="new-${policy.id}" name="value" type="number" inputmode="numeric" step="1" min="${policy.param.min}" max="${policy.param.max}" value="${current.value}" required /></div>
              <button type="submit" class="btn">Start a draft</button></form>`}
            ${open(policy.id) && chip('Draft open', 'info')}
          </li>`
        })}
      </ul>
    </section>
    <section aria-labelledby="draft-list-title" class="stack">
      <h2 id="draft-list-title">Drafts</h2>
      ${sorted.length ? sorted.map((draft) => renderDraft(state, draft)) : html`<section class="card"><p class="muted">No drafts yet. ${author ? 'Start one from a policy above.' : 'Reviews appear here once an author submits a draft.'}</p></section>`}
    </section>
  </div>`
}

/* ---------- Audit ---------- */

const shortHash = (hash) => `${hash.slice(0, 8)}…`

const integrityChip = (state) => {
  if (!state.verification) return chip('Not verified yet', 'neutral')
  return state.verification.ok ? chip('Chain intact', 'ok') : chip(`Chain broken at entry ${state.verification.brokenAt}`, 'danger')
}

export const renderAudit = (state) => {
  const entries = filterLedger(state.ledger, state.auditFilter).slice().reverse()
  const access = state.ledger.filter((entry) => entry.action.startsWith('access.'))
  const denials = access.filter((entry) => entry.action === 'access.denied').length
  const preview = state.retentionPreview
  const verifiedAt = state.verification ? when(state.verification.at) : 'Never'
  return html`<div class="stack">
    <header class="page-head"><div><h1>Audit</h1>
      <p class="muted">Read-only. You see summaries of what happened, never the contents of student records.</p></div></header>
    ${pausedNote(state)}
    <section class="card" aria-labelledby="integrity-title">
      <div class="row row--between"><h2 id="integrity-title">Ledger integrity</h2>${integrityChip(state)}</div>
      <dl class="stats">
        <div class="stat ${isDegraded(state) ? 'stat--danger' : 'stat--ok'}"><dt>Platform</dt><dd>${isDegraded(state) ? 'Paused' : 'Normal'}</dd></div>
        <div class="stat"><dt>Entries</dt><dd>${state.ledger.length}</dd></div>
        <div class="stat"><dt>Last verified</dt><dd style="font-size:1rem">${verifiedAt}</dd></div>
        <div class="stat"><dt>Chain head</dt><dd class="mono">${state.verification?.head ? shortHash(state.verification.head) : 'Unknown'}</dd></div>
      </dl>
      <div class="row"><button type="button" class="btn btn--primary" data-action="verify-ledger">Verify chain</button>
        <span class="muted">Recomputes every entry’s fingerprint and checks it links to the one before.</span></div>
    </section>
    <section class="card" aria-labelledby="ledger-title">
      <div class="row row--between"><h2 id="ledger-title">Ledger</h2>
        <div class="field"><label for="audit-filter">Show</label>
          <select id="audit-filter" data-change="audit-filter">${LEDGER_FILTERS.map((filter) => html`<option value="${filter}" ${state.auditFilter === filter ? raw('selected') : ''}>${filter === 'all' ? 'Everything' : filter}</option>`)}</select></div></div>
      <div class="table-wrap"><table class="data">
        <caption class="sr-only">Audit ledger, newest first</caption>
        <thead><tr><th scope="col">#</th><th scope="col">When</th><th scope="col">Who</th><th scope="col">Action</th><th scope="col">What happened</th><th scope="col">Fingerprint</th></tr></thead>
        <tbody>
          ${entries.map((entry) => html`<tr class="${isDegraded(state) && entry.seq === state.platform.brokenAt ? 'is-broken' : ''}">
            <td>${entry.seq}</td><td>${when(entry.at)}</td><td>${entry.actor}</td><td>${entry.action}</td>
            <td>${entry.restricted ? html`${chip('Restricted', 'warn')} Details withheld for your role.` : entry.summary}</td>
            <td class="mono">${shortHash(entry.hash)}</td></tr>`)}
        </tbody></table></div>
    </section>
    <section class="card" aria-labelledby="access-title">
      <h2 id="access-title">Access review</h2>
      <dl class="stats">
        <div class="stat"><dt>Access events</dt><dd>${access.length}</dd></div>
        <div class="stat ${denials ? 'stat--warn' : ''}"><dt>Denied</dt><dd>${denials}</dd></div>
      </dl>
      <p class="notice">Every opening of a student record needs a reason, and the student can see it. Health records are in a restricted workspace and are never shown here.</p>
    </section>
    <section class="card" aria-labelledby="ret-title">
      <h2 id="ret-title">Retention</h2>
      <div class="table-wrap"><table class="data">
        <caption class="sr-only">Retention rules by dataset</caption>
        <thead><tr><th scope="col">Dataset</th><th scope="col">Kept for</th><th scope="col" class="num">Records</th><th scope="col" class="num">Due to expire</th></tr></thead>
        <tbody>${RETENTION.map((item) => {
          const due = preview?.items.find((entry) => entry.id === item.id)
          return html`<tr><td><strong>${item.dataset}</strong><small>${item.note}</small></td><td>${item.keep}</td>
            <td class="num">${item.restricted ? chip('Restricted', 'warn') : number(item.records)}</td>
            <td class="num">${!due ? '–' : due.restricted ? 'Not visible' : number(due.expiring)}</td></tr>`
        })}</tbody></table></div>
      <div class="row"><button type="button" class="btn" data-action="preview-retention">Preview expiry</button>
        <span class="muted">${preview ? `Previewed ${when(preview.at)}. Nothing was deleted.` : 'A preview only counts records. It never deletes.'}</span></div>
    </section>
  </div>`
}

/* ---------- Operations ---------- */

const SERVICE_CHIP = Object.freeze({ up: ['Up', 'ok'], failed: ['Failed', 'danger'], 'read-only': ['Read-only', 'warn'] })

export const renderOps = (state) => {
  const services = serviceHealth(state.platform.mode)
  const up = services.filter((service) => service.status === 'up').length
  const degraded = isDegraded(state)
  return html`<div class="stack">
    <header class="page-head"><div><h1>Operations</h1>
      <p class="muted">Is the platform healthy, and what happens when the audit record is not?</p></div></header>
    <dl class="stats">
      <div class="stat ${degraded ? 'stat--danger' : 'stat--ok'}"><dt>Mode</dt><dd>${degraded ? 'Changes paused' : 'Normal'}</dd></div>
      <div class="stat ${up === services.length ? 'stat--ok' : 'stat--warn'}"><dt>Services up</dt><dd>${up} of ${services.length}</dd></div>
      <div class="stat"><dt>Event backlog</dt><dd>${PLATFORM_FACTS.events.backlog}</dd><small>${number(PLATFORM_FACTS.events.published24h)} published in 24 hours</small></div>
      <div class="stat"><dt>Throttled, 24 hours</dt><dd>${PLATFORM_FACTS.rateLimit.throttled24h}</dd><small>Limit ${PLATFORM_FACTS.rateLimit.perActorPerMinute} a minute, ${PLATFORM_FACTS.rateLimit.writesPerMinute} writes</small></div>
    </dl>
    ${degraded && html`<section class="card answer answer--blocked" role="alert" aria-labelledby="degraded-title">
      <h2 id="degraded-title">The audit record failed its integrity check</h2>
      <p>Entry ${state.platform.brokenAt} no longer matches its fingerprint. The platform stopped saving anything that must be recorded, and stopped opening student records, because it cannot log them.</p>
      <p>Reading, and turning a permission off, still work.</p>
      <form data-form="recover" id="recover-form" class="decide">
        <label for="recover-reason">Reason for recovering (recorded in the ledger)</label>
        <textarea id="recover-reason" name="reason" rows="2" maxlength="500" required></textarea>
        <div class="row"><button type="submit" class="btn btn--primary">Recover from backup</button></div>
      </form>
    </section>`}
    <section class="card" aria-labelledby="svc-title">
      <h2 id="svc-title">Services</h2>
      <div class="table-wrap"><table class="data">
        <caption class="sr-only">Service health</caption>
        <thead><tr><th scope="col">Service</th><th scope="col">Status</th><th scope="col" class="num">Latency</th><th scope="col">Note</th></tr></thead>
        <tbody>${services.map((service) => html`<tr><td>${service.name}</td><td>${chip(...SERVICE_CHIP[service.status])}</td><td class="num">${service.latencyMs} ms</td><td>${service.note}</td></tr>`)}</tbody>
      </table></div>
      <div class="row"><button type="button" class="btn" data-action="verify-ledger">Run integrity check</button></div>
    </section>
    <section class="card" aria-labelledby="reg-title">
      <h2 id="reg-title">What the assistant can do</h2>
      <dl class="stats">
        <div class="stat"><dt>Actions registered</dt><dd>${PLATFORM_FACTS.registry.actions}</dd></div>
        <div class="stat"><dt>Propose only</dt><dd>${PLATFORM_FACTS.registry.proposeOnly}</dd><small>A person must decide</small></div>
        <div class="stat"><dt>Not connected</dt><dd>${PLATFORM_FACTS.registry.notConnected}</dd><small>Answer “not available yet”</small></div>
      </dl>
    </section>
    <section class="card" aria-labelledby="demo-title">
      <h2 id="demo-title">Demo control</h2>
      <p class="muted">Changes one ledger entry without resealing it, as tampering would. The integrity check then fails and the platform pauses changes.</p>
      <div class="row"><button type="button" class="btn" data-action="inject-fault" ${degraded ? raw('disabled') : ''}>Inject a ledger fault</button></div>
    </section>
  </div>`
}

/* ---------- Executive forecast ---------- */

const bar = (value, max, tone = '') => html`<span class="bar-track" aria-hidden="true"><span class="bar-fill ${tone}" style="width:${Math.max(2, Math.round((value / max) * 100))}%"></span></span>`

const slider = (id, label, field, value, limits, display) => html`<div class="field">
  <label for="${id}">${label}: <output for="${id}">${display}</output></label>
  <input id="${id}" type="range" min="${limits.min}" max="${limits.max}" step="1" value="${value}" data-change="scenario" data-field="${field}" />
</div>`

export const renderForecast = (state) => {
  const f = forecast(state.scenario)
  const max = Math.max(f.demand, f.seats, f.high)
  const pending = (id) => state.proposals.some((p) => p.interventionId === id && p.status === 'pending')
  const segment = (id) => SEGMENTS.find((entry) => entry.id === id)
  return html`<div class="stack">
    <header class="page-head"><div><h1>Enrollment forecast</h1>
      <p class="muted">A model of fall yield from counts alone. No student record is opened.</p></div></header>
    ${pausedNote(state)}
    <section class="card" aria-labelledby="scen-title">
      <h2 id="scen-title">Scenario</h2>
      <div class="fields">
        ${slider('sc-aid', 'Aid discount rate', 'aidPct', f.scenario.aidPct, SCENARIO_LIMITS.aidPct, `${f.scenario.aidPct}% (now ${FORECAST_BASE.aidPct}%)`)}
        ${slider('sc-outreach', 'Outreach', 'outreach', f.scenario.outreach, SCENARIO_LIMITS.outreach, OUTREACH_LEVELS[f.scenario.outreach])}
        ${slider('sc-sections', 'Extra sections', 'sections', f.scenario.sections, SCENARIO_LIMITS.sections, `${f.scenario.sections} (${f.scenario.sections * FORECAST_BASE.seatsPerSection} seats)`)}
      </div>
    </section>
    <section class="card" aria-labelledby="out-title" aria-live="polite">
      <h2 id="out-title">Forecast</h2>
      <dl class="stats">
        <div class="stat"><dt>Expected enrolled</dt><dd>${number(f.expected)}</dd><small>Range ${number(f.low)} to ${number(f.high)}</small></div>
        <div class="stat"><dt>Yield</dt><dd>${f.yieldPct}%</dd><small>Of ${number(FORECAST_BASE.admits)} admitted</small></div>
        <div class="stat ${f.utilizationPct >= 100 ? 'stat--warn' : ''}"><dt>Seats</dt><dd>${f.utilizationPct}% full</dd><small>${number(f.seats)} available</small></div>
        <div class="stat"><dt>Net tuition</dt><dd>$${f.netRevenueM}M</dd><small>After aid</small></div>
      </dl>
      <h3>Demand against seats</h3>
      <ul class="bars">
        <li class="bar-row"><span>Seats</span>${bar(f.seats, max, 'bar-fill--prior')}<span class="num">${number(f.seats)}</span></li>
        <li class="bar-row"><span>Demand</span>${bar(f.demand, max, f.unmet > 0 ? 'bar-fill--warn' : '')}<span class="num">${number(f.demand)}</span></li>
        <li class="bar-row"><span>Enrolled</span>${bar(f.expected, max, 'bar-fill--ok')}<span class="num">${number(f.expected)}</span></li>
      </ul>
      ${f.notes.map((note) => html`<p class="notice notice--warn">${note}</p>`)}
    </section>
    <section class="card" aria-labelledby="fun-title">
      <h2 id="fun-title">Funnel against last year</h2>
      <div class="table-wrap"><table class="data">
        <caption class="sr-only">Admissions funnel</caption>
        <thead><tr><th scope="col">Stage</th><th scope="col" class="num">This year</th><th scope="col" class="num">Last year</th><th scope="col" class="num">Change</th></tr></thead>
        <tbody>${FUNNEL.map((row) => html`<tr><td>${row.stage}</td><td class="num">${number(row.value)}</td><td class="num">${number(row.prior)}</td><td class="num">${percentChange(row.value, row.prior)}</td></tr>`)}</tbody>
      </table></div>
    </section>
    <section class="card" aria-labelledby="seg-title">
      <h2 id="seg-title">Where the risk is</h2>
      <div class="table-wrap"><table class="data">
        <caption class="sr-only">Groups at risk, counts only</caption>
        <thead><tr><th scope="col">Group</th><th scope="col" class="num">Admits</th><th scope="col">Risk</th><th scope="col">Cause</th></tr></thead>
        <tbody>${SEGMENTS.map((row) => html`<tr><td>${row.name}</td><td class="num">${row.size}</td><td>${row.risk}</td><td>${row.cause}</td></tr>`)}</tbody>
      </table></div>
    </section>
    <section class="card" aria-labelledby="rec-title">
      <h2 id="rec-title">Recommended actions</h2>
      <p class="muted">You cannot change sections yourself. Sending one creates a request the registrar decides.</p>
      <ul class="plain">${INTERVENTIONS.map((item) => html`<li class="reco">
        <div><strong>${item.title}</strong><p class="muted">${item.effect} · ${item.revenue}</p><p class="muted">For: ${segment(item.segment)?.name}</p></div>
        ${pending(item.id) ? chip('With the registrar', 'warn') : html`<button type="button" class="btn btn--primary" data-action="propose-intervention" data-id="${item.id}">Send to registrar</button>`}
      </li>`)}</ul>
    </section>
  </div>`
}

export const STAFF_VIEWS = Object.freeze({ studio: renderStudio, audit: renderAudit, ops: renderOps, forecast: renderForecast })
