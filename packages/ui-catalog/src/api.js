import { html } from '@highered/shared-ui'

/**
 * Catalog screens when a platform API URL is configured (step 5.2.19). Every value shown comes from an authorized server
 * read; every action is a server proposal or a decision on one. The server checks the publication gate, chooses the
 * approver and carries out an approved publication, so nothing here decides, publishes or changes a rule locally.
 *
 * Route and action map (task 1):
 *   releases        GET  /v1/catalog/course-search       the release in force (the published release id and its course count)
 *                   GET  /v1/platform/proposals          this person's publication requests and their lifecycle
 *                   POST /v1/catalog/release-publication request publication of a draft; the server applies the gate
 *   source-review   GET  /v1/platform/proposals          this person's source-review requests
 *                   POST /v1/catalog/source-review       ask the registrar to rule on a source conflict
 *   publication-gate GET /v1/platform/proposals          the gate outcome the server recorded on each release request
 *   inbox (registrar) GET /v1/platform/inbox             catalog decisions waiting on the registrar, and recent ones
 *                   POST /v1/platform/proposals/:id/(approve|reject|execute)
 * No server operation exists for: listing draft releases, listing open source conflicts and their values, reading the
 * publication gate settings, or changing them. Those are shown as unavailable, never filled from the demonstration data.
 */
export const CATALOG_WORK_UNITS = Object.freeze({
  publication: 'highered.catalog.release-publication',
  sourceReview: 'highered.catalog.source-review',
})
export const CATALOG_API_PATHS = Object.freeze({
  publication: '/v1/catalog/release-publication',
  sourceReview: '/v1/catalog/source-review',
})

const resource = (id, label, path) => Object.freeze({ id, label, path })
export const catalogResources = Object.freeze({
  published: resource('catalog-published', 'Published catalog release', '/v1/catalog/course-search'),
  releaseRequests: resource('catalog-release-requests', 'Your publication requests', '/v1/platform/proposals'),
  sourceRequests: resource('catalog-source-requests', 'Your source review requests', '/v1/platform/proposals'),
  gateChecks: resource('catalog-gate-checks', 'Publication gate checks', '/v1/platform/proposals'),
  decisions: resource('catalog-decisions', 'Catalog decisions', '/v1/platform/inbox'),
})

/** The operations the screens need that the server does not offer yet. Shown in API mode; listed as follow-ups. */
export const CATALOG_UNAVAILABLE = Object.freeze({
  releases: 'Listing draft releases has no connected server operation yet. Enter the identifier of the draft you mean to publish.',
  conflicts: 'Listing open source conflicts and comparing their values has no connected server operation yet.',
  gateSettings: 'Reading or changing the publication gate settings has no connected server operation yet. The server applies the gate in force when a request is submitted.',
})

/** Words for each server lifecycle state. An unknown state is shown as the server sent it, never guessed. */
export const LIFECYCLE_TEXT = Object.freeze({
  drafted: 'Drafted',
  policy_checked: 'Checked against policy',
  simulated: 'Simulated',
  awaiting_approval: 'Waiting for the registrar',
  approved: 'Approved, not yet carried out',
  executed: 'Carried out by the server',
  observed: 'Carried out and confirmed',
  rejected: 'Declined',
  expired: 'Expired. A new request is needed',
  rolled_back: 'Rolled back',
})

const unitsOf = (proposal) => proposal.workUnitIds || proposal.steps?.map((step) => step.workUnitId) || []
const isUnit = (unit) => (proposal) => unitsOf(proposal).includes(unit)
const isCatalog = (proposal) => unitsOf(proposal).some((unit) => Object.values(CATALOG_WORK_UNITS).includes(unit))
const field = (form, name) => String(form.elements.namedItem(name)?.value ?? '').trim()
const hasRole = (store, role) => Boolean(store.getState().actor?.roles?.includes(role))
const ok = (response) => response?.status >= 200 && response.status < 300

const dateTime = (iso) => {
  const date = new Date(iso)
  if (!iso || Number.isNaN(date.getTime())) return ''
  // The browser's locale until a saved language and region preference exists (G-036 follow-up).
  return html`<time datetime="${date.toISOString()}">${new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)}</time>`
}

/** One submission per person, path and content while it is in flight or after it succeeded. Only a refusal (4xx) may be sent again. */
const held = new WeakMap()
const once = (store, path, body) => {
  let calls = held.get(store)
  if (!calls) { calls = new Map(); held.set(store, calls) }
  const key = JSON.stringify([store.getState().actor?.id, path, body])
  if (!calls.has(key)) {
    calls.set(key, Promise.resolve(store.change(path, body)).then((response) => {
      if (response?.status >= 400 && response.status < 500) calls.delete(key)
      return response
    }))
  }
  return calls.get(key)
}

/**
 * The last server answer to this person's own action, keyed by the signed-in actor record. A refresh or a new sign-in
 * replaces that record, so another person never sees it.
 */
const outcomes = new WeakMap()
const remember = async (store, response, subject) => {
  const actor = store.getState().actor
  if (!actor || !Number.isInteger(response?.status)) return response
  outcomes.set(actor, { ...outcomes.get(actor), [subject]: { status: response.status, proposal: response.body?.proposal || null, code: response.body?.error?.code || null, message: response.body?.error?.message || null } })
  // Reading again shows the server's current lifecycle next to the answer.
  await store.load()
  return response
}
const outcomeFor = (state, subject) => (state.actor && outcomes.get(state.actor)?.[subject]) || null
const renderOutcome = (outcome) => {
  if (!outcome) return ''
  if (outcome.proposal) return html`<p class="notice" role="status">Server request <strong>${outcome.proposal.id}</strong>: ${LIFECYCLE_TEXT[outcome.proposal.status] || outcome.proposal.status}. Approval and publication are separate server states.</p>`
  if (outcome.code === 'POLICY_DENIED') return html`<div class="notice notice--warn" role="alert"><p><strong>The server's publication gate refused this request.</strong></p>${outcome.message ? html`<p>${outcome.message}</p>` : ''}<p>Nothing was sent to the registrar. Resolve the conflicts with the owning office, then submit again.</p></div>`
  if (outcome.code === 'PROPOSAL_CHANGED') return html`<div class="notice notice--warn" role="alert"><p><strong>This request changed before your decision reached the server.</strong></p><p>Nothing was decided. Read the current request below and decide again.</p></div>`
  return html`<div class="notice notice--warn" role="alert"><p><strong>Nothing is confirmed.</strong></p>${outcome.message ? html`<p>${outcome.message}</p>` : ''}<p>Check your requests below before submitting again.</p></div>`
}

const lifecycle = (proposal) => html`<dl class="small">
  <dt>Server request</dt><dd>${proposal.id}</dd>
  <dt>Status</dt><dd><strong>${LIFECYCLE_TEXT[proposal.status] || proposal.status}</strong></dd>
  ${proposal.decision?.requiredApprovals?.length ? html`<dt>Who decides</dt><dd>${proposal.decision.requiredApprovals.map((item) => item.role).join(', ')}</dd>` : ''}
  ${proposal.decision?.denials?.length ? html`<dt>Why the server refused</dt><dd><ul class="plain">${proposal.decision.denials.map((item) => html`<li>${item.reason || item.code}</li>`)}</ul></dd>` : ''}
  ${proposal.delivery?.status ? html`<dt>Execution</dt><dd>${proposal.delivery.status}</dd>` : ''}
  ${proposal.expiresAt ? html`<dt>Approval expires</dt><dd>${dateTime(proposal.expiresAt)}</dd>` : ''}
</dl>`

const requestList = (proposals, empty) => proposals.length
  ? html`<ul class="plain">${proposals.map((item) => html`<li class="card" data-proposal="${item.id}">${lifecycle(item)}</li>`)}</ul>`
  : html`<p class="small muted">${empty}</p>`

const decisionCard = (proposal) => html`<article class="card" data-proposal="${proposal.id}">
  <h3>${unitsOf(proposal).includes(CATALOG_WORK_UNITS.publication) ? 'Catalog release to publish' : 'Catalog source to review'}</h3>
  ${lifecycle(proposal)}
  ${proposal.revision && ['awaiting_approval', 'approved'].includes(proposal.status) ? html`<form id="catalog-decision-${proposal.id}" data-form="catalog-api-decision" data-id="${proposal.id}" data-revision="${proposal.revision}">
    ${proposal.status === 'awaiting_approval' ? html`<div class="field"><label for="catalog-reason-${proposal.id}">Reason for your decision</label>
      <textarea id="catalog-reason-${proposal.id}" name="rationale" required minlength="3" maxlength="2000"></textarea></div>
      <button type="submit" class="btn btn--primary" name="decision" value="approve">Approve</button>
      <button type="submit" class="btn" name="decision" value="reject">Decline</button>` : html`<p class="small muted">Approval is recorded. Carrying it out needs a recent second-factor sign-in, and the server records the result.</p>
      <button type="submit" class="btn" name="decision" value="execute">Carry out the approved request</button>`}
  </form>` : ''}
</article>`

const publicationForm = html`<form class="card" id="catalog-api-publication-form" data-form="catalog-api-publication">
  <h3>Ask the registrar to publish a draft</h3>
  <p class="small muted">${CATALOG_UNAVAILABLE.releases}</p>
  <div class="fields">
    <div class="field"><label for="catalog-release-id">Draft release identifier</label>
      <input id="catalog-release-id" name="releaseId" required maxlength="100" autocomplete="off" /></div>
    <div class="field"><label for="catalog-release-summary">What the registrar should know</label>
      <textarea id="catalog-release-summary" name="summary" required minlength="3" maxlength="500"></textarea></div>
  </div>
  <p class="small muted">The server checks the publication gate now. If it is met, a request goes to the registrar; nothing is published until the registrar approves and the server carries it out.</p>
  <button type="submit" class="btn btn--primary">Submit publication request</button>
</form>`

const sourceReviewForm = html`<form class="card" id="catalog-api-source-review-form" data-form="catalog-api-source-review">
  <h3>Ask the registrar to rule on a source conflict</h3>
  <p class="small muted">${CATALOG_UNAVAILABLE.conflicts}</p>
  <div class="fields">
    <div class="field"><label for="catalog-source-course">Course code</label>
      <input id="catalog-source-course" name="courseId" required maxlength="20" autocomplete="off" /></div>
    <div class="field"><label for="catalog-source-field">Field the sources disagree on</label>
      <input id="catalog-source-field" name="field" required maxlength="60" autocomplete="off" /></div>
    <div class="field"><label for="catalog-source-summary">What each source says</label>
      <textarea id="catalog-source-summary" name="summary" required minlength="3" maxlength="500"></textarea></div>
  </div>
  <p class="small muted">Values stay staged until the registrar decides.</p>
  <button type="submit" class="btn btn--primary">Submit for review</button>
</form>`

/** The platform domain for the catalog modules: the paths its controls may use, how its reads render, and its bindings. */
export const createCatalogApi = () => ({
  allows(path, method) {
    if (method !== 'POST') return false
    return Object.values(CATALOG_API_PATHS).includes(path) || /^\/v1\/platform\/proposals\/[A-Za-z0-9_.:-]+\/(approve|reject|execute)$/.test(path)
  },

  render(id, body, state) {
    const proposals = (body?.proposals || []).filter(isCatalog)
    if (id === catalogResources.published.id) {
      const data = body?.data ?? body
      return data.release
        ? html`<p>The release students and advisors see now: <strong>${data.release}</strong>.</p>`
        : html`<p>The server reports no published release.</p>`
    }
    if (id === catalogResources.releaseRequests.id) {
      return html`${renderOutcome(outcomeFor(state, 'publication'))}
        ${requestList(proposals.filter(isUnit(CATALOG_WORK_UNITS.publication)), 'You have no publication requests on file.')}
        ${publicationForm}`
    }
    if (id === catalogResources.sourceRequests.id) {
      return html`${renderOutcome(outcomeFor(state, 'source-review'))}
        <p class="small muted">${CATALOG_UNAVAILABLE.conflicts}</p>
        ${requestList(proposals.filter(isUnit(CATALOG_WORK_UNITS.sourceReview)), 'You have no source review requests on file.')}
        ${sourceReviewForm}`
    }
    if (id === catalogResources.gateChecks.id) {
      return html`<p class="notice" role="status">${CATALOG_UNAVAILABLE.gateSettings}</p>
        <p class="small muted">Only the registrar's office can change the gate, so a catalog manager cannot loosen the check on their own work.</p>
        <h3>What the server decided for each publication request</h3>
        ${requestList(proposals.filter(isUnit(CATALOG_WORK_UNITS.publication)), 'No publication request has been checked yet.')}`
    }
    if (id === catalogResources.decisions.id) {
      const queue = (body?.queue || []).filter(isCatalog)
      const recent = (body?.recent || []).filter(isCatalog)
      return html`${renderOutcome(outcomeFor(state, 'decision'))}
        <p class="small muted">Only catalog requests assigned to the registrar can be decided here. The server checks each decision and keeps approval separate from execution.</p>
        ${queue.length ? queue.map(decisionCard) : html`<p class="small muted">No catalog decisions are waiting.</p>`}
        ${recent.length ? html`<h3>Recent catalog decisions</h3>${recent.map(decisionCard)}` : ''}`
    }
    return undefined
  },

  bindings: {
    submit: {
      'catalog-api-publication': async (store, form) => {
        if (!hasRole(store, 'catalog-manager')) return { ok: false, code: 'ROLE_REQUIRED' }
        const releaseId = field(form, 'releaseId')
        const summary = field(form, 'summary')
        if (!releaseId || summary.length < 3) return { ok: false, code: 'INVALID_INPUT' }
        return remember(store, await once(store, CATALOG_API_PATHS.publication, { summary, payload: { releaseId } }), 'publication')
      },
      'catalog-api-source-review': async (store, form) => {
        if (!hasRole(store, 'catalog-manager')) return { ok: false, code: 'ROLE_REQUIRED' }
        const courseId = field(form, 'courseId')
        const conflictField = field(form, 'field')
        const summary = field(form, 'summary')
        if (!courseId || !conflictField || summary.length < 3) return { ok: false, code: 'INVALID_INPUT' }
        return remember(store, await once(store, CATALOG_API_PATHS.sourceReview, { summary, payload: { courseId, field: conflictField } }), 'source-review')
      },
      'catalog-api-decision': async (store, form, event) => {
        const action = event?.submitter?.value
        if (!['approve', 'reject', 'execute'].includes(action)) return { ok: false, code: 'INVALID_ACTION' }
        if (!hasRole(store, 'registrar')) return { ok: false, code: 'ROLE_REQUIRED' }
        const data = store.getState().resources[catalogResources.decisions.id]?.data
        const proposal = [...(data?.queue || []), ...(data?.recent || [])].find((item) => item.id === form.dataset.id && isCatalog(item))
        // A decision made on a screen that is out of date is not sent; the person reads the current request first.
        if (!proposal || proposal.revision !== form.dataset.revision) return { ok: false, code: 'PROPOSAL_CHANGED' }
        const rationale = field(form, 'rationale')
        if (action !== 'execute' && rationale.length < 3) return { ok: false, code: 'RATIONALE_REQUIRED' }
        const body = action === 'execute' ? { baseRevision: proposal.revision } : { rationale, baseRevision: proposal.revision }
        return remember(store, await once(store, `/v1/platform/proposals/${encodeURIComponent(proposal.id)}/${action}`, body), 'decision')
      },
    },
  },
})

export const catalogApi = createCatalogApi()

/** Platform configuration for each catalog module: the server roles that may open it and the reads behind each route. */
export const catalogManagerPlatform = Object.freeze({
  roles: ['catalog-manager'],
  domain: catalogApi,
  routes: {
    releases: [catalogResources.published, catalogResources.releaseRequests],
    'source-review': [catalogResources.sourceRequests],
    'publication-gate': [catalogResources.gateChecks],
  },
})
export const registrarCatalogPlatform = Object.freeze({
  roles: ['registrar'],
  domain: catalogApi,
  routes: {
    inbox: [catalogResources.decisions],
    'publication-gate': [catalogResources.gateChecks],
  },
})
