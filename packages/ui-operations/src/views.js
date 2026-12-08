import { html, raw, statusPill } from '@highered/shared-ui'
import { pausedNote, when } from '@highered/ui-kernel'
import { PLATFORM_FACTS, campusDashboard, serviceHealth } from './data.js'
import { renderComplianceOverview } from './compliance-overview.js'

const pill = ([label, tone = 'neutral']) => statusPill({ label, tone })

const number = (value) => new Intl.NumberFormat('en-US').format(value)
const isDegraded = (state) => state.platform.mode === 'degraded'

const SEVERITY_CHIP = Object.freeze({ high: ['Act now', 'danger'], review: ['Review', 'warn'] })

const renderCampus = () => {
  const board = campusDashboard()
  const { kpis } = board
  const buildings = kpis.buildings
  return html`<section class="card" aria-labelledby="campus-title">
    <h2 id="campus-title">Campus space</h2>
    <p class="muted">From the class timetable and the building status. Events and one-off bookings are not included.</p>
    <dl class="stats">
      <div class="stat"><dt>Rooms</dt><dd>${kpis.rooms}</dd><small>${number(kpis.seats)} seats</small></div>
      <div class="stat"><dt>In-person sections</dt><dd>${kpis.inPersonSections}</dd></div>
      <div class="stat"><dt>Rooms in use</dt><dd>${kpis.roomsInUse ?? 'Not shown'}</dd>${kpis.roomsFree === null ? '' : html`<small>${kpis.roomsFree} free</small>`}</div>
      <div class="stat ${buildings && buildings.closed ? 'stat--danger' : ''}"><dt>Buildings not fully open</dt><dd>${buildings ? buildings.limited + buildings.closed : 'Not recorded'}</dd></div>
    </dl>
    ${board.notRecorded.length ? html`<p class="muted" role="note">Not recorded in the data yet: ${board.notRecorded.join(', ')}.</p>` : ''}
    <div class="table-wrap"><table class="data">
      <caption class="sr-only">Exceptions</caption>
      <thead><tr><th scope="col">Level</th><th scope="col">Building</th><th scope="col">What needs attention</th></tr></thead>
      <tbody>${board.exceptions.length ? board.exceptions.map((item) => html`<tr><td>${pill(SEVERITY_CHIP[item.severity])}</td><td>${item.building ?? ''}</td><td>${item.message}</td></tr>`) : html`<tr><td colspan="3">No exceptions.</td></tr>`}</tbody>
    </table></div>
  </section>`
}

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
        <tbody>${services.map((service) => html`<tr><td>${service.name}</td><td>${pill(SERVICE_CHIP[service.status])}</td><td class="num">${service.latencyMs} ms</td><td>${service.note}</td></tr>`)}</tbody>
      </table></div>
      <div class="row"><button type="button" class="btn" data-action="verify-ledger">Run integrity check</button></div>
    </section>
    ${renderCampus()}
    <div id="compliance-demo">${renderComplianceOverview(state)}</div>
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

