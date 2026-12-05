import { definePart, defineModule, roleOf, routeAssistant } from '@highered/ui-kernel'
import { decisionInboxRoute, decisionQueueIntent, renderDecisionInbox, requestsPart } from '@highered/ui-requests'
import {
  DEFAULT_TARGET_KINDS, addTargetKind, applyKindChange, checkDraft, removeTargetKind,
} from '@highered/recruiting'
import { RECRUITING_ERRORS, audienceOf, campaignProposal, campaignStatus } from './data.js'
import { patchFromFields, renderCampaigns, renderPipeline, renderTargets } from './views.js'
import { recruitingApi, recruitingResources } from './api.js'

export * from './data.js'
export { patchFromFields } from './views.js'

const MAX_NAME = 80
const text = (value, limit) => String(value ?? '').trim().slice(0, limit)

/**
 * Recruiting domain: the target kinds (international, medical, staff, professor
 * and any added), the campaigns built for them, and who may change which setting.
 * Campaigns that need approval go to the requests queue; nothing sends until the
 * approver has decided.
 */
export const recruitingPart = definePart({
  id: 'recruiting',
  requires: [requestsPart],
  errors: RECRUITING_ERRORS,

  state: () => ({ targetKinds: DEFAULT_TARGET_KINDS, activeKindId: DEFAULT_TARGET_KINDS[0].id, campaigns: [], draftProblems: [], targetErrors: [] }),
  onRoleChange: () => ({ draftProblems: [], targetErrors: [] }),

  actions: (ctx) => {
    const kindOf = (id) => ctx.get().targetKinds.find((kind) => kind.id === id)

    return {
      selectTarget(id) {
        if (!kindOf(id)) return { ok: false, code: 'NOT_FOUND' }
        ctx.set({ activeKindId: id, draftProblems: [], targetErrors: [] })
        return { ok: true }
      },

      /** Recruiters change filters, channels and notices. Only the approver of a kind changes its approval limit. */
      configureTarget(id, patch = {}) {
        const state = ctx.get()
        const kind = kindOf(id)
        if (!kind) return { ok: false, code: 'NOT_FOUND' }
        const limitChange = 'autoSendBelow' in patch
        if (limitChange && (!ctx.can('target.limits') || kind.approverRole !== state.role)) return ctx.denied()
        if (Object.keys(patch).some((key) => key !== 'autoSendBelow') && !ctx.can('target.configure')) return ctx.denied()
        if (ctx.degraded()) return ctx.paused()
        const result = applyKindChange(state.targetKinds, id, patch)
        if (!result.ok) return ctx.fail('TARGET_REJECTED', { targetErrors: result.errors, ...ctx.flash(result.errors[0].message, 'warn') })
        const changed = Object.keys(patch).filter((key) => JSON.stringify(patch[key]) !== JSON.stringify(kind[key]))
        if (changed.length === 0) {
          ctx.set({ targetErrors: [], ...ctx.flash('Nothing changed') })
          return { ok: true, changed }
        }
        ctx.set({
          targetKinds: result.kinds, targetErrors: [],
          ...ctx.record('policy.target_configured', id, `${kind.label}: changed ${changed.join(', ')}`),
          ...ctx.flash(`${kind.label} settings saved`),
        })
        return { ok: true, changed }
      },

      addTarget(input = {}) {
        if (!ctx.can('target.configure')) return ctx.denied()
        if (ctx.degraded()) return ctx.paused()
        const result = addTargetKind(ctx.get().targetKinds, input)
        if (!result.ok) return ctx.fail('TARGET_REJECTED', { targetErrors: result.errors, ...ctx.flash(result.errors[0].message, 'warn') })
        const added = result.kinds.at(-1)
        ctx.set({
          targetKinds: result.kinds, activeKindId: added.id, targetErrors: [],
          ...ctx.record('policy.target_added', added.id, `${added.label}: new target kind, approval required for every campaign`),
          ...ctx.flash(`${added.label} added`),
        })
        return { ok: true, id: added.id }
      },

      removeTarget(id) {
        if (!ctx.can('target.configure')) return ctx.denied()
        if (ctx.degraded()) return ctx.paused()
        const kind = kindOf(id)
        const result = removeTargetKind(ctx.get().targetKinds, id)
        if (!result.ok) return ctx.fail('TARGET_REJECTED', { targetErrors: result.errors, ...ctx.flash(result.errors[0].message, 'warn') })
        ctx.set({
          targetKinds: result.kinds, activeKindId: ctx.get().activeKindId === id ? result.kinds[0].id : ctx.get().activeKindId, targetErrors: [],
          ...ctx.record('policy.target_removed', id, `${kind.label}: target kind removed`),
          ...ctx.flash(`${kind.label} removed`, 'warn'),
        })
        return { ok: true }
      },

      createCampaign(kindId, input = {}) {
        if (!ctx.can('campaign.create')) return ctx.denied()
        if (ctx.degraded()) return ctx.paused()
        const kind = kindOf(kindId)
        if (!kind) return { ok: false, code: 'NOT_FOUND' }
        const name = text(input.name, MAX_NAME)
        if (!name) return ctx.refuse('CAMPAIGN_INVALID')
        const channel = text(input.channel, 10) || kind.channels[0]
        const draft = { subject: text(input.subject, 200), body: text(input.body, 2100) }
        const checked = checkDraft(kind, draft)
        if (!checked.ok) return ctx.fail('DRAFT_REJECTED', { draftProblems: checked.problems, ...ctx.flash('The message was not accepted', 'warn') })
        const audience = audienceOf(kind, channel)
        if (!audience.ok) return ctx.refuse('CHANNEL_NOT_ALLOWED')
        if (audience.size === 0) return ctx.refuse('EMPTY_AUDIENCE')

        const campaign = {
          id: ctx.newId('cmp'), kindId: kind.id, kindLabel: kind.label, name, channel, subject: draft.subject, body: draft.body,
          audienceSize: audience.size, proposalId: null, createdAt: ctx.nowIso(), sentAt: null,
        }
        if (audience.approval.required) {
          const proposal = campaignProposal({ id: ctx.newId('prop'), kind, campaign, audience, now: ctx.nowIso() })
          campaign.proposalId = proposal.id
          ctx.set({ draftProblems: [], campaigns: [campaign, ...ctx.get().campaigns], ...ctx.services.requests.propose(proposal), ...ctx.flash('Sent for approval') })
          return { ok: true, campaignId: campaign.id, proposalId: proposal.id, approval: audience.approval }
        }
        ctx.set({
          draftProblems: [], campaigns: [campaign, ...ctx.get().campaigns],
          ...ctx.record('campaign.created', campaign.id, `${name}: ${audience.size} ${kind.label.toLowerCase()} contacts, below the approval limit`),
          ...ctx.flash('Campaign ready to send'),
        })
        return { ok: true, campaignId: campaign.id, proposalId: null, approval: audience.approval }
      },

      sendCampaign(id) {
        if (!ctx.can('campaign.send')) return ctx.denied()
        const state = ctx.get()
        const campaign = state.campaigns.find((item) => item.id === id)
        if (!campaign) return { ok: false, code: 'NOT_FOUND' }
        if (ctx.degraded()) return ctx.paused()
        if (campaignStatus(state, campaign) !== 'ready') return ctx.refuse('NOT_READY')
        // Re-check against the kind as configured now: the audience must be what was reviewed.
        const kind = kindOf(campaign.kindId)
        const audience = kind ? audienceOf(kind, campaign.channel) : null
        if (!audience?.ok || audience.size !== campaign.audienceSize || (audience.approval.required && !campaign.proposalId)) return ctx.refuse('AUDIENCE_CHANGED')
        ctx.set({
          campaigns: state.campaigns.map((item) => (item.id === id ? { ...item, sentAt: ctx.nowIso() } : item)),
          ...ctx.record('campaign.sent', id, `${campaign.name}: sent to ${campaign.audienceSize} contacts by ${campaign.channel}`),
          ...ctx.flash(`Sent to ${campaign.audienceSize} contacts`),
        })
        return { ok: true }
      },
    }
  },

  bindings: {
    click: {
      'select-target': (store, el) => store.selectTarget(el.dataset.id),
      'send-campaign': (store, el) => store.sendCampaign(el.dataset.id),
      'remove-target': (store, el) => store.removeTarget(el.dataset.id),
    },
    submit: {
      'campaign-create': (store, form) => store.createCampaign(form.dataset.id, Object.fromEntries(new FormData(form))),
      'target-configure': (store, form) => {
        const fields = Object.fromEntries(new FormData(form))
        const kind = store.getState().targetKinds.find((item) => item.id === form.dataset.id)
        return store.configureTarget(form.dataset.id, patchFromFields(kind, fields, form.dataset.scope))
      },
      'target-add': (store, form) => store.addTarget(Object.fromEntries(new FormData(form))),
    },
  },
})

const ROUTES = Object.freeze({
  pipeline: Object.freeze({ id: 'pipeline', label: 'Pipeline', icon: '▤' }),
  campaigns: Object.freeze({ id: 'campaigns', label: 'Campaigns', icon: '✉' }),
  targets: Object.freeze({ id: 'targets', label: 'Targets', icon: '◎' }),
})

const targetsIntent = { id: 'targets', match: /target|setting|configure|limit|kind|filter|channel|threshold/, route: 'targets' }

/** Recruiter module: see each target kind's pipeline, build campaigns, and change the settings the rules allow. */
export const recruitingModule = defineModule({
  id: 'recruiter',
  platform: { roles: ['recruiter'], routes: recruitingResources.recruiter, domain: recruitingApi },
  requires: [recruitingPart],
  role: roleOf('recruiter', 'pipeline'),
  routes: [ROUTES.pipeline, ROUTES.campaigns, ROUTES.targets],
  views: { pipeline: renderPipeline, campaigns: renderCampaigns, targets: renderTargets },
  grants: ['campaign.create', 'campaign.send', 'target.configure'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Show the pipeline for professors”',
    hint: 'For example: show the pipeline, build a campaign, or change a target setting.',
    intents: [
      { id: 'pipeline', match: /pipeline|funnel|prospect|candidate|how many|audience|contact|stage/, route: 'pipeline' },
      { id: 'campaigns', match: /campaign|send|message|outreach|approval|approve/, route: 'campaigns' },
      targetsIntent,
    ],
  }),
  tour: [
    'Pick a target kind. International, medical, staff and professor each have their own audience, channels and rules.',
    'Build a campaign. People who have not agreed to the channel, and duplicates, are left out and counted.',
    'Campaigns at or above the kind’s limit wait for the approver. Staff and professor campaigns always do.',
  ],
})

const approverModule = (id, role, route, who) => defineModule({
  id,
  platform: { roles: [role], routes: recruitingResources[role], domain: recruitingApi },
  requires: [recruitingPart],
  role: roleOf(role, route),
  routes: [decisionInboxRoute, ROUTES.targets],
  views: { inbox: renderDecisionInbox, targets: renderTargets },
  grants: ['target.limits'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?”',
    hint: 'For example: what needs my decision, or change an approval limit.',
    intents: [decisionQueueIntent, targetsIntent],
  }),
  tour: [`Approve or decline ${who}’s campaigns with a reason. The recruiter sees it, and nothing sends before you decide.`, 'Set the approval limit for the kinds you approve. Zero means every campaign needs you.'],
})

/** Approves campaigns for the student kinds, and sets their approval limit. */
export const enrollmentManagerModule = approverModule('enrollment-manager', 'enrollment-manager', 'inbox', 'student and international')

/** Approves campaigns for staff and professor searches. Their limit is fixed at zero. */
export const talentLeadModule = approverModule('talent-lead', 'talent-lead', 'inbox', 'staff and professor')
