import { BILL, STUDENT } from './data.js'
import { addDays, eventsFor, todayKey } from './schedule-model.js'

// The Money screen's numbers, with no markup. Connected, every figure is a field the platform returned (the account, the aid
// summary and the plan check); in the demonstration the same shape is built from the fixture bill, and its due date is the
// day the Registration and events list shows for payment, so one deadline has one date (8.27.11). Nothing here is invented:
// a figure the platform does not hold (a due date, a late fee) is absent, and the screen says so.
export const ACCOUNT_UNIT = 'highered.finances.account-balance'
export const AID_UNIT = 'highered.student-aid.aid-summary'
export const PLAN_CHECK_UNIT = 'highered.finances.plan-request-check'
export const INSTALLMENT_DAYS = 30
export const CURRENCY = 'USD'

const bodyOf = (state, id) => { const held = state.resources?.[id]; return held?.status === 'loaded' || held?.data ? (held.data?.data ?? held.data) : null }
const cents = (value) => (Number.isSafeInteger(value) ? value : 0)
const sum = (rows) => rows.reduce((total, row) => total + row.cents, 0)

/** The same rule the platform uses for a plan: equal parts, the last takes the cents left over, one part every 30 days. */
export const splitPlan = (balanceCents, installments, startDay) => {
  if (!Number.isInteger(installments) || installments < 2 || !Number.isSafeInteger(balanceCents) || balanceCents <= 0) return []
  const each = Math.floor(balanceCents / installments)
  return Array.from({ length: installments }, (_, index) => ({ number: index + 1, dueOn: addDays(startDay, (index + 1) * INSTALLMENT_DAYS), cents: index === installments - 1 ? balanceCents - each * (installments - 1) : each }))
}

const fromServer = (state) => {
  const account = bodyOf(state, ACCOUNT_UNIT)
  if (!account || account.found !== true) return null
  const charges = (account.charges ?? []).map((row) => ({ id: String(row.id), label: String(row.description ?? ''), cents: cents(row.amountCents), term: row.term ?? null }))
  const credits = (account.credits ?? []).map((row) => ({ id: String(row.id), label: String(row.description ?? ''), cents: cents(row.amountCents), kind: row.kind === 'aid' || row.kind === 'payment' ? row.kind : 'other' }))
  const aid = bodyOf(state, AID_UNIT)
  const check = bodyOf(state, PLAN_CHECK_UNIT)
  const plan = account.plan ? { installments: account.plan.installments, paid: account.plan.paid, installmentCents: cents(account.plan.installmentCents), nextDueOn: account.plan.nextDueAt ?? null } : null
  return {
    source: 'server', term: null, // the platform's term is a code, not a name, so no term is named
    balanceCents: cents(account.balanceCents), charges, credits,
    aidOffice: aid?.found === true ? { receivedCents: cents(aid.receivedCents), disbursedCents: cents(aid.disbursedCents) } : null,
    dueOn: plan?.nextDueOn ?? null, lateFeeCents: null, plan,
    offer: !plan && check?.found === true && check.fits === true && Array.isArray(check.schedule) && check.schedule.length >= 2
      ? { installments: check.schedule.length, schedule: check.schedule.map((part) => ({ number: part.number, dueOn: part.dueOn, cents: cents(part.amountCents) })) } : null,
  }
}

const fromDemo = (state) => {
  const charges = BILL.charges.map((item, index) => ({ id: `c${index}`, label: item.label, cents: item.amount * 100, term: STUDENT.term }))
  const credits = BILL.credits.map((item, index) => ({ id: `k${index}`, label: item.label, cents: item.amount * 100, kind: item.kind }))
  const balanceCents = sum(charges) - sum(credits)
  const dueOn = eventsFor(state).find((item) => item.id === 'payment-due')?.day ?? null
  return {
    source: 'demo', term: STUDENT.term, balanceCents, charges, credits,
    aidOffice: { receivedCents: sum(credits.filter((row) => row.kind === 'aid')), disbursedCents: sum(credits.filter((row) => row.kind === 'aid')) },
    dueOn, lateFeeCents: 5000, plan: null,
    offer: balanceCents > 0 ? { installments: 3, schedule: splitPlan(balanceCents, 3, todayKey(state)).map((part) => ({ number: part.number, dueOn: part.dueOn, cents: part.cents })) } : null,
  }
}

/** The money model for the screen, or null when connected and the account is not available. */
export const moneyOf = (state) => {
  const model = state.resources ? fromServer(state) : fromDemo(state)
  if (!model) return null
  const aidRows = model.credits.filter((row) => row.kind === 'aid'), paidRows = model.credits.filter((row) => row.kind === 'payment')
  return { ...model, chargesCents: sum(model.charges), aidCents: sum(aidRows), aidCount: aidRows.length, paidCents: sum(paidRows), otherCreditsCents: sum(model.credits.filter((row) => row.kind === 'other')) }
}

/** Why the account is not drawn when connected: the status of the account read. */
export const accountStatus = (state) => {
  const held = state.resources?.[ACCOUNT_UNIT]
  if (!held) return 'loading'
  if (held.status === 'loading') return 'loading'
  if (held.status === 'loaded' && bodyOf(state, ACCOUNT_UNIT)?.found === true) return 'ready'
  if (held.status === 'no-result' || bodyOf(state, ACCOUNT_UNIT)?.found === false) return 'none'
  return ['not-loaded', 'denied', 'failed', 'not-available', 'session-expired', 'step-up-required'].includes(held.status) ? 'unavailable' : 'loading'
}

export const emptyMoneyUi = () => ({ confirm: null, notice: null })
