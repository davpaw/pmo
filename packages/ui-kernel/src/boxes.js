import { button, html, statusPill } from '@highered/shared-ui'
import { shellMessage as t } from './shell-copy.js'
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
 * A box is its values and one example pill (8.2.63, 8.2.66). The pill is the ask itself: a change box's pill asks the assistant for a
 * proposal, which the person reviews and confirms before anything changes, so the box needs no Run it, Explain or "This should be
 * different" buttons. Explaining is asked in words ("explain this").
 */
const boxView = (state, box) => {
  const change = box.kind === 'change'
  const id = box.id.replace(/[^a-zA-Z0-9_-]/g, '-')
  return html`<article class="ds-box ds-box--${change ? 'change' : 'answer'}" data-container="box-${id}" data-box="${id}" data-kind="${change ? 'change' : 'answer'}" aria-labelledby="box-${id}-title">
  <header class="ds-box__head">
    <p class="ds-box__kind">${statusPill({ label: t(state, change ? 'boxes.change' : 'boxes.answer'), tone: change ? 'warn' : 'info' })}${change ? html` <span class="ds-box__approval">${statusPill({ label: t(state, 'boxes.needsApproval'), tone: 'warn' })}</span>` : ''}</p>
    <h3 class="ds-box__title" id="box-${id}-title"><bdi>${box.title}</bdi></h3>
  </header>
  ${box.values.length ? html`<dl class="ds-box__values">${box.values.map((item) => html`<div><dt><bdi>${item.label}</bdi></dt><dd><bdi>${item.value}</bdi></dd></div>`)}</dl>` : ''}
  <ul class="ds-box__pills" aria-label="${t(state, 'boxes.examples')}"><li>${button({ label: html`<bdi>${box.example}</bdi>`, data: askData(box, 'ask-preset') })}</li></ul>
</article>`
}

/** The boxes for the current screen, or an empty string when none is relevant. */
export const renderBoxes = (state, meta) => {
  const boxes = boxesFor(state, meta)
  if (!boxes.length) return ''
  return html`<section class="ask-boxes" data-container="${BOXES_CONTAINER}" aria-label="${t(state, 'boxes.group')}">
    <ul class="ask-boxes__list">${boxes.map((box) => html`<li>${boxView(state, box)}</li>`)}</ul>
  </section>`
}
