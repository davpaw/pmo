import { createFormatters, html, toHtml } from '@highered/shared-ui'
import { bar, chip, money } from '@highered/ui-kernel'
import { BILL, DEGREE_PROGRESS, FINANCE, GOVERNMENT_AID_CARD, STUDENT, STUDENT_AID_DISBURSEMENT_READ, degreeFor } from './data.js'

const sum = (items) => items.reduce((total, item) => total + item.amount, 0)

/** What the student owes after aid and payments. */
export const billBalance = () => sum(BILL.charges) - sum(BILL.credits)

export const progressTotals = (groups = DEGREE_PROGRESS.groups) => {
  const total = groups.reduce((n, group) => n + group.total, 0)
  const done = groups.reduce((n, group) => n + group.done, 0)
  return { total, done, left: total - done, percent: Math.round((done / total) * 100) }
}


export const renderMoney = (state) => {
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
    ${renderGovernmentAidCard(state)}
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

export const renderProgress = (state) => {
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
        <button type="button" class="btn btn--primary" data-action="navigate" data-route="registration">Plan next term</button>
        <button type="button" class="btn" data-action="ask-preset" data-text="What is left to graduate?">Ask: What is left to graduate?</button>
        <button type="button" class="btn btn--quiet" data-action="ask-preset" data-text="Switch me to computer science and graduate by May 2029">Try: switch to computer science</button>
      </div>
    </section>
  </div>`
}

const governmentAid = (award) => /grant|loan|pell|federal/i.test(`${award.type || ''} ${award.name || ''}`)

export const governmentAidCardModel = (state) => {
  const read = state.reads?.[STUDENT_AID_DISBURSEMENT_READ]
  const resource = state.resources?.[STUDENT_AID_DISBURSEMENT_READ]
  const status = resource?.status || read?.status
  const payload = resource?.data?.data ?? resource?.data ?? read?.data
  const data = payload?.data ?? payload

  if (status === 'loading') return { status: 'loading', postedCents: null, nextDepositCents: null, nextDepositOn: null }
  if (status === 'not-loaded') return { status: 'not-loaded', postedCents: null, nextDepositCents: null, nextDepositOn: null }
  if (status === 'no-result') return { status: 'no-result', postedCents: null, nextDepositCents: null, nextDepositOn: null }
  if (status && ['denied', 'failed', 'not-available', 'session-expired', 'step-up-required'].includes(status)) return { status: 'unavailable', postedCents: null, nextDepositCents: null, nextDepositOn: null }

  if (status === 'loaded' && data?.found !== false && Array.isArray(data?.awards)) {
    const awards = data.awards.filter(governmentAid).filter((award) => award.state !== 'declined')
    const posted = awards.filter((award) => award.state === 'disbursed')
    const scheduled = awards.filter((award) => award.state !== 'disbursed' && award.expectedOn)
      .sort((a, b) => String(a.expectedOn).localeCompare(String(b.expectedOn)))
    const postedCents = posted.reduce((total, award) => total + (Number.isInteger(award.amountCents) ? award.amountCents : 0), 0)
    const next = scheduled[0] || null
    return { status: next ? 'scheduled' : posted.length ? 'posted' : 'pending', postedCents, nextDepositCents: next?.amountCents ?? null, nextDepositOn: next?.expectedOn || null }
  }
  return { status: 'demo', postedCents: GOVERNMENT_AID_CARD.postedCents, nextDepositCents: GOVERNMENT_AID_CARD.nextDepositCents, nextDepositOn: GOVERNMENT_AID_CARD.nextDepositOn }
}

const renderGovernmentAidCard = (state) => {
  const model = governmentAidCardModel(state)
  const format = createFormatters(state.preferences)
  const amount = (cents) => cents === null ? '' : toHtml(format.currency(cents / 100, 'USD', { minimumFractionDigits: 0, maximumFractionDigits: 2 }))
  const date = model.nextDepositOn ? toHtml(format.date(model.nextDepositOn, { dateStyle: 'medium' })) : ''
  const statusText = {
    loading: 'Loading government aid disbursements.',
    'not-loaded': 'Government aid disbursement records are not published yet.',
    'no-result': 'No government aid disbursement is on file.',
    unavailable: 'Government aid disbursement data is unavailable right now.',
    pending: 'Government aid is waiting for a published deposit date.',
  }
  return html`<section class="card" aria-labelledby="government-aid-title">
    <h2 id="government-aid-title">Government aid</h2>
    ${model.status === 'demo' || model.status === 'posted' || model.status === 'scheduled'
      ? html`<dl class="impact">
          <div><dt>Posted to your account</dt><dd>${amount(model.postedCents)}</dd></div>
          <div><dt>Next scheduled deposit</dt><dd>${model.nextDepositOn ? html`${amount(model.nextDepositCents)} <small>${date}</small>` : 'Not scheduled'}</dd></div>
        </dl>`
      : html`<p class="muted">${statusText[model.status] || 'Government aid status is pending.'}</p>`}
  </section>`
}

