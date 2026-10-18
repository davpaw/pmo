import { definePart, personOf } from '@highered/pilot-kernel'
import {
  POLICIES, assessPolicyChange, isValidValue, policyById, reviewersRequired, simulatePolicy,
} from './policies.js'
import { renderStudio } from './views.js'

export * from './policies.js'
export { renderStudio } from './views.js'

export const GOVERNANCE_ERRORS = Object.freeze({
  SEPARATION_OF_DUTIES: { title: 'Someone else must do this', message: 'The person who wrote a change cannot review it, and nobody can review twice.', action: 'Ask a different reviewer.' },
  OUT_OF_RANGE: { title: 'Value out of range', message: 'The value must be a whole number inside the allowed range.', action: 'Pick a value inside the range.' },
  NO_CHANGE: { title: 'Nothing to change', message: 'The new value matches the current policy.', action: 'Pick a different value.' },
  DRAFT_EXISTS: { title: 'A draft is already open', message: 'Only one open draft is allowed for each policy.', action: 'Finish or reject the open draft first.' },
  NOT_SIMULATED: { title: 'Simulate first', message: 'A change must be replayed against past cases before it goes to review.', action: 'Run the simulation, then submit.' },
  INVARIANT_VIOLATION: { title: 'A safeguard check failed', message: 'This value breaks a hard limit on the policy, so it cannot go to review.', action: 'Change the value so every safeguard check passes, then simulate again.' },
  ALREADY_REVIEWED: { title: 'Already reviewed', message: 'You have already recorded a review on this draft.', action: 'Another reviewer is needed.' },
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
  }),

  actions: (ctx) => {
    const draftById = (id) => ctx.get().drafts.find((draft) => draft.id === id)
    const updateDraft = (id, change) => ctx.get().drafts.map((draft) => (draft.id === id ? { ...draft, ...change(draft) } : draft))
    const stamp = (draft, label) => [...draft.timeline, { at: ctx.nowIso(), label }]
    const currentValue = (policyId) => ctx.get().policies.find((entry) => entry.id === policyId)
    const { denied, refuse, paused, degraded, flash, record } = ctx

    return {
      createDraft(policyId, value) {
        if (!ctx.can('policy.author')) return denied()
        const policy = policyById(policyId)
        if (!policy) return { ok: false, code: 'NOT_FOUND' }
        if (degraded()) return paused()
        const next = Number(value)
        const current = currentValue(policyId)
        if (!isValidValue(policy, next)) return refuse('OUT_OF_RANGE')
        if (next === current.value) return refuse('NO_CHANGE')
        if (ctx.get().drafts.some((draft) => draft.policyId === policyId && ['draft', 'simulated', 'in-review', 'approved'].includes(draft.status))) return refuse('DRAFT_EXISTS')
        const draft = {
          id: ctx.newId('draft'), policyId, baseVersion: current.version, currentValue: current.value, newValue: next,
          authorRole: ctx.role(), status: 'draft', simulation: null, assessment: null, required: null, approvals: [], rejection: null,
          timeline: [{ at: ctx.nowIso(), label: `${personOf(ctx.role())} started a draft: ${policy.param.label} ${current.value} to ${next}` }],
        }
        ctx.set({ drafts: [...ctx.get().drafts, draft], ...record('policy.draft', policyId, `${policy.name}: ${current.value} to ${next} ${policy.param.unit}`), ...flash('Draft started. Simulate it next.') })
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
        const simulation = simulatePolicy(policy, draft.currentValue, draft.newValue)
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
          drafts: updateDraft(id, (d) => ({ status: 'in-review', timeline: stamp(d, 'Submitted for review') })),
          ...record('policy.submitted', draft.policyId, `Submitted: needs ${draft.required} ${draft.required === 1 ? 'reviewer' : 'reviewers'}`),
          ...flash('Submitted for review'),
        })
        return { ok: true }
      },

      reviewDraft(id, decision, note) {
        if (!ctx.can('policy.review')) return refuse('SEPARATION_OF_DUTIES')
        if (!['approve', 'reject'].includes(decision)) return { ok: false, code: 'UNKNOWN_DECISION' }
        const draft = draftById(id)
        if (!draft) return { ok: false, code: 'NOT_FOUND' }
        if (draft.status !== 'in-review') return refuse('NOT_READY')
        if (degraded()) return paused()
        if (draft.approvals.some((entry) => entry.role === ctx.role())) return refuse('ALREADY_REVIEWED')
        const why = ctx.reasonOf(note)
        if (why.length < 3) return ctx.fail('ACCESS_REASON_REQUIRED', { flash: flash('A reason is required to review.', 'warn').flash })
        const role = ctx.role()
        const reviewer = personOf(role)
        const policy = policyById(draft.policyId)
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
    }
  },

  bindings: {
    click: {
      'simulate-draft': (store, el) => store.simulateDraft(el.dataset.id),
      'submit-draft': (store, el, ui) => { ui.focusMain(); store.submitDraft(el.dataset.id) },
      'publish-draft': (store, el, ui) => { ui.focusMain(); store.publishDraft(el.dataset.id) },
    },
    submit: {
      'new-draft': (store, form) => store.createDraft(form.dataset.id, form.elements.value.value),
      'draft-value': (store, form) => store.setDraftValue(form.dataset.id, form.elements.value.value),
      review: (store, form, event) => store.reviewDraft(form.dataset.id, event.submitter?.value, form.elements.note.value),
    },
  },
})

/** The studio intent every role that opens the studio shares. */
export const studioIntent = { id: 'studio', match: /polic|draft|simulat|reviewer|publish|rule/, route: 'studio' }
export const studioRoute = Object.freeze({ id: 'studio', label: 'Policy studio', icon: '§' })
