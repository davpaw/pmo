import { button, createFormatters, eyebrow, html, statusPill } from '@highered/shared-ui'
import { errorKey } from './model.js'
import { messagesFor, plainOf } from './copy.js'

/**
 * The review workspace screens: a docket list, and a case view made of the stage line, panel and quorum, artifacts, the
 * score sheet, the discussion, the votes and the decision form. Built from shared-ui patterns with the html`` template, so
 * every value that did not come from code is escaped; tokens only, no colours. Every word is in copy.js; dates and numbers
 * go through the shared Intl formatters. Layout uses plain flow and the shared row and stack classes, so it holds at large
 * text and mirrors for right-to-left. Forms carry data-form and data-action hooks; the host wires them to the workspace.
 */
const textOf = (preferences) => {
  const messages = messagesFor(preferences)
  const say = (id, values) => messages.message(id, values)
  const plain = (id, values) => plainOf(messages.message(id, values))
  // A record's own id when the catalog has no word for it (outcomes are data, not copy).
  const word = (id, fallback) => { const text = plain(id); return text === id ? fallback : text }
  return { say, plain, word }
}

const TONE = { done: 'ok', current: 'info', todo: 'neutral' }

const notice = (text, tone = 'neutral') => html`<p class="muted" role="status">${statusPill({ label: text, tone })}</p>`

export const renderDocketList = (rows, preferences = {}) => {
  const { say, plain } = textOf(preferences)
  const formats = createFormatters(preferences)
  if (!rows.length) return html`<section class="card" data-review-dockets><h2>${say('docket.title')}</h2><p>${say('docket.empty')}</p></section>`
  return html`<section class="stack" data-review-dockets aria-labelledby="review-dockets-title">
    <h2 id="review-dockets-title">${say('docket.title')}</h2>
    <ul class="plain">${rows.map((row) => html`<li class="card" data-docket="${row.id}">
      <h3>${row.title}</h3>
      <p class="muted">${plainOf(formats.list(row.scope.map(([name, value]) => plain(`scope.line.${name}`, { value })), { style: 'narrow', type: 'unit' }))}</p>
      <p>${row.total.few ? say('docket.few', { limit: plainOf(formats.number(row.limit)) }) : say('docket.total', { count: row.total.count })}</p>
      <ul class="plain row" aria-label="${plain('docket.progress')}">${row.stages.map((item) => html`<li>${item.few
        ? say('docket.stageFew', { stage: plain(`stage.${item.stage}`), limit: plainOf(formats.number(row.limit)) })
        : say('docket.stageCount', { stage: plain(`stage.${item.stage}`), count: plainOf(formats.number(item.count)) })}</li>`)}</ul>
      ${button({ label: plain('docket.open'), kind: 'primary', data: { action: 'review-open-docket', docket: row.id } })}
    </li>`)}</ul>
  </section>`
}

const stageLine = (model, t) => html`<ol class="plain row" aria-label="${t.plain('stage.list')}" data-review-stages>${model.stages.map((item) => html`<li${item.state === 'current' ? html` aria-current="step"` : ''} data-stage-state="${item.state}">${statusPill({ label: t.plain(`stage.${item.stage}`), tone: TONE[item.state] })}</li>`)}</ol>`

const viewerNotice = (model, t) => {
  if (model.viewer.recused) return notice(t.plain('viewer.recused'), 'warn')
  if (model.viewer.preparer) return notice(t.plain('viewer.preparer'), 'warn')
  if (!model.viewer.onPanel) return notice(t.plain('viewer.notOnPanel'), 'warn')
  return ''
}

const panelView = (model, t) => html`<section class="card" aria-labelledby="review-panel-title" data-review-panel>
  <h3 id="review-panel-title">${t.say('panel.title')}</h3>
  <ul class="plain">${model.panel.members.map((member) => html`<li>${member.name} ${statusPill({ label: t.plain(`role.${member.role}`) })}${member.recused ? statusPill({ label: t.plain('panel.recused'), tone: 'warn' }) : ''}${member.preparer ? statusPill({ label: t.plain('panel.preparer'), tone: 'warn' }) : ''}</li>`)}</ul>
  <p data-review-quorum>${statusPill({ label: t.plain(model.quorum.met ? 'quorum.met' : 'quorum.notMet'), tone: model.quorum.met ? 'ok' : 'warn' })}
    ${t.say('quorum.status', { cast: model.quorum.cast, required: model.quorum.required, eligible: model.quorum.eligible })}</p>
</section>`

/** An opened artifact is shown only after the domain returned it: `opened` is { id, label, content } or { refused: true, id }. */
const artifactsView = (model, t, opened) => html`<section class="card" aria-labelledby="review-artifacts-title" data-review-artifacts>
  <h3 id="review-artifacts-title">${t.say('artifacts.title')}</h3>
  <p class="muted">${t.say('artifacts.audited')}</p>
  ${model.artifacts.length === 0 ? html`<p>${t.say('artifacts.none')}</p>` : html`<ul class="plain">${model.artifacts.map((artifact) => html`<li data-artifact="${artifact.id}">${artifact.canOpen
    ? button({ label: t.plain('artifacts.open', { label: artifact.label }), data: { action: 'review-open-artifact', case: model.id, artifact: artifact.id } })
    : html`<span class="muted">${t.say('artifacts.hidden', { label: artifact.label })}</span>`}
    ${opened?.id === artifact.id ? (opened.refused ? html`<p role="alert">${t.say('artifacts.refused')}</p>` : html`<div class="card" tabindex="-1" data-artifact-content="${artifact.id}"><strong>${opened.label}</strong><p>${opened.content}</p></div>`) : ''}</li>`)}</ul>`}
</section>`

const fieldError = (t, errors, id, values) => (errors?.[id] ? html`<p class="muted" id="score-error-${id}" role="alert" tabindex="-1">${statusPill({ label: plainOf(t.say(errors[id], values)), tone: 'danger' })}</p>` : '')

const scoreView = (model, t, ui) => {
  const { score } = model
  return html`<section class="card" aria-labelledby="review-score-title" data-review-score>
    <h3 id="review-score-title">${t.say('score.title')}</h3>
    <p class="muted">${t.say('score.hiddenNote')}</p>
    ${score.canSubmit ? html`<form data-form="review-score" data-case="${model.id}" class="stack" novalidate>
      ${score.mine ? html`<p>${t.say('score.mine')}</p>` : ''}
      ${score.criteria.map((criterion) => html`<div class="stack"><label for="score-${criterion.id}">${t.say('score.criterion', { label: criterion.label, min: criterion.min, max: criterion.max, weight: criterion.weight })}</label>
        <input id="score-${criterion.id}" name="score-${criterion.id}" type="number" inputmode="numeric" min="${criterion.min}" max="${criterion.max}" step="1" required value="${ui?.draft?.[`score-${criterion.id}`] ?? score.mine?.scores?.[criterion.id] ?? ''}" aria-invalid="${ui?.errors?.[criterion.id] ? 'true' : 'false'}"${ui?.errors?.[criterion.id] ? html` aria-describedby="score-error-${criterion.id}"` : ''}>
        ${fieldError(t, ui?.errors, criterion.id, { min: criterion.min, max: criterion.max })}</div>`)}
      <label for="score-comment">${t.say('score.comment')}</label>
      <textarea id="score-comment" name="comment" maxlength="2000" rows="3">${ui?.draft?.comment ?? score.mine?.comment ?? ''}</textarea>
      ${button({ label: t.plain(score.mine ? 'score.replace' : 'score.submit'), kind: 'primary', type: 'submit', data: { action: 'review-submit-score' } })}
    </form>` : html`<p>${t.say('score.closed')}</p>`}
    ${score.revealed ? html`<div class="stack" data-review-others><h4>${t.say('score.others')}</h4>
      ${score.others.length === 0 ? html`<p>${t.say('score.none')}</p>` : score.others.map((sheet) => html`<div class="card"><strong>${t.say('score.by', { name: sheet.name })}</strong>
        <ul class="plain">${score.criteria.map((criterion) => html`<li>${t.say('score.value', { label: criterion.label, value: sheet.scores[criterion.id] ?? '' })}</li>`)}</ul>
        ${sheet.comment ? html`<p>${sheet.comment}</p>` : ''}</div>`)}
      ${score.hidden > 0 ? html`<p class="muted">${t.say('score.hiddenCount', { count: score.hidden })}</p>` : ''}</div>` : ''}
  </section>`
}

const discussionView = (model, t, preferences, ui) => {
  const formats = createFormatters(preferences)
  const { discussion } = model
  return html`<section class="card" aria-labelledby="review-discussion-title" data-review-discussion>
    <h3 id="review-discussion-title">${t.say('discussion.title')}</h3>
    ${!discussion.open && discussion.posts.length === 0 ? html`<p>${t.say('discussion.closed')}</p>` : discussion.posts.length === 0 ? html`<p>${t.say('discussion.empty')}</p>` : html`<ul class="plain" aria-live="polite">${discussion.posts.map((post) => html`<li><strong>${t.say('discussion.by', { name: post.name, when: plainOf(formats.dateTime(post.at)) })}</strong><p>${post.text}</p></li>`)}</ul>`}
    ${discussion.canPost ? html`<form data-form="review-post" data-case="${model.id}" class="stack" novalidate>
      <label for="review-post-text">${t.say('discussion.post')}</label>
      <textarea id="review-post-text" name="text" maxlength="2000" rows="3" required>${ui?.draft?.text ?? ''}</textarea>
      ${button({ label: t.plain('discussion.send'), kind: 'primary', type: 'submit', data: { action: 'review-post' } })}
    </form>` : ''}
  </section>`
}

const votesView = (model, t) => {
  const { votes } = model
  const label = (outcome) => t.word(`outcome.${outcome}`, outcome)
  return html`<section class="card" aria-labelledby="review-votes-title" data-review-votes>
    <h3 id="review-votes-title">${t.say('votes.title')}</h3>
    <ul class="plain">${votes.outcomes.map((outcome) => html`<li>${t.say('votes.tally', { outcome: label(outcome), count: votes.counts[outcome] ?? 0 })}</li>`)}</ul>
    ${votes.mine ? html`<p>${t.say('votes.mine', { outcome: label(votes.mine) })}</p>` : ''}
    ${votes.canVote ? html`<form data-form="review-vote" data-case="${model.id}" class="stack" novalidate>
      <fieldset><legend>${t.say('votes.choose')}</legend>
        ${votes.outcomes.map((outcome) => html`<label><input type="radio" name="vote" value="${outcome}"${votes.mine === outcome ? html` checked` : ''} required> ${label(outcome)}</label>`)}
      </fieldset>
      ${button({ label: t.plain('votes.cast'), kind: 'primary', type: 'submit', data: { action: 'review-vote' } })}
    </form>` : ''}
  </section>`
}

const decisionView = (model, t, ui) => {
  const { decision } = model
  const label = (outcome) => t.word(`outcome.${outcome}`, outcome)
  return html`<section class="card" aria-labelledby="review-decision-title" data-review-decision>
    <h3 id="review-decision-title">${t.say('decision.title')}</h3>
    ${decision.recorded ? html`<p>${t.say('decision.recorded', { outcome: label(decision.recorded.outcome), reason: decision.recorded.reason })}</p>` : html`<p>${t.say('decision.notYet')}</p>`}
    ${decision.canDecide ? html`<form data-form="review-decision" data-case="${model.id}" class="stack" novalidate>
      <p>${decision.suggested ? t.say('decision.suggested', { outcome: label(decision.suggested) }) : t.say('decision.noOutcome')}</p>
      <label for="review-decision-outcome">${t.say('decision.outcome')}</label>
      <select id="review-decision-outcome" name="outcome" required>${decision.outcomes.map((outcome) => html`<option value="${outcome}"${(ui?.draft?.outcome ?? decision.suggested) === outcome ? html` selected` : ''}>${label(outcome)}</option>`)}</select>
      <label for="review-decision-reason">${t.say('decision.reason')}</label>
      <p class="muted" id="review-decision-hint">${t.say('decision.reasonHint')}</p>
      <textarea id="review-decision-reason" name="reason" rows="3" minlength="3" required aria-describedby="review-decision-hint">${ui?.draft?.reason ?? ''}</textarea>
      ${button({ label: t.plain('decision.submit'), kind: 'primary', type: 'submit', data: { action: 'review-decide' } })}
    </form>` : (!decision.recorded && model.viewer.eligible && !model.viewer.chair ? html`<p class="muted">${t.say('decision.chairOnly')}</p>` : '')}
  </section>`
}

const advanceView = (model, t) => (model.advance.chair && model.advance.next ? html`<div class="row" data-review-advance>
  ${button({ label: t.plain('advance.next', { stage: t.plain(`stage.${model.advance.next}`) }), kind: 'primary', data: { action: 'review-advance', case: model.id, to: model.advance.next } })}
  ${model.stage === 'scoring' ? button({ label: t.plain('advance.override'), data: { action: 'review-advance', case: model.id, to: model.advance.next, override: 'true' } }) : ''}
</div>` : '')

/** The cases of one docket, each with the stage it is in and a button that opens it, and a way back to the docket list. */
export const renderDocketCases = (docket, rows, preferences = {}) => {
  const { say, plain, word } = textOf(preferences)
  return html`<section class="stack" data-review-docket="${docket.id}" aria-labelledby="review-docket-title">
    <h2 id="review-docket-title">${docket.title}</h2>
    <h3>${say('docket.cases')}</h3>
    ${rows.length === 0 ? html`<p>${say('docket.noCases')}</p>` : html`<ul class="plain">${rows.map((row) => html`<li class="card" data-case="${row.id}">
      <p>${say('docket.caseRow', { id: row.id, stage: word(`stage.${row.stage}`, row.stage) })}</p>
      ${button({ label: plain('docket.openCase', { id: row.id }), kind: 'primary', data: { action: 'review-open-case', case: row.id } })}
    </li>`)}</ul>`}
    ${button({ label: plain('docket.back'), data: { action: 'review-back' } })}
  </section>`
}

/** The refusal from a domain call, in words: its code goes through the catalog and never reaches the screen raw. */
export const renderReviewError = (code, preferences = {}) => {
  const { say } = textOf(preferences)
  return html`<p role="alert" tabindex="-1" data-review-error="${code}">${statusPill({ label: plainOf(say(errorKey(code))), tone: 'danger' })}</p>`
}

/**
 * The case view. `ui` is { draft, errors, opened, error }: what the person has typed, field errors, the artifact they just
 * opened (or was refused) and the last domain refusal code. Sections the viewer may not use are shown as a short reason or
 * left out; the domain, not this view, enforces every rule.
 */
export const renderCaseView = (model, preferences = {}, ui = {}) => {
  const t = textOf(preferences)
  return html`<article class="stack" data-review-case="${model.id}" aria-labelledby="review-case-title">
    ${button({ label: t.plain('case.back'), data: { action: 'review-back' } })}
    ${eyebrow({ text: plainOf(t.say('case.title')) })}
    <h2 id="review-case-title">${model.docketTitle}</h2>
    <p class="muted">${t.say('case.subject', { type: t.word(`subjectType.${model.subject.type}`, model.subject.type) })}</p>
    <p>${t.say('stage.current', { stage: t.plain(`stage.${model.stage}`) })}</p>
    ${stageLine(model, t)}
    ${viewerNotice(model, t)}
    ${ui.error ? renderReviewError(ui.error, preferences) : ''}
    ${panelView(model, t)}
    ${artifactsView(model, t, ui.opened)}
    ${scoreView(model, t, ui)}
    ${discussionView(model, t, preferences, ui)}
    ${votesView(model, t)}
    ${decisionView(model, t, ui)}
    ${advanceView(model, t)}
  </article>`
}
