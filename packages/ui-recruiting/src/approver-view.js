import { decisionCard, html, raw, statusPill } from '@highered/shared-ui'
import { checkDraft, DEFAULT_TARGET_KINDS } from '@highered/recruiting'
import { campaignText, codeText, dateOf, dayOf, listOf, numberOf } from './campaign-copy.js'

/**
 * The approver's Decisions screen: each request as a row (campaign, requester, channel, audience against the
 * limit, due time), the message preview and a summary the assistant prepared, then Approve and Reject with a reason that is
 * required. The decision goes through the existing requests decide action, so the audit trail and the consent and approval
 * rules are unchanged (G-037). Every word is in approver-copy.js (G-036).
 */
const isCampaign = (proposal) => proposal.kind === 'campaign' && proposal.campaign

const when = (state, iso) => dateOf(state, iso)
const channelName = (state, channel) => codeText(state, 'channel', channel)

/** What the assistant says about a campaign, from the campaign's own facts and the earlier campaigns of the same kind. */
export const campaignSummary = (state, proposal) => {
  const c = proposal.campaign
  const earlier = (state.campaigns ?? []).filter((item) => item.kindId === c.kindId && item.id !== c.campaignId)
  const kind = (state.targetKinds ?? DEFAULT_TARGET_KINDS).find((item) => item.id === c.kindId)
  const missing = kind ? checkDraft(kind, { subject: c.subject, body: c.body }).ok === false : false
  return { earlier: earlier[0] ?? null, noticesOk: !missing }
}

const queueItem = (state, proposal, selected) => {
  const c = proposal.campaign
  const decided = proposal.status !== 'pending'
  const outcome = proposal.status === 'approved' ? 'row.outcomeApproved' : proposal.status === 'rejected' ? 'row.outcomeRejected' : 'row.outcomeOther'
  const tone = proposal.status === 'approved' ? 'ok' : proposal.status === 'rejected' ? 'danger' : 'neutral'
  // The button holds the campaign name only; who asked, the channel and the audience against the limit sit beside it (the 8.2.40 text budget).
  return html`<li><button type="button" class="queue-item" data-action="select-proposal" data-id="${proposal.id}" ${selected ? raw('aria-current="true"') : ''}>
    <span><strong>${c.name}</strong></span>
    ${decided ? statusPill({ label: campaignText(state, outcome), tone }) : statusPill({ label: campaignText(state, 'row.dueDay', { date: dayOf(state, c.dueAt) }), tone: 'warn' })}
    ${c.sample && statusPill({ label: campaignText(state, 'inbox.sample'), tone: 'info' })}
  </button>
  <small class="muted" data-queue-meta>${campaignText(state, 'row.meta', { requester: c.requester, channel: channelName(state, c.channel), size: numberOf(state, c.audienceSize), limit: c.limit === 0 ? numberOf(state, 0) : numberOf(state, c.limit) })}</small></li>`
}

const fact = (label, value) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`

const detail = (state, proposal) => {
  const say = (id, values) => campaignText(state, id, values)
  const c = proposal.campaign, summary = campaignSummary(state, proposal), pending = proposal.status === 'pending'
  const channel = channelName(state, c.channel)
  const decision = proposal.decision
  const limitText = c.limit === 0 ? say('fact.limitAlways', { size: numberOf(state, c.audienceSize) }) : say('fact.limitValue', { size: numberOf(state, c.audienceSize), limit: numberOf(state, c.limit), threshold: numberOf(state, c.threshold) })
  const present = c.notices.length ? say(summary.noticesOk ? 'notices.present' : 'notices.missing', { notices: listOf(state, c.notices) }) : ''
  const suggested = say('decide.suggestedText', { size: numberOf(state, c.audienceSize) })
  return decisionCard({
    id: 'detail', title: c.name, headingLevel: 2, summary: say('row.due', { date: when(state, c.dueAt) }),
    status: pending ? { label: say('row.due', { date: when(state, c.dueAt) }), tone: 'warn' } : { label: say(proposal.status === 'approved' ? 'row.outcomeApproved' : proposal.status === 'rejected' ? 'row.outcomeRejected' : 'row.outcomeOther'), tone: proposal.status === 'approved' ? 'ok' : proposal.status === 'rejected' ? 'danger' : 'neutral' },
    flags: c.sample ? [say('inbox.sample')] : [],
    open: true, detailsLabel: say('detail.sectionLabel'),
    body: html`${c.sample && html`<p class="notice" data-sample-note>${say('inbox.sampleNote')}</p>`}
      ${decision && html`<p class="notice" data-decision-outcome>${say(decision.decision === 'approve' ? 'decide.outcomeApproved' : 'decide.outcomeRejected', { who: decision.by, reason: decision.reason })} ${say('decide.recorded')}</p>`}
      <dl class="impact" data-campaign-facts>
        ${fact(say('fact.requester'), c.requester)}${fact(say('fact.kind'), c.kindLabel)}${fact(say('fact.channel'), channel)}
        ${fact(say('fact.audience'), say('fact.audienceValue', { size: c.audienceSize }))}${fact(say('fact.limit'), limitText)}
        ${fact(say('fact.requested'), when(state, proposal.requestedAt))}${fact(say('fact.due'), when(state, c.dueAt))}
        ${fact(say('fact.left'), say('fact.leftValue', { duplicates: c.excludedDuplicates, noConsent: c.excludedNoConsent, channel }))}
      </dl>`,
    sections: [
      { title: say('message.title'), body: html`<p><strong>${say('message.subject')}:</strong> ${c.subject}</p><p><strong>${say('message.body')}:</strong> ${c.body}</p>${present && html`<p>${present}</p>`}` },
      { title: say('summary.title'), body: html`<div data-campaign-summary><p class="muted">${say('summary.note')}</p><ul>
        <li>${say('summary.audience', { size: c.audienceSize, channel })}</li>
        <li>${say('summary.consent', { duplicates: c.excludedDuplicates, noConsent: c.excludedNoConsent, channel })}</li>
        <li>${say(summary.noticesOk ? 'summary.noticesOk' : 'summary.noticesMissing')}</li>
        <li>${summary.earlier ? say('summary.earlier', { previous: summary.earlier.audienceSize, size: c.audienceSize }) : say('summary.earlierNone')}</li></ul></div>` },
      { title: say('policy.title'), items: [say('policy.self'), say('policy.consent'), say('policy.separate')] },
    ],
    withForm: pending, form: { kind: 'decide', data: { id: proposal.id }, minlength: 3, maxlength: 500 },
    reasonId: 'reason', reasonLabel: say('decide.reasonLabel'),
    note: html`<p class="muted" data-suggested-reason>${say('decide.suggested', { text: suggested })}</p><p class="muted">${say('decide.required')}</p>`,
    actions: [{ id: 'approve', label: say('decide.approve'), kind: 'approve' }, { id: 'reject', label: say('decide.reject'), kind: 'decline' }],
  })
}

/** The decision queue for campaigns, in the user's language. Other approval queues keep the shared view. */
export const renderCampaignDecisions = (state) => {
  const say = (id, values) => campaignText(state, id, values)
  const mine = (state.proposals ?? []).filter((proposal) => proposal.approverRole === state.role && isCampaign(proposal))
  const pending = mine.filter((proposal) => proposal.status === 'pending')
  const decided = mine.filter((proposal) => proposal.status !== 'pending')
  const selected = mine.find((proposal) => proposal.id === state.selectedProposalId)
  return html`<div data-campaign-decisions><div class="split">
    <section class="queue" aria-labelledby="queue-title">
      <h1 id="queue-title">${say('inbox.title')} <span class="count" aria-label="${say('inbox.waitingLabel')}">${numberOf(state, pending.length)}</span></h1>
      ${pending.length ? html`<ul class="plain" aria-label="${say('inbox.listLabel')}">${pending.map((proposal) => queueItem(state, proposal, proposal.id === state.selectedProposalId))}</ul>` : html`<p class="muted">${say('inbox.empty')}</p>`}
      ${decided.length > 0 && html`<h2 class="small">${say('inbox.decidedTitle')}</h2><ul class="plain">${decided.map((proposal) => queueItem(state, proposal, proposal.id === state.selectedProposalId))}</ul>`}
    </section>
    <section class="detail" aria-label="${say('inbox.detailLabel')}">${selected ? detail(state, selected) : html`<div class="card"><p class="muted">${say('inbox.select')}</p></div>`}</section>
  </div></div>`
}
