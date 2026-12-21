import { createGovernanceApi, governanceResources } from '@highered/ui-governance'
import { createLifecycleApi, lifecycleResources } from '@highered/ui-lifecycle'
import { apiRequests, decisionTitle, renderDecisionHeader, renderProposalReasoning, requestResources } from '@highered/ui-requests'
import { html, lookupInput, raw, toHtml } from '@highered/shared-ui'
import { renderCommandCenter } from './command-center-view.js'
import { POLICY_LIST_PREFIX, isPolicyList, policyRequestsOf, renderPolicyList, renderPolicyRequests } from './policy-requests.js'
import { CAPACITY_RESOURCE } from './capacity-view.js'
import { ATTENTION_RESOURCE } from './command-center-model.js'
import { QUESTION_IDS } from './questions-model.js'
import { sayCenter } from './command-center-copy.js'
import { renderApiRecord } from '@highered/ui-kernel'
import { ownedElsewhere } from './enrollment-model.js'
import { say } from './enrollment-copy.js'

const unitsOf = (proposal) => proposal.workUnitIds || proposal.steps?.map((step) => step.workUnitId) || []
const hasAny = (proposal, set) => unitsOf(proposal).some((unit) => set.has(unit))
const field = (form, name) => String(form.elements.namedItem(name)?.value ?? '').trim()

const GRADE_REQUESTS_PATH = '/v1/platform/educator/grade-requests'
const CATALOG_UNITS = new Set(['highered.catalog.release-publication'])
const SCHEDULE_UNITS = new Set(['highered.schedule-optimizer.scenario-approval', 'highered.schedule-optimizer.scheduler-handoff'])
const CORRECTION_UNITS = new Set(['highered.records.record-correction'])
const SUBJECT_SUGGESTIONS = Object.freeze(['student-1', 'person-1', 'record-1'])
const ACCESS_REASON_SUGGESTIONS = Object.freeze(['Transcript correction review', 'Records verification', 'Accreditation audit'])

const held = new WeakMap()
const once = (store, path, body) => {
  let calls = held.get(store)
  if (!calls) {
    calls = new Map()
    held.set(store, calls)
  }
  const key = JSON.stringify([store.getState().actor?.id, path, body])
  if (!calls.has(key)) {
    calls.set(key, Promise.resolve(store.change(path, body)).then((result) => {
      if (result?.status >= 400 && result.status < 500) calls.delete(key)
      return result
    }))
  }
  return calls.get(key)
}

/**
 * A hold another office owns (the server's `owner` field) is shown here without a clear action; the clearance form is drawn
 * only for the holds this office owns, or whose owner is not recorded. The server still authorizes every request.
 */
const renderScheduleHolds = (enrollmentApi, body, state) => {
  const data = body.data ?? body
  const holds = Array.isArray(data.holds) ? data.holds : []
  const others = holds.filter((hold) => !hold.clearedAt && ownedElsewhere(hold))
  if (!others.length) return enrollmentApi.render('detail', body, state)
  const kept = { ...data, holds: holds.filter((hold) => !others.includes(hold)) }
  const shown = body.data ? { ...body, data: kept } : kept
  return html`${enrollmentApi.render('detail', shown, state)}
    <section class="card" data-hold-readonly-list>${others.map((hold) => html`<p data-hold-readonly="${hold.id}"><strong>${hold.label ?? hold.id}</strong> ${say(state)('hold.readonly', { owner: hold.owner })}</p>`)}</section>`
}

const decisionCard = (proposal, formId, state) => html`<article class="card">
  <h3>${decisionTitle(proposal)}</h3>
  ${renderDecisionHeader(proposal, state, { workUnitIds: unitsOf(proposal), decision: proposal.decision, delivery: proposal.delivery })}
  ${renderProposalReasoning(proposal, state)}
  ${proposal.status === 'awaiting_approval' && proposal.revision
    ? html`<form data-form="${formId}" data-id="${proposal.id}" data-revision="${proposal.revision}">
      <label for="reason-${proposal.id}">Reason</label>
      <textarea id="reason-${proposal.id}" name="rationale" required minlength="3" maxlength="2000"></textarea>
      <button class="btn" name="decision" value="approve">Approve</button>
      <button class="btn" name="decision" value="reject">Reject</button>
    </form>`
    : ''}
</article>`

const queueFor = (body, set) => (body.queue || []).filter((item) => hasAny(item, set))
const recentFor = (body, set) => (body.recent || []).filter((item) => hasAny(item, set))

const nameOf = (value) => (value === null || value === undefined ? 'no grade' : String(value))
/** A finalize or unlock request with the grade summary and what changed since the last decision; the registrar decides here. */
const renderGradeRequests = (requests, state) => html`<section data-grade-requests>
  <h3>Grade finalize and unlock requests</h3>
  ${requests.length === 0 ? html`<p>No grade requests are waiting for a decision.</p>` : requests.map((item) => html`<article class="card" data-grade-request="${item.id}">
    <h4 style="overflow-wrap:anywhere">${item.kind === 'finalize' ? 'Finalize' : 'Unlock'}: ${item.title}</h4>
    <p class="small muted">Requested by ${item.requestedBy ?? 'an instructor'}.</p>
    <p data-grade-summary>${item.summary.graded} of ${item.summary.total} students have a course grade${item.summary.average === null ? '' : `, average ${item.summary.average}`}.${item.summary.missing.length ? ` ${item.summary.missing.length} still have none.` : ''}</p>
    <h5>${item.since ? `Changed since the last decision (${item.since})` : 'Changed since the class began (no earlier decision)'}</h5>
    ${item.changes.length === 0 ? html`<p data-grade-no-changes>No grade has changed since then.</p>` : html`<ul class="plain small" data-grade-changes>${item.changes.map((change) => html`<li>${change.student}: ${nameOf(change.from)} to ${change.to} (${change.source === 'lms' ? 'LMS import' : 'Educator'})</li>`)}</ul>`}
    <form data-form="grade-decision" data-id="${item.id}" data-revision="${item.revision}">
      <label for="grade-reason-${item.id}">Reason</label>
      <textarea id="grade-reason-${item.id}" name="rationale" required minlength="3" maxlength="2000"></textarea>
      <button class="btn" name="decision" value="approve">Approve</button>
      <button class="btn" name="decision" value="reject">Reject</button>
    </form>
  </article>`)}
</section>`

export const registrarResources = Object.freeze({
  pipeline: lifecycleResources['enrollment.matriculation'],
  corrections: { id: 'record-corrections', label: 'Records correction requests', path: requestResources.proposals.path },
  gradeRequests: { id: 'grade-requests', label: 'Grade finalize and unlock requests', path: GRADE_REQUESTS_PATH },
  publicationGate: { id: 'publication-gate', label: 'Catalog release decisions', path: requestResources.inbox.path },
  capacity: CAPACITY_RESOURCE,
  attention: ATTENTION_RESOURCE,
  scenarioGate: { id: 'scenario-gate', label: 'Schedule scenario decisions', path: requestResources.inbox.path },
})

// The affected-student list opens only on the registrar's own action, and only from the path the server put in the request. The answer is
// held as the host's detail read and drawn as the detail view, so nothing about the students is kept anywhere else.
const openPolicyList = async (store, el) => {
  const path = el.dataset.path
  if (!el.dataset.id || typeof path !== 'string' || !path.startsWith(POLICY_LIST_PREFIX)) return { ok: false, code: 'INVALID_INPUT' }
  return store.loadDetail(path)
}

export const createRegistrarApi = () => {
  const governanceApi = createGovernanceApi({ reviewer: true })
  const enrollmentApi = createLifecycleApi({ actions: ['clearHold'] })

  const findInQueue = (store, form, set) => {
    const queue = store.getState().resources[requestResources.inbox.id]?.data?.queue || []
    return queue.find((item) => item.id === form.dataset.id && hasAny(item, set))
  }

  return {
    viewState: true,
    allows(path, method) {
      if (governanceApi.allows(path, method)) return true
      if (enrollmentApi.allows(path, method)) return true
      if (apiRequests.allows(path, method)) return true
      if (method === 'POST' && path === '/v1/records/record-correction/proposals') return true
      if (method === 'GET' && path === GRADE_REQUESTS_PATH) return true
      if (method === 'GET' && path === CAPACITY_RESOURCE.path) return true
      if (method === 'GET' && path === ATTENTION_RESOURCE.path) return true
      if (method === 'GET' && String(path).split('?')[0] === POLICY_LIST_PREFIX) return true
      return false
    },

    render(id, body, state) {
      if (id === governanceResources.policies.id || id === governanceResources.drafts.id) {
        return governanceApi.render(id, body, state)
      }
      if (id === 'detail' && isPolicyList(body?.data ?? body)) return renderPolicyList(state, body?.data ?? body)
      if (id === 'detail' && body.workUnitId === 'highered.registration.schedule') return renderScheduleHolds(enrollmentApi, body, state)
      // Connected, the registrar's home is the command center above the decision inbox (8.23.17); the inbox's own headings step down.
      if (id === requestResources.inbox.id) {
        return html`<div class="stack">${renderCommandCenter(state)}${renderPolicyRequests(state, { requests: policyRequestsOf(body?.data?.queue ?? body?.queue), live: true })}<section class="stack" aria-labelledby="command-decisions" data-registrar-decisions><h2 id="command-decisions">${sayCenter(state)('decisions.title')}</h2>${raw(toHtml(apiRequests.render(id, body, state)).replace(/<h1(?=[\s>])/g, '<h2').replace(/<\/h1>/g, '</h2>'))}</section></div>`
      }
      // The capacity read is drawn inside the command center from the held resource, never as a card of its own.
      if (id === CAPACITY_RESOURCE.id || id === ATTENTION_RESOURCE.id) return ''
      if (id === requestResources.proposals.id || id === 'detail') {
        return apiRequests.render(id, body, state)
      }
      if (id === lifecycleResources['enrollment.matriculation'].id) {
        return html`${enrollmentApi.render(id, body, state)}
          ${enrollmentApi.render('registration.schedule', { data: {} }, state)}`
      }
      if (id === registrarResources.corrections.id) {
        const proposals = (body.proposals || []).filter((item) => hasAny(item, CORRECTION_UNITS))
        return html`${proposals.length
          ? proposals.map((item) => decisionCard(item, 'registrar-decision', state))
          : html`<p>No records correction requests are currently visible.</p>`}
          <form data-form="record-correction" class="card">
            <h3>Request a records correction</h3>
            <p>This creates a server proposal. The records office still reviews and executes separately.</p>
            <label>Person record reference${lookupInput({ id: 'registrar-subject', name: 'subject', required: true, maxlength: 100, options: SUBJECT_SUGGESTIONS, aiPrompt: 'Suggest a valid person record reference for this correction request.' })}</label>
            <label>Why you need this record${lookupInput({ id: 'registrar-access-reason', name: 'accessReason', required: true, minlength: 3, maxlength: 500, options: ACCESS_REASON_SUGGESTIONS, aiPrompt: 'Suggest an appropriate access reason for this records correction request.' })}</label>
            <label>Correction summary<textarea name="summary" required minlength="3" maxlength="500"></textarea></label>
            <label>Reason<textarea name="rationale" required minlength="3" maxlength="2000"></textarea></label>
            <button class="btn">Submit correction proposal</button>
          </form>`
      }
      if (id === registrarResources.gradeRequests.id) return renderGradeRequests(body.requests ?? body.data?.requests ?? [], state)
      if (id === registrarResources.publicationGate.id) {
        const queue = queueFor(body, CATALOG_UNITS)
        const recent = recentFor(body, CATALOG_UNITS)
        return html`<p>Catalog release gate settings are server-owned. This screen shows queued and recent release approvals.</p>
          ${queue.length ? queue.map((item) => decisionCard(item, 'catalog-decision', state)) : html`<p>No catalog release approvals are waiting.</p>`}
          ${recent.length ? html`<h3>Recent release decisions</h3>${recent.map((item) => decisionCard(item, 'catalog-decision', state))}` : ''}`
      }
      if (id === registrarResources.scenarioGate.id) {
        const queue = queueFor(body, SCHEDULE_UNITS)
        const recent = recentFor(body, SCHEDULE_UNITS)
        return html`<p>Schedule scenario gate settings are server-owned. This screen shows queued and recent scenario approvals.</p>
          ${queue.length ? queue.map((item) => decisionCard(item, 'scenario-decision', state)) : html`<p>No schedule scenario approvals are waiting.</p>`}
          ${recent.length ? html`<h3>Recent scenario decisions</h3>${recent.map((item) => decisionCard(item, 'scenario-decision', state))}` : ''}`
      }
      return undefined
    },

    renderEmpty(id, body, state) { return this.render(id, body, state) },
    bindings: {
      click: {
        ...(apiRequests.bindings.click || {}),
        'policy-list-open-live': openPolicyList,
        // Connected, the question being shown is the host's own view state; asking only changes what is drawn (8.23.21).
        'question-ask': (store, el) => (QUESTION_IDS.includes(el.dataset.id) ? store.setViewState({ questionId: el.dataset.id }) : { ok: false, code: 'INVALID_INPUT' }),
        ...(governanceApi.bindings?.click || {}),
        ...(enrollmentApi.bindings?.click || {}),
      },
      submit: {
        ...(apiRequests.bindings.submit || {}),
        ...(governanceApi.bindings?.submit || {}),
        ...(enrollmentApi.bindings?.submit || {}),
        'record-correction': async (store, form) => {
          const subject = field(form, 'subject')
          const accessReason = field(form, 'accessReason')
          const summary = field(form, 'summary')
          const rationale = field(form, 'rationale')
          if (!subject || accessReason.length < 3 || summary.length < 3 || rationale.length < 3) return { ok: false, code: 'INVALID_INPUT' }
          const response = await once(store, '/v1/records/record-correction/proposals', {
            goal: 'Request a records correction',
            summary,
            subject,
            accessReason,
            rationale,
            payload: { summary },
          })
          if (response?.status >= 200 && response.status < 300) await store.load()
          return response
        },
        'registrar-decision': async (store, form, event) => {
          const action = event.submitter?.value
          if (!['approve', 'reject'].includes(action)) return { ok: false, code: 'INVALID_ACTION' }
          const proposal = findInQueue(store, form, CORRECTION_UNITS)
          if (!proposal || proposal.revision !== form.dataset.revision) return { ok: false, code: 'PROPOSAL_CHANGED' }
          const rationale = field(form, 'rationale')
          if (rationale.length < 3) return { ok: false, code: 'RATIONALE_REQUIRED' }
          const response = await once(store, `/v1/platform/proposals/${encodeURIComponent(proposal.id)}/${action}`, { rationale, baseRevision: proposal.revision })
          if (response?.status >= 200 && response.status < 300) await store.load()
          return response
        },
        'grade-decision': async (store, form, event) => {
          const action = event.submitter?.value
          if (!['approve', 'reject'].includes(action)) return { ok: false, code: 'INVALID_ACTION' }
          const data = store.getState().resources[registrarResources.gradeRequests.id]?.data
          const waiting = data?.requests ?? data?.data?.requests ?? []
          const request = waiting.find((item) => item.id === form.dataset.id)
          if (!request || request.revision !== form.dataset.revision) return { ok: false, code: 'PROPOSAL_CHANGED' }
          const rationale = field(form, 'rationale')
          if (rationale.length < 3) return { ok: false, code: 'RATIONALE_REQUIRED' }
          const response = await once(store, `/v1/platform/proposals/${encodeURIComponent(request.id)}/${action}`, { rationale, baseRevision: request.revision })
          if (response?.status >= 200 && response.status < 300) await store.load()
          return response
        },
        'catalog-decision': async (store, form, event) => {
          const action = event.submitter?.value
          if (!['approve', 'reject'].includes(action)) return { ok: false, code: 'INVALID_ACTION' }
          const proposal = findInQueue(store, form, CATALOG_UNITS)
          if (!proposal || proposal.revision !== form.dataset.revision) return { ok: false, code: 'PROPOSAL_CHANGED' }
          const rationale = field(form, 'rationale')
          if (rationale.length < 3) return { ok: false, code: 'RATIONALE_REQUIRED' }
          const response = await once(store, `/v1/platform/proposals/${encodeURIComponent(proposal.id)}/${action}`, { rationale, baseRevision: proposal.revision })
          if (response?.status >= 200 && response.status < 300) await store.load()
          return response
        },
        'scenario-decision': async (store, form, event) => {
          const action = event.submitter?.value
          if (!['approve', 'reject'].includes(action)) return { ok: false, code: 'INVALID_ACTION' }
          const proposal = findInQueue(store, form, SCHEDULE_UNITS)
          if (!proposal || proposal.revision !== form.dataset.revision) return { ok: false, code: 'PROPOSAL_CHANGED' }
          const rationale = field(form, 'rationale')
          if (rationale.length < 3) return { ok: false, code: 'RATIONALE_REQUIRED' }
          const response = await once(store, `/v1/platform/proposals/${encodeURIComponent(proposal.id)}/${action}`, { rationale, baseRevision: proposal.revision })
          if (response?.status >= 200 && response.status < 300) await store.load()
          return response
        },
      },
    },
  }
}
