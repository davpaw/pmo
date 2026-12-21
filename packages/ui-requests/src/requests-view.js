import { button, createFormatters, decisionCard, html, statusPill, textField } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'
import { renderProposalReasoning } from './proposal-reasoning.js'
import { decisionTitle, renderDecisionHeader } from './decision-header.js'
import { renderOwnTickets, renderTicketForm, renderTicketSent } from './tickets-view.js'
import { plainOf, requestsMessage as m, requestsText as text } from './requests-copy.js'
import { NEED_MAX, approversOf, decidedAt, decidersOf, draftFrom, effectsOf, isOpen, kindsFor, pillsFor, reasonOf, requestsUiOf } from './requests-model.js'

/**
 * The student's Requests screen, drawn from the proposals the platform returns: what the student can ask for, a way to say it
 * in their own words and review a draft, and each request with who decides, when a decision is due, the effect the server
 * states and, once decided, the reason. Only the server's fields are used; where it sends none the card says so. Dates and
 * lists use the shared formatters and every sentence is a whole translated message (G-036).
 */
const known = new Set(['registrar', 'advisor', 'department-chair', 'aid-director', 'financial_aid_reviewer', 'student', 'support-coach', 'housing-coordinator', 'admissions-director', 'executive'])
const humanize = (role) => String(role).replace(/[-_]+/g, ' ').replace(/^./, (first) => first.toUpperCase())
export const roleName = (state, role) => (known.has(role) ? text(state, `role.${role}`) : humanize(role))
export const dateOf = (state, value) => { try { return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? plainOf(createFormatters(state?.preferences ?? {}).dateTime(value)) : '' } catch { return '' } }
export const listOf = (state, roles) => plainOf(createFormatters(state?.preferences ?? {}).list(roles.map((role) => roleName(state, role))))

// Each kind's title is a pill (8.30.5). The colour only tells the kinds apart; the words carry the meaning, and the tones follow the theme.
const KIND_TONES = Object.freeze({ plan: 'info', course: 'ok', correction: 'warn', record: 'neutral', aid: 'info', paymentPlan: 'ok', housing: 'warn', appointment: 'neutral' })

const kindLine = (state, kind) => html`<li class="card stack" data-request-kind="${kind.id}">
  <h4>${statusPill({ label: m(state, `kind.${kind.id}`), tone: KIND_TONES[kind.id] ?? 'neutral' })}</h4>
  <p>${m(state, `kind.${kind.id}.desc`)}</p>
  ${button({ label: text(state, 'requests.askAbout', { kind: text(state, `kind.${kind.id}`) }), data: { action: 'ask-preset', text: text(state, `kind.${kind.id}.ask`), kind: kind.id } })}
</li>`

export const renderKinds = (state) => {
  const kinds = kindsFor(state)
  return kinds.length
    ? html`<ul class="plain grid" data-request-kinds>${kinds.map((kind) => kindLine(state, kind))}</ul>`
    : html`<p data-request-kinds="none">${m(state, 'requests.noKinds')}</p>`
}

const errorLine = (state, ui) => ui.error ? html`<p id="requests-error" role="alert"><span class="ds-pill ds-pill--danger">${m(state, `draft.error.${ui.error === 'tooLong' ? 'tooLong' : 'needText'}`, { max: NEED_MAX })}</span></p>` : ''

/** The draft the student reviews before it goes to the assistant: labelled fields, what is missing, what conflicts. */
const draftReview = (state, ui, proposals) => {
  const draft = draftFrom(ui.text, proposals, state)
  if (!draft.kind) return html`<section class="card stack" role="status" data-request-draft="unknown"><h3>${m(state, 'draft.review')}</h3><p>${m(state, 'draft.unknown')}</p>
    <div class="row">${button({ label: text(state, 'draft.edit'), data: { action: 'requests-edit' } })}</div></section>`
  const flags = [...draft.missing.map((id) => ({ id: `missing-${id}`, line: m(state, `draft.missing.${id}`) })), ...draft.conflicts.map((id) => ({ id: `conflict-${id}`, line: m(state, `draft.conflict.${id}`) }))]
  return html`<section class="card stack" role="group" aria-labelledby="requests-review-title" data-request-draft="${draft.kind.id}">
    <h3 id="requests-review-title">${m(state, 'draft.review')}</h3>
    <dl class="api-facts">
      <div><dt>${m(state, 'draft.kind')}</dt><dd>${m(state, `kind.${draft.kind.id}`)}</dd></div>
      <div><dt>${m(state, 'draft.what')}</dt><dd data-draft-what>${draft.text}</dd></div>
      <div><dt>${m(state, 'draft.effect')}</dt><dd>${m(state, `kind.${draft.kind.id}.effect`)}</dd></div>
      <div><dt>${m(state, 'draft.who')}</dt><dd>${m(state, 'draft.whoValue', { who: text(state, `kind.${draft.kind.id}.who`) })}</dd></div>
    </dl>
    <section aria-labelledby="requests-check-title" data-draft-checks><h4 id="requests-check-title">${m(state, 'draft.conflicts')}</h4>
      ${flags.length ? html`<ul>${flags.map((flag) => html`<li data-draft-flag="${flag.id}">${flag.line}</li>`)}</ul>` : html`<p>${m(state, 'draft.noConflicts')}</p>`}
      <p class="muted">${m(state, 'draft.holds')}</p></section>
    <p class="muted">${m(state, 'draft.sendHint')}</p>
    <div class="row">
      ${button({ label: text(state, 'draft.send'), kind: 'primary', data: { action: 'requests-send' } })}
      ${button({ label: text(state, 'draft.edit'), data: { action: 'requests-edit' } })}
    </div></section>`
}

const draftSection = (state, proposals) => {
  const ui = requestsUiOf(state)
  return html`<section class="stack" aria-labelledby="requests-say-title" data-request-draft-area>
    <h3 id="requests-say-title">${m(state, 'draft.title')}</h3>
    ${ui.notice?.kind === 'sent' ? html`<p role="status" data-request-notice="sent">${m(state, 'draft.sent')}</p>` : ''}
    ${ui.notice?.kind === 'refused' ? html`<p role="alert" data-request-notice="refused"><span class="ds-pill ds-pill--danger">${m(state, 'draft.error.refused', { code: ui.notice.code })}</span></p>` : ''}
    <form data-form="requests-draft" class="stack" novalidate>
      ${textField({ id: 'requests-need', name: 'need', label: m(state, 'draft.label'), value: ui.text, rows: 3, maxlength: NEED_MAX + 200, hint: m(state, 'draft.hint', { max: NEED_MAX }), hintId: 'requests-need-hint', errorId: 'requests-error' })}
      ${errorLine(state, ui)}
      <div class="row">${button({ label: text(state, 'draft.button'), kind: 'primary', type: 'submit' })}</div>
    </form>
    ${ui.drafted ? draftReview(state, ui, proposals) : ''}
  </section>`
}

/** Where a request is: sent, with whoever decides, and decided, in order, from the server's own fields. */
const timeline = (proposal, state) => {
  const status = proposal.status, sent = dateOf(state, proposal.createdAt), due = dateOf(state, proposal.expiresAt)
  const deciders = decidersOf(proposal), approvers = approversOf(proposal), when = dateOf(state, decidedAt(proposal))
  const items = [html`<li data-step="sent">${sent ? m(state, 'card.sent', { when: sent }) : m(state, 'card.sentUnknown')}</li>`]
  if (['awaiting_approval', 'drafted', 'policy_checked', 'simulated'].includes(status)) {
    items.push(html`<li data-step="with" aria-current="step">${deciders.length ? m(state, 'card.with', { who: listOf(state, deciders) }) : m(state, 'card.withUnknown')}</li>`)
    items.push(html`<li data-step="due">${due ? m(state, 'card.due', { when: due }) : m(state, 'card.dueUnknown')}</li>`)
  } else if (['approved', 'executed'].includes(status)) {
    items.push(html`<li data-step="decided">${when ? m(state, 'card.approvedOn', { when }) : m(state, 'card.approved')}${approvers.length ? html` · ${m(state, 'card.decidedBy', { who: listOf(state, approvers) })}` : ''}</li>`)
    if (status === 'executed') items.push(html`<li data-step="done">${m(state, 'card.executed')}</li>`)
  } else if (status === 'rejected') items.push(html`<li data-step="decided">${when ? m(state, 'card.rejectedOn', { when }) : m(state, 'card.rejected')}</li>`)
  else if (status === 'expired') items.push(html`<li data-step="decided">${due ? m(state, 'card.expiredOn', { when: due }) : m(state, 'card.expired')}</li>`)
  else if (status === 'withdrawn') items.push(html`<li data-step="decided">${m(state, 'card.withdrawn')}</li>`)
  return html`<ol class="plain" data-request-timeline aria-label="${text(state, 'card.timeline')}">${items}</ol>`
}

const effectBlock = (proposal, state) => {
  const notices = effectsOf(proposal)
  return html`<div data-request-effect><h5>${m(state, 'card.effect')}</h5>
    ${notices.length ? html`<ul>${notices.map((notice) => html`<li>${notice}</li>`)}</ul>` : html`<p>${m(state, 'card.effectNone')}</p>`}
    <p class="muted">${m(state, 'card.effectLimits')}</p></div>`
}

export const reasonBlock = (proposal, state) => {
  if (isOpen(proposal) && proposal.status !== 'approved') return ''
  const reason = reasonOf(proposal)
  if (reason.text) return html`<p data-request-reason>${m(state, 'card.reason')}: ${reason.text}</p>`
  return ['approved', 'rejected', 'executed'].includes(proposal.status) ? html`<p data-request-reason="open">${m(state, 'card.reasonOpen')}</p>` : ''
}

/** One of the student's own requests, with the same decision form and values the platform's other cards send. */
export const studentRequestCard = (proposal, state) => {
  const decidable = Boolean(proposal.revision && proposal.intent)
  const actions = proposal.status === 'awaiting_approval'
    ? [{ id: 'approve', label: text(state, 'card.approve'), kind: 'approve' }, { id: 'reject', label: text(state, 'card.decline'), kind: 'decline' }]
    : proposal.status === 'approved' ? [{ id: 'execute', label: text(state, 'card.executeAction'), kind: 'primary' }] : []
  return decisionCard({
    id: proposal.id, title: decisionTitle(proposal), headingLevel: 4,
    body: html`${renderDecisionHeader(proposal, state)}
      ${referenceLine(proposal, state)}
      <section aria-label="${text(state, 'card.timeline')}">${timeline(proposal, state)}${effectBlock(proposal, state)}${reasonBlock(proposal, state)}</section>
      ${button({ label: text(state, 'card.details'), data: { action: 'api-detail', id: proposal.id } })}
      ${proposal.intent && debugOn(state) ? html`<details><summary>${m(state, 'card.recordDetails')}</summary>${renderApiRecord(proposal, 0, state?.preferences)}</details>` : ''}
      ${decidable ? renderProposalReasoning(proposal, state) : ''}`,
    withForm: decidable, form: { kind: 'api-decision', data: { id: proposal.id, revision: proposal.revision }, maxlength: 2000 },
    reasonId: `reason-${proposal.id}`, reasonName: 'rationale', reasonLabel: text(state, 'card.reasonLabel'), actions,
    note: proposal.status === 'approved' ? html`<p>${m(state, 'card.executeNote')}</p>` : '',
  })
}

/**
 * The student's Home card (8.27.59). Only requests that need the student's attention are shown, in one card: a request waiting on a
 * decision (who decides and by when), an approved one the student must confirm, and a draft they started. Each opens that request.
 * With none of these, Home shows nothing: Requests is one rail entry away, which is the one place to see every request and start another.
 * If the read failed the card says so rather than claiming there is nothing; if it has not been read, nothing is claimed.
 */
const REQUESTS_RESOURCE_ID = 'proposals'
const FOLLOW_UP = { approved: 'confirm', drafted: 'finish', policy_checked: 'finish', simulated: 'finish' }
export const needsAttention = (proposals) => (Array.isArray(proposals) ? proposals : []).filter(isOpen).map((proposal) => ({ proposal, need: FOLLOW_UP[proposal.status] ?? 'decision' }))
  .sort((a, b) => Number(b.need !== 'decision') - Number(a.need !== 'decision'))

export const renderAskRequests = (data, state) => {
  const status = state?.resources?.[REQUESTS_RESOURCE_ID]?.status
  const failed = Boolean(status) && !['loaded', 'partial', 'loading'].includes(status) && !Array.isArray(data?.proposals)
  if (failed) return html`<section class="card" aria-label="${m(state, 'home.title')}" data-home-requests="unavailable"><p role="status">${m(state, 'home.unavailable')}</p></section>`
  if (!Array.isArray(data?.proposals)) return ''
  const items = needsAttention(data.proposals)
  if (!items.length) return ''
  return html`<section class="card stack" aria-labelledby="home-requests-title" data-home-requests="${items.length}">
    <h3 id="home-requests-title">${m(state, 'home.title')}</h3>
    <p>${m(state, 'home.count', { count: items.length })}</p>
    <ul class="plain">${items.map(({ proposal, need }) => {
      const deciders = decidersOf(proposal), due = dateOf(state, proposal.expiresAt)
      const line = need === 'decision'
        ? html`${deciders.length ? m(state, 'card.with', { who: listOf(state, deciders) }) : m(state, 'card.withUnknown')}${due ? html` · ${m(state, 'card.due', { when: due })}` : ''}`
        : m(state, `home.need.${need}`)
      return html`<li class="stack" data-home-request="${proposal.id}" data-need="${need}"><strong>${decisionTitle(proposal)}</strong><span>${line}</span>
        ${button({ label: m(state, 'home.open'), kind: 'quiet', data: { action: 'api-detail', id: proposal.id } })}</li>`
    })}</ul>
  </section>`
}

/** The record, policy and audit details are for support and testers: they are in the page only when the debug or UAT switch is on. */
export const debugOn = (state) => Boolean(state?.runtime?.debugMode || state?.runtime?.uatMode)

/** A short reference the student can read to support: the start of the request's id, in capitals. */
export const referenceOf = (proposal) => `R-${String(proposal?.id ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase()}`

const referenceLine = (proposal, state) => {
  const ref = referenceOf(proposal)
  return html`<p class="muted" data-request-ref>${m(state, 'list.ref')} <strong>${ref}</strong>
    ${button({ label: text(state, 'list.copy'), data: { action: 'copy-runtime-id', text: ref }, attributes: { 'aria-label': text(state, 'list.copyLabel', { ref }) } })}</p>`
}

/** Which group a request belongs to, by what the student must do: needs them, is with someone else, or is done. */
export const groupOf = (proposal) => (FOLLOW_UP[proposal?.status] ? 'needs' : proposal?.status === 'awaiting_approval' ? 'waiting' : 'done')

const statusOf = (proposal) => (['approved'].includes(proposal.status) ? 'approved' : FOLLOW_UP[proposal.status] ? 'draft' : proposal.status === 'awaiting_approval' ? 'waiting'
  : ['executed', 'rejected', 'expired', 'withdrawn'].includes(proposal.status) ? proposal.status : 'unknown')
const STATUS_TONES = Object.freeze({ approved: 'ok', draft: 'info', waiting: 'warn', executed: 'ok', rejected: 'danger', expired: 'danger', withdrawn: 'neutral', unknown: 'neutral' })

/** The one plain line that carries the next date that matters. */
const lineOf = (proposal, state) => {
  const group = groupOf(proposal)
  if (group === 'needs') return m(state, `list.line.${proposal.status === 'approved' ? 'approved' : 'draft'}`)
  if (group === 'waiting') {
    const deciders = decidersOf(proposal), due = dateOf(state, proposal.expiresAt)
    return html`${deciders.length ? m(state, 'list.with', { who: listOf(state, deciders) }) : m(state, 'list.withUnknown')} · ${due ? m(state, 'list.due', { when: due }) : m(state, 'list.dueUnknown')}`
  }
  const when = dateOf(state, decidedAt(proposal)) || (proposal.status === 'expired' ? dateOf(state, proposal.expiresAt) : '')
  if (proposal.status === 'withdrawn') return m(state, 'list.withdrawn')
  if (!when) return m(state, 'list.noDate')
  return m(state, proposal.status === 'rejected' ? 'list.declinedOn' : proposal.status === 'expired' ? 'list.expiredOn' : 'list.doneOn', { when })
}

/** One request in the list: a title, one status in words, one line, the reference and one action that opens it. */
export const requestListCard = (proposal, state) => {
  const title = decisionTitle(proposal), status = statusOf(proposal), group = groupOf(proposal)
  const label = group === 'needs' ? (proposal.status === 'approved' ? 'list.confirm' : 'list.finish') : 'list.open'
  return html`<li class="card stack" data-request="${proposal.id}" data-request-group="${group}">
    <div class="row row--between"><h3>${title}</h3>${statusPill({ label: text(state, `list.status.${status}`), tone: STATUS_TONES[status] })}</div>
    <p data-request-line>${lineOf(proposal, state)}</p>
    <div class="row row--between">${referenceLine(proposal, state)}
      ${button({ label: text(state, label), kind: group === 'needs' ? 'primary' : undefined, attributes: { 'aria-label': `${text(state, label)}: ${title}` }, data: { action: 'api-detail', id: proposal.id } })}</div>
  </li>`
}

/** The one place to start a request: a row of pills for the kinds, then the student's own words and the draft review. */
const startCard = (state, proposals) => html`<section class="card stack" aria-labelledby="requests-start-title" data-requests-start>
  <h2 id="requests-start-title">${m(state, 'list.start')}</h2>
  ${renderKindPills(state)}
  ${pillsFor(state).pills.filter((pill) => pill.kind === 'ticket').map((pill) => renderTicketForm(state, pill))}
  ${renderTicketSent(state)}
  ${draftSection(state, proposals)}
</section>`

/** The one row of pills: the college's request types (or today's governed kinds until the platform serves them), each filling the assistant box with its words. */
const renderKindPills = (state) => {
  const { source, pills } = pillsFor(state)
  if (source === 'none') return html`<p data-request-kinds="none">${m(state, 'requests.noKinds')}</p>`
  if (!pills.length) return html`<p role="status" class="notice" data-request-kinds="none-recorded">${m(state, 'list.noTypes')}</p>`
  const label = (pill) => pill.builtIn && !pill.title ? m(state, `kind.${pill.builtInId ?? pill.id}`) : pill.title
  const preset = (pill) => (pill.builtIn && !pill.text ? text(state, `kind.${pill.id}.ask`) : pill.builtInId && pill.kind === 'change' ? text(state, `kind.${pill.builtInId}.ask`) : pill.text)
  const example = pills.find((pill) => pill.kind === 'ask' && pill.text)?.text
  return html`<ul class="plain row" data-request-kinds="${source}" style="flex-wrap:wrap;gap:var(--space-2,8px)">${pills.map((pill) => html`<li data-request-kind="${pill.id}" data-request-kind-type="${pill.kind}">${button({ label: html`${label(pill)} <small class="muted" data-request-tag>· ${m(state, `list.tag.${pill.kind}`)}</small>`, data: pill.kind === 'ask' ? { action: 'ask-answer', id: pill.id } : pill.kind === 'ticket' ? { action: 'ticket-open', id: pill.id } : { action: 'ask-preset', text: preset(pill), kind: pill.builtInId ?? pill.id } })}</li>`)}</ul>
  ${source === 'college' ? html`<p class="muted" data-request-legend>${m(state, 'list.legend')}</p>${example ? html`<p class="muted" data-request-try>${m(state, 'list.tryAsk', { example })}</p>` : ''}` : ''}`
}

const GROUPS = Object.freeze(['needs', 'waiting', 'done'])

/** The whole connected Requests screen. */
export const renderRequestsScreen = (data, state) => {
  const proposals = Array.isArray(data?.proposals) ? data.proposals : []
  const by = (group) => proposals.filter((item) => groupOf(item) === group).slice().reverse()
  return html`<div class="stack" data-requests-screen="connected">
    ${startCard(state, proposals)}
    ${renderOwnTickets(data, state)}
    ${proposals.length === 0 ? html`<p data-requests-empty>${m(state, 'list.empty')}</p>` : GROUPS.map((group) => by(group).length ? html`<section class="stack" aria-labelledby="requests-${group}-title" data-requests-group="${group}">
      <h2 id="requests-${group}-title">${m(state, `list.${group}`)}</h2><ul class="plain stack">${by(group).map((item) => requestListCard(item, state))}</ul></section>` : '')}
  </div>`
}

/**
 * The answer to an ask (8.10.18), read at once from the source the college named. It names the source and when it was read; where the
 * college has not connected one, or the source has nothing, it says so and shows nothing else. Nothing here is a request or a record.
 */
const ASK_TONES = Object.freeze({ answered: 'ok', 'nothing-found': 'neutral', 'not-connected': 'warn', unavailable: 'danger' })
const ASK_LABELS = Object.freeze({ answered: 'ask.answered', 'nothing-found': 'ask.nothing', 'not-connected': 'ask.notConnected', unavailable: 'ask.unavailable' })
const ASK_BODIES = Object.freeze({ 'not-connected': 'ask.body.notConnected', 'nothing-found': 'ask.body.nothing', unavailable: 'ask.body.unavailable' })

export const renderAskAnswer = (answer, state) => {
  const outcome = Object.hasOwn(ASK_LABELS, answer?.outcome) ? answer.outcome : 'unavailable'
  const pill = pillsFor(state).pills.find((item) => item.id === answer?.typeId)
  const title = pill?.title || String(answer?.typeId ?? '')
  const when = dateOf(state, answer?.readAt)
  const facts = outcome === 'answered' && Array.isArray(answer.facts) ? answer.facts : []
  const source = String(answer?.source?.id ?? '')
  return html`<section class="card stack" role="status" data-ask-answer="${outcome}" data-ask-type="${String(answer?.typeId ?? '')}">
    <div class="row row--between"><h3>${title}</h3>${statusPill({ label: text(state, ASK_LABELS[outcome]), tone: ASK_TONES[outcome] })}</div>
    ${facts.length ? html`<dl class="api-facts">${facts.map((fact) => html`<div><dt>${fact.label}</dt><dd>${fact.text}</dd></div>`)}</dl>` : html`<p>${m(state, ASK_BODIES[outcome])}</p>`}
    ${outcome === 'answered' && answer.notice ? html`<p class="muted" data-ask-notice>${answer.notice}</p>` : ''}
    <p class="muted" data-ask-source>${source ? m(state, 'ask.source', { source }) : ''}${when ? html` · ${m(state, 'ask.read', { when })}` : ''}</p>
    ${outcome === 'answered' ? html`<p class="muted">${m(state, 'ask.noRecord')}</p>` : ''}
    <div class="row">${outcome === 'answered' || outcome === 'unavailable' ? button({ label: text(state, 'ask.again'), data: { action: 'ask-answer', id: String(answer?.typeId ?? '') } }) : ''}
      ${button({ label: text(state, 'ask.close'), data: { action: 'ask-close' } })}</div>
  </section>`
}
