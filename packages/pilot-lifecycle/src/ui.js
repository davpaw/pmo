import { html, raw } from '@highered/shared-ui'
import { chip, money } from '@highered/pilot-kernel'
import { stageChipFor } from './lifecycle.js'

export const stageChip = (app) => chip(...stageChipFor(app))

/** The applicant record that belongs to the person using the app. */
export const mineOf = (state) => state.applications.find((app) => app.isYou)

export const CHANNEL_LABEL = Object.freeze({ 'in-app': 'In your account', email: 'Email', sms: 'Text' })

/** An aid package: line items, then what the student repays and pays. Used by the applicant and the aid officer. */
export const renderPackage = (pkg) => html`<ul class="plain">${pkg.items.map((item) => html`<li class="request-row"><span>${item.label}${item.optional ? ' (optional, you repay it)' : ''}</span><strong>${money(item.amount)}</strong></li>`)}</ul>
  <dl class="impact">
    <div><dt>You do not repay</dt><dd>${money(pkg.free)}</dd></div>
    <div><dt>You pay yourself</dt><dd>${money(pkg.netCost)}</dd></div>
    <div><dt>If you take the loan</dt><dd>${money(pkg.netCostWithLoan)}</dd></div>
  </dl>`

/** A queue row for an application. The `select-application` handler lives in the lifecycle part. */
export const queueButton = (state, app, action, detail) => html`<li><button type="button" class="queue-item" data-action="${action}" data-id="${app.id}" ${app.id === state.selectedApplicationId ? raw('aria-current="true"') : ''}>
  <span><strong>${app.name}</strong><small>${detail}</small></span>${stageChip(app)}</button></li>`

export const noticesFor = (state, app) => {
  const sent = state.notices.filter((notice) => notice.appId === app.id)
  return sent.length ? html`<h3>Notices sent</h3><ul class="plain">${sent.map((notice) => html`<li><strong>${notice.title}</strong>
    <small>${notice.channels.map((channel) => CHANNEL_LABEL[channel]).join(', ')}${notice.withheld ? ', details withheld from email and text' : ''}</small></li>`)}</ul>` : ''
}
