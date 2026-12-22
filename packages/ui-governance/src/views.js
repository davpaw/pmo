import { createFormatters, decisionCard, html, raw, statusPill, toHtml, button } from '@highered/shared-ui'
import { pausedNote, renderTimeline, roleLabel } from '@highered/ui-kernel'
import { studioMessages } from './studio-copy.js'
import { effectOf } from './policy-assistant.js'
import { FINDING_REASON_MIN, POLICIES, REVIEW_DUE_DAYS, flaggedAt, flippedCases, policyById, reviewDueAt, suggestedFindings } from './policies.js'

const pill = ([label, tone = 'neutral']) => statusPill({ label, tone })
const DRAFT_STEPS = Object.freeze(['draft', 'simulated', 'in-review', 'approved', 'published'])
const DRAFT_INDEX = Object.freeze({ draft: 0, simulated: 1, 'in-review': 2, approved: 3, published: 4, rejected: 2 })
const DRAFT_TONE = Object.freeze({ proposed: 'info', withdrawn: 'neutral', draft: 'neutral', simulated: 'info', 'in-review': 'warn', approved: 'ok', published: 'ok', rejected: 'danger', discarded: 'neutral' })
const DIRECTION_TONE = Object.freeze({ looser: 'warn', stricter: 'info', same: 'neutral' })
const CHECK_TONE = Object.freeze({ pass: 'ok', unaffected: 'neutral', fail: 'danger', preexisting: 'warn' })
const text = (fragment) => toHtml(fragment)
// A status pill takes plain label text; a message is escaped markup, so it goes through a template to be escaped once.
const label = (fragment) => text(fragment).replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'")

const renderStepper = (draft, t) => {
  if (['proposed', 'withdrawn', 'discarded'].includes(draft.status)) return ''
  const current = DRAFT_INDEX[draft.status]
  return html`<ol class="steps" aria-label="${label(t.m('progress'))}">
    ${DRAFT_STEPS.map((step, index) => html`<li class="${index < current || draft.status === 'published' ? 'is-done' : index === current ? 'is-current' : ''}" ${index === current && draft.status !== 'published' ? raw('aria-current="step"') : ''}>
      ${index < current || draft.status === 'published' ? '✓ ' : ''}${t.m(`step.${step}`)}</li>`)}
  </ol>`
}

/** Safeguard checks and what depends on the rule: what a reviewer needs before deciding. */
const renderAssessment = (policy, draft, t) => {
  const report = draft.assessment
  if (!report) return ''
  const need = report.requalification
  const words = t.policyText(policy)
  const checkTitle = (result) => (result.id === 'guardrail' ? words.guardrailTitle : t.m(`check.${result.id}.title`))
  const checkDetail = (result) => (result.id === 'guardrail' ? (result.status === 'pass' ? t.m('check.holds', { top: t.number(result.top) }) : t.m('check.broken', { count: result.found, top: t.number(result.top) })) : t.m(`check.${result.id}.detail`))
  const steps = [
    ...(need.reopen ? [t.m('stepReopen', { count: need.reopen })] : []),
    ...(words.related.length ? [t.m('stepRelated', { count: words.related.length, names: words.related.join(', ') })] : []),
    ...(need.artifacts.length ? [t.m('stepRequalify', { count: need.artifacts.length })] : []),
  ]
  return html`<section aria-label="${label(t.m('checks'))}">
    <h3>${t.m('checks')}</h3>
    <p class="muted">${t.m('purpose', { authority: t.s(`authority.${policy.authority}`), objective: words.objective })}</p>
    <ul class="plain">
      ${report.results.map((result) => html`<li data-check="${result.id}" data-status="${result.status}"><div>${pill([label(t.m(`check.${result.status}`)), CHECK_TONE[result.status]])} <strong>${checkTitle(result)}</strong>
        <p class="muted">${checkDetail(result)}</p></div></li>`)}
    </ul>
    ${report.blocking && html`<p class="notice notice--warn" role="alert">${t.m('blocked')}</p>`}
    <h3>${t.m('depends')}</h3>
    <dl class="compare">
      <div><dt>${t.m('governs')}</dt><dd>${words.workUnits.join(', ')}</dd></div>
      <div><dt>${t.m('queues')}</dt><dd>${words.roles.join(', ')}</dd></div>
      <div><dt>${t.m('reopen')}</dt><dd>${t.m('reopenOf', { reopen: t.number(need.reopen), total: t.number(need.openTotal) })}</dd></div>
    </dl>
    ${words.artifacts.length > 0 && html`<ul>${words.artifacts.map((item) => html`<li>${item.type}: ${item.title}</li>`)}</ul>`}
    ${steps.length > 0 ? html`<ol>${steps.map((step) => html`<li>${step}</li>`)}</ol>` : html`<p class="muted">${t.m('nothingElse')}</p>`}
  </section>`
}

const reasonKey = (policy, sim) => (policy.guard ? 'guard' : policy.authority === 'statute' ? 'statute' : sim.direction === 'looser' ? 'looser' : 'stricter')

const renderSimulation = (policy, draft, t) => {
  const sim = draft.simulation
  if (!sim) return html`<p class="muted">${t.m('notSimulated')}</p>`
  return html`<h3>${t.m(`p.${policy.id}.replayTitle`, { total: t.number(sim.total) })}</h3>
    <dl class="compare">
      <div><dt>${t.m(`p.${policy.id}.now`)}</dt><dd>${t.number(sim.before)}</dd></div>
      <div><dt>${t.m(`p.${policy.id}.after`)}</dt><dd>${t.number(sim.after)}</dd></div>
      <div><dt>${t.m('differ')}</dt><dd>${t.number(sim.changed)}</dd></div>
    </dl>
    <p>${pill([label(t.m(`direction.${sim.direction}`)), DIRECTION_TONE[sim.direction]])} <span class="muted">${t.m('countsOnly')}</span></p>
    <p><strong>${t.m('needs', { count: draft.required })}</strong> ${t.m(`reason.${reasonKey(policy, sim)}`)}</p>`
}

/**
 * The plain-language effect of a draft (8.20.17): what would change if it were published, then the simulation the sentence cites. Before
 * a person has simulated the draft the same figures are shown as a preview and labelled so. Counts only, never names.
 */
const renderEffect = (policy, draft, t, state) => {
  const f = createFormatters(state.preferences)
  const effect = effectOf(policy, draft)
  const unit = `unitValue.${policy.param.unit}`
  return html`<section aria-labelledby="effect-${draft.id}" data-effect="${draft.id}" data-effect-recorded="${effect.recorded ? 'yes' : 'no'}">
    <h3 id="effect-${draft.id}">${t.m('effectHeading')}</h3>
    <p>${t.m(`p.${policy.id}.effect`, { from: t.s(unit, { value: effect.from }), to: t.s(unit, { value: effect.to }), total: t.number(effect.total), before: t.number(effect.before), after: t.number(effect.after), changed: effect.changed })}</p>
    <p class="notice">${effect.recorded ? t.m('effectCited', { total: t.number(effect.total), date: effect.at ? label(f.date(effect.at)) : t.s('rvNoDate') }) : t.m('effectPreview')}</p>
  </section>`
}

const renderDraftActions = (state, draft, policy, { author, reviewer }, t) => {
  if (author && draft.status === 'proposed') {
    return html`<p class="notice" data-proposal-waiting="${draft.id}">${t.m('proposalWaiting')}</p><div class="row">
      ${button({ label: label(t.m('takeProposal')), kind: 'primary', data: { action: 'adopt-proposal', id: draft.id } })}
      ${button({ label: label(t.m('putAside')), data: { action: 'withdraw-proposal', id: draft.id } })}</div>`
  }
  const reviewed = draft.approvals.some((entry) => entry.role === state.role)
  const words = t.policyText(policy)
  if (author && ['draft', 'simulated'].includes(draft.status)) {
    return html`<form class="fields" data-form="draft-value" data-id="${draft.id}">
        <div class="field"><label for="val-${draft.id}">${t.m(`saveLabel.${policy.param.unit}`, { label: words.label, min: t.number(policy.param.min), max: policy.param.max })}</label>
          <input id="val-${draft.id}" name="value" type="number" inputmode="numeric" step="1" min="${policy.param.min}" max="${policy.param.max}" value="${draft.newValue}" required /></div>
        ${button({ label: label(t.m('save')), type: 'submit' })}
      </form>
      <div class="row">
        ${button({ label: label(t.m(draft.status === 'draft' ? 'run' : 'again')), kind: draft.status === 'draft' ? 'primary' : 'secondary', data: { action: 'simulate-draft', id: draft.id } })}
        ${draft.status === 'simulated' && !draft.assessment?.blocking ? html`${button({ label: label(t.m('submit')), kind: 'primary', data: { action: 'submit-draft', id: draft.id } })}` : html`<span class="muted">${t.m(draft.assessment?.blocking ? 'fixBlocked' : 'runFirst')}</span>`}
      </div>`
  }
  if (author && draft.status === 'in-review') {
    return html`<p class="notice">${t.m('waiting', { count: draft.required - draft.approvals.length })}</p>`
  }
  if (author && draft.status === 'approved') {
    return html`<div class="row">${button({ label: label(t.m('publish', { n: t.number(state.policies.find((entry) => entry.id === draft.policyId).version + 1) })), kind: 'primary', data: { action: 'publish-draft', id: draft.id } })}</div>`
  }
  if (reviewer && draft.status === 'in-review' && reviewed) {
    return html`<p class="notice">${t.m('recorded', { count: draft.required - draft.approvals.length })}</p>`
  }
  return ''
}

/** What the assistant answered to the last request: the proposal it made, or the reason it refused. Never the author's words. */
const renderAssistantResult = (state, t) => {
  const result = state.assistantResult
  if (!result) return ''
  if (result.outcome === 'proposed') return html`<p role="status" data-assistant="proposed">${t.m('assistProposedNote')}</p>`
  const policy = result.policyId ? policyById(result.policyId) : null
  const cue = result.cue ? t.s(`cue.${result.cue}`) : ''
  return html`<div class="notice notice--warn" role="alert" data-assistant="refused" data-reason="${result.code}"><p><strong>${t.m('assistRefusedHeading')}</strong></p>
    <p>${t.m(`refuse.${result.code}`, { cue, min: policy ? t.number(policy.param.min) : '', max: policy ? t.number(policy.param.max) : '' })}</p>
    <p class="muted">${t.m('assistRefusedNote')}</p></div>`
}

const findingTitle = (id, t) => {
  const finding = suggestedFindings().find((entry) => entry.id === id)
  if (!finding) return id
  return label(finding.kind === 'conflict' ? t.m('fndConflictTitle') : t.m('fndNoSourceTitle', { name: t.policyText(finding.policies[0]).name }))
}
const renderDraft = (state, draft, can, t) => {
  const policy = policyById(draft.policyId)
  const words = t.policyText(policy)
  const reviewing = can.reviewer && draft.status === 'in-review' && !draft.approvals.some((entry) => entry.role === state.role) && !can.author
  return decisionCard({
    id: `draft-${draft.id}`, title: t.m(`draftTitle.${policy.param.unit}`, { name: words.name, from: t.number(draft.currentValue), to: draft.newValue }), headingLevel: 3,
    status: { label: label(t.m(`step.${draft.status}`)), tone: DRAFT_TONE[draft.status] },
    body: html`${renderStepper(draft, t)}
    ${draft.origin === 'assistant' && html`<p class="notice" data-origin="assistant">${pill([label(t.m('proposedBadge')), 'info'])} ${t.m('proposalNote', { words: draft.statedChange })}</p>`}
    ${renderEffect(policy, draft, t, state)}
    ${draft.findingId && html`<p class="notice" data-from-finding="${draft.findingId}">${t.m('fndFromFinding', { title: findingTitle(draft.findingId, t) })}</p>`}
    ${renderSimulation(policy, draft, t)}
    ${renderAssessment(policy, draft, t)}
    ${draft.approvals.length > 0 && html`<h3>${t.m('reviews')}</h3><ul>${draft.approvals.map((entry) => html`<li>${entry.by} (${roleLabel(entry.role)}): ${entry.note}</li>`)}</ul>`}
    ${draft.rejection && html`<p class="notice notice--warn">${t.m('rejectedBy', { by: draft.rejection.by, note: draft.rejection.note })}</p>`}
    ${reviewing ? '' : renderDraftActions(state, draft, policy, can, t)}
    <details><summary>${t.m('history')}</summary>${renderTimeline(draft.timeline, state.preferences)}</details>`,
    withForm: reviewing, form: { kind: 'review', data: { id: draft.id }, maxlength: 500 },
    reasonId: `note-${draft.id}`, reasonName: 'note', reasonLabel: label(t.m('reasonLabel')),
    actions: [{ id: 'approve', label: label(t.m('approve')), kind: 'approve' }, { id: 'reject', label: label(t.m('reject')), kind: 'decline' }],
  })
}

/** The label that says, before anything else, that this screen shows sample data and publishes nothing. */
export const renderStudioBanner = (state) => {
  const t = studioMessages(state.preferences)
  return html`<p role="status" data-source="synthetic">${t.m('banner')} <span class="muted">${t.m('bannerDetail')}</span></p>`
}

/** Fixture history plus any version this session published, newest first. */
const changesOf = (policy, state) => {
  const published = state.drafts
    .filter((draft) => draft.policyId === policy.id && draft.status === 'published')
    .map((draft) => ({ at: draft.timeline.at(-1).at, version: draft.baseVersion + 1, from: draft.currentValue, to: draft.newValue, by: 'author' }))
  return [...published.reverse(), ...policy.changes].slice(0, 2)
}

export const renderStudio = (state, meta) => {
  const t = studioMessages(state.preferences)
  const f = createFormatters(state.preferences)
  const grants = meta.grants[state.role] || []
  const can = { author: grants.includes('policy.author'), reviewer: grants.includes('policy.review') }
  const { author } = can
  const open = (policyId) => state.drafts.some((draft) => draft.policyId === policyId && ['proposed', 'draft', 'simulated', 'in-review', 'approved'].includes(draft.status))
  const sorted = state.drafts.slice().reverse()
  const needsReview = state.drafts.filter((draft) => draft.status === 'in-review' && !draft.approvals.some((entry) => entry.role === state.role)).length
  return html`<div class="stack">
    <header class="page-head"><div><h1>${t.m('title')}</h1>
      <p class="muted">${author ? t.m('subAuthor') : t.m('subReviewer', { count: t.number(needsReview) })}</p></div></header>
    ${pausedNote(state)}
    <section class="card" aria-labelledby="pol-title">
      <h2 id="pol-title">${t.m('inForce')}</h2>
      <ul class="plain">
        ${POLICIES.map((policy) => {
          const current = state.policies.find((entry) => entry.id === policy.id)
          const words = t.policyText(policy)
          const changes = changesOf(policy, state)
          return html`<li class="reco">
            <div><strong>${words.name}</strong> ${policy.guard && statusPill({ label: label(t.m('guard')), tone: 'warn' })} ${statusPill({ label: label(t.m('version', { n: t.number(current.version) })) })}
              <p class="muted">${words.summary}</p>
              ${policy.guard && html`<p class="muted">${t.m('guardGloss')}</p>`}
              <p class="muted">${t.m('authorityLine', { authority: t.s(`authority.${policy.authority}`), objective: words.objective })}</p>
              <p>${t.m(`value.${policy.param.unit}`, { label: words.label, value: current.value })}</p>
              <p class="muted">${t.m('ownerSince', { owner: words.owner, date: label(f.date(changes[0]?.at || policy.effectiveFrom)) })}</p>
              <div data-preview="${policy.id}"><p class="muted">${t.m(`p.${policy.id}.preview`, { count: t.number(flaggedAt(policy, current.value)), total: t.number(policy.cases.length) })}</p></div>
              ${changes.length ? changes.map((change) => html`<p class="muted">${change.from === undefined ? t.m('created', { date: label(f.date(change.at)), by: t.s(`by.${change.by}`), to: change.to, version: t.number(change.version) }) : t.m('changed', { date: label(f.date(change.at)), by: t.s(`by.${change.by}`), from: change.from, to: change.to, version: t.number(change.version) })}</p>`) : html`<p class="muted">${t.m('noChanges')}</p>`}
              </div>
            ${author && !open(policy.id) && html`<form class="fields" data-form="new-draft" data-id="${policy.id}">
              <div class="field"><label for="new-${policy.id}">${t.m('newValue', { min: t.number(policy.param.min), max: t.number(policy.param.max) })}</label>
                <input id="new-${policy.id}" name="value" type="number" inputmode="numeric" step="1" min="${policy.param.min}" max="${policy.param.max}" value="${current.value}" required /></div>
              ${button({ label: label(t.m('startDraft')), type: 'submit' })}</form>`}
            ${open(policy.id) && statusPill({ label: label(t.m('draftOpen')), tone: 'info' })}
          </li>`
        })}
      </ul>
    </section>
    ${author && html`<section class="card" aria-labelledby="words-title">
      <h2 id="words-title">${t.m('wordsHeading')}</h2>
      <form class="fields" data-form="propose-draft">
        <div class="field"><label for="words-input">${t.m('wordsLabel')}</label>
          <input id="words-input" name="words" type="text" maxlength="300" required aria-describedby="words-hint" autocomplete="off" />
          <p class="muted" id="words-hint">${t.m('wordsHint')}</p></div>
        ${button({ label: label(t.m('wordsButton')), type: 'submit' })}
      </form>
      ${renderAssistantResult(state, t)}
    </section>`}
    <section aria-labelledby="draft-list-title" class="stack">
      <h2 id="draft-list-title">${t.m('draftsHeading')}</h2>
      ${sorted.length ? sorted.map((draft) => renderDraft(state, draft, can, t)) : html`<section class="card"><p class="muted">${author ? t.m('noDraftsAuthor') : t.m('noDraftsReviewer')}</p></section>`}
    </section>
  </div>`
}

/**
 * The My drafts tab of the standalone studio (8.20.6): the drafts this role wrote, each with its current and proposed value, state,
 * last change and the review it needs. It only links to the studio; nothing here sends a draft for review or publishes it.
 */
export const renderStudioDrafts = (state, meta) => {
  const t = studioMessages(state.preferences)
  const f = createFormatters(state.preferences)
  const grants = meta.grants[state.role] || []
  const author = grants.includes('policy.author')
  const everything = state.drafts.filter((draft) => draft.authorRole === state.role).slice().reverse()
  const mine = everything.filter((draft) => draft.status !== 'discarded')
  const discarded = everything.filter((draft) => draft.status === 'discarded')
  const showDiscarded = state.showDiscarded === true
  const openFor = (policyId) => state.drafts.some((draft) => draft.policyId === policyId && ['proposed', 'draft', 'simulated', 'in-review', 'approved'].includes(draft.status))
  // Discard and duplicate are the author's own, and only where the lifecycle allows them (8.20.19).
  const tidy = (draft) => {
    if (!author || ['proposed', 'withdrawn'].includes(draft.status)) return ''
    const canDuplicate = !openFor(draft.policyId)
    return html`${['draft', 'simulated', 'rejected'].includes(draft.status) ? html`<form class="fields" data-form="discard-draft" data-id="${draft.id}">
        <div class="field"><label for="dc-${draft.id}">${t.m('dcReason')}</label><input id="dc-${draft.id}" name="reason" type="text" maxlength="500" autocomplete="off" /></div>
        ${button({ label: label(t.m('dcDiscard')), type: 'submit' })}
      </form><p class="muted">${t.m('dcDiscardNote')}</p>` : ''}
      ${draft.status === 'in-review' ? html`<p class="muted">${t.m('dcInReview')}</p>` : ''}
      ${canDuplicate ? html`<div class="row">${button({ label: label(t.m('dcDuplicate')), data: { action: 'duplicate-draft', id: draft.id } })}</div><p class="muted">${t.m('dcDuplicateNote')}</p>`
        : ['rejected', 'discarded'].includes(draft.status) ? html`<p class="muted">${t.m('dcDuplicateBlocked')}</p>` : ''}`
  }
  const card = (draft) => {
    const policy = policyById(draft.policyId)
    const words = t.policyText(policy)
    const unit = `unitValue.${policy.param.unit}`
    const last = draft.timeline.at(-1)?.at
    return html`<article class="card" data-draft="${draft.id}" aria-labelledby="mine-${draft.id}">
      <div class="row row--between"><h2 id="mine-${draft.id}">${t.m(`draftTitle.${policy.param.unit}`, { name: words.name, from: t.number(draft.currentValue), to: draft.newValue })}</h2>
        <span>${pill([label(t.m(`step.${draft.status}`)), DRAFT_TONE[draft.status]])} ${pill([label(t.m('draftSample')), 'neutral'])}</span></div>
      <p class="muted">${words.label}</p>
      ${draft.status === 'discarded' ? html`<p data-discarded-at="${draft.discardedAt || ''}">${t.m('dcDiscardedOn', { date: label(f.dateTime(draft.discardedAt || last)) })}</p>` : ''}
      ${draft.duplicatedFrom ? html`<p data-duplicated-from="${draft.duplicatedFrom}">${t.m('dcFrom')}</p>` : ''}
      ${draft.findingId ? html`<p data-from-finding="${draft.findingId}">${t.m('fndFromFinding', { title: findingTitle(draft.findingId, t) })}</p><div class="row">${button({ label: label(t.m('fndSeeFinding')), data: { action: 'navigate', route: 'policy-findings' } })}</div>` : ''}
      <dl class="compare">
        <div><dt>${t.m('valueNow')}</dt><dd>${t.m(unit, { value: draft.currentValue })}</dd></div>
        <div><dt>${t.m('valueProposed')}</dt><dd>${t.m(unit, { value: draft.newValue })}</dd></div>
        ${last ? html`<div><dt>${t.m('lastChange')}</dt><dd>${f.dateTime(last)}</dd></div>` : ''}
      </dl>
      ${renderStepper(draft, t)}
      ${draft.origin === 'assistant' && html`<p data-origin="assistant">${pill([label(t.m('proposedBadge')), 'info'])} ${draft.status === 'proposed' ? t.m('proposalWaiting') : ''}</p>`}
      ${['withdrawn', 'discarded'].includes(draft.status) ? '' : renderEffect(policy, draft, t, state)}
      <h3>${t.m('reviewersHeading')}</h3>
      <p>${draft.required ? html`<strong>${t.m('needs', { count: draft.required })}</strong> ${t.m('reviewProgress', { done: t.number(draft.approvals.length), count: t.number(draft.required) })}` : t.m('reviewersUnknown')}</p>
      <p class="muted">${t.m('reviewerRule')}</p>
      ${draft.rejection && html`<p class="notice notice--warn">${t.m('rejectedBy', { by: draft.rejection.by, note: draft.rejection.note })}</p>`}
      ${draft.changeRequest && ['draft', 'simulated'].includes(draft.status) && html`<p class="notice notice--warn">${t.m('rvChangesBy', { by: draft.changeRequest.by, note: draft.changeRequest.note })}</p>`}
      <div class="row">${button({ label: label(t.m('openDraft')), kind: 'primary', data: { action: 'navigate', route: 'studio' } })}</div>
      <p class="muted">${t.m('openDraftNote')}</p>
      ${tidy(draft)}
    </article>`
  }
  return html`<div class="stack">
    <header class="page-head"><div><h1>${t.m('draftsPageTitle')}</h1><p class="muted">${t.m('draftsPageSub')}</p></div></header>
    ${pausedNote(state)}
    <section class="stack" data-sample="synthetic" aria-label="${label(t.m('draftSample'))}">
      <p class="muted">${t.m('draftSampleNote')}</p>
      ${mine.length ? html`<p role="status"><strong>${t.m('draftsCount', { count: mine.length })}</strong></p>${mine.map(card)}`
        : discarded.length ? html`<section class="card"><p>${t.m('dcOnlyDiscarded')}</p></section>`
        : html`<section class="card"><p>${author ? t.m('draftsEmpty') : t.m('draftsEmptyReviewer')}</p>
          <div class="row">${button({ label: label(t.m('startNew')), kind: 'primary', data: { action: 'navigate', route: 'studio' } })}</div></section>`}
      ${discarded.length ? html`<div class="row">${button({ label: label(showDiscarded ? t.m('dcHide') : t.m('dcShow', { count: discarded.length })), data: { action: 'discarded-toggle', show: showDiscarded ? 'no' : 'yes' }, attributes: { 'aria-expanded': String(showDiscarded) } })}</div>` : ''}
      ${discarded.length && showDiscarded ? html`<section class="stack" data-discarded-list aria-label="${label(t.m('dcDiscardedList'))}"><h2>${t.m('dcDiscardedList')}</h2>${discarded.map(card)}</section>` : ''}
    </section>
  </div>`
}

/**
 * The Findings tab of the standalone studio (8.20.7, 8.20.16): possible gaps and conflicts the assistant proposes by comparing the
 * sample policies. Every finding is a suggestion marked not assessed and names the policies compared; nothing here states compliance,
 * and a framework tag is never shown as coverage. A policy owner confirms or dismisses a finding with a required reason; the decision
 * keeps who and when. A dismissed finding stays in the decided list and can be reopened; a confirmed one starts a draft that links back.
 */
const SEVERITY_TONE = Object.freeze({ warning: 'warn', info: 'info' })
const OPEN_DRAFT = Object.freeze(['proposed', 'draft', 'simulated', 'in-review', 'approved'])
const suggestFindings = (t) => suggestedFindings().map((finding) => {
  if (finding.kind === 'conflict') {
    const [first, second] = finding.policies
    return { ...finding, title: t.m('fndConflictTitle'), detail: t.m('fndConflictDetail', { first: t.policyText(first).name, firstValue: t.s('unitValue.credits', { value: first.param.value }), second: t.policyText(second).name, secondValue: t.s('unitValue.credits', { value: second.param.value }) }) }
  }
  const [policy] = finding.policies
  return { ...finding, title: t.m('fndNoSourceTitle', { name: t.policyText(policy).name }), detail: t.m('fndNoSourceDetail') }
})
export const renderStudioFindings = (state, meta) => {
  const t = studioMessages(state.preferences)
  const f = createFormatters(state.preferences)
  const owner = Boolean(meta) && (meta.grants[state.role] || []).includes('policy.author')
  const found = suggestFindings(t)
  const decisions = state.findingDecisions || []
  const decisionOf = (id) => decisions.find((entry) => entry.id === id)
  const names = (finding) => finding.policies.map((policy) => t.policyText(policy).name).join(', ')
  const draftForm = (finding, policy) => {
    const current = state.policies.find((entry) => entry.id === policy.id)
    const other = finding.policies.find((entry) => entry.id !== policy.id)
    const suggested = other ? state.policies.find((entry) => entry.id === other.id).value : current.value
    const name = t.policyText(policy).name
    if (state.drafts.some((draft) => draft.policyId === policy.id && OPEN_DRAFT.includes(draft.status))) return html`<p>${name}: ${pill([label(t.m('draftOpen')), 'info'])}</p>`
    return html`<form class="fields" data-form="finding-draft" data-id="${finding.id}" data-policy="${policy.id}">
      <div class="field"><label for="fd-${finding.id}-${policy.id}">${t.m('fndDraftValue', { name })}</label>
        <input id="fd-${finding.id}-${policy.id}" name="value" type="number" inputmode="numeric" step="1" min="${policy.param.min}" max="${policy.param.max}" value="${suggested}" required /></div>
      ${button({ label: label(t.m('fndDraftFor', { name })), type: 'submit' })}</form>`
  }
  const decisionArea = (finding, decision) => {
    const linked = state.drafts.find((draft) => draft.findingId === finding.id)
    if (!decision) {
      return owner
        ? html`<form class="fields" data-form="finding-decision" data-id="${finding.id}">
            <div class="field"><label for="fr-${finding.id}">${t.m('fndReason')}</label>
              <textarea id="fr-${finding.id}" name="reason" rows="2" required minlength="${FINDING_REASON_MIN}" maxlength="500" aria-describedby="frh-${finding.id}"></textarea>
              <p class="muted" id="frh-${finding.id}">${t.m('fndReasonHint', { count: t.number(FINDING_REASON_MIN) })}</p></div>
            <div class="row">${button({ label: label(t.m('fndConfirmButton')), type: 'submit', name: 'decision', value: 'confirm', kind: 'primary' })}${button({ label: label(t.m('fndDismissButton')), type: 'submit', name: 'decision', value: 'dismiss' })}</div></form>`
        : html`<p class="muted" data-reader-note>${t.m('fndReaderNote')}</p>`
    }
    return html`<h3>${t.m('fndDecisionHeading')}</h3>
      <p data-decision="${decision.outcome}">${pill([label(t.m(`fnd.${decision.outcome}`)), decision.outcome === 'confirmed' ? 'ok' : 'neutral'])} ${t.m('fndDecidedBy', { by: decision.by, date: label(f.dateTime(decision.at)) })}</p>
      <p>${t.m('fndReasonLine', { reason: decision.reason })}</p>
      ${decision.outcome === 'confirmed' ? (linked
        ? html`<p>${t.m('fndDraftStarted', { name: t.policyText(policyById(linked.policyId)).name, status: t.s(`step.${linked.status}`) })}</p><div class="row">${button({ label: label(t.m('fndOpenDrafts')), data: { action: 'navigate', route: 'policy-drafts' } })}</div>`
        : owner ? html`<h3>${t.m('fndStartHeading')}</h3><p class="muted">${t.m('fndStartNote')}</p>${finding.policies.map((policy) => draftForm(finding, policy))}` : '') : ''}
      ${owner && !linked ? html`<div class="row">${button({ label: label(t.m('fndReopen')), data: { action: 'finding-reopen', id: finding.id } })}</div><p class="muted">${t.m('fndReopenNote')}</p>` : ''}`
  }
  const card = (finding) => {
    const decision = decisionOf(finding.id)
    const drafted = state.drafts.filter((draft) => finding.policies.some((policy) => policy.id === draft.policyId))
    return html`<article class="card" data-finding="${finding.id}" data-decided="${decision ? decision.outcome : 'open'}" aria-labelledby="find-${finding.id}">
      <div class="row row--between"><h3 id="find-${finding.id}">${finding.title}</h3>
        <span>${pill([label(t.m(`fndSev.${finding.severity}`)), SEVERITY_TONE[finding.severity]])} ${pill([label(t.m('fndSuggested')), 'neutral'])}</span></div>
      <p>${finding.detail}</p>
      <p data-origin="assistant">${t.m('fndAssistant', { policies: names(finding) })}</p>
      <dl class="compare">
        <div><dt>${t.m('fndSeverity')}</dt><dd>${t.m(`fndSev.${finding.severity}`)}</dd></div>
        <div><dt>${t.m('fndCompared')}</dt><dd>${names(finding)}</dd></div>
        <div><dt>${t.m('fndRule')}</dt><dd>${finding.policies.map((policy) => t.policyText(policy).label).join(', ')}</dd></div>
        <div><dt>${t.m('fndSource')}</dt><dd>${finding.kind === 'source' ? t.m('fndSourceNone') : finding.policies.map((policy) => t.s(`authority.${policy.authority}`)).join('; ')}</dd></div>
        <div><dt>${t.m('fndFramework')}</dt><dd>${t.m('fndFrameworkNone')}</dd></div>
        <div><dt>${t.m('fndAssessed')}</dt><dd>${t.m('fndAssessedNone')}</dd></div>
      </dl>
      <h3>${t.m('fndDraft')}</h3>
      ${drafted.length ? html`<ul class="plain">${drafted.map((draft) => html`<li>${t.m('fndDraftLine', { name: t.policyText(policyById(draft.policyId)).name, status: t.s(`step.${draft.status}`) })}</li>`)}</ul>` : html`<p class="muted">${t.m('fndDraftNone')}</p>`}
      <div class="row">${button({ label: label(t.m('fndOpenPolicy')), data: { action: 'navigate', route: 'studio' } })}${drafted.length ? button({ label: label(t.m('fndOpenDrafts')), data: { action: 'navigate', route: 'policy-drafts' } }) : ''}</div>
      <p class="muted">${t.m('fndLinkNote')}</p>
      ${decisionArea(finding, decision)}
    </article>`
  }
  const open = found.filter((finding) => !decisionOf(finding.id))
  const decided = found.filter((finding) => decisionOf(finding.id))
  return html`<div class="stack">
    <header class="page-head"><div><h1>${t.m('fndTitle')}</h1><p class="muted">${t.m('fndSub')}</p></div></header>
    ${pausedNote(state)}
    <section class="stack" data-sample="synthetic" aria-label="${label(t.m('fndSuggested'))}">
      <p role="status" data-assessment="none">${t.m('fndNotAssessed')}</p>
      ${found.length ? html`<p><strong>${t.m('fndCount', { count: found.length })}</strong></p>` : html`<section class="card"><p>${t.m('fndNone')}</p></section>`}
      <section class="stack" aria-labelledby="fnd-open-title" data-findings="open">
        <h2 id="fnd-open-title">${t.m('fndOpenHeading', { count: open.length })}</h2>
        ${open.length ? open.map(card) : html`<section class="card"><p class="muted">${t.m('fndOpenNone')}</p></section>`}
      </section>
      <section class="stack" aria-labelledby="fnd-decided-title" data-findings="decided">
        <h2 id="fnd-decided-title">${t.m('fndDecidedHeading', { count: decided.length })}</h2>
        ${decided.length ? decided.map(card) : html`<section class="card"><p class="muted">${t.m('fndDecidedNone')}</p></section>`}
      </section>
      <p class="muted">${t.m('fndConfirm')}</p>
    </section>
  </div>`
}

/**
 * The History tab of the standalone studio (8.20.8): every published version of each sample policy with when, who, why and what it
 * changed, two versions side by side, the policies as they stood on an earlier date, and a rollback that is only ever a new draft.
 * It reads; nothing here edits a past version. Reviewer notes written in this session are shown as the reason.
 */
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const versionsOf = (policy, state) => {
  const sample = policy.changes.map((change) => ({ version: change.version, at: change.at, by: change.by, from: change.from, to: change.to, reviewers: change.reviewers ?? 1, reasonKey: `hr.${policy.id}.${change.version}` }))
  const session = state.drafts
    .filter((draft) => draft.policyId === policy.id && draft.status === 'published')
    .map((draft) => ({ version: draft.baseVersion + 1, at: draft.timeline.at(-1).at, by: 'author', from: draft.currentValue, to: draft.newValue, reviewers: draft.approvals.length, reason: draft.approvals.map((approval) => approval.note).filter(Boolean).join(' / ') }))
  return [...session, ...sample].sort((a, b) => b.version - a.version)
}
const replayDiffers = (policy, from, to) => policy.cases.filter((entry) => (entry > from) !== (entry > to)).length
export const renderStudioHistory = (state, meta) => {
  const t = studioMessages(state.preferences)
  const f = createFormatters(state.preferences)
  const author = (meta.grants[state.role] || []).includes('policy.author')
  const at = ISO_DAY.test(state.historyAt || '') ? state.historyAt : ''
  const asOf = at ? label(f.date(at)) : t.s('histAsOfNow')
  const reasonOf = (version) => (version.reasonKey ? t.m(version.reasonKey) : version.reason || t.m('histReasonNone'))
  const card = (policy) => {
    const words = t.policyText(policy)
    const unit = `unitValue.${policy.param.unit}`
    const versions = versionsOf(policy, state)
    const shown = at ? versions.filter((version) => String(version.at).slice(0, 10) <= at) : versions
    const inForce = shown[0]
    const previous = shown[1]
    // Any two versions can be compared (8.20.22); with no choice made the comparison is the one in force against the one before it.
    const picked = state.historyCompare?.[policy.id]
    const pick = (number) => versions.find((version) => version.version === number)
    const [older, newer] = [pick(picked?.a) || previous, pick(picked?.b) || inForce].sort((x, y) => (x && y ? x.version - y.version : 0))
    const valueOf = (version) => t.m(unit, { value: version.to })
    const row = (version) => html`<li data-version="${version.version}" ${version === inForce ? raw('aria-current="true"') : ''}>
      <h4>${t.m('histVersion', { version: t.number(version.version) })} ${version === inForce ? pill([label(t.m(at ? 'histInForceThen' : 'histCurrentTag')), 'ok']) : ''}</h4>
      <dl class="compare">
        <div><dt>${t.m('histValue')}</dt><dd>${version.from === undefined ? valueOf(version) : t.m('histValueChange', { from: t.s(unit, { value: version.from }), to: t.s(unit, { value: version.to }) })}</dd></div>
        <div><dt>${t.m('histPublished')}</dt><dd>${f.date(version.at)}</dd></div>
        <div><dt>${t.m('histAuthor')}</dt><dd>${t.m(`by.${version.by}`)}</dd></div>
        <div><dt>${t.m('histReviewers')}</dt><dd>${t.m('histReviewerCount', { count: version.reviewers })}</dd></div>
        <div><dt>${t.m('histReason')}</dt><dd>${reasonOf(version)}</dd></div>
        <div><dt>${t.m('histEffect')}</dt><dd>${version.from === undefined ? t.m('histEffectFirst') : html`${t.m('histEffectCases', { count: replayDiffers(policy, version.from, version.to), total: policy.cases.length })} <span class="muted">${t.m('histEffectNote')}</span>`}</dd></div>
      </dl></li>`
    const same = (a, b) => (a === b ? t.m('histSame') : t.m('histChanged'))
    const compare = newer && older && newer !== older
      ? html`<div class="table-wrap"><table class="data"><caption>${t.m('histCompareCaption', { older: t.number(older.version), newer: t.number(newer.version) })}</caption>
          <thead><tr><th scope="col">${t.m('histField')}</th><th scope="col">${t.m('histVersion', { version: t.number(older.version) })}</th><th scope="col">${t.m('histVersion', { version: t.number(newer.version) })}</th><th scope="col">${t.m('histChanged')}</th></tr></thead>
          <tbody>
            <tr><th scope="row">${words.label}</th><td>${valueOf(older)}</td><td>${valueOf(newer)}</td><td>${same(older.to, newer.to)}</td></tr>
            <tr><th scope="row">${t.m('histPublished')}</th><td>${f.date(older.at)}</td><td>${f.date(newer.at)}</td><td>${same(older.at, newer.at)}</td></tr>
            <tr><th scope="row">${t.m('histAuthor')}</th><td>${t.m(`by.${older.by}`)}</td><td>${t.m(`by.${newer.by}`)}</td><td>${same(older.by, newer.by)}</td></tr>
            <tr><th scope="row">${t.m('histReviewers')}</th><td>${t.m('histReviewerCount', { count: older.reviewers })}</td><td>${t.m('histReviewerCount', { count: newer.reviewers })}</td><td>${same(older.reviewers, newer.reviewers)}</td></tr>
            <tr><th scope="row">${t.m('histReason')}</th><td>${reasonOf(older)}</td><td>${reasonOf(newer)}</td><td>${same(older.reasonKey || older.reason || '', newer.reasonKey || newer.reason || '')}</td></tr>
          </tbody></table></div>`
      : html`<p class="muted">${t.m(versions.length > 1 ? 'histCompareSame' : 'histCompareOne')}</p>`
    const rollback = previous && !at
      ? html`${author ? html`<div class="row">${button({ label: label(t.m('histRollback', { version: t.number(previous.version) })), data: { action: 'rollback-draft', id: policy.id, value: previous.to } })}</div>` : html`<p class="muted">${t.m('histRollbackReader')}</p>`}<p class="muted">${t.m('histRollbackNote')}</p>`
      : ''
    return html`<article class="card" data-history="${policy.id}" aria-labelledby="hist-${policy.id}">
      <div class="row row--between"><h2 id="hist-${policy.id}">${words.name}</h2>${pill([label(t.m('histCount', { count: versions.length })), 'neutral'])}</div>
      <p class="muted">${words.label}</p>
      <p data-in-force="${policy.id}">${inForce ? t.m(at ? 'histAtActive' : 'histNow', { date: asOf, version: t.number(inForce.version), value: t.s(unit, { value: inForce.to }) }) : t.m('histAtNone', { date: asOf })}</p>
      <h3>${t.m('histVersions')}</h3>
      <ol class="plain">${shown.map(row)}</ol>
      <h3>${t.m('histCompare')}</h3>
      ${versions.length > 1 ? html`<form class="fields" data-form="history-compare" data-id="${policy.id}">
        <div class="field"><label for="hist-a-${policy.id}">${t.m('hcCompareEarlier')}</label><select id="hist-a-${policy.id}" name="a">${versions.map((version) => html`<option value="${version.version}" ${version === older ? raw('selected') : ''}>${t.m('histVersion', { version: t.number(version.version) })}</option>`)}</select></div>
        <div class="field"><label for="hist-b-${policy.id}">${t.m('hcCompareLater')}</label><select id="hist-b-${policy.id}" name="b">${versions.map((version) => html`<option value="${version.version}" ${version === newer ? raw('selected') : ''}>${t.m('histVersion', { version: t.number(version.version) })}</option>`)}</select></div>
        <div class="row">${button({ label: label(t.m('hcCompareShow')), type: 'submit' })}</div></form>` : ''}
      ${compare}
      ${rollback}
    </article>`
  }
  return html`<div class="stack">
    <header class="page-head"><div><h1>${t.m('histTitle')}</h1><p class="muted">${t.m('histSub')}</p></div></header>
    ${pausedNote(state)}
    <section class="stack" data-sample="synthetic" aria-label="${label(t.m('draftSample'))}">
      <p class="muted">${t.m('histSampleNote')}</p>
      <p role="status" data-as-of="${at || 'current'}"><strong>${t.m('histAsOf')}:</strong> ${asOf}</p>
      <form class="fields" data-form="history-at">
        <div class="field"><label for="history-at">${t.m('histAtLabel')}</label><input id="history-at" name="at" type="date" value="${at}" required /></div>
        <div class="row">${button({ label: label(t.m('histAtShow')), type: 'submit', kind: 'primary' })}${at ? button({ label: label(t.m('histAtClear')), data: { action: 'history-at-clear' } }) : ''}</div>
      </form>
      ${POLICIES.map(card)}
    </section>
  </div>`
}

/**
 * The Policy library tab of the standalone studio (8.20.9): the sample policies with the same filters as the connected view, the open
 * filters listed, and distinct policies counted apart from versions. Group totals are never added together because one policy can sit in
 * several groups. Missing values say so. It reads; opening the studio or a draft is left to the person.
 */
export const LIBRARY_FILTERS = Object.freeze(['search', 'groupBy', 'workspace', 'module', 'category', 'organization', 'jurisdiction', 'framework', 'duration', 'state', 'owner', 'at'])
const LIBRARY_FACETS = Object.freeze(['workspace', 'module', 'category', 'organization', 'jurisdiction', 'framework'])
const LIBRARY_STATES = Object.freeze(['active', 'scheduled', 'expired', 'superseded'])
const facetValues = (policy, key) => [policy.library?.[key]].flat().filter(Boolean)
const inForceAt = (policy, day) => (day ? policy.changes.find((change) => change.at <= day) : policy.changes[0])
const libraryRows = (state, t) => {
  const filters = state.libraryFilters || {}
  const needle = String(filters.search || '').trim().toLowerCase()
  const owner = String(filters.owner || '').trim().toLowerCase()
  const day = ISO_DAY.test(filters.at || '') ? filters.at : ''
  return POLICIES.flatMap((policy) => {
    const words = t.policyText(policy)
    const version = inForceAt(policy, day)
    const policyState = version ? 'active' : 'scheduled'
    if (needle && ![words.name, policy.id, words.objective].some((value) => String(value || '').toLowerCase().includes(needle))) return []
    if (owner && !String(words.owner || '').toLowerCase().includes(owner)) return []
    if (filters.state && filters.state !== policyState) return []
    if (filters.duration && filters.duration !== policy.library?.duration) return []
    if (LIBRARY_FACETS.some((key) => filters[key] && !facetValues(policy, key).includes(filters[key]))) return []
    return [{ policy, words, version, policyState, count: policy.changes.filter((change) => !day || change.at <= day).length }]
  })
}
export const renderStudioLibrary = (state) => {
  const t = studioMessages(state.preferences)
  const f = createFormatters(state.preferences)
  const filters = state.libraryFilters || {}
  const rows = libraryRows(state, t)
  const names = { search: 'libSearch', groupBy: 'libGroupBy', workspace: 'libWorkspace', module: 'libModule', category: 'libCategory', organization: 'libOrganization', jurisdiction: 'libJurisdiction', framework: 'libFramework', duration: 'libDuration', state: 'libState', owner: 'libOwner', at: 'libAt' }
  const choices = (key) => key === 'groupBy' ? LIBRARY_FACETS : key === 'state' ? LIBRARY_STATES : [...new Set(POLICIES.flatMap((policy) => facetValues(policy, key === 'duration' ? 'duration' : key)))].sort()
  const field = (key) => ['search', 'owner', 'at'].includes(key)
    ? html`<div class="field"><label for="lib-${key}">${t.m(names[key])}</label><input id="lib-${key}" name="${key}" type="${key === 'at' ? 'date' : 'search'}" value="${filters[key] || ''}" /></div>`
    : html`<div class="field"><label for="lib-${key}">${t.m(names[key])}</label><select id="lib-${key}" name="${key}"><option value="">${t.m('libAll')}</option>${choices(key).map((value) => html`<option value="${value}" ${filters[key] === value ? raw('selected') : ''}>${key === 'groupBy' ? t.s(names[value]) : value}</option>`)}</select></div>`
  const open = LIBRARY_FILTERS.filter((key) => filters[key])
  const facet = LIBRARY_FACETS.includes(filters.groupBy) ? filters.groupBy : ''
  const groups = facet
    ? [...new Set(rows.flatMap((row) => facetValues(row.policy, facet).length ? facetValues(row.policy, facet) : [t.s('libUnclassified')]))].sort().map((name) => [name, rows.filter((row) => (facetValues(row.policy, facet).length ? facetValues(row.policy, facet) : [t.s('libUnclassified')]).includes(name))])
    : [[null, rows]]
  const none = t.m('libNotRecorded')
  const card = ({ policy, words, version, policyState, count }) => html`<article class="card" data-library="${policy.id}" aria-labelledby="lib-${policy.id}">
      <h3 id="lib-${policy.id}">${words.name}</h3>
      <p><code>${policy.id}</code> · ${t.m('libVersion', { version: t.number(version?.version ?? policy.version) })} · ${policyState} · ${pill([label(t.m('libVersions')) + ': ' + t.number(count), 'neutral'])}</p>
      <dl class="compare">
        <div><dt>${t.m('libObjective')}</dt><dd>${words.objective || none}</dd></div>
        <div><dt>${t.m('libOwnerField')}</dt><dd>${words.owner || none}</dd></div>
        <div><dt>${t.m('libEffective')}</dt><dd>${t.m('libEffectiveRange', { from: label(f.date(version?.at || policy.effectiveFrom)) })}</dd></div>
        <div><dt>${t.m('libSource')}</dt><dd>${t.m('libSourceNone')}</dd></div>
        <div><dt>${t.m('libDependsOn')}</dt><dd>${[...words.workUnits, ...words.roles, ...words.related].join(', ') || none}</dd></div>
      </dl>
      <div class="row">${button({ label: label(t.m('libStartDraft')), data: { action: 'navigate', route: 'studio' } })}</div>
    </article>`
  return html`<div class="stack">
    <header class="page-head"><div><h1>${t.m('libTitle')}</h1><p class="muted">${t.m('libSub')}</p></div></header>
    ${pausedNote(state)}
    <section class="stack" data-sample="synthetic" aria-label="${label(t.m('libFilters'))}">
      <p class="muted">${t.m('libSampleNote')}</p>
      <form class="fields" data-form="library-filters">${LIBRARY_FILTERS.map(field)}<div class="row">${button({ label: label(t.m('libApply')), type: 'submit', kind: 'primary' })}${open.length ? button({ label: label(t.m('libClear')), data: { action: 'library-filters-clear' } }) : ''}</div></form>
      <section aria-label="${label(t.m('libOpenFilters'))}" data-open-filters="${open.length}"><h2>${t.m('libOpenFilters')}</h2>
        ${open.length ? html`<ul class="plain">${open.map((key) => html`<li data-filter="${key}">${t.m('libFilterLine', { name: t.s(names[key]), value: key === 'at' ? label(f.date(filters[key])) : key === 'groupBy' ? t.s(names[filters[key]] || 'libAll') : filters[key] })}</li>`)}</ul>` : html`<p>${t.m('libNoFilters')}</p>`}</section>
      <dl><dt>${t.m('libPolicies')}</dt><dd>${t.number(rows.length)}</dd><dt>${t.m('libVersions')}</dt><dd>${t.number(rows.reduce((sum, row) => sum + row.count, 0))}</dd></dl>
      <p role="status">${t.m('libMatch', { count: rows.length })}</p>
      ${facet ? html`<p class="muted">${t.m('libGroupNote')}</p>` : ''}
      ${rows.length ? groups.map(([name, list]) => name === null ? list.map(card) : html`<section class="stack" data-group="${name}" aria-label="${name}"><h2>${t.m('libGroupHeading', { name, count: t.number(list.length) })}</h2>${list.map(card)}</section>`) : html`<p role="status">${t.m('libEmpty')}</p>`}
      <p class="muted">${t.m('libAssist')}</p>
      <p class="muted">${t.m('libFilterNote')}</p>
    </section>
  </div>`
}

/**
 * The Review queue tab of the standalone studio (8.20.10): drafts waiting for a reviewer, each as one packet (author, change, simulation,
 * safeguard checks, who has reviewed and how many are still needed, due date, audit trail), the decision with a required reason, and a
 * decided list. The author never sees a decision form for their own draft. An assistant may summarize a packet but never decides.
 */
const DECIDED_OUTCOME = (draft) => (draft.status === 'draft' || draft.status === 'simulated' ? 'changes' : draft.status)
const sentAt = (draft) => draft.submittedAt || draft.timeline.find((entry) => /^Submitted for review/.test(entry.label))?.at || ''
const dueAt = (draft) => reviewDueAt(sentAt(draft))
export const renderStudioReview = (state, meta) => {
  const t = studioMessages(state.preferences)
  const f = createFormatters(state.preferences)
  const canReview = (meta?.grants?.[state.role] || []).includes('policy.review')
  const drafts = state.drafts || []
  const waiting = drafts.filter((draft) => draft.status === 'in-review').sort((a, b) => (dueAt(a) || '9').localeCompare(dueAt(b) || '9'))
  const decided = drafts.filter((draft) => ['approved', 'rejected', 'published'].includes(draft.status) || (draft.changeRequest && ['draft', 'simulated'].includes(draft.status))).slice().reverse()
  const reasonOf = (draft) => (draft.status === 'rejected' ? draft.rejection?.note : DECIDED_OUTCOME(draft) === 'changes' ? draft.changeRequest?.note : draft.approvals.map((entry) => entry.note).filter(Boolean).join(' / ')) || ''
  const decision = (draft) => {
    if (draft.authorRole === state.role) return html`<p class="notice" data-review-own="${draft.id}">${t.m('rvOwn')}</p>`
    if (!canReview) return html`<p class="notice">${t.m('rvNotReviewer')}</p>`
    if (draft.approvals.some((entry) => entry.role === state.role)) return html`<p class="notice">${t.m('rvAlready')}</p>`
    return html`<form class="fields" data-form="review" data-id="${draft.id}">
      <div class="field"><label for="rv-note-${draft.id}">${t.m('rvReasonLabel')}</label><input id="rv-note-${draft.id}" name="note" type="text" maxlength="500" required autocomplete="off" /></div>
      <div class="row">${button({ label: label(t.m('rvApprove')), kind: 'primary', type: 'submit', name: 'decision', value: 'approve' })}${button({ label: label(t.m('rvChangesAsk')), type: 'submit', name: 'decision', value: 'changes' })}${button({ label: label(t.m('rvDecline')), type: 'submit', name: 'decision', value: 'reject' })}</div>
    </form>`
  }
  const packet = (draft) => {
    const policy = policyById(draft.policyId)
    const words = t.policyText(policy)
    const unit = `unitValue.${policy.param.unit}`
    const sim = draft.simulation
    const results = draft.assessment?.results || []
    const due = dueAt(draft)
    return html`<article class="card" data-review="${draft.id}" aria-labelledby="rv-${draft.id}">
      <div class="row row--between"><h3 id="rv-${draft.id}">${t.m(`draftTitle.${policy.param.unit}`, { name: words.name, from: t.number(draft.currentValue), to: draft.newValue })}</h3>
        <span>${pill([label(t.m(`step.${draft.status}`)), DRAFT_TONE[draft.status]])} ${policy.guard ? pill([label(t.m('rvGuard')), 'warn']) : ''}</span></div>
      <p class="muted">${words.label}</p>
      <dl class="compare">
        <div><dt>${t.m('rvAuthor')}</dt><dd>${roleLabel(draft.authorRole)}</dd></div>
        <div><dt>${t.m('rvChange')}</dt><dd>${t.m('histValueChange', { from: t.s(unit, { value: draft.currentValue }), to: t.s(unit, { value: draft.newValue }) })}</dd></div>
        <div><dt>${t.m('rvSent')}</dt><dd>${sentAt(draft) ? f.dateTime(sentAt(draft)) : t.m('rvNoDate')}</dd></div>
        <div><dt>${t.m('rvDue')}</dt><dd>${due ? f.date(due) : t.m('rvNoDate')}${due ? html` <span class="muted">${t.m('rvDueNote', { days: REVIEW_DUE_DAYS })}</span>` : ''}</dd></div>
        <div><dt>${t.m('rvSimulation')}</dt><dd>${sim ? html`${t.m('rvSimLine', { changed: t.number(sim.changed), total: t.number(sim.total), direction: t.s(`direction.${sim.direction}`) })}` : t.m('rvNoSim')}</dd></div>
        ${results.length ? html`<div><dt>${t.m('checks')}</dt><dd>${t.m('rvChecks', { pass: t.number(results.filter((result) => result.status !== 'fail').length), total: t.number(results.length) })}</dd></div>` : ''}
      </dl>
      ${renderEffect(policy, draft, t, state)}
      <h4>${t.m('reviewersHeading')}</h4>
      <p data-reviewers-needed="${draft.required - draft.approvals.length}"><strong>${t.m('rvStillNeeded', { count: draft.required - draft.approvals.length })}</strong> ${t.m('reviewProgress', { done: t.number(draft.approvals.length), count: t.number(draft.required) })}</p>
      ${draft.approvals.length ? html`<ul class="plain">${draft.approvals.map((entry) => html`<li>${entry.by} (${roleLabel(entry.role)}): ${entry.note}</li>`)}</ul>` : html`<p class="muted">${t.m('rvNoReviews')}</p>`}
      ${decision(draft)}
      <details><summary>${t.m('rvAudit')}</summary>${renderTimeline(draft.timeline, state.preferences)}</details>
    </article>`
  }
  const line = (draft) => {
    const policy = policyById(draft.policyId)
    const outcome = DECIDED_OUTCOME(draft)
    return html`<li data-decided="${draft.id}">${t.m('rvDecidedLine', { name: t.policyText(policy).name, outcome: t.s(`rvOutcome.${outcome}`), reason: reasonOf(draft) || t.s('rvNoReason') })}</li>`
  }
  return html`<div class="stack">
    <header class="page-head"><div><h1>${t.m('rvTitle')}</h1><p class="muted">${t.m('rvSub')}</p></div></header>
    ${state.platform ? pausedNote(state) : ''}
    <section class="stack" data-sample="synthetic" aria-label="${label(t.m('rvTitle'))}">
      <p class="muted">${t.m('rvSampleNote')}</p>
      ${waiting.length ? html`<p role="status"><strong>${t.m('rvWaiting', { count: waiting.length })}</strong></p>${waiting.map(packet)}` : html`<section class="card"><p role="status">${t.m('rvEmpty')}</p></section>`}
      <section class="stack" aria-labelledby="rv-decided"><h2 id="rv-decided">${t.m('rvDecidedHeading')}</h2>
        ${decided.length ? html`<ul class="plain">${decided.map(line)}</ul>` : html`<p>${t.m('rvDecidedEmpty')}</p>`}</section>
      <p class="muted">${t.m('rvAssist')}</p>
    </section>
  </div>`
}

/**
 * The Simulation lab tab of the standalone studio (8.20.11): each open draft with the value to try (limited to the policy's allowed
 * range), the recorded run (before and after counts, the cases that change and why) and the plain statement that a simulation never
 * publishes and that review needs a recorded run. Counts and bare case values only. An assistant may explain a run but never sends it.
 */
export const renderStudioLab = (state, meta) => {
  const t = studioMessages(state.preferences)
  const author = (meta?.grants?.[state.role] || []).includes('policy.author')
  const open = (state.drafts || []).filter((draft) => ['draft', 'simulated', 'in-review', 'approved'].includes(draft.status)).slice().reverse()
  const card = (draft) => {
    const policy = policyById(draft.policyId)
    const words = t.policyText(policy)
    const unit = `unitValue.${policy.param.unit}`
    const sim = draft.simulation
    const editable = ['draft', 'simulated'].includes(draft.status)
    const flips = sim ? flippedCases(policy, sim.currentValue, sim.newValue) : []
    const limit = sim ? t.s(unit, { value: sim.newValue }) : ''
    return html`<article class="card" data-lab="${draft.id}" aria-labelledby="lab-${draft.id}">
      <div class="row row--between"><h2 id="lab-${draft.id}">${t.m(`draftTitle.${policy.param.unit}`, { name: words.name, from: t.number(draft.currentValue), to: draft.newValue })}</h2>
        <span>${pill([label(t.m(`step.${draft.status}`)), DRAFT_TONE[draft.status]])} ${pill([label(t.m('labSampleBadge')), 'neutral'])}</span></div>
      <p class="muted">${words.label}</p>
      ${editable && author ? html`<form class="fields" data-form="lab-run" data-id="${draft.id}">
        <div class="field"><label for="lab-value-${draft.id}">${t.m(`saveLabel.${policy.param.unit}`, { label: words.label, min: t.number(policy.param.min), max: policy.param.max })}</label>
          <input id="lab-value-${draft.id}" name="value" type="number" inputmode="numeric" step="1" min="${policy.param.min}" max="${policy.param.max}" value="${draft.newValue}" required aria-describedby="lab-note-${draft.id}" />
          <p class="muted" id="lab-note-${draft.id}">${t.m('labValueNote')}</p></div>
        ${button({ label: label(t.m(sim ? 'labRunAgain' : 'labRun')), kind: 'primary', type: 'submit' })}
      </form>` : editable ? html`<p class="notice">${t.m('labReadOnly')}</p>` : html`<p class="notice">${t.m('labLocked')}</p>`}
      ${sim ? html`<section aria-label="${label(t.m('labTitle'))}" data-lab-result="${draft.id}">
        ${renderSimulation(policy, draft, t)}
        <p class="muted">${t.m('labCases', { total: t.number(sim.total) })}</p>
        <h3>${t.m('labFlips')}</h3>
        ${flips.length ? html`<ul class="plain">${flips.map((flip) => html`<li data-flip="${flip.value}">${t.m('labFlipLine', { count: flip.count, value: t.s(unit, { value: flip.value }), outcome: t.s(`labFlip.${flip.outcome}`, { limit }) })}</li>`)}</ul>` : html`<p>${t.m('labFlipNone')}</p>`}
        <p class="muted">${t.m('labAttached')}</p>
        ${editable ? (draft.assessment?.blocking ? html`<p class="notice notice--warn" role="alert">${t.m('blocked')}</p>` : html`<p role="status">${t.m('labReady')}</p>`) : ''}
      </section>` : html`<p data-lab-norun="${draft.id}">${t.m('labNoRun')}</p>`}
      <div class="row">${button({ label: label(t.m('openDraft')), data: { action: 'navigate', route: 'studio' } })}</div>
    </article>`
  }
  return html`<div class="stack">
    <header class="page-head"><div><h1>${t.m('labTitle')}</h1><p class="muted">${t.m('labSub')}</p></div></header>
    ${state.platform ? pausedNote(state) : ''}
    <section class="stack" data-sample="synthetic" aria-label="${label(t.m('labTitle'))}">
      <p class="muted">${t.m('labSampleNote')}</p>
      <p role="note"><strong>${t.m('labNoPublish')}</strong> ${t.m('labRequired')}</p>
      ${open.length ? html`<p role="status"><strong>${t.m('labCount', { count: open.length })}</strong></p>${open.map(card)}` : html`<section class="card"><p role="status">${t.m('labEmpty')}</p></section>`}
      <p class="muted">${t.m('labAssist')}</p>
    </section>
  </div>`
}

/* ---------- Audit ---------- */
