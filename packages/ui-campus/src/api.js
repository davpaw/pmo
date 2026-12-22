import { decisionCard, html, button } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'

const resource = (id, label, path) => Object.freeze({ id, label, path })
const inbox = resource('campus-inbox', 'Decisions awaiting your role', '/v1/platform/inbox')
const housing = resource('campus-housing', 'Available housing', '/v1/housing/available-rooms')
const roommates = resource('campus-roommates', 'Proposed roommate matches', '/v1/housing/roommate-matches')
const dining = resource('campus-dining', 'Dining service and menu', '/v1/dining/menu')
const parking = resource('campus-parking', 'Parking availability', '/v1/parking/availability')
const safety = resource('campus-safety', 'Safety incident counts', '/v1/safety/incident-status')
const disclosures = resource('campus-disclosures', 'Authorized disclosure requests', '/v1/safety/disclosure-requests')
const events = resource('campus-events', 'Published events', '/v1/campus-life/event-search')
const moderation = resource('campus-moderation', 'Reported content queue', '/v1/campus-life/moderation-queue')
const proposals = resource('campus-proposals', 'Your announcement proposals', '/v1/platform/proposals')

export const campusResources = Object.freeze({
  // Preserve the existing review route for resource-based discovery; Home reads quietly.
  'housing-coordinator': { housing: [housing, roommates, inbox], 'housing-home': [housing, roommates, inbox].map(read => ({ ...read, quiet: true })) },
  'dining-manager': { dining: [dining, inbox] },
  'parking-manager': { parking: [parking, inbox] },
  'safety-responder': { safety: [safety, disclosures, inbox] },
  'events-moderator': { announcements: [proposals, moderation], events: [events], moderation: [moderation] },
  'student-affairs': { inbox: [inbox], announcements: [moderation], moderation: [moderation] },
})

const REVIEW_UNITS = Object.freeze({
  'housing-coordinator': ['highered.housing.maintenance-request', 'highered.housing.visitor-registration'],
  'dining-manager': ['highered.dining.plan-change'],
  'parking-manager': ['highered.parking.permit-request'],
  'safety-responder': ['highered.safety.escort-request'],
  'student-affairs': ['highered.campus-life.campus-message', 'highered.parking.citation'],
})
const units = proposal => proposal.workUnitIds || proposal.steps?.map(step => step.workUnitId) || []
const relevant = (proposal, role) => units(proposal).some(id => REVIEW_UNITS[role]?.includes(id))
/** Shared office scope for the existing inbox screen and its condensed count. */
export const campusReviewQueue = (body, role) => (body.queue || []).filter(item => relevant(item, role))
const held = new WeakMap()
const recentOutcome = new WeakMap()
const field = (form, name) => String(form.elements.namedItem(name)?.value ?? '').trim()
const once = (store, path, body) => {
  let calls = held.get(store)
  if (!calls) { calls = new Map(); held.set(store, calls) }
  const key = JSON.stringify([store.getState().actor?.id, path, body])
  if (!calls.has(key)) calls.set(key, Promise.resolve(store.change(path, body)).then(response => {
    if (response?.status >= 400 && response.status < 500) calls.delete(key)
    return response
  }))
  return calls.get(key)
}
const decision = proposal => decisionCard({
  id: proposal.id, title: proposal.intent?.goal || proposal.id, headingLevel: 3,
  body: html`<p>Server request ${proposal.id}: <strong>${proposal.status}</strong></p>
  ${renderApiRecord({ workUnitIds: units(proposal), decision: proposal.decision, delivery: proposal.delivery })}`,
  withForm: Boolean(proposal.status === 'awaiting_approval' && proposal.revision),
  form: { kind: 'campus-decision', data: { id: proposal.id, revision: proposal.revision }, minlength: 3, maxlength: 2000 },
  reasonId: `campus-reason-${proposal.id}`, reasonName: 'rationale', reasonLabel: 'Reason for decision',
  actions: [{ id: 'approve', label: 'Approve request', kind: 'approve' }, { id: 'reject', label: 'Reject request', kind: 'decline' }],
})

export const campusApi = Object.freeze({
  allows(path, method) {
    if (method !== 'POST') return false
    return path === '/v1/campus-life/campus-message' || /^\/v1\/platform\/proposals\/[a-zA-Z0-9_-]+\/(approve|reject)$/.test(path)
  },
  render(id, body, state) {
    const role = state.role
    if (id === 'campus-inbox') {
      const waiting = campusReviewQueue(body, role)
      const recent = (body.recent || []).filter(item => relevant(item, role))
      const outcome = state.actor && recentOutcome.get(state.actor)
      return html`<p>Only requests assigned to this office can be decided. The server checks the decision and keeps approval separate from execution.</p>
        ${waiting.length ? waiting.map(decision) : html`<p>No decisions for this office are waiting.</p>`}
        ${recent.length ? html`<h3>Recent decisions</h3>${recent.map(item => html`<p>Server request ${item.id}: ${item.status}</p>`)}` : ''}
        ${outcome ? html`<p role="status">Server request ${outcome.id} is ${outcome.status}. Execution is a separate server state.</p>` : ''}`
    }
    if (id === 'campus-proposals') return html`${(body.proposals || []).filter(item => units(item).includes('highered.campus-life.campus-message')).map(item => html`<p>Server request ${item.id}: ${item.status}</p>`)}
      ${state.actor && recentOutcome.get(state.actor) ? html`<p role="status">Server request ${recentOutcome.get(state.actor).id} is ${recentOutcome.get(state.actor).status}. Approval and publication are separate server states.</p>` : ''}
      <form data-form="campus-announcement"><h3>Submit an announcement for review</h3><label>Announcement summary<textarea name="summary" required minlength="3" maxlength="500"></textarea></label>${button({ label: 'Submit proposal', type: 'submit' })}</form><p>Student affairs must approve; this does not publish a message.</p>`
    if (id === 'campus-moderation') return html`${renderApiRecord(body.data ?? body)}<p>Reported content and incident disclosures remain restricted to authorized server roles.</p>`
    const gaps = {
      'campus-housing': 'Accessible bed and roommate rule changes have no connected operation.',
      'campus-dining': 'Dining pace rule changes have no connected operation.',
      'campus-parking': 'Parking crowding and fine rule changes have no connected operation.',
      'campus-safety': 'Incident escalation and disclosure window rule changes have no connected operation.',
    }
    return html`${renderApiRecord(body.data ?? body)}${gaps[id] ? html`<p role="status">${gaps[id]}</p>` : ''}`
  },
  bindings: {
    submit: {
      'campus-announcement': async (store, form) => {
        if (!store.getState().actor?.roles?.includes('events-moderator')) return { ok: false, code: 'ROLE_REQUIRED' }
        const summary = field(form, 'summary')
        if (summary.length < 3) return { ok: false, code: 'INVALID_INPUT' }
        const response = await once(store, '/v1/campus-life/campus-message', { summary })
        if (response?.status >= 200 && response.status < 300 && response.body?.proposal && store.getState().actor) {
          recentOutcome.set(store.getState().actor, response.body.proposal)
          await store.load()
        }
        return response
      },
      'campus-decision': async (store, form, event) => {
        const action = event.submitter?.value
        if (!['approve', 'reject'].includes(action)) return { ok: false, code: 'INVALID_ACTION' }
        const role = store.getState().role
        const proposal = store.getState().resources['campus-inbox']?.data?.queue?.find(item => item.id === form.dataset.id && relevant(item, role))
        if (!proposal || proposal.revision !== form.dataset.revision) return { ok: false, code: 'PROPOSAL_CHANGED' }
        const rationale = field(form, 'rationale')
        if (rationale.length < 3) return { ok: false, code: 'RATIONALE_REQUIRED' }
        const response = await once(store, `/v1/platform/proposals/${encodeURIComponent(proposal.id)}/${action}`, { rationale, baseRevision: proposal.revision })
        if (response?.status >= 200 && response.status < 300 && response.body?.proposal && store.getState().actor) {
          recentOutcome.set(store.getState().actor, response.body.proposal)
          await store.load()
        }
        return response
      },
    },
  },
})
