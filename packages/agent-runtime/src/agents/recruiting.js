import { checkDraft, validateTargetKind } from '@highered/recruiting'
import { AgentRuntimeError } from '../errors.js'
import { defineAgent, readTool, stepTool } from '../runtime.js'
import { policyCitation, recordCitation } from './evidence.js'

const PROSPECT_PROFILE = 'highered.recruiting.prospect-profile'
const COHORT = 'highered.recruiting.cohort'
const CAMPAIGN = 'highered.recruiting.campaign'

/**
 * Recruiting: who a campaign may reach for a target kind (international,
 * medical, staff, professor, or any kind an office has configured), and the
 * campaign proposal that follows. Audience size is computed here from the
 * records, never taken from the request, and the approval rule comes from the
 * kind's own configuration.
 */
export const recruitingAgent = defineAgent({
  id: 'recruiting-agent',
  tools: [
    readTool(PROSPECT_PROFILE, ({ prospectId }, ctx) => {
      const service = ctx.services.frontDoor.recruiting
      const prospect = service.tables?.prospects?.find((item) => item.id === prospectId) || null
      return {
        data: prospect ? { id: prospect.id, territory: prospect.territory, source: prospect.source, intendedMajor: prospect.intendedMajor, stage: prospect.stage, duplicateOf: prospect.duplicateOf, consent: { ...prospect.consent } } : { found: false },
        citations: [recordCitation(`prospect:${prospectId ?? 'unknown'}`, 'Prospect profile (recruiting records)')],
      }
    }),
    readTool(COHORT, ({ kind, channel }, ctx) => {
      const audience = ctx.services.frontDoor.recruiting.audienceForKind(kind, channel)
      if (!audience.ok) throw new AgentRuntimeError(audience.code, audience.message)
      const { ids, ...counts } = audience
      return { data: counts, citations: [recordCitation(`audience:${kind.id}:${audience.channel}`, `${kind.label} audience (recruiting records)`)] }
    }),
    stepTool(CAMPAIGN, (payload) => [
      ...(payload.name ? [] : ['name is required']),
      ...(payload.targetKind ? [] : ['targetKind is required']),
      ...(Number.isInteger(payload.audienceSize) && payload.audienceSize > 0 ? [] : ['audienceSize must be a positive whole number']),
    ]),
  ],

  capabilities: {
    /**
     * Plan a campaign for one target kind. Pass `targetKind` (an id of a built-in
     * kind) or `kind` (a configured kind). Prospect campaigns ask admissions how
     * busy the review queue is before more applicants are invited.
     */
    'campaign-plan': {
      handoffs: [{ agentId: 'admissions-agent', capability: 'queue-health' }],
      run: async (ctx, { targetKind, kind: given, channel, name, draft }) => {
        const kind = given || ctx.services.frontDoor.recruiting.targetKinds().find((item) => item.id === targetKind)
        if (!kind) throw new AgentRuntimeError('TARGET_UNKNOWN', `No target kind ${targetKind ?? '(none given)'}.`)
        const invalid = validateTargetKind(kind)
        if (invalid.length) throw new AgentRuntimeError('TARGET_INVALID', invalid.map((item) => item.message).join(' '))
        if (draft) {
          const checked = checkDraft(kind, draft)
          if (!checked.ok) throw new AgentRuntimeError('DRAFT_REJECTED', checked.problems.map((item) => item.why).join(' '))
        }
        const audience = await ctx.read(COHORT, { kind, channel })
        if (audience.size === 0) throw new AgentRuntimeError('EMPTY_AUDIENCE', `No ${kind.label} contact has agreed to ${audience.channel} messages.`)
        const queue = kind.pool === 'prospects' ? await ctx.handoff('admissions-agent', 'queue-health', {}) : null

        const { approval } = audience
        ctx.step(CAMPAIGN, {
          name: name || `${kind.label} outreach`, targetKind: kind.id, channel: audience.channel, audienceSize: audience.size,
          approverRole: approval.approverRole, approvalRequired: approval.required,
        }, { summary: `${name || `${kind.label} outreach`} to ${audience.size} ${kind.label.toLowerCase()} contacts by ${audience.channel}` })

        return {
          findings: {
            targetKind: kind.id, channel: audience.channel, audienceSize: audience.size, matched: audience.matched,
            excludedDuplicates: audience.excludedDuplicates, excludedNoConsent: audience.excludedNoConsent,
            approval, reviewBacklog: queue?.findings.decisionReady ?? null,
          },
          rationale: `${audience.size} of ${audience.matched} ${kind.label.toLowerCase()} matches can be contacted by ${audience.channel}: ${audience.excludedDuplicates} duplicates and ${audience.excludedNoConsent} without consent are left out. ${approval.reason}`,
          citations: [policyCitation(`target-kind:${kind.id}`, `${kind.label} approval and consent rules`)],
        }
      },
    },
  },
})
