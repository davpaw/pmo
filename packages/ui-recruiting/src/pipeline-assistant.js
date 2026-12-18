import { audienceOf, pipelineOf } from './data.js'
import { CAMPAIGN_MESSAGES, campaignText, codeText, dateOf, numberOf } from './campaign-copy.js'
import { BAND_BELOW } from './pipeline-copy.js'
import { countText, filterText, stageName } from './pipeline-view.js'
import { POOLS } from '@highered/recruiting'

/**
 * The recruiter's plain-language questions about the funnel. Each answer is counts read from the recruiting service for the
 * kind on screen, with the source and date, in the user's language. The assistant proposes a campaign goal in words only: the
 * recruiter opens the campaign form and submits it, and consent exclusions and approval are enforced where they always were
 * (G-037). The matchers are tried in order, so the specific questions come before the general funnel one.
 */
const kindOf = (state) => state.targetKinds.find((kind) => kind.id === state.activeKindId) ?? state.targetKinds[0]
const source = (state) => campaignText(state, 'ask.sourceLine', { date: dateOf(state, state.now) })
const countOf = (pipeline, id) => pipeline.stages.find((stage) => stage.id === id)?.count

export const stuckIntent = {
  id: 'stuck',
  match: /stuck|between|not (yet )?appl|haven.?t appl|drop|inquiry.*appl|atascad|sin solicitar/,
  route: 'pipeline',
  describe: (ctx, item) => {
    const state = ctx.get(), say = (id, values) => campaignText(state, id, values), kind = kindOf(state), pipeline = pipelineOf(kind)
    const inquiry = countOf(pipeline, 'inquiry'), engaged = countOf(pipeline, 'engaged'), applied = countOf(pipeline, 'applied')
    if (inquiry === undefined || applied === undefined) return { title: say('ask.stuckTitle', { count: numberOf(state, 0), kind: kind.label }), lines: [say('ask.stuckNoStages'), source(state)], action: { label: say('ask.funnelOpen'), route: item.id } }
    return {
      title: say('ask.stuckTitle', { count: countText(state, inquiry + (engaged ?? 0)), kind: kind.label }),
      lines: [say('ask.stuckLine', { inquiry: countText(state, inquiry), engaged: countText(state, engaged ?? 0), applied: countText(state, applied) }), say('ask.stuckGoal'), source(state)],
      action: { label: say('ask.stuckAction'), route: 'campaigns' },
    }
  },
}

export const widenIntent = {
  id: 'widen',
  match: /international|what would change|if the filter|included|include|widen|ampliar|incluy/,
  route: 'pipeline',
  describe: (ctx, item) => {
    const state = ctx.get(), say = (id, values) => campaignText(state, id, values), kind = kindOf(state)
    const left = kind.filter?.excludeTerritory
    if (!left?.length) return { title: say('ask.widenTitle', { kind: kind.label, territory: '' }).trim(), lines: [say('ask.widenNone', { kind: kind.label }), source(state)], action: { label: say('ask.widenOpen'), route: item.id } }
    const { excludeTerritory, ...rest } = kind.filter, wider = { ...kind, filter: rest }, channel = kind.channels[0]
    const now = audienceOf(kind, channel), next = audienceOf(wider, channel)
    return {
      title: say('ask.widenTitle', { kind: kind.label, territory: left.join(', ') }),
      lines: [say('ask.widenLine', { matched: countText(state, next.matched), current: countText(state, now.matched), size: countText(state, next.size), now: countText(state, now.size), channel: codeText(state, 'channel', channel) }), source(state)],
      action: { label: say('ask.widenOpen'), route: item.id },
    }
  },
}

export const funnelIntent = {
  id: 'pipeline',
  match: /pipeline|funnel|prospect|candidate|how many|audience|contact|stage|embudo|cuántos|cuantos/,
  route: 'pipeline',
  describe: (ctx, item) => {
    const state = ctx.get(), say = (id, values) => campaignText(state, id, values), kind = kindOf(state), pipeline = pipelineOf(kind)
    return {
      title: say('ask.funnelTitle', { kind: kind.label, total: countText(state, pipeline.total) }),
      lines: [...pipeline.stages.map((stage) => say('ask.funnelStage', { stage: stageName(state, stage), count: countText(state, stage.count) })), source(state)],
      action: { label: say('ask.funnelOpen'), route: item.id },
    }
  },
}

const approvalLine = (state, audience) => {
  const values = { role: campaignText(state, `role.${audience.approval.approverRole}`), size: numberOf(state, audience.size), limit: numberOf(state, audience.approval.threshold) }
  if (audience.approval.required) return campaignText(state, audience.approval.threshold === 0 ? 'approval.always' : 'approval.needed', values)
  return campaignText(state, 'approval.recruiter', values)
}

/** What each stage means, and how the funnel is counted: the text the Pipeline screen no longer carries (step 8.2.40). */
export const stagesIntent = {
  id: 'stages',
  match: /stage mean|each stage|stage definition|what.*stage|qu[eé] significa|etapa/,
  route: 'pipeline',
  describe: (ctx, item) => {
    const state = ctx.get(), say = (id, values) => campaignText(state, id, values), kind = kindOf(state), pipeline = pipelineOf(kind), first = audienceOf(kind, kind.channels[0])
    return {
      title: say('ask.stagesTitle', { kind: kind.label }),
      lines: [
        ...pipeline.stages.map((stage) => `${stageName(state, stage)}: ${Object.hasOwn(CAMPAIGN_MESSAGES['en-US'], `stage.${stage.id}.def`) ? say(`stage.${stage.id}.def`) : ''}`),
        say('funnel.reconcile', { total: countText(state, pipeline.total), matched: numberOf(state, first.matched), duplicates: first.excludedDuplicates }),
        say('funnel.notCumulative'), say('count.bandNote', { limit: numberOf(state, BAND_BELOW) }), say('funnel.trend'), source(state),
      ],
      action: { label: say('ask.funnelOpen'), route: item.id },
    }
  },
}

/** Who is left out of each channel's audience, and why. */
export const leftOutIntent = {
  id: 'left-out',
  match: /left out|duplicate|consent|agreed|opted|excluded|qui[eé]n(es)? (queda|est[aá]n) fuera|duplicado/,
  route: 'pipeline',
  describe: (ctx, item) => {
    const state = ctx.get(), say = (id, values) => campaignText(state, id, values), kind = kindOf(state)
    return {
      title: say('ask.leftTitle', { kind: kind.label }),
      lines: [...kind.channels.map((channel) => { const a = audienceOf(kind, channel); return say('ask.leftLine', { channel: codeText(state, 'channel', channel), matched: countText(state, a.matched), duplicates: countText(state, a.excludedDuplicates), noConsent: countText(state, a.excludedNoConsent), size: countText(state, a.size) }) }), source(state)],
      action: { label: say('ask.funnelOpen'), route: item.id },
    }
  },
}

/** Who the kind reaches, its filter and privacy note, and who approves a campaign on each channel. */
export const reachIntent = {
  id: 'reach',
  match: /who does|who .*reach|who approves|approval rule|filter for|qui[eé]n aprueba|a qui[eé]n llega/,
  route: 'pipeline',
  describe: (ctx, item) => {
    const state = ctx.get(), say = (id, values) => campaignText(state, id, values), kind = kindOf(state)
    return {
      title: say('ask.reachTitle', { kind: kind.label }),
      lines: [say('pipe.pool', { pool: POOLS[kind.pool].label }), say('pipe.filter', { filter: filterText(state, kind) }), kind.privacy.note, ...kind.channels.map((channel) => say('ask.reachApproval', { channel: codeText(state, 'channel', channel), line: approvalLine(state, audienceOf(kind, channel)) })), source(state)],
      action: { label: say('ask.funnelOpen'), route: item.id },
    }
  },
}
