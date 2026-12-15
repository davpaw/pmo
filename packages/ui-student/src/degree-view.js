import { button, eyebrow, html, raw } from '@highered/shared-ui'
import { bar, chip } from '@highered/ui-kernel'
import { acceptanceText, acceptanceView } from './acceptance-copy.js'
import { PACES, PROGRESS_UNIT, degreeOf, emptyDegreeUi, whatIf } from './degree-model.js'
import { formattersFor } from './schedule-model.js'
import { plainOf } from './schedule-copy.js'

/**
 * The Degree progress screen: where the student is, what each part of the degree needs in its own unit, what is left, an
 * unofficial what-if for the pace and a draft of next term the student confirms. Connected, every figure is a field of the
 * platform's audit; demonstration data has the same shape. Words are in degree-copy.js and numbers and dates use the
 * shared formatters (G-036).
 */
const m = (state, id, values) => acceptanceView(state, id, values)
const text = (state, id, values) => acceptanceText(state, id, values)
export const degreeUiOf = (state) => ({ ...emptyDegreeUi(), ...(state.resources ? state.viewState?.degreeUi : state.degreeUi) })
const monthYear = (state, { year, month }) => new Intl.DateTimeFormat(formattersFor(state).locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1)))
const number = (state) => (value) => plainOf(formattersFor(state).number(value))

const status = (state) => {
  const held = state.resources?.[PROGRESS_UNIT]
  if (!held || held.status === 'loading') return 'loading'
  if (held.status === 'no-result' || (held.data?.data ?? held.data)?.found === false) return 'none'
  return held.status === 'loaded' && degreeOf(state) ? 'ready' : 'unavailable'
}

const notice = (state, ui) => {
  if (!ui.notice) return ''
  if (ui.notice.kind === 'sent') return html`<p role="status" data-degree-notice="sent">${m(state, 'degree.plan.sent')}</p>`
  if (ui.notice.kind === 'sentDemo') return html`<p role="status" data-degree-notice="sent">${m(state, 'degree.plan.sentDemo')}</p>`
  const key = `degree.plan.reason.${ui.notice.code}`, known = acceptanceText(state, key) !== key
  return html`<p role="alert" data-degree-notice="refused"><span class="ds-pill ds-pill--danger">${m(state, 'degree.plan.refused', { reason: text(state, known ? key : 'degree.plan.reason.other') })}</span></p>`
}

const groupRow = (state, group) => {
  const n = number(state), label = group.label ?? text(state, `degree.group.${group.id}`)
  if (group.done === null) return html`<li class="bar-row" data-group="${group.id}"><span>${label}</span><span class="muted">${m(state, 'degree.group.unknown')}</span></li>`
  const words = m(state, group.unit === 'courses' ? 'degree.group.courses' : 'degree.group.credit', { done: n(group.done), total: n(group.total), left: n(Math.max(0, group.total - group.done)) })
  return html`<li class="bar-row" data-group="${group.id}"><span>${label}</span>${bar(group.done, Math.max(1, group.total), group.done >= group.total ? 'bar-fill--ok' : '')}<span class="num">${words}</span></li>`
}

const courseLine = (state, course) => (course.group || course.offered
  ? m(state, 'degree.course', { credits: course.credits, group: course.group ?? '', offered: course.offered ?? '' }) : m(state, 'degree.courseCredits', { credits: course.credits }))

const whatIfCard = (state, model, ui) => {
  const pace = PACES.includes(ui.pace) ? ui.pace : null
  const effect = pace ? whatIf(model, pace) : null
  return html`<section class="card stack" aria-labelledby="degree-whatif-title" data-degree-whatif>
    <h2 id="degree-whatif-title">${m(state, 'degree.whatif.title')}</h2>
    <form data-form="degree-whatif" class="row" novalidate>
      <label for="degree-pace">${m(state, 'degree.whatif.label')}</label>
      <select id="degree-pace" name="pace">${PACES.map((value) => html`<option value="${value}" ${(pace ?? model.pace) === value ? raw('selected') : ''}>${value}</option>`)}</select>
      <button type="submit" class="btn">${text(state, 'degree.whatif.button')}</button>
    </form>
    ${effect ? html`<p role="status" data-degree-whatif-result="${effect.shift}">${m(state, effect.shift < 0 ? 'degree.whatif.resultEarlier' : 'degree.whatif.result', { pace: effect.pace, terms: effect.terms, date: monthYear(state, effect.finish), shift: Math.abs(effect.shift) })}</p>` : ''}
    <p class="muted" data-degree-unofficial>${m(state, 'degree.whatif.unofficial')}</p>
  </section>`
}

const planCard = (state, model, ui) => {
  if (ui.plan === null) return html`<div class="row">${button({ label: text(state, 'degree.plan.open'), kind: 'primary', data: { action: 'degree-plan-open' } })}</div>`
  const chosen = new Set(ui.plan), picked = model.remaining.filter((course) => chosen.has(course.id))
  if (ui.confirm && picked.length) {
    return html`<section class="card stack" role="group" aria-labelledby="degree-plan-review-title" data-degree-plan-review>
      <h2 id="degree-plan-review-title">${m(state, 'degree.plan.reviewTitle')}</h2>
      <p>${m(state, 'degree.plan.reviewList', { count: picked.length, list: plainOf(formattersFor(state).list(picked.map((course) => `${course.code} ${course.title}`.trim()))) })}</p>
      <p class="muted">${m(state, 'degree.plan.intro')}</p>
      <div class="row">${button({ label: text(state, 'degree.plan.send'), kind: 'primary', data: { action: 'degree-plan-send' } })}${button({ label: text(state, 'degree.plan.back'), data: { action: 'degree-plan-back' } })}</div>
    </section>`
  }
  return html`<section class="card stack" aria-labelledby="degree-plan-title" data-degree-plan>
    <h2 id="degree-plan-title">${m(state, 'degree.plan.title')}</h2><p>${m(state, 'degree.plan.intro')}</p>
    <form data-form="degree-plan" class="stack" novalidate>
      <ul class="plain">${model.remaining.map((course) => html`<li><label><input type="checkbox" name="course" value="${course.id}" ${chosen.has(course.id) ? raw('checked') : ''}> <strong>${course.code}</strong> ${course.title}</label></li>`)}</ul>
      ${ui.error ? html`<p role="alert"><span class="ds-pill ds-pill--danger">${m(state, 'degree.plan.none')}</span></p>` : ''}
      <div class="row"><button type="submit" class="btn btn--primary">${text(state, 'degree.plan.review')}</button>${button({ label: text(state, 'degree.plan.cancel'), data: { action: 'degree-plan-close' } })}</div>
    </form>
  </section>`
}

export const renderProgress = (state) => {
  if (state.resources) {
    const code = status(state)
    if (code !== 'ready') return html`<div class="stack" data-degree-status="${code}"><header>${eyebrow({ text: text(state, 'degree.title') })}<h1>${m(state, 'degree.title')}</h1></header><p role="status">${m(state, `degree.status.${code}`)}</p></div>`
  }
  const model = degreeOf(state)
  const ui = degreeUiOf(state), n = number(state)
  const percent = model.required > 0 ? Math.round((model.earned / model.required) * 100) : 0
  const summary = model.courseCount === null ? m(state, 'degree.summary', { program: model.program, credits: model.creditsLeft }) : m(state, 'degree.summaryCourses', { program: model.program, courses: model.courseCount, credits: model.creditsLeft })
  return html`<div class="stack" data-degree data-degree-source="${model.source}">
    <header>${eyebrow({ text: text(state, 'degree.title') })}<h1>${m(state, 'degree.title')}</h1>
      <p class="muted">${summary}</p><p class="muted">${m(state, 'degree.inProgress')}</p>
      <p data-degree-finish>${m(state, 'degree.finish', { date: monthYear(state, model.baseFinish) })} <span class="muted">${m(state, 'degree.finishNote')}</span></p>
      ${model.changed ? html`<p>${chip(text(state, 'degree.changed'), 'ok')}</p>` : ''}</header>
    ${notice(state, ui)}
    <section class="card" aria-labelledby="done-title">
      <h2 id="done-title">${m(state, 'degree.percent', { percent: plainOf(formattersFor(state).number(percent / 100, { style: 'percent' })) })}</h2>
      <p class="muted">${m(state, 'degree.credits', { done: n(model.earned), total: n(model.required), left: n(model.creditsLeft) })}</p>
      <h3>${m(state, 'degree.groups')}</h3>
      <ul class="bars">${model.groups.map((group) => groupRow(state, group))}</ul>
    </section>
    <section class="card" aria-labelledby="left-title">
      <h2 id="left-title">${m(state, 'degree.left')}</h2>
      ${model.requirementsLoaded ? '' : html`<p class="notice" data-degree-not-loaded>${m(state, 'degree.notLoaded')}</p>`}
      ${model.requirementsLoaded && model.remaining.length === 0 ? html`<p>${m(state, 'degree.leftNone')}</p>` : html`<ul class="plain">${model.remaining.map((course) => html`<li class="today" data-course="${course.id}"><strong>${course.code}</strong><span>${course.title}<small>${courseLine(state, course)}</small></span></li>`)}</ul>`}
      <div class="row">${model.remaining.length ? planCard(state, model, ui) : ''}
        ${button({ label: text(state, 'degree.ask'), data: { action: 'ask-preset', text: 'What is left to graduate?' } })}
        ${model.source === 'demo' ? button({ label: text(state, 'degree.try'), kind: 'quiet', data: { action: 'ask-preset', text: 'Switch me to computer science and graduate by May 2029' } }) : ''}</div>
    </section>
    ${whatIfCard(state, model, ui)}
  </div>`
}
