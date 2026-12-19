import { button, contextBox, html, statusPill } from '@highered/shared-ui'
import { shellMessage as t, shellText } from './shell-copy.js'
import { boxesFor } from './asks.js'

/**
 * The answer and change boxes under the ask (step 8.2.21, the approved 8.2.15 prototype). They are drawn from the role's asks
 * that declare a `box` (asks.js): a box appears only when its ask is permitted and relevant to this person now, so with nothing
 * relevant nothing is drawn and the home shows the ask box and pills only. Every box is also an ask: its example pill hands
 * the ask to the host's ask action, the same governed path as typing it or choosing it under What can I do? (G-037: the assistant
 * proposes, the person approves, nothing changes without that approval).
 */
export const BOXES_CONTAINER = 'boxes'

const askData = (box, action) => ({ action, text: box.example, 'ask-id': box.context.ask, 'ask-module': box.context.module, 'ask-role': box.context.role, kind: box.kind })

/**
 * A box that only reads information (8.2.63) has nothing to run, explain or dispute: it shows its values and one example pill.
 * The same markup and classes as the shared context box, without its three action buttons. Change boxes keep the shared box
 * and its explicit confirmation, because nothing changes without it.
 */
const answerBoxView = (state, box, id) => html`<article class="ds-box ds-box--answer" data-container="box-${id}" data-box="${id}" data-kind="answer" aria-labelledby="box-${id}-title">
  <header class="ds-box__head">
    <p class="ds-box__kind">${statusPill({ label: t(state, 'boxes.answer'), tone: 'info' })}</p>
    <h3 class="ds-box__title" id="box-${id}-title"><bdi>${box.title}</bdi></h3>
  </header>
  ${box.values.length ? html`<dl class="ds-box__values">${box.values.map((item) => html`<div><dt><bdi>${item.label}</bdi></dt><dd><bdi>${item.value}</bdi></dd></div>`)}</dl>` : ''}
  <ul class="ds-box__pills" aria-label="${t(state, 'boxes.examples')}"><li>${button({ label: html`<bdi>${box.example}</bdi>`, data: askData(box, 'ask-preset') })}</li></ul>
</article>`

const boxView = (state, box) => {
  const change = box.kind === 'change'
  const id = box.id.replace(/[^a-zA-Z0-9_-]/g, '-')
  if (!change) return answerBoxView(state, box, id)
  return contextBox({
    id, kind: box.kind, title: html`<bdi>${box.title}</bdi>`,
    kindLabel: t(state, change ? 'boxes.change' : 'boxes.answer'), approvalLabel: t(state, 'boxes.needsApproval'),
    values: box.values.map((item) => ({ label: html`<bdi>${item.label}</bdi>`, value: html`<bdi>${item.value}</bdi>` })),
    examplesLabel: t(state, 'boxes.examples'),
    examples: [{ label: html`<bdi>${box.example}</bdi>`, data: askData(box, 'ask-preset') }],
    run: { label: t(state, 'boxes.run'), data: change ? { action: 'box-run', box: id } : askData(box, 'ask-preset') },
    explain: { label: t(state, 'boxes.explain'), text: html`${box.explain ? html`<bdi>${box.explain}</bdi> ` : ''}${t(state, 'boxes.explainChange')}` },
    different: { label: t(state, 'boxes.different'), data: { action: 'box-different', box: id, unavailable: shellText(state, 'boxes.noFeedback') } },
    confirm: change ? { text: t(state, 'boxes.confirm'), sendLabel: t(state, 'boxes.send'), cancelLabel: t(state, 'boxes.cancel'), sendData: askData(box, 'ask-preset') } : null,
  })
}

/** The boxes for the current screen, or an empty string when none is relevant. */
export const renderBoxes = (state, meta) => {
  const boxes = boxesFor(state, meta)
  if (!boxes.length) return ''
  return html`<section class="ask-boxes" data-container="${BOXES_CONTAINER}" aria-label="${t(state, 'boxes.group')}">
    <ul class="ask-boxes__list">${boxes.map((box) => html`<li>${boxView(state, box)}</li>`)}</ul>
  </section>`
}
