import { button, eyebrow, html, statusPill } from '@highered/shared-ui'
import { acceptanceText, acceptanceView } from './acceptance-copy.js'
import { accountStatus, emptyMoneyUi, moneyOf, CURRENCY } from './money-model.js'
import { renderGovernmentAidCard } from './views-money.js'
import { formattersFor } from './schedule-model.js'
import { plainOf } from './schedule-copy.js'

/**
 * The Money screen: what the student owes and how it is worked out, from the platform's fields, with the actions the platform
 * offers (pay, or a payment plan with its parts and dates) as requests the student reviews and confirms. Nothing is invented: a
 * due date or late fee the platform does not hold is not shown. Money and dates go through the shared formatters, and the
 * words are in money-copy.js (G-036). Pay and plan appear only when connected, because only then does the platform offer them.
 */
const m = (state, id, values) => acceptanceView(state, id, values)
const text = (state, id, values) => acceptanceText(state, id, values)
export const moneyUiOf = (state) => ({ ...emptyMoneyUi(), ...(state.resources ? state.viewState?.moneyUi : state.moneyUi) })
const amountOf = (state) => (value) => plainOf(formattersFor(state).currency(value / 100, CURRENCY))
const dayOf = (state) => (value) => (value ? plainOf(formattersFor(state).date(value, { dateStyle: 'long' })) : '')

const notice = (state, ui) => {
  if (ui.notice?.kind === 'sent') return html`<p role="status" data-money-notice="sent">${m(state, 'money.sent')}</p>`
  if (ui.notice?.kind !== 'refused') return ''
  const key = `money.reason.${ui.notice.code}`, known = acceptanceText(state, key) !== key
  return html`<p role="alert" data-money-notice="refused"><span class="ds-pill ds-pill--danger">${m(state, 'money.refused', { reason: text(state, known ? key : 'money.reason.other') })}</span></p>`
}

const parts = (state, schedule) => {
  const amount = amountOf(state), day = dayOf(state)
  return html`<ol class="plain" aria-label="${text(state, 'money.parts')}" data-money-parts>${schedule.map((part) => html`<li data-money-part="${part.number}">${m(state, 'money.part', { number: part.number, amount: amount(part.cents), date: day(part.dueOn) })}</li>`)}</ol>`
}

const confirm = (state, model, ui) => {
  const amount = amountOf(state)
  const pay = ui.confirm === 'pay'
  return html`<section class="card stack" role="group" aria-labelledby="money-confirm-title" data-money-confirm="${ui.confirm}">
    <h2 id="money-confirm-title">${pay ? m(state, 'money.confirmPay', { amount: amount(model.balanceCents) }) : m(state, 'money.confirmPlan')}</h2>
    ${pay ? '' : parts(state, model.offer.schedule)}
    <p class="muted">${m(state, pay ? 'money.confirmPayNote' : 'money.confirmPlanNote')}</p>
    <div class="row">
      ${button({ label: text(state, 'money.send'), kind: 'primary', data: { action: 'money-send' } })}
      ${button({ label: text(state, 'money.back'), data: { action: 'money-back' } })}
    </div>
  </section>`
}

const actions = (state, model, ui) => {
  if (model.source !== 'server' || model.balanceCents <= 0) return ''
  if (ui.confirm === 'pay' || (ui.confirm === 'plan' && model.offer)) return confirm(state, model, ui)
  const amount = amountOf(state), day = dayOf(state)
  return html`<section class="card stack" aria-labelledby="money-actions-title" data-money-actions>
    <h2 id="money-actions-title">${m(state, 'money.actions')}</h2>
    ${model.plan ? html`<p data-money-plan="active">${model.plan.nextDueOn ? m(state, 'money.planNow', { paid: model.plan.paid, count: model.plan.installments, amount: amount(model.plan.installmentCents), date: day(model.plan.nextDueOn) }) : m(state, 'money.planNowNoDate', { paid: model.plan.paid, count: model.plan.installments })}</p>`
      : model.offer ? html`<div data-money-plan="offer"><h3>${m(state, 'money.parts')}</h3>${parts(state, model.offer.schedule)}</div>` : ''}
    <div class="row">
      ${button({ label: text(state, 'money.pay', { amount: amount(model.balanceCents) }), kind: 'primary', data: { action: 'money-ask', what: 'pay' } })}
      ${model.offer ? button({ label: text(state, 'money.plan'), data: { action: 'money-ask', what: 'plan' } }) : ''}
    </div>
  </section>`
}

const assistant = (state) => {
  const on = state.consent?.['ai-context:financial'] === true
  return html`<section class="card stack" aria-labelledby="money-assistant-title" data-money-assistant="${on ? 'on' : 'off'}">
    <h2 id="money-assistant-title">${m(state, 'money.assistant.title')}</h2>
    ${on ? '' : html`<p>${m(state, 'money.assistant.off')}</p>`}
    <div class="row">
      ${on ? button({ label: text(state, 'money.assistant.ask'), kind: 'primary', data: { action: 'ask-preset', text: 'What do I owe?' } })
        : html`${button({ label: text(state, 'money.assistant.allow'), kind: 'primary', data: { action: 'grant-and-ask', scope: 'ai-context:financial', text: 'What do I owe?' } })}${button({ label: text(state, 'money.assistant.privacy'), data: { action: 'navigate', route: 'trust' } })}`}
    </div>
  </section>`
}

const ledger = (state, id, rows, none, note = '') => {
  const amount = amountOf(state)
  return html`<section class="card" aria-labelledby="${id}-title">
    <h2 id="${id}-title">${m(state, id === 'money-charges' ? 'money.chargesList' : 'money.creditsList')}</h2>${note}
    ${rows.length === 0 ? html`<p class="muted">${m(state, none)}</p>` : html`<ul class="plain">${rows.map((row) => html`<li class="request-row"><span>${row.label}</span><strong>${amount(row.cents)}</strong></li>`)}</ul>`}
  </section>`
}

const unavailable = (state, status) => html`<div class="stack" data-money-status="${status}">
  <header>${eyebrow({ text: text(state, 'money.title') })}<h1>${m(state, 'money.title')}</h1></header>
  <p role="status">${m(state, `money.status.${status}`)}</p>
</div>`

export const renderMoney = (state) => {
  if (state.resources) { const status = accountStatus(state); if (status !== 'ready') return unavailable(state, status) }
  const model = moneyOf(state)
  if (!model) return unavailable(state, 'unavailable')
  const ui = moneyUiOf(state), amount = amountOf(state), day = dayOf(state)
  const credits = model.credits
  const differs = model.aidOffice && model.aidOffice.disbursedCents !== model.aidCents
  const waiting = model.aidOffice && !differs && model.aidOffice.receivedCents > model.aidOffice.disbursedCents
  const how = model.otherCreditsCents > 0
    ? m(state, 'money.howOther', { charges: amount(model.chargesCents), aid: amount(model.aidCents), paid: amount(model.paidCents), other: amount(model.otherCreditsCents), balance: amount(model.balanceCents) })
    : m(state, 'money.how', { charges: amount(model.chargesCents), aid: amount(model.aidCents), paid: amount(model.paidCents), balance: amount(model.balanceCents) })
  return html`<div class="stack" data-money data-money-source="${model.source}">
    <header>${eyebrow({ text: text(state, 'money.title') })}<h1>${m(state, 'money.title')}</h1><p class="muted">${model.term ? m(state, 'money.intro', { term: model.term }) : m(state, 'money.introNoTerm')}</p></header>
    ${notice(state, ui)}
    <section class="card" aria-labelledby="owe-title">
      <h2 id="owe-title">${m(state, 'money.owe')}</h2>
      <dl class="stats">
        <div class="stat ${model.balanceCents > 0 ? 'stat--warn' : 'stat--ok'}" data-money-stat="balance"><dt>${m(state, 'money.balance')}</dt><dd>${amount(model.balanceCents)}</dd><small>${model.dueOn && model.balanceCents > 0 ? m(state, 'money.due', { date: day(model.dueOn) }) : model.balanceCents > 0 ? m(state, 'money.noDue') : ''}</small></div>
        <div class="stat" data-money-stat="charges"><dt>${m(state, 'money.charges')}</dt><dd>${amount(model.chargesCents)}</dd></div>
        <div class="stat stat--ok" data-money-stat="aid"><dt>${m(state, 'money.aid')}</dt><dd>${amount(model.aidCents)}</dd><small>${m(state, 'money.awards', { count: model.aidCount })}</small></div>
        <div class="stat" data-money-stat="paid"><dt>${m(state, 'money.paid')}</dt><dd>${amount(model.paidCents)}</dd></div>
      </dl>
      <p class="muted" data-money-how>${how}</p>
      ${model.balanceCents === 0 ? html`<p>${m(state, 'money.zero')}</p>` : ''}
      ${model.balanceCents < 0 ? html`<p>${m(state, 'money.credit', { amount: amount(-model.balanceCents) })}</p>` : ''}
      ${differs ? html`<p class="notice" data-money-aid-note="differs">${m(state, 'money.aidDiffers', { office: amount(model.aidOffice.disbursedCents), bill: amount(model.aidCents) })}</p>` : ''}
      ${waiting ? html`<p class="notice" data-money-aid-note="waiting">${m(state, 'money.aidWaiting', { amount: amount(model.aidOffice.receivedCents - model.aidOffice.disbursedCents) })}</p>` : ''}
      ${model.lateFeeCents && model.dueOn && model.balanceCents > 0 && model.offer ? html`<p class="notice" data-money-late>${m(state, 'money.late', { fee: amount(model.lateFeeCents), date: day(model.dueOn), count: model.offer.installments })}</p>` : ''}
    </section>
    ${actions(state, model, ui)}
    ${assistant(state)}
    ${renderGovernmentAidCard(state)}
    <div class="grid">
      ${ledger(state, 'money-charges', model.charges, 'money.noCharges')}
      ${ledger(state, 'money-credits', credits, 'money.noCredits', html`<p class="muted">${m(state, 'money.creditsNote')}</p>`)}
    </div>
    <p class="muted">${m(state, 'money.privacy')}</p>
  </div>`
}
