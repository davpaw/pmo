import { routeLabel } from '@highered/ui-kernel'
import { decisionQueueIntent } from '@highered/ui-requests'
import { CAMPAIGN_MESSAGES, campaignText, codeText, dateOf, dayOf, listOf, numberOf } from './campaign-copy.js'
import { audienceOf, campaignStatus, pipelineOf } from './data.js'
import { campaignCounts, limitChangesOf, suggestedLimit } from './limits-view.js'
import { countText } from './pipeline-view.js'

/**
 * The asks, answer and change boxes, page explanations and the extra answers of the recruiting roles (step 8.2.40). Every box reads
 * the module's own records, shows at most three figures and carries no authority: a change box only proposes, and the existing
 * approval, consent and audit rules decide (G-037). Words are messages in ask-copy.js, so both languages stay in step (G-036).
 */
const copy = (key) => routeLabel(key, { 'en-US': CAMPAIGN_MESSAGES['en-US'][key], 'es-US': CAMPAIGN_MESSAGES['es-US'][key] })
/** A message for the module's declarations, translated by the kernel. */
export const message = copy

const kindOf = (state) => state.targetKinds.find((kind) => kind.id === state.activeKindId) ?? state.targetKinds[0]
const say = (state, id, values) => campaignText(state, id, values)
const stageCount = (pipeline, id) => pipeline.stages.find((stage) => stage.id === id)?.count

const pipelineValues = (state) => {
  const kind = kindOf(state), pipeline = pipelineOf(kind), first = audienceOf(kind, kind.channels[0])
  return [{ label: say(state, 'box.inFunnel'), value: countText(state, pipeline.total) }, { label: say(state, 'box.matched'), value: countText(state, first.matched) }, { label: say(state, 'box.contactable'), value: countText(state, first.size) }]
}
const stuckValues = (state) => {
  const pipeline = pipelineOf(kindOf(state))
  return ['inquiry', 'engaged', 'applied'].filter((id) => stageCount(pipeline, id) !== undefined).map((id) => ({ label: say(state, `box.${id}`), value: countText(state, stageCount(pipeline, id)) }))
}
const leftValues = (state) => {
  const kind = kindOf(state), audience = audienceOf(kind, kind.channels[0])
  return [{ label: say(state, 'box.duplicates'), value: countText(state, audience.excludedDuplicates) }, { label: say(state, 'box.noConsent'), value: countText(state, audience.excludedNoConsent) }, { label: say(state, 'box.contactable'), value: countText(state, audience.size) }]
}
const startValues = (state) => {
  const kind = kindOf(state), audience = audienceOf(kind, kind.channels[0])
  return [{ label: say(state, 'box.kind'), value: kind.label }, { label: say(state, 'box.contactable'), value: countText(state, audience.size) }, { label: say(state, 'box.approval'), value: say(state, audience.approval.required ? 'box.approvalNeeded' : 'box.approvalNone') }]
}
const statusCounts = (state) => {
  const by = (status) => state.campaigns.filter((campaign) => campaignStatus(state, campaign) === status).length
  return { total: state.campaigns.length, awaiting: by('awaiting-approval'), ready: by('ready'), declined: by('declined') }
}
const statusValues = (state) => { const c = statusCounts(state); return [{ label: say(state, 'box.campaigns'), value: numberOf(state, c.total) }, { label: say(state, 'box.awaiting'), value: numberOf(state, c.awaiting) }, { label: say(state, 'box.ready'), value: numberOf(state, c.ready) }] }
const limitWord = (state, value) => (value === 0 ? say(state, 'limits.valueAlways') : say(state, 'limits.value', { count: value }))
const settingsValues = (state) => { const kind = kindOf(state); return [{ label: say(state, 'box.channels'), value: numberOf(state, kind.channels.length) }, { label: say(state, 'box.limit'), value: limitWord(state, kind.autoSendBelow) }, { label: say(state, 'box.notices'), value: numberOf(state, kind.notices.length) }] }
const cohortValues = (state) => { const list = state.publishedCohorts ?? [], last = list[list.length - 1]; return [{ label: say(state, 'box.published'), value: numberOf(state, list.length) }, { label: say(state, 'box.latest'), value: last ? last.name : say(state, 'box.none') }] }
const queueValues = (state) => {
  const mine = (state.proposals ?? []).filter((proposal) => proposal.status === 'pending' && proposal.approverRole === state.role && proposal.kind === 'campaign' && proposal.campaign)
  const oldest = mine.map((proposal) => proposal.campaign.dueAt).sort()[0]
  return [{ label: say(state, 'box.waiting'), value: numberOf(state, mine.length) }, ...(oldest ? [{ label: say(state, 'box.oldest'), value: dayOf(state, oldest) }] : [])]
}
const limitValues = (state) => { const kind = kindOf(state); return [{ label: say(state, 'box.current'), value: limitWord(state, kind.autoSendBelow) }, { label: say(state, 'box.most'), value: limitWord(state, kind.limits.autoSendBelow) }] }
const suggestValues = (state) => { const kind = kindOf(state), suggestion = suggestedLimit(state, kind); return [{ label: say(state, 'box.current'), value: limitWord(state, kind.autoSendBelow) }, { label: say(state, 'box.suggested'), value: suggestion?.useful ? limitWord(state, suggestion.value) : say(state, 'box.none') }] }

const answer = (id, route, grant, box, extra = {}) => ({ id, kind: 'answer', route, ...(grant ? { grant } : {}), title: copy(`ask.${id}.title`), example: copy(`ask.${id}.example`), ...(box ? { box: { values: box, ...(extra.explain ? { explain: copy(extra.explain) } : {}), ...(extra.relevant ? { relevant: extra.relevant } : {}) } } : {}), })

/** The recruiter's asks: at most 8, each filtered by the role's grants and reads. */
export const recruiterAsks = Object.freeze([
  answer('pipeline', 'pipeline', null, pipelineValues, { explain: 'box.explain.pipeline' }),
  answer('stuck', 'pipeline', null, stuckValues, { relevant: (state) => stuckValues(state).length > 1 }),
  answer('left', 'pipeline', null, leftValues),
  answer('stages', 'pipeline', null, null),
  { id: 'start', kind: 'change', route: 'pipeline', grant: 'campaign.create', title: copy('ask.start.title'), example: copy('ask.start.example'), box: { values: startValues, explain: copy('box.explain.start') } },
  answer('status', 'campaigns', null, statusValues),
  answer('settings', 'targets', null, settingsValues, { explain: 'box.explain.settings' }),
  answer('cohorts', 'cohorts', null, cohortValues),
])

/** The approvers' asks: what waits for them and the approval limit. Their grants decide who sees which. */
export const approverAsks = Object.freeze([
  answer('queue', 'inbox', 'package.review', queueValues),
  { ...answer('limit', 'targets', 'target.limits', suggestValues, { explain: 'box.explain.limit' }) },
  { id: 'changeLimit', kind: 'change', route: 'targets', grant: 'target.limits', title: copy('ask.changeLimit.title'), example: copy('ask.changeLimit.example'), box: { values: limitValues, explain: copy('box.explain.changeLimit') } },
])

export const recruiterExplain = Object.freeze({ pipeline: copy('pipe.explain'), campaigns: copy('camp.explain'), targets: copy('targets.explain'), cohorts: copy('cohorts.explain') })
export const approverExplain = Object.freeze({ inbox: copy('inbox.explain'), targets: copy('limits.explain') })

const kind = kindOf
const source = (state) => say(state, 'ask.sourceLine', { date: dateOf(state, state.now) })

/** The shared queue answer, also reached by the Spanish words for it (the shared matcher is English only). */
export const queueIntent = { ...decisionQueueIntent, match: /need|decision|decisi[oó]n|queue|inbox|approve|pending|waiting|esperan|bandeja/ }

/** How the recruiter's campaigns stand. */
export const campaignStatusIntent = {
  id: 'campaign-status',
  match: /status|waiting|awaiting|estado|en espera/,
  route: 'campaigns',
  describe: (ctx, item) => {
    const state = ctx.get(), c = statusCounts(state)
    return { title: say(state, 'ask.statusTitle'), lines: [say(state, 'ask.statusLine', { total: numberOf(state, c.total), awaiting: numberOf(state, c.awaiting), ready: numberOf(state, c.ready), declined: numberOf(state, c.declined) })], action: { label: say(state, 'ask.statusOpen'), route: item.id } }
  },
}

/** The settings of the target kind on screen. */
export const settingsIntent = {
  id: 'kind-settings',
  match: /settings?|ajustes?/,
  route: 'targets',
  describe: (ctx, item) => {
    const state = ctx.get(), k = kind(state)
    return {
      title: say(state, 'ask.settingsTitle', { kind: k.label }),
      lines: [say(state, 'ask.settingsLine', { channels: listOf(state, k.channels.map((channel) => codeText(state, 'channel', channel))), notices: k.notices.length ? k.notices.join(', ') : say(state, 'box.none') }), say(state, 'ask.settingsLimit', { limit: limitWord(state, k.autoSendBelow) })],
      action: { label: say(state, 'ask.settingsOpen'), route: item.id },
    }
  },
}

/** The cohorts that are published for campaign packages. */
export const publishedCohortsIntent = {
  id: 'published-cohorts',
  match: /published|publicad/,
  route: 'cohorts',
  describe: (ctx, item) => {
    const state = ctx.get(), list = state.publishedCohorts ?? []
    return {
      title: say(state, 'ask.cohortsTitle'),
      lines: list.length ? list.map((cohort) => say(state, 'ask.cohortsLine', { name: cohort.name, id: cohort.id, version: cohort.version, count: numberOf(state, cohort.count) })) : [say(state, 'ask.cohortsNone')],
      action: { label: say(state, 'ask.cohortsOpen'), route: item.id },
    }
  },
}

/** The approval limit in words: its unit and ceiling, past campaigns, its history and a suggestion; the screen shows only the number. */
export const limitDetailIntent = {
  id: 'limit-detail',
  match: /limit|history|suggest|recommend|l[ií]mite|historial|sugerid/,
  route: 'targets',
  describe: (ctx, item) => {
    const state = ctx.get(), k = kind(state), counts = campaignCounts(state, k), changes = limitChangesOf(state, k.id), suggestion = suggestedLimit(state, k), max = k.limits.autoSendBelow
    return {
      title: say(state, 'ask.limitTitle', { kind: k.label }),
      lines: [
        say(state, 'ask.limitCurrent', { current: limitWord(state, k.autoSendBelow), max: limitWord(state, max) }),
        say(state, 'limit.unit'), say(state, max === 0 ? 'limit.maxZero' : 'limit.rule'), ...(max > 0 ? [say(state, 'limit.max', { max: numberOf(state, max) })] : []),
        `${say(state, 'history.below', { count: counts.below })} ${say(state, 'history.above', { count: counts.above })}`,
        ...(changes.length ? changes.map((change) => say(state, 'limits.change.line', { from: numberOf(state, change.from), to: numberOf(state, change.to), who: change.by, date: dateOf(state, change.at) })) : [say(state, 'history.noChanges')]),
        ...(max > 0 ? (suggestion?.useful ? [say(state, 'suggest.value', { size: numberOf(state, suggestion.size), count: suggestion.count, value: numberOf(state, suggestion.value) }), say(state, 'suggest.reason', { from: numberOf(state, k.autoSendBelow), to: numberOf(state, suggestion.value), count: suggestion.count, size: numberOf(state, suggestion.size) }), ...(suggestion.capped ? [say(state, 'suggest.cap', { max: numberOf(state, max) })] : [])] : [say(state, 'suggest.none')]) : []),
        source(state),
      ],
      action: { label: say(state, 'ask.limitOpen'), route: item.id },
    }
  },
}
