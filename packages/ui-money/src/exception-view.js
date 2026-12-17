import { html, statusPill } from '@highered/shared-ui'
import { DEFAULT_ELIGIBILITY_RULE } from '@highered/aid-eligibility'
import { exceptionMessages } from './exception-copy.js'
import { plainOf } from './plain.js'

const tools = (state) => {
  const messages = exceptionMessages(state)
  const m = (id, values) => messages.message(id, values)
  const number = (value) => new Intl.NumberFormat(messages.locale).format(value)
  return { m, number }
}

/** What the assistant says when asked about exceptions: how a case is reviewed, and that it only ever suggests. */
export const describeExceptions = (state) => {
  const { m } = tools(state)
  return { title: plainOf(m('assistant.title')), lines: [plainOf(m('assistant.line1')), plainOf(m('assistant.line2'))], action: { label: plainOf(m('title')), route: 'aid-exceptions' } }
}

export const queueKinds = (m) => html`<ul><li>${m('queue.kind.appeal')}</li><li>${m('queue.kind.exception')}</li></ul>`

const exampleCase = (state, { m, number }) => {
  const standing = 58
  return html`<section class="card" aria-labelledby="exc-example-h" data-exception-example>
    <h3 id="exc-example-h">${m('example.title')} ${statusPill({ label: m('example.type'), tone: 'neutral' })}</h3>
    <dl class="api-facts">
      <div><dt>${m('facts.student')}</dt><dd>${m('example.student')}</dd></div>
      <div><dt>${m('compare.rule')}</dt><dd>${m('example.rule', { pace: number(DEFAULT_ELIGIBILITY_RULE.minPace) })}</dd></div>
      <div><dt>${m('compare.standing')}</dt><dd>${m('example.standing', { value: number(standing) })}</dd></div>
      <div><dt>${m('compare.evidence')}</dt><dd>${m('example.evidence')}</dd></div>
      <div><dt>${m('compare.prior')}</dt><dd>${m('example.prior')}</dd></div>
    </dl>
    <div class="notice" data-suggestion><strong>${m('suggestion.label')}</strong> <span>${m('example.suggest')}</span></div>
  </section>`
}

/** The demonstration screen: what an exception is, that a flag never decides, what can arrive, and one labelled example case. */
export const renderAidExceptions = (state = {}) => {
  const t = tools(state)
  const { m } = t
  return html`<section class="stack" aria-labelledby="exc-h" data-aid-exceptions>
    <h1 id="exc-h">${m('title')}</h1>
    <p data-flag-note>${m('lead')}</p>
    <div class="card" data-exception-queue>
      <h2>${m('queue.title')}</h2>
      <p data-exception-count aria-live="polite">${m('queue.count', { count: 0 })}</p>
      <div data-exceptions-empty><p>${m('queue.empty')}</p></div>
    </div>
    ${exampleCase(state, t)}
    <h2>${m('decided.title')}</h2>
    <p>${m('decided.none')}</p>
  </section>`
}
