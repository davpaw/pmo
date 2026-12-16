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
    <p class="muted">${m('example.note')}</p>
    <dl class="api-facts"><div><dt>${m('facts.type')}</dt><dd>${m('example.type')}</dd></div><div><dt>${m('facts.student')}</dt><dd>${m('example.student')}</dd></div></dl>
    <div class="stack">
      <section class="card" aria-label="${m('compare.rule')}"><h4>${m('compare.rule')}</h4><p>${m('example.rule', { pace: number(DEFAULT_ELIGIBILITY_RULE.minPace) })}</p></section>
      <section class="card" aria-label="${m('compare.standing')}"><h4>${m('compare.standing')}</h4><p>${m('example.standing', { value: number(standing) })}</p></section>
      <section class="card" aria-label="${m('compare.evidence')}"><h4>${m('compare.evidence')}</h4><p>${m('example.evidence')}</p></section>
      <section class="card" aria-label="${m('compare.prior')}"><h4>${m('compare.prior')}</h4><p>${m('example.prior')}</p></section>
    </div>
    <div class="notice" data-suggestion><strong>${m('suggestion.label')}</strong><p>${m('example.suggest')}</p></div>
  </section>`
}

/** The demonstration screen: what an exception is, that a flag never decides, what can arrive, and one labelled example case. */
export const renderAidExceptions = (state = {}) => {
  const t = tools(state)
  const { m } = t
  return html`<section class="stack" aria-labelledby="exc-h" data-aid-exceptions>
    <h1 id="exc-h">${m('title')}</h1>
    <p>${m('intro')}</p>
    <p data-flag-note>${m('flags')}</p>
    <p class="muted">${m('source.demo')}</p>
    <div class="card" data-exception-queue>
      <h2>${m('queue.title')}</h2>
      <p data-exception-count aria-live="polite">${m('queue.count', { count: 0 })}</p>
      <div data-exceptions-empty><p>${m('queue.empty')}</p>${queueKinds(m)}<p class="muted">${m('queue.where')}</p></div>
    </div>
    ${exampleCase(state, t)}
    <h2>${m('decided.title')}</h2>
    <p>${m('decided.none')}</p>
  </section>`
}
