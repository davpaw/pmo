import { button, createFormatters, html, statusPill } from '@highered/shared-ui'
import { messagesFor, plainOf } from './copy.js'

/**
 * The assistant section of a case view. With no answer yet it shows the one button that asks for one: nothing is requested
 * until the person acts. With an answer it shows what the assistant found, labelled as written by an assistant, each statement
 * with a button to open its source document, then the missing documents and, for the chair after the reveal, where scores
 * differ. A refusal is shown as a short notice, never as an empty box. All words are in copy.js; numbers use the shared formatters.
 */
export const renderAssistant = (answer, preferences = {}, { caseId = '' } = {}) => {
  const messages = messagesFor(preferences)
  const formats = createFormatters(preferences)
  const say = (id, values) => messages.message(id, values)
  const plain = (id, values) => plainOf(messages.message(id, values))
  const number = (value) => plainOf(formats.number(value))
  const head = html`<h3>${say('assistant.title')}</h3><p class="muted">${say('assistant.noAdvice')}</p>`

  if (!answer) {
    return html`<section class="card" data-review-assistant aria-labelledby="review-assistant-title">${head}
      ${button({ label: plain('assistant.ask'), kind: 'secondary', data: { action: 'review-assistant-ask', case: caseId } })}
    </section>`
  }
  if (!answer.ok) return html`<section class="card" data-review-assistant role="status">${head}<p>${statusPill({ label: plain(`assistant.error.${answer.code}`), tone: 'warn' })}</p></section>`

  const summary = answer.summary
  const summaryView = !summary ? '' : !summary.ok
    ? html`<p role="status">${statusPill({ label: plain(`assistant.error.${summary.code}`), tone: 'warn' })}</p>`
    : html`<h4>${say('assistant.summary')}</h4><p class="muted">${say('assistant.label')}</p>
      ${summary.claims.length === 0 ? html`<p>${say('assistant.noClaims')}</p>` : html`<ul class="plain" data-assistant-claims>${summary.claims.map((claim) => html`<li data-artifact="${claim.artifactId}">
        <p>${claim.text}</p><p class="muted">${say('assistant.source', { label: claim.artifactLabel })}</p>
        ${button({ label: plain('assistant.open', { label: claim.artifactLabel }), kind: 'secondary', data: { action: 'review-open-artifact', case: caseId, artifact: claim.artifactId } })}
      </li>`)}</ul>`}
      ${summary.dropped > 0 ? html`<p class="muted">${say('assistant.dropped', { count: summary.dropped })}</p>` : ''}`
  return html`<section class="card" data-review-assistant>${head}
    ${summaryView}
    <h4>${say('assistant.gaps')}</h4>
    ${answer.gaps.length === 0 ? html`<p>${say('assistant.noGaps')}</p>` : html`<ul class="plain" data-assistant-gaps>${answer.gaps.map((label) => html`<li>${label}</li>`)}</ul>`}
    ${answer.unavailable > 0 ? html`<p class="muted">${say('assistant.unavailable', { count: answer.unavailable })}</p>` : ''}
    ${answer.disagreement === null ? '' : html`<h4>${say('assistant.disagree')}</h4>
      ${answer.disagreement.length === 0 ? html`<p>${say('assistant.none')}</p>` : html`<ul class="plain" data-assistant-disagreement>${answer.disagreement.map((row) => html`<li>${say('assistant.disagreeRow', { criterion: row.label, low: number(row.low), high: number(row.high) })}</li>`)}</ul>`}`}
  </section>`
}
