import { html } from '@highered/shared-ui'
import { BILL, DEGREE_PROGRESS, FINANCE, STUDENT, degreeFor } from './data.js'
import { chip } from './ui.js'

const money = (amount) => `$${amount.toLocaleString('en-US')}`
const sum = (items) => items.reduce((total, item) => total + item.amount, 0)

/** What the student owes after aid and payments. */
export const billBalance = () => sum(BILL.charges) - sum(BILL.credits)

export const progressTotals = (groups = DEGREE_PROGRESS.groups) => {
  const total = groups.reduce((n, group) => n + group.total, 0)
  const done = groups.reduce((n, group) => n + group.done, 0)
  return { total, done, left: total - done, percent: Math.round((done / total) * 100) }
}

const bar = (done, total, tone = '') => html`<span class="bar-track" aria-hidden="true"><span class="bar-fill ${tone}" style="width:${Math.max(2, Math.round((done / total) * 100))}%"></span></span>`

const renderMoney = (state) => {
  const charges = sum(BILL.charges)
  const aid = BILL.credits.filter((item) => item.kind === 'aid')
  const payments = BILL.credits.filter((item) => item.kind === 'payment')
  return html`<div class="stack">
    <header><h1>Money</h1><p class="muted">${STUDENT.term} bill for ${STUDENT.name}. Only you and the assistant, if you allow Financial, can see this.</p></header>
    <section class="card" aria-labelledby="owe-title">
      <h2 id="owe-title">What you owe</h2>
      <dl class="stats">
        <div class="stat stat--warn"><dt>Balance</dt><dd>${money(billBalance())}</dd><small>Due ${BILL.dueDate}</small></div>
        <div class="stat"><dt>Charges</dt><dd>${money(charges)}</dd></div>
        <div class="stat stat--ok"><dt>Aid</dt><dd>${money(sum(aid))}</dd><small>${aid.length} awards disbursed</small></div>
        <div class="stat"><dt>Paid</dt><dd>${money(sum(payments))}</dd></div>
      </dl>
      <p class="notice">${BILL.late}</p>
      <div class="row">
        <button type="button" class="btn btn--primary" data-action="ask-preset" data-text="What do I owe?">Ask: What do I owe?</button>
        ${!state.consent['ai-context:financial'] && chip('Assistant needs Financial permission', 'warn')}
      </div>
    </section>
    <div class="grid">
      <section class="card" aria-labelledby="charges-title">
        <h2 id="charges-title">Charges</h2>
        <ul class="plain">${BILL.charges.map((item) => html`<li class="request-row"><span>${item.label}</span><strong>${money(item.amount)}</strong></li>`)}</ul>
      </section>
      <section class="card" aria-labelledby="credits-title">
        <h2 id="credits-title">Aid and payments</h2>
        <ul class="plain">${BILL.credits.map((item) => html`<li class="request-row"><span>${item.label}</span><strong>-${money(item.amount)}</strong></li>`)}</ul>
      </section>
    </div>
    <p class="muted">${FINANCE.aid}. Bank details and household income are never shown to the assistant.</p>
  </div>`
}

const renderProgress = (state) => {
  const degree = degreeFor(state)
  const totals = progressTotals(degree.groups)
  return html`<div class="stack">
    <header><h1>Degree progress</h1><p class="muted">${degree.program}. ${degree.remainingLabel}. Finish: ${degree.finish}.</p>${degree.changed && html`<p>${chip('Updated after your advisor approved the program change', 'ok')}</p>`}</header>
    <section class="card" aria-labelledby="done-title">
      <h2 id="done-title">${totals.percent}% complete</h2>
      <p class="muted">${totals.done} of ${totals.total} credits done, ${totals.left} to go.</p>
      <ul class="bars">${degree.groups.map((group) => html`<li class="bar-row" data-group="${group.label}">
        <span>${group.label}</span>${bar(group.done, group.total, group.done === group.total ? 'bar-fill--ok' : '')}<span class="num">${group.done} / ${group.total}</span>
      </li>`)}</ul>
    </section>
    <section class="card" aria-labelledby="left-title">
      <h2 id="left-title">What is left</h2>
      <ul class="plain">${degree.remaining.map((course) => html`<li class="today"><strong>${course.code}</strong><span>${course.title}<small>${course.credits} credits · ${course.group} · ${course.offered}</small></span></li>`)}</ul>
      <div class="row">
        <button type="button" class="btn btn--primary" data-action="navigate" data-route="schedule">Plan next term</button>
        <button type="button" class="btn" data-action="ask-preset" data-text="What is left to graduate?">Ask: What is left to graduate?</button>
        <button type="button" class="btn btn--quiet" data-action="ask-preset" data-text="Switch me to computer science and graduate by May 2029">Try: switch to computer science</button>
      </div>
    </section>
  </div>`
}

export const STUDENT_VIEWS = Object.freeze({ money: renderMoney, progress: renderProgress })
