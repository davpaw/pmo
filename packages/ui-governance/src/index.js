export { createPolicyWorkspace, policyWorkspaceRoutes, policyWorkspaceResource, renderPolicyWorkspaceUnavailable } from './policy-workspace.js'
export { createGovernanceApi, governanceResources } from './api.js'
import { definePart, personOf } from '@highered/ui-kernel'
import { html, toHtml, button } from '@highered/shared-ui'
import {
  POLICIES, FINDING_REASON_MIN, assessPolicyChange, isValidValue, policyById, reviewersRequired, simulatePolicy, suggestedFindings,
} from './policies.js'
import { POLICY_ASSISTANT, effectOf, interpretRequest } from './policy-assistant.js'
import { renderStudio, renderStudioDrafts, renderStudioFindings, renderStudioHistory, renderStudioLab, renderStudioLibrary, renderStudioReview, LIBRARY_FILTERS } from './views.js'

export * from './policies.js'
export * from './policy-assistant.js'
export { renderStudio, renderStudioBanner, renderStudioDrafts, renderStudioFindings, renderStudioHistory, renderStudioLab, renderStudioLibrary, renderStudioReview } from './views.js'

export const DICTIONARY_ENTITIES = Object.freeze([
  {
    id: 'student',
    name: 'Student',
    workspace: 'student-services',
    module: 'student-support',
    summary: 'Core student identity and enrollment state used across the student support workspace.',
    attributes: [
      { id: 'student_id', origin: 'delivered', type: 'string', cardinality: 'single', classification: 'internal', required: true },
      { id: 'status', origin: 'institution', type: 'enum', cardinality: 'single', classification: 'public', required: false },
      { id: 'preferred_name', origin: 'inherited', type: 'string', cardinality: 'single', classification: 'public', required: false },
      { id: 'support_cases', origin: 'delivered', type: 'array', cardinality: 'many', classification: 'private', required: false },
    ],
    descendants: ['support_case'],
    referencing: ['enrollment', 'aid_award'],
    loads: ['student portal', 'retention review'],
    reports: ['student roster'],
  },
  {
    id: 'support_case',
    name: 'Support case',
    workspace: 'student-services',
    module: 'student-support',
    summary: 'Case record for service and retention workflows with student context and status tracking.',
    attributes: [
      { id: 'case_id', origin: 'delivered', type: 'string', cardinality: 'single', classification: 'internal', required: true },
      { id: 'category', origin: 'delivered', type: 'enum', cardinality: 'single', classification: 'internal', required: true },
      { id: 'status', origin: 'institution', type: 'enum', cardinality: 'single', classification: 'public', required: true },
      { id: 'student_id', origin: 'inherited', type: 'string', cardinality: 'single', classification: 'internal', required: true },
    ],
    descendants: [],
    referencing: ['student'],
    loads: ['student support queue', 'wellness routing'],
    reports: ['support performance'],
  },
  {
    id: 'course',
    name: 'Course',
    workspace: 'academic-services',
    module: 'catalog',
    summary: 'Catalog definition for courses and sections that feed scheduling and registration.',
    attributes: [
      { id: 'course_id', origin: 'delivered', type: 'string', cardinality: 'single', classification: 'internal', required: true },
      { id: 'credits', origin: 'delivered', type: 'number', cardinality: 'single', classification: 'public', required: true },
      { id: 'delivery_mode', origin: 'institution', type: 'enum', cardinality: 'single', classification: 'public', required: false },
    ],
    descendants: ['section'],
    referencing: ['schedule'],
    loads: ['catalog publication'],
    reports: ['term schedule'],
  },
])

const normalizeDictionaryQuery = (value) => String(value ?? '').trim().toLowerCase()

export const searchDictionaryEntities = (query = '', filters = {}) => {
  const q = normalizeDictionaryQuery(query)
  const workspace = filters.workspace ? String(filters.workspace) : ''
  const module = filters.module ? String(filters.module) : ''

  return DICTIONARY_ENTITIES.filter((entity) => {
    if (workspace && entity.workspace !== workspace) return false
    if (module && entity.module !== module) return false
    if (!q) return true
    const haystack = [entity.id, entity.name, entity.summary, entity.workspace, entity.module, ...(entity.attributes || []).map((attribute) => attribute.id), ...(entity.loads || []), ...(entity.reports || [])].join(' ').toLowerCase()
    return haystack.includes(q)
  })
}

export const assessDictionaryChange = ({ kind = 'descendant', entityId = 'student', attribute = 'x_demo_current_term', changeType = 'add', overrides = [] } = {}) => {
  const offender = overrides.length > 0 ? overrides.join(', ') : 'status'
  const summaryText = `${kind} change for ${entityId}: ${attribute} ${changeType}. Compatibility is additive and review must confirm the ${offender} extension before it can be drafted.`

  return {
    kind,
    entityId,
    level: 'additive',
    reviewers: 2,
    summary: summaryText,
    compatible: true,
    approvals: ['data.steward', 'institution.owner'],
  }
}

export const renderDictionaryWorkspace = ({ role = 'steward', query = '', selectedId = 'support_case', drafts = [], entities = DICTIONARY_ENTITIES }, meta = {}) => {
  const grants = meta.grants && meta.grants[role] ? meta.grants[role] : []
  const allowed = grants.includes('data.steward') || role === 'steward'
  const results = searchDictionaryEntities(query, {})
  const selected = entities.find((entity) => entity.id === selectedId) || results[0] || entities[0]
  const attributes = (selected?.attributes || []).map((attribute) => html`<li class="row row--between"><span><strong>${attribute.id}</strong><small>${attribute.origin}</small></span><span>${attribute.type} · ${attribute.cardinality} · ${attribute.classification}</span></li>`)

  return toHtml(html`<section class="stack" aria-labelledby="dict-title">
    <header class="page-head"><div><h1 id="dict-title">Data dictionary</h1><p class="muted">Browse definitions by workspace and module. No record values are shown.</p></div></header>
    <div class="split">
      <aside class="card" aria-label="Dictionary browsers">
        <form class="fields" data-form="dictionary-search">
          <div class="field"><label for="dict-search">Search</label><input id="dict-search" name="query" value="${query}" placeholder="Search by entity, field or module" /></div>
        </form>
        <ul class="plain">
          ${results.map((entity) => html`<li class="row row--between ${selected?.id === entity.id ? 'is-selected' : ''}"><button type="button" data-action="select-dictionary-entity" data-entity-id="${entity.id}">${entity.name}</button><small>${entity.workspace}</small></li>`)}
        </ul>
      </aside>
      <article class="card" aria-live="polite">
        <div class="row row--between"><div><h2>${selected?.name || 'Entity'}</h2><p class="muted">${selected?.module || 'module'} · ${selected?.workspace || 'workspace'}</p></div>${allowed ? html`${button({ label: 'Create draft', kind: 'primary', data: { action: 'create-dictionary-draft', 'entity-id': selected?.id || '' } })}` : ''}</div>
        <p>${selected?.summary || 'No summary is available for this entity.'}</p>
        <h3>Attributes</h3>
        <ul class="plain">${attributes.length ? attributes : html`<li class="muted">No attributes are defined on this entity.</li>`}</ul>
        <h3>Relationships</h3>
        <ul class="plain">
          ${(selected?.descendants || []).length > 0 ? (selected?.descendants || []).map((item) => html`<li>Descendant: ${item}</li>`) : html`<li class="muted">No descendants are defined.</li>`}
          ${(selected?.referencing || []).length > 0 ? (selected?.referencing || []).map((item) => html`<li>Referenced by: ${item}</li>`) : ''}
        </ul>
        <h3>Loads and reports</h3>
        <ul class="plain">
          ${(selected?.loads || []).map((item) => html`<li>Load: ${item}</li>`)}
          ${(selected?.reports || []).map((item) => html`<li>Report: ${item}</li>`)}
        </ul>
        ${drafts.length > 0 ? html`<h3>Drafts</h3><ul class="plain">${drafts.map((draft) => html`<li>${draft.title || 'Draft'} · ${draft.state || 'review'}</li>`)}</ul>` : html`<p class="muted">No draft proposals are open for this dictionary workspace.</p>`}
      </article>
    </div>
  </section>`)
}

export const GOVERNANCE_ERRORS = Object.freeze({
  SEPARATION_OF_DUTIES: { title: 'Someone else must do this', message: 'The person who wrote a change cannot review it, and nobody can review twice.', action: 'Ask a different reviewer.' },
  OUT_OF_RANGE: { title: 'Value out of range', message: 'The value must be a whole number inside the allowed range.', action: 'Pick a value inside the range.' },
  NO_CHANGE: { title: 'Nothing to change', message: 'The new value matches the current policy.', action: 'Pick a different value.' },
  DRAFT_EXISTS: { title: 'A draft is already open', message: 'Only one open draft is allowed for each policy.', action: 'Finish or reject the open draft first.' },
  NOT_SIMULATED: { title: 'Simulate first', message: 'A change must be replayed against past cases before it goes to review.', action: 'Run the simulation, then submit.' },
  INVARIANT_VIOLATION: { title: 'A safeguard check failed', message: 'This value breaks a hard limit on the policy, so it cannot go to review.', action: 'Change the value so every safeguard check passes, then simulate again.' },
  ALREADY_REVIEWED: { title: 'Already reviewed', message: 'You have already recorded a review on this draft.', action: 'Another reviewer is needed.' },
  ASSISTANT_REFUSED: { title: 'The assistant did not draft a proposal', message: 'The request was refused. The reason is shown with the request.', action: 'Change the request, or start a draft from the policy itself.' },
  ALREADY_DECIDED: { title: 'Already decided', message: 'This finding already has an owner decision.', action: 'Reopen it first if you want to decide again.' },
  DRAFT_LINKED: { title: 'A draft was started from it', message: 'A draft that links back to this finding is open, so the decision stays.', action: 'Finish or reject that draft first.' },
  NOT_CONFIRMED: { title: 'Confirm the finding first', message: 'A draft can be started only from a finding its owner has confirmed.', action: 'Confirm the finding, then start the draft.' },
  IN_REVIEW: { title: 'It is in review', message: 'A draft in review cannot be discarded until a reviewer returns it to you.', action: 'Wait for the review, or ask the reviewer to return it.' },
  STALE_DRAFT: { title: 'Policy has changed', message: 'The policy was updated after this draft was written.', action: 'Start a new draft from the current version.' },
})

/**
 * Governance domain: the policy studio. A change is drafted, replayed on past
 * cases, reviewed by someone other than the author, and then published.
 *
 * Roles are never named here. A module opts in with grants:
 *   policy.author   may start, simulate, submit and publish drafts
 *   policy.review   may approve or reject a submitted draft
 */
export const governancePart = definePart({
  id: 'governance',
  errors: GOVERNANCE_ERRORS,
  ledgerSeed: [
    { ago: 3100, actor: `${personOf('policy')} (Policy author)`, action: 'policy.published', subject: 'pol-waitlist', summary: 'Waitlist offer window set to 24 hours (version 1)' },
  ],

  state: () => ({
    policies: POLICIES.map((policy) => ({ id: policy.id, value: policy.param.value, version: policy.version })),
    drafts: [],
    showDiscarded: false,
    assistantResult: null,
    findingDecisions: [],
    historyAt: '',
    libraryFilters: {},
    historyCompare: {},
  }),

  actions: (ctx) => {
    const draftById = (id) => ctx.get().drafts.find((draft) => draft.id === id)
    const updateDraft = (id, change) => ctx.get().drafts.map((draft) => (draft.id === id ? { ...draft, ...change(draft) } : draft))
    const stamp = (draft, label) => [...draft.timeline, { at: ctx.nowIso(), label }]
    const currentValue = (policyId) => ctx.get().policies.find((entry) => entry.id === policyId)
    const OPEN = ['proposed', 'draft', 'simulated', 'in-review', 'approved']
    const DISCARDABLE = ['draft', 'simulated', 'rejected']
    const decisionOf = (id) => (ctx.get().findingDecisions ?? []).find((entry) => entry.id === id)
    const { denied, refuse, paused, degraded, flash, record } = ctx

    const actions = {
      /** Which date the History tab shows the policies on. A view setting only: no policy or draft changes. */
      setHistoryAt(value) {
        const day = String(value ?? '').trim()
        if (day && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)))) return { ok: false, code: 'INVALID_DATE' }
        ctx.set({ historyAt: day })
        return { ok: true }
      },

      /** Which two versions of a policy the History tab compares (8.20.22). A view setting only: a number that is not a version is refused, and a version that does not exist shows the default comparison. */
      setHistoryCompare(policyId, a, b) {
        const policy = POLICIES.find((entry) => entry.id === policyId)
        const [x, y] = [Number(a), Number(b)]
        if (!policy || ![x, y].every((n) => Number.isInteger(n) && n >= 1 && n <= 10000)) return { ok: false, code: 'INVALID_VERSION' }
        ctx.set({ historyCompare: { ...(ctx.get().historyCompare ?? {}), [policyId]: { a: x, b: y } } })
        return { ok: true }
      },

      /** The Policy library filters. A view setting only: unknown names are dropped and values are trimmed and bounded. */
      setLibraryFilters(values) {
        const next = {}
        for (const key of LIBRARY_FILTERS) {
          const value = String(values?.[key] ?? '').trim().slice(0, 200)
          if (!value) continue
          if (key === 'at' && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)))) return { ok: false, code: 'INVALID_DATE' }
          next[key] = value
        }
        ctx.set({ libraryFilters: next })
        return { ok: true }
      },

      /**
       * A policy owner's decision on a suggested finding: confirm it or dismiss it, with a required reason. The decision keeps who and
       * when, and goes to the ledger. A reader cannot decide. Nothing here changes a policy.
       */
      decideFinding(id, outcome, reason) {
        if (!ctx.can('policy.author')) return denied()
        if (!['confirm', 'dismiss'].includes(outcome)) return { ok: false, code: 'UNKNOWN_DECISION' }
        const finding = suggestedFindings().find((entry) => entry.id === id)
        if (!finding) return { ok: false, code: 'NOT_FOUND' }
        if (degraded()) return paused()
        if (decisionOf(id)) return refuse('ALREADY_DECIDED')
        const why = ctx.reasonOf(reason)
        if (why.length < FINDING_REASON_MIN) return ctx.fail('ACCESS_REASON_REQUIRED', { flash: flash(`A reason of at least ${FINDING_REASON_MIN} characters is required.`, 'warn').flash })
        const role = ctx.role()
        const entry = { id, outcome: outcome === 'confirm' ? 'confirmed' : 'dismissed', reason: why, role, by: personOf(role), at: ctx.nowIso() }
        ctx.set({
          findingDecisions: [...(ctx.get().findingDecisions ?? []), entry],
          ...record(`policy.finding-${entry.outcome}`, finding.policies[0].id, `${finding.policies.map((policy) => policy.name).join(' / ')}: ${why}`),
          ...flash(entry.outcome === 'confirmed' ? 'Finding confirmed. You can start a draft from it.' : 'Finding dismissed. It stays in the decided list.'),
        })
        return { ok: true }
      },

      /** A dismissed finding, or a confirmed one with no draft yet, goes back to the open list. The reopening is recorded. */
      reopenFinding(id) {
        if (!ctx.can('policy.author')) return denied()
        const entry = decisionOf(id)
        if (!entry) return { ok: false, code: 'NOT_FOUND' }
        if (degraded()) return paused()
        if (ctx.get().drafts.some((draft) => draft.findingId === id && draft.status !== 'discarded')) return refuse('DRAFT_LINKED')
        const finding = suggestedFindings().find((item) => item.id === id)
        ctx.set({
          findingDecisions: (ctx.get().findingDecisions ?? []).filter((item) => item.id !== id),
          ...record('policy.finding-reopened', finding.policies[0].id, `${finding.policies.map((policy) => policy.name).join(' / ')}: earlier ${entry.outcome} decision withdrawn`),
          ...flash('Finding reopened. It is back in the open list.'),
        })
        return { ok: true }
      },

      createDraft(policyId, value, findingId) {
        if (!ctx.can('policy.author')) return denied()
        const policy = policyById(policyId)
        if (!policy) return { ok: false, code: 'NOT_FOUND' }
        if (degraded()) return paused()
        // A draft started from a finding keeps the link back to it, and only a confirmed finding that concerns this policy can start one.
        if (findingId) {
          const finding = suggestedFindings().find((item) => item.id === findingId)
          if (!finding || !finding.policies.some((item) => item.id === policyId)) return { ok: false, code: 'NOT_FOUND' }
          if (decisionOf(findingId)?.outcome !== 'confirmed') return refuse('NOT_CONFIRMED')
          if (ctx.get().drafts.some((draft) => draft.findingId === findingId && draft.status !== 'discarded')) return refuse('DRAFT_LINKED')
        }
        const next = Number(value)
        const current = currentValue(policyId)
        if (!isValidValue(policy, next)) return refuse('OUT_OF_RANGE')
        if (next === current.value) return refuse('NO_CHANGE')
        if (ctx.get().drafts.some((draft) => draft.policyId === policyId && OPEN.includes(draft.status))) return refuse('DRAFT_EXISTS')
        const draft = {
          id: ctx.newId('draft'), policyId, baseVersion: current.version, currentValue: current.value, newValue: next,
          authorRole: ctx.role(), status: 'draft', simulation: null, assessment: null, required: null, approvals: [], rejection: null,
          ...(findingId ? { findingId } : {}),
          timeline: [{ at: ctx.nowIso(), label: `${personOf(ctx.role())} started a draft: ${policy.param.label} ${current.value} to ${next}${findingId ? ' (from a confirmed finding)' : ''}` }],
        }
        ctx.set({ drafts: [...ctx.get().drafts, draft], ...record('policy.draft', policyId, `${policy.name}: ${current.value} to ${next} ${policy.param.unit}${findingId ? ` (from finding ${findingId})` : ''}`), ...flash('Draft started. Simulate it next.') })
        return { ok: true, id: draft.id }
      },

      setDraftValue(id, value) {
        if (!ctx.can('policy.author')) return denied()
        const draft = draftById(id)
        if (!draft) return { ok: false, code: 'NOT_FOUND' }
        if (!['draft', 'simulated'].includes(draft.status)) return refuse('NOT_READY')
        if (degraded()) return paused()
        const policy = policyById(draft.policyId)
        const next = Number(value)
        if (!isValidValue(policy, next)) return refuse('OUT_OF_RANGE')
        if (next === draft.currentValue) return refuse('NO_CHANGE')
        ctx.set({
          drafts: updateDraft(id, (d) => ({ newValue: next, status: 'draft', simulation: null, assessment: null, required: null, timeline: stamp(d, `Value changed to ${next}. The simulation must be run again.`) })),
          ...flash('Value saved. Run the simulation again.', 'warn'),
        })
        return { ok: true }
      },

      simulateDraft(id) {
        if (!ctx.can('policy.author')) return denied()
        const draft = draftById(id)
        if (!draft) return { ok: false, code: 'NOT_FOUND' }
        if (!['draft', 'simulated'].includes(draft.status)) return refuse('NOT_READY')
        if (degraded()) return paused()
        const policy = policyById(draft.policyId)
        const simulation = { ...simulatePolicy(policy, draft.currentValue, draft.newValue), at: ctx.nowIso() }
        const required = reviewersRequired(policy, simulation)
        const assessment = assessPolicyChange(policy, draft.currentValue, draft.newValue)
        ctx.set({
          drafts: updateDraft(id, (d) => ({ status: 'simulated', simulation, assessment, required, timeline: stamp(d, `Simulated on ${simulation.total} past cases: ${simulation.changed} would change${assessment.blocking ? '. A safeguard check failed.' : ''}`) })),
          ...record('policy.simulated', draft.policyId, `${simulation.direction} change, ${simulation.changed} of ${simulation.total} past cases differ${assessment.blocking ? '; safeguard check failed' : ''}`),
          ...flash(assessment.blocking ? 'Simulation done. A safeguard check failed, so this cannot go to review.' : `Simulation done. ${required} ${required === 1 ? 'reviewer' : 'reviewers'} needed.`, assessment.blocking ? 'warn' : undefined),
        })
        return { ok: true }
      },

      submitDraft(id) {
        if (!ctx.can('policy.author')) return denied()
        const draft = draftById(id)
        if (!draft) return { ok: false, code: 'NOT_FOUND' }
        if (draft.status !== 'simulated' || draft.simulation?.newValue !== draft.newValue) return refuse(draft.status === 'draft' ? 'NOT_SIMULATED' : 'NOT_READY')
        if (draft.assessment?.blocking) return refuse('INVARIANT_VIOLATION')
        if (degraded()) return paused()
        ctx.set({
          drafts: updateDraft(id, (d) => ({ status: 'in-review', submittedAt: ctx.nowIso(), timeline: stamp(d, 'Submitted for review') })),
          ...record('policy.submitted', draft.policyId, `Submitted: needs ${draft.required} ${draft.required === 1 ? 'reviewer' : 'reviewers'}`),
          ...flash('Submitted for review'),
        })
        return { ok: true }
      },

      reviewDraft(id, decision, note) {
        if (!ctx.can('policy.review')) return refuse('SEPARATION_OF_DUTIES')
        if (!['approve', 'reject', 'changes'].includes(decision)) return { ok: false, code: 'UNKNOWN_DECISION' }
        const draft = draftById(id)
        if (!draft) return { ok: false, code: 'NOT_FOUND' }
        if (draft.status !== 'in-review') return refuse('NOT_READY')
        if (degraded()) return paused()
        if (draft.authorRole === ctx.role()) return refuse('SEPARATION_OF_DUTIES')
        if (draft.approvals.some((entry) => entry.role === ctx.role())) return refuse('ALREADY_REVIEWED')
        const why = ctx.reasonOf(note)
        if (why.length < 3) return ctx.fail('ACCESS_REASON_REQUIRED', { flash: flash('A reason is required to review.', 'warn').flash })
        const role = ctx.role()
        const reviewer = personOf(role)
        const policy = policyById(draft.policyId)
        if (decision === 'changes') {
          // Back to the author as a draft: the simulation and any earlier approvals no longer stand, so it is simulated and sent again.
          ctx.set({
            drafts: updateDraft(id, (d) => ({ status: 'draft', simulation: null, assessment: null, required: null, approvals: [], changeRequest: { role, by: reviewer, note: why, at: ctx.nowIso() }, timeline: stamp(d, `${reviewer} asked for changes: ${why}`) })),
            ...record('policy.changes-requested', draft.policyId, `${policy.name}: ${why}`),
            ...flash('Changes requested. The author sees your reason.', 'warn'),
          })
          return { ok: true }
        }
        if (decision === 'reject') {
          ctx.set({
            drafts: updateDraft(id, (d) => ({ status: 'rejected', rejection: { role, by: reviewer, note: why }, timeline: stamp(d, `${reviewer} rejected: ${why}`) })),
            ...record('policy.rejected', draft.policyId, `${policy.name}: ${why}`),
            ...flash('Rejected. The author sees your reason.', 'warn'),
          })
          return { ok: true }
        }
        const approvals = [...draft.approvals, { role, by: reviewer, note: why, at: ctx.nowIso() }]
        const complete = approvals.length >= draft.required
        ctx.set({
          drafts: updateDraft(id, (d) => ({
            approvals, status: complete ? 'approved' : 'in-review',
            timeline: stamp(d, `${reviewer} approved (${approvals.length} of ${draft.required}): ${why}`),
          })),
          ...record('policy.reviewed', draft.policyId, `${policy.name}: approval ${approvals.length} of ${draft.required}`),
          ...flash(complete ? 'All reviews are in. The author can publish.' : `Approval recorded. ${draft.required - approvals.length} more needed.`),
        })
        return { ok: true }
      },

      publishDraft(id) {
        if (!ctx.can('policy.author')) return denied()
        const draft = draftById(id)
        if (!draft) return { ok: false, code: 'NOT_FOUND' }
        if (draft.status !== 'approved') return refuse('NOT_READY')
        if (degraded()) return paused()
        const current = currentValue(draft.policyId)
        if (current.version !== draft.baseVersion) return refuse('STALE_DRAFT')
        const policy = policyById(draft.policyId)
        ctx.set({
          policies: ctx.get().policies.map((entry) => (entry.id === draft.policyId ? { ...entry, value: draft.newValue, version: entry.version + 1 } : entry)),
          drafts: updateDraft(id, (d) => ({ status: 'published', timeline: stamp(d, `Published as version ${current.version + 1}`) })),
          ...record('policy.published', draft.policyId, `${policy.name} set to ${draft.newValue} ${policy.param.unit} (version ${current.version + 1})`),
          ...flash(`Published. ${policy.name} is now version ${current.version + 1}.`),
        })
        return { ok: true }
      },

      /**
       * An author's sentence goes to the policy assistant (8.20.17). The answer is a proposal that waits for a person, or a refusal with a
       * reason. The proposal is not simulated, not submitted and not reviewed: the assistant has no action for any of that. Only the
       * kind of the refusal and the ids are written to the ledger, never the words.
       */
      proposeDraft(text) {
        if (!ctx.can('policy.author')) return denied()
        if (degraded()) return paused()
        const read = interpretRequest(text, (policy) => currentValue(policy.id).value)
        const actor = `${POLICY_ASSISTANT.id} (proposes only)`
        const open = read.ok && ctx.get().drafts.some((draft) => draft.policyId === read.policyId && OPEN.includes(draft.status))
        if (!read.ok || open) {
          const reason = read.ok ? { code: 'DRAFT_EXISTS', policyId: read.policyId } : { code: read.code, ...(read.cue ? { cue: read.cue } : {}), ...(read.policyId ? { policyId: read.policyId } : {}) }
          ctx.set({
            assistantResult: { outcome: 'refused', ...reason, at: ctx.nowIso() },
            ...record('policy.proposal-refused', reason.policyId || 'policy-assistant', `The assistant refused a request: ${reason.code}`, { actor }),
            ...ctx.flash('The assistant did not draft a proposal. The reason is shown with the request.', 'warn'),
          })
          return { ok: false, code: 'ASSISTANT_REFUSED', reason: reason.code }
        }
        const policy = policyById(read.policyId)
        const current = currentValue(read.policyId)
        const id = ctx.newId('draft')
        const simulation = simulatePolicy(policy, current.value, read.value)
        const draft = {
          id, policyId: read.policyId, baseVersion: current.version, currentValue: current.value, newValue: read.value,
          authorRole: ctx.role(), status: 'proposed', simulation: null, assessment: null, required: reviewersRequired(policy, simulation), approvals: [], rejection: null,
          origin: 'assistant', statedChange: read.words, assistant: { id: POLICY_ASSISTANT.id, workUnit: POLICY_ASSISTANT.workUnit },
          timeline: [{ at: ctx.nowIso(), label: `The policy assistant proposed ${policy.param.label} ${current.value} to ${read.value} for ${personOf(ctx.role())}. A person takes it before it can be simulated.` }],
        }
        ctx.set({
          drafts: [...ctx.get().drafts, draft],
          assistantResult: { outcome: 'proposed', id, policyId: read.policyId, at: ctx.nowIso() },
          ...record('policy.proposed', read.policyId, `${policy.name}: ${current.value} to ${read.value} ${policy.param.unit}, proposed by the assistant`, { actor }),
          ...flash('The assistant proposed a draft. Take it to simulate it and send it for review.'),
        })
        return { ok: true, id }
      },

      /** The author takes a proposal. They become its author and it becomes an ordinary draft; nothing else about it changes. */
      adoptProposal(id) {
        if (!ctx.can('policy.author')) return denied()
        const draft = draftById(id)
        if (!draft) return { ok: false, code: 'NOT_FOUND' }
        if (draft.status !== 'proposed') return refuse('NOT_READY')
        if (degraded()) return paused()
        if (currentValue(draft.policyId).version !== draft.baseVersion) return refuse('STALE_DRAFT')
        const policy = policyById(draft.policyId)
        ctx.set({
          drafts: updateDraft(id, (d) => ({ status: 'draft', authorRole: ctx.role(), adoptedAt: ctx.nowIso(), timeline: stamp(d, `${personOf(ctx.role())} took the proposal as their draft`) })),
          ...record('policy.adopted', draft.policyId, `${policy.name}: proposal taken by the author`),
          ...flash('Proposal taken. Simulate it next.'),
        })
        return { ok: true }
      },

      /** Which drafts My drafts lists: the discarded ones too, or not. A view setting only: no draft changes. */
      setShowDiscarded(value) {
        ctx.set({ showDiscarded: value === true })
        return { ok: true }
      },

      /**
       * The author sets their own unfinished draft aside (8.20.19). It stays in the list as discarded and in the ledger; nothing is deleted.
       * A draft in review cannot be discarded until a reviewer returns it.
       */
      discardDraft(id, reason = '') {
        if (!ctx.can('policy.author')) return denied()
        const draft = draftById(id)
        if (!draft) return { ok: false, code: 'NOT_FOUND' }
        if (draft.authorRole !== ctx.role()) return denied()
        if (draft.status === 'in-review') return refuse('IN_REVIEW')
        if (!DISCARDABLE.includes(draft.status)) return refuse('NOT_READY')
        if (degraded()) return paused()
        const policy = policyById(draft.policyId)
        const why = ctx.reasonOf(reason)
        ctx.set({
          drafts: updateDraft(id, (d) => ({ status: 'discarded', discardedFrom: d.status, discardedAt: ctx.nowIso(), timeline: stamp(d, `${personOf(ctx.role())} discarded the draft${why ? `: ${why}` : ''}`) })),
          ...record('policy.draft-discarded', draft.policyId, `${policy.name}: draft discarded`),
          ...flash('Draft discarded. It stays on the record.'),
        })
        return { ok: true }
      },

      /**
       * A new draft from an existing one (8.20.19): the same policy and proposed value on the current version, in a fresh state. Reviews,
       * simulation and assessment are not copied, and neither is a finding link or the assistant's origin. One open draft per policy still holds.
       */
      duplicateDraft(id) {
        if (!ctx.can('policy.author')) return denied()
        const source = draftById(id)
        if (!source) return { ok: false, code: 'NOT_FOUND' }
        if (source.authorRole !== ctx.role() || ['proposed', 'withdrawn'].includes(source.status)) return denied()
        if (degraded()) return paused()
        const policy = policyById(source.policyId)
        const current = currentValue(source.policyId)
        if (ctx.get().drafts.some((draft) => draft.policyId === source.policyId && OPEN.includes(draft.status))) return refuse('DRAFT_EXISTS')
        if (!isValidValue(policy, source.newValue)) return refuse('OUT_OF_RANGE')
        if (source.newValue === current.value) return refuse('NO_CHANGE')
        const draft = {
          id: ctx.newId('draft'), policyId: source.policyId, baseVersion: current.version, currentValue: current.value, newValue: source.newValue,
          authorRole: ctx.role(), status: 'draft', simulation: null, assessment: null, required: null, approvals: [], rejection: null, duplicatedFrom: source.id,
          timeline: [{ at: ctx.nowIso(), label: `${personOf(ctx.role())} started a draft by duplicating an earlier one: ${policy.param.label} ${current.value} to ${source.newValue}` }],
        }
        ctx.set({ drafts: [...ctx.get().drafts, draft], ...record('policy.draft-duplicated', source.policyId, `${policy.name}: draft duplicated`), ...flash('Draft duplicated. Simulate it next.') })
        return { ok: true, id: draft.id }
      },

      /** The author puts a proposal aside. It stays in the list as withdrawn; no policy changes. */
      withdrawProposal(id) {
        if (!ctx.can('policy.author')) return denied()
        const draft = draftById(id)
        if (!draft) return { ok: false, code: 'NOT_FOUND' }
        if (draft.status !== 'proposed') return refuse('NOT_READY')
        if (degraded()) return paused()
        const policy = policyById(draft.policyId)
        ctx.set({
          drafts: updateDraft(id, (d) => ({ status: 'withdrawn', timeline: stamp(d, `${personOf(ctx.role())} put the proposal aside`) })),
          ...record('policy.proposal-withdrawn', draft.policyId, `${policy.name}: proposal put aside`),
          ...flash('Proposal put aside.'),
        })
        return { ok: true }
      },
    }
    return actions
  },

  bindings: {
    click: {
      'simulate-draft': (store, el) => store.simulateDraft(el.dataset.id),
      'adopt-proposal': (store, el) => store.adoptProposal(el.dataset.id),
      'withdraw-proposal': (store, el) => store.withdrawProposal(el.dataset.id),
      'duplicate-draft': (store, el) => store.duplicateDraft(el.dataset.id),
      'discarded-toggle': (store, el) => store.setShowDiscarded(el.dataset.show === 'yes'),
      'submit-draft': (store, el, ui) => { ui.focusMain(); store.submitDraft(el.dataset.id) },
      'publish-draft': (store, el, ui) => { ui.focusMain(); store.publishDraft(el.dataset.id) },
      'history-at-clear': (store) => store.setHistoryAt(''),
      'library-filters-clear': (store) => store.setLibraryFilters({}),
      /** A rollback is only ever a new draft: it still has to be simulated, reviewed and published. */
      'rollback-draft': (store, el) => { if (store.createDraft(el.dataset.id, el.dataset.value)?.ok) store.navigate('policy-drafts') },
      'finding-reopen': (store, el) => store.reopenFinding(el.dataset.id),
    },
    submit: {
      'propose-draft': (store, form) => store.proposeDraft(form.elements.words.value),
      'discard-draft': (store, form) => store.discardDraft(form.dataset.id, form.elements.reason?.value),
      'new-draft': (store, form) => store.createDraft(form.dataset.id, form.elements.value.value),
      'history-at': (store, form) => store.setHistoryAt(form.elements.at.value),
      'history-compare': (store, form) => store.setHistoryCompare(form.dataset.id, form.elements.a.value, form.elements.b.value),
      'library-filters': (store, form) => store.setLibraryFilters(Object.fromEntries(LIBRARY_FILTERS.map((key) => [key, form.elements.namedItem(key)?.value]))),
      'lab-run': (store, form) => {
        const draft = store.getState().drafts.find((entry) => entry.id === form.dataset.id)
        const value = Number(form.elements.value.value)
        if (draft && value !== draft.newValue) { const saved = store.setDraftValue(draft.id, value); if (!saved?.ok) return saved }
        return store.simulateDraft(form.dataset.id)
      },
      'draft-value': (store, form) => store.setDraftValue(form.dataset.id, form.elements.value.value),
      'finding-decision': (store, form, event) => store.decideFinding(form.dataset.id, event.submitter?.value, form.elements.reason.value),
      'finding-draft': (store, form) => { const made = store.createDraft(form.dataset.policy, form.elements.value.value, form.dataset.id); if (made?.ok) store.navigate('policy-drafts'); return made },
      review: (store, form, event) => store.reviewDraft(form.dataset.id, event.submitter?.value, form.elements.note.value),
    },
  },
})

/** The studio intent every role that opens the studio shares. */
export const studioIntent = { id: 'studio', match: /polic|draft|simulat|reviewer|publish|rule/, route: 'studio' }
/** The platform roles the policy routes are served to (platform-server api.js, AUTHORS). A person holding none of them is not shown Policy studio in any module that lists this route (8.23.36, 8.19.9). */
export const POLICY_STUDIO_ROLES = Object.freeze(['policy-author', 'policy-reviewer', 'auditor', 'institution-admin'])
export const studioRoute = Object.freeze({ id: 'studio', label: 'Policy studio', icon: '§', roles: POLICY_STUDIO_ROLES })
