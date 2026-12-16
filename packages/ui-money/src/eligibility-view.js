import { button, createMessages, html, statusPill, toHtml } from '@highered/shared-ui'
import { pausedNote } from '@highered/ui-kernel'
import { ELIGIBILITY_RULE_LIMITS, SMALL_COUNT } from '@highered/aid-eligibility'
import { ELIGIBILITY_MESSAGES } from './eligibility-copy.js'
import { ELIGIBILITY_REASON_MAX, ELIGIBILITY_SENTENCE_MAX, REVIEW_STATUSES, limitStudents, rosterFor } from './eligibility-more.js'
import { STATUS_CHIP, changeStatus, currentRule, eligibilityData } from './data.js'

const errorsOf = (list) => list.length > 0 && html`<div class="notice notice--warn" role="alert"><ul class="plain">${list.map((item) => html`<li>${item}</li>`)}</ul></div>`
const two = { minimumFractionDigits: 2, maximumFractionDigits: 2 }

export const eligibilityText = (state) => {
  const messages = createMessages(ELIGIBILITY_MESSAGES, state.preferences || {})
  const number = (value, options) => new Intl.NumberFormat(messages.locale, options).format(value)
  const t = (id, values) => messages.message(id, values)
  const rule = (value) => toHtml(t('rule.text', { gpa: number(value.minGpa, two), pace: number(value.minPace) }))
  // A count under the small-count limit is a floor, never exact, so a count cannot point at one student.
  const count = (value) => (typeof value === 'number' ? (value > 0 && value < SMALL_COUNT ? t('count.floor', { count: number(SMALL_COUNT) }) : number(value)) : t('count.floor', { count: number(SMALL_COUNT) }))
  const when = (value) => new Intl.DateTimeFormat(messages.locale, { dateStyle: 'medium', timeZone: state.preferences?.timeZone || 'UTC' }).format(new Date(value))
  /** The same count as a plain string, so it can sit inside another whole message. */
  const countText = (value) => { const shown = count(value); return typeof shown === 'string' ? shown : toHtml(shown) }
  return { t, number, rule, count, countText, when, locale: messages.locale }
}

/** The status as a plain string, so it can sit inside another whole message. */
const statusText = (t, status) => (REVIEW_STATUSES.includes(status) ? toHtml(t(`status.${status}`)) : status)
const statusLabel = (t, status) => (REVIEW_STATUSES.includes(status) ? t(`status.${status}`) : status)

/** The history of threshold changes this reviewer sent: what, when, where it stands, the reason given and the decision with its reason. */
const renderChanges = (state) => {
  const { t, rule, when } = eligibilityText(state)
  if (state.eligibilityChanges.length === 0) return html`<p class="small muted">${t('changes.none')}</p>`
  return html`<ul class="plain">${state.eligibilityChanges.map((change) => {
    const status = changeStatus(state, change)
    const proposal = state.proposals.find((item) => item.id === change.proposalId)
    const decision = proposal?.decision
    return html`<li class="stack" data-change="${change.id}">
      <div class="row row--between"><span>${rule(change.rule)}</span>${statusPill({ label: t(`change.${status}`), tone: STATUS_CHIP[status][1] })}</div>
      ${change.at && html`<p class="small muted" data-change-sent>${t('changes.sent', { when: when(change.at) })}</p>`}
      <p class="small muted" data-change-reason>${change.reason ? t('changes.reason', { reason: change.reason }) : t('changes.reasonNone')}</p>
      <p class="small muted" data-change-decision>${decision ? t('changes.decision', { who: decision.by, when: decision.at ? when(decision.at) : t('roster.unstated'), reason: decision.reason || t('roster.unstated') }) : t('changes.undecided')}</p>
    </li>`
  })}</ul>`
}

const impactRows = (t, count, simulation) => html`<dl class="impact">
      <div><dt>${t('impact.considered')}</dt><dd>${count(simulation.considered)}</dd></div>
      <div><dt>${t('impact.before')}</dt><dd>${count(simulation.before)}</dd></div>
      <div><dt>${t('impact.after')}</dt><dd>${count(simulation.after)}</dd></div>
      <div><dt>${t('impact.newlyAtRisk')}</dt><dd>${count(simulation.newlyAtRisk)}</dd></div>
      <div><dt>${t('impact.newlyClear')}</dt><dd>${count(simulation.newlyClear)}</dd></div>
    </dl>`

/** The modeled effect and where it stands against the director's limit: shown before Send can be used. */
const renderPreview = (state) => {
  const preview = state.eligibilityPreview
  if (!preview) return ''
  const { t, number, rule, count, countText } = eligibilityText(state)
  const pct = state.impactGate.maxNewlyAtRiskPct
  return html`<div class="card" aria-live="polite" data-eligibility-preview>
    <div class="row row--between"><h3>${t('preview.title')}</h3>${statusPill({ label: preview.allowed ? t('preview.within') : t('preview.over'), tone: preview.allowed ? 'ok' : 'warn' })}</div>
    <p class="small muted">${t('preview.basis', { rule: rule(preview.rule), count: number(SMALL_COUNT) })}</p>
    ${impactRows(t, count, preview.simulation)}
    <p data-preview-limit>${t('preview.limit', { pct: number(pct), considered: number(preview.simulation.considered), students: number(limitStudents(preview.simulation.considered, pct)), newly: countText(preview.simulation.newlyAtRisk) })}</p>
    ${!preview.allowed && html`<p class="small muted">${t('preview.blocked', { pct: number(pct) })}</p>`}
  </div>`
}

/** The proposal the director has not yet decided, with the effect modeled when it was sent. */
const pendingChange = (state) => state.eligibilityChanges.find((change) => changeStatus(state, change) === 'awaiting-director')

const renderPending = (state) => {
  const { t, number, rule, count } = eligibilityText(state)
  const change = pendingChange(state)
  const proposal = change && state.proposals.find((item) => item.id === change.proposalId)
  if (!proposal) return html`<div class="card" data-eligibility-pending="none"><h2>${t('pending.title')}</h2><p class="small muted">${t('pending.none')}</p></div>`
  const effect = proposal.impact || {}
  const limit = /^\d+(?:\.\d+)?/.exec(String(effect['limit on newly at risk'] ?? ''))
  return html`<div class="card" data-eligibility-pending="${proposal.id}">
    <h2>${t('pending.title')}</h2>
    <p>${t('pending.rule', { rule: rule(change.rule) })}</p>
    <p class="small muted">${t('pending.intro')}</p>
    ${impactRows(t, count, { considered: effect['students considered'], before: effect['at risk now'], after: effect['at risk under the change'], newlyAtRisk: effect['newly at risk'], newlyClear: effect['newly clear'] })}
    <p class="small muted">${t('pending.basis', { count: number(SMALL_COUNT) })}</p>
    ${limit && html`<p class="small muted">${t('pending.limit', { pct: number(Number(limit[0])) })}</p>`}
    ${state.role === 'aid-director' && html`<button type="button" class="btn" data-action="navigate" data-route="inbox">${t('pending.open')}</button>`}
  </div>`
}

/** The words this screen uses, said once and plainly. */
const renderTerms = (t) => html`<div class="card" data-eligibility-terms>
    <h2>${t('terms.title')}</h2>
    <ul class="plain">
      <li data-term="pace">${t('terms.pace')}</li>
      <li data-term="at-risk">${t('terms.atRisk')}</li>
      <li data-term="reviews">${t('terms.reviews')}</li>
    </ul>
  </div>`

/** The students on the opened status: masked references only, and nothing at all when the count is a floor. */
const renderRoster = (state, reviews) => {
  const status = state.eligibilityRoster
  if (!REVIEW_STATUSES.includes(status)) return ''
  const { t, number } = eligibilityText(state)
  const total = reviews.byStatus[status] ?? 0
  const label = statusText(t, status)
  if (total < SMALL_COUNT) return html`<div class="card" data-eligibility-roster="${status}"><h3>${t('roster.title', { status: label })}</h3><p class="small muted" data-roster-floor>${t('roster.floor', { count: number(SMALL_COUNT) })}</p></div>`
  const people = rosterFor(status)
  const unstated = t('roster.unstated')
  return html`<div class="card" data-eligibility-roster="${status}">
    <h3>${t('roster.title', { status: label })}</h3>
    <p data-roster-count>${t('roster.count', { count: people.length })}</p>
    <ul class="plain">${people.map((person) => html`<li data-roster-item>${t('roster.item', { tail: person.tail || unstated, gpa: person.gpa === null ? unstated : number(person.gpa, two), pace: person.pace === null ? unstated : number(person.pace), term: person.term ?? unstated })}</li>`)}</ul>
    <p class="small muted" data-roster-note>${t('roster.note')}</p>
  </div>`
}

const renderSentence = (state, t) => html`<form class="card" data-form="eligibility-sentence">
    <div class="field"><label for="elig-sentence">${t('sentence.label')}</label>
      <input id="elig-sentence" name="sentence" type="text" maxlength="${ELIGIBILITY_SENTENCE_MAX}" value="${state.eligibilityDraft?.sentence ?? ''}" aria-describedby="elig-sentence-help" /></div>
    <p id="elig-sentence-help" class="small muted">${t('sentence.help')}</p>
    ${button({ label: t('sentence.fill'), type: 'submit' })}
    ${state.eligibilityNote && html`<p role="status" data-sentence-note="${state.eligibilityNote}">${t(state.eligibilityNote === 'filled' ? 'sentence.filled' : 'sentence.none')}</p>`}
  </form>`

const renderProposal = (state, rule, tools) => {
  const { t, number, rule: ruleLine } = tools
  const draft = state.eligibilityDraft
  const gpa = draft?.minGpa ?? String(rule.minGpa)
  const pace = draft?.minPace ?? String(rule.minPace)
  const preview = state.eligibilityPreview
  const matches = Boolean(preview) && Number(gpa) === preview.rule.minGpa && Number(pace) === preview.rule.minPace
  const ready = matches && preview.allowed
  const confirming = ready && state.eligibilityStage === 'confirm'
  return html`<form class="card" data-form="eligibility-rule">
      <h2>${t('propose.title')}</h2>
      <div class="fields">
        <div class="field"><label for="elig-gpa">${t('propose.gpa')}</label>
          <input id="elig-gpa" name="minGpa" type="number" min="${ELIGIBILITY_RULE_LIMITS.minGpa.min}" max="${ELIGIBILITY_RULE_LIMITS.minGpa.max}" step="0.05" value="${gpa}" data-change="eligibility-draft" /></div>
        <div class="field"><label for="elig-pace">${t('propose.pace')}</label>
          <input id="elig-pace" name="minPace" type="number" min="${ELIGIBILITY_RULE_LIMITS.minPace.min}" max="${ELIGIBILITY_RULE_LIMITS.minPace.max}" step="1" value="${pace}" data-change="eligibility-draft" /></div>
        <div class="field"><label for="elig-reason">${t('propose.reason')}</label>
          <textarea id="elig-reason" name="reason" rows="3" maxlength="${ELIGIBILITY_REASON_MAX}" data-change="eligibility-draft">${draft?.reason ?? ''}</textarea></div>
      </div>
      <p class="small muted">${t('propose.gate', { pct: number(state.impactGate.maxNewlyAtRiskPct) })}</p>
      <div class="row">${button({ label: t('propose.preview'), type: 'submit', name: 'intent', value: 'preview' })}</div>
      ${renderPreview(state)}
      ${confirming
    ? html`<div role="alert" data-eligibility-confirm><p>${t('confirm.text', { rule: ruleLine(preview.rule) })}</p>
          <div class="row">${button({ label: t('confirm.yes'), kind: 'primary', data: { action: 'eligibility-send-yes' } })}${button({ label: t('confirm.cancel'), data: { action: 'eligibility-send-cancel' } })}</div></div>`
    : html`<div class="row">${button({ label: t('propose.send'), kind: 'primary', data: { action: 'eligibility-send-ask' }, disabled: !ready, title: ready ? '' : toHtml(t('propose.sendNeeds')) })}</div>
          <p class="small muted" data-send-hint>${ready ? t('propose.sendReady') : t('propose.sendNeeds')}</p>`}
    </form>`
}

export const renderEligibility = (state) => {
  const rule = currentRule(state)
  const reviews = eligibilityData().reviewSummary()
  const reviewer = state.role === 'aid-reviewer'
  const tools = eligibilityText(state)
  const { t, number, rule: ruleLine, count } = tools
  const statuses = Object.entries(reviews.byStatus)
  const masked = statuses.some(([, value]) => value > 0 && value < SMALL_COUNT)
  return html`<section aria-labelledby="elig-h" data-eligibility>
    <h1 id="elig-h">${t('title')}</h1>
    ${pausedNote(state)}
    ${errorsOf(state.eligibilityRuleErrors)}
    <div class="card" data-eligibility-force>
      <h2>${t('force.title')}</h2>
      <p>${ruleLine(rule)}</p>
      <p class="small muted" data-eligibility-caution>${t('force.caution')}</p>
    </div>
    ${renderTerms(t)}
    <div class="card" data-eligibility-reviews>
      <h2>${t('reviews.title')}</h2>
      <p data-reviews-total>${t('reviews.total', { count: reviews.total })}</p>
      <dl class="impact">
        ${statuses.map(([status, value]) => html`<div data-review-status="${status}"><dt>${statusLabel(t, status)}</dt><dd>${count(value)}</dd>${REVIEW_STATUSES.includes(status) && html`<dd class="small muted">${t(`status.${status}.def`)}</dd><dd>${button({ label: t(state.eligibilityRoster === status ? 'roster.hide' : 'roster.show', { status: statusText(t, status) }), kind: 'quiet', data: { action: 'eligibility-roster', item: status }, attributes: { 'aria-expanded': String(state.eligibilityRoster === status) } })}</dd>`}</div>`)}
      </dl>
      <p class="small muted">${masked ? t('reviews.floor', { count: number(SMALL_COUNT) }) : t('reviews.sum')}</p>
      <p class="small muted" data-reviews-private>${t('reviews.private')}</p>
      <p class="small muted">${t('reviews.trend')}</p>
    </div>
    ${renderRoster(state, reviews)}
    ${renderPending(state)}
    ${reviewer ? html`${renderSentence(state, t)}${renderProposal(state, rule, tools)}` : ''}
    <div class="card" data-eligibility-changes><h2>${t('changes.title')}</h2>${renderChanges(state)}</div>
  </section>`
}
