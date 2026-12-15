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

export const renderGovernmentAidCard = (state) => {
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

