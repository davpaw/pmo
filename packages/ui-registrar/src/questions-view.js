import { button, createFormatters, html, statusPill, toHtml } from '@highered/shared-ui'
import { QUESTIONS, answerFor } from './questions-model.js'
import { sayQuestion, sayQuestionPlain } from './questions-copy.js'
import { sayPreparePlain } from './prepare-copy.js'

/**
 * The registrar's Ten questions screen (step 8.23.21; the prototype the owner approved on 2026-12-20). The ten questions are fixed, so
 * they are buttons; an answer counts first and names its source, or says it is not yet available and which step adds it. Asking only
 * reads: it changes what is shown and opens no student, decision or record (G-037).
 */
const unescape = (text) => String(text).replace(/&(amp|lt|gt|quot|#39);/g, (_m, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[n])

const renderAnswer = (state, answer) => {
  const say = sayQuestion(state), plain = sayQuestionPlain(state), f = createFormatters(state.preferences ?? {})
  const number = (value) => (Number.isFinite(value) ? unescape(toHtml(f.number(value))) : plain('out.not-loaded'))
  const open = (route) => (route && route !== 'inbox' ? html`<div class="row">${button({ label: say(`open.${route}`), kind: 'quiet', data: { action: 'navigate', route } })}</div>` : '')
  if (answer.outcome === 'unavailable') {
    return html`<section class="card stack" data-question-answer="${answer.id}" data-outcome="unavailable" role="status"><h2>${say('unavailable')}</h2><p>${say(`none.${answer.id}`)}</p><p class="muted">${say('step', { step: answer.step })}</p></section>`
  }
  if (answer.outcome !== 'answered') {
    return html`<section class="card stack" data-question-answer="${answer.id}" data-outcome="${answer.outcome}" role="status"><h2>${say(`out.${answer.outcome}`)}</h2>${answer.stepNote && answer.outcome === 'not-loaded' ? html`<p class="muted">${say('step', { step: answer.stepNote })}</p>` : ''}</section>`
  }
  const items = (answer.items ?? []).map((item) => {
    const label = item.id ? plain(`item.${item.id}`) : item.label
    return html`<div class="stat"><dt>${label}</dt><dd>${number(item.value)}</dd></div>`
  })
  const dates = (answer.dates ?? []).map((entry) => html`<li>${say('milestone.date', { milestone: sayPreparePlain(state)(`milestone.${entry.id}`), date: unescape(toHtml(f.date(new Date(entry.at).toISOString().slice(0, 10), { month: 'long', day: 'numeric', year: 'numeric' }))) })}</li>`)
  return html`<section class="card stack" data-question-answer="${answer.id}" data-outcome="answered" role="status"><h2>${say(`a.${answer.id}`, { count: answer.count })}</h2>
    ${items.length ? html`<dl class="stats">${items}</dl>` : ''}${dates.length ? html`<ul class="plain">${dates}</ul>` : ''}
    <p class="muted">${say(`src.${answer.id}`)}</p>${answer.stepNote ? html`<p class="muted">${say('later', { step: answer.stepNote })}</p>` : ''}
    ${answer.projection ? html`<p>${statusPill({ label: say('projection'), tone: 'info' })}</p>` : ''}${open(answer.route)}</section>`
}

export const renderQuestions = (state) => {
  const say = sayQuestion(state), asked = state.questionId ?? state.viewState?.questionId ?? null, answer = asked ? answerFor(state, asked) : null
  return html`<div class="stack" data-registrar-questions><h1>${say('title')}</h1>
    <div class="row" style="flex-wrap:wrap;gap:var(--space-2,8px)">${QUESTIONS.map((question) => button({ label: say(`q.${question.id}`), kind: asked === question.id ? 'primary' : 'secondary', data: { action: 'question-ask', id: question.id }, attributes: { 'aria-pressed': String(asked === question.id) } }))}</div>
    ${answer ? renderAnswer(state, answer) : ''}</div>`
}
