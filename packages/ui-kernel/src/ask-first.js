import { askBox, button, html } from '@highered/shared-ui'
import { routesFor } from './route-access.js'
import { shellMessage as t, shellText } from './shell-copy.js'
import { asksFor } from './asks.js'
import { routeLabelText } from './route-label.js'

/**
 * The ask-first home (step 8.2.20, the approved 8.2.15 prototype): the ask box is the first and largest control in the main
 * column, with one lead pill under it (What can I do?; typing "about this page" still returns the screen's explanation). "What can I do?", typed or tapped, is answered with
 * option pills drawn from the role's declared asks (asks.js), filtered by the role's grants and reads. Choosing a pill runs the
 * governed ask through the same host action as typing it; the assistant explains and suggests, the person decides (G-037).
 *
 * Extension point for the answer and change boxes (8.2.21): renderAskFirst takes `below`, markup drawn directly under the ask box
 * and its answer, so relevant boxes sit under the ask without changing it; ANSWER_KINDS lists the kinds of answer the kernel draws
 * itself, so another kind is one more entry in renderKernelAnswer.
 */

/** The kinds of answer the kernel draws itself (the host sets answer.kind; the connected host sets answer.status). */
export const KERNEL_ANSWER_KINDS = Object.freeze(['options', 'about', 'route'])
export const kernelAnswerKind = (answer) => (KERNEL_ANSWER_KINDS.includes(answer?.kind) ? answer.kind : KERNEL_ANSWER_KINDS.includes(answer?.status) ? answer.status : null)

/** The id of the ask box at the top of the main column (the compact header and the mobile shell keep their own). */
export const ASK_INPUT_ID = 'ask-first-input'

/** The id the answer region has, so a pill that was chosen can move focus to its answer. */
export const ASK_ANSWER_ID = 'ask-answer'

/** One option pill: it hands the ask it was drawn from to the host's ask action (bootstrap reads these attributes). */
const optionPill = (state, ask) => html`<li>${button({
  label: html`<bdi>${ask.title}</bdi>${ask.kind === 'change' ? html` <span class="sr-only">(${t(state, 'asks.changeNote')})</span>` : ''}`,
  data: { action: 'ask-preset', text: ask.example, 'ask-id': ask.context.ask, 'ask-module': ask.context.module, 'ask-role': ask.context.role, kind: ask.kind },
})}</li>`

const pillList = (state, meta, label) => {
  const { asks } = asksFor(state, meta)
  return asks.length
    ? html`<ul class="ask-pills" aria-label="${label}">${asks.map((ask) => optionPill(state, ask))}</ul>`
    : html`<p class="muted" role="status">${t(state, 'asks.none')}</p>`
}

const currentScreen = (state, meta) => {
  const item = (meta.routes?.[state.role] || []).find((route) => route.id === state.route)
  return routeLabelText(item?.label, state) || state.route || ''
}

/** The kernel's own answers: the option pills, the page explanation, and a route a pill opens. Every one is read-only. */
export const renderKernelAnswer = (state, meta, answer) => {
  const kind = kernelAnswerKind(answer)
  if (!kind) return ''
  const asked = html`<p class="eyebrow"><bdi>${t(state, 'youAsked', { utterance: answer.utterance })}</bdi></p>`
  const dismiss = button({ label: t(state, 'dismiss'), data: { action: 'dismiss-answer' } })
  const screen = kind === 'route' ? routeLabelText((meta.routes?.[state.role] || []).find((route) => route.id === answer.route)?.label, state) || answer.route : currentScreen(state, meta)
  const body = kind === 'options'
    ? html`<h2>${t(state, 'asks.optionsTitle')}</h2><p class="muted">${t(state, 'asks.optionsLead')}</p>${pillList(state, meta, t(state, 'asks.options'))}`
    : kind === 'about'
      ? html`<h2>${t(state, 'asks.aboutTitle', { screen })}</h2>${answer.explanation
        ? html`<p data-explanation><bdi>${answer.explanation}</bdi></p>${answer.sources?.length ? html`<p class="muted" data-explanation-sources>${t(state, 'asks.aboutUsed')} <bdi>${answer.sources.join(', ')}</bdi></p>` : ''}<p class="muted">${t(state, 'asks.aboutDecide')}</p>`
        : html`<p role="status" data-explanation-unavailable>${t(state, 'asks.aboutUnavailable')}</p>${asksFor(state, meta).asks.length ? html`<p>${t(state, 'asks.aboutCan')}</p>${pillList(state, meta, t(state, 'asks.options'))}` : html`<p class="muted" role="status">${t(state, 'asks.aboutNone')}</p>`}`}`
      : html`<h2>${t(state, 'asks.open', { screen })}</h2><p>${t(state, 'asks.openLine', { screen })}</p>`
  const open = kind === 'route' && routesFor(meta.routes?.[state.role], state.actor).some((route) => route.id === answer.route)
    ? button({ label: t(state, 'asks.open', { screen }), kind: 'primary', data: { action: 'navigate', route: answer.route } })
    : ''
  return html`<section class="card answer answer--${kind}" id="${ASK_ANSWER_ID}" data-container="answer" role="region" tabindex="-1" aria-label="${t(state, 'answer')}">
    ${asked}${body}
    <div class="row">${open}${dismiss}</div>
  </section>`
}

/** The lead pills: the two asks every role has. They are ordinary typed asks, so a pill and the same words typed give the same answer. */
const leadPills = (state) => html`<div class="ask-first__lead" role="group" aria-label="${t(state, 'asks.group')}">
  ${button({ label: html`<bdi>${t(state, 'asks.whatCanIDo')}</bdi>`, kind: 'primary', data: { action: 'ask-preset', text: shellText(state, 'asks.whatCanIDo') } })}
</div>`

/**
 * The top of the main column: the ask box (the shell's `askBox`, so its markup and the `ask` form binding are unchanged), the
 * lead pills, the answer, then `below`. The ask box is drawn only when `ask` is given, so a host that must not offer asks
 * (a read-only or signed-out workspace) draws nothing here. `ask` is { id, placeholder }.
 */
export const renderAskFirst = (state, meta, { ask, answer = '', below = '' } = {}) => html`<div class="ask-first" data-container="ask-first">
  ${ask ? html`<div class="ask-first__box">${askBox({ id: ask.id, label: t(state, 'askLabel'), placeholder: ask.placeholder || t(state, 'asks.placeholder'), submitLabel: t(state, 'ask') })}</div>${leadPills(state)}` : ''}
  ${answer}${below}
</div>`

/** The lead pills for the mobile shell's ask box: the same two asks as plain suggestion texts. */
export const leadSuggestions = (state) => [shellText(state, 'asks.whatCanIDo')]
