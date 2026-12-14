import { ACTION_PATHS } from './connected-actions.js'
import { moneyOf } from './money-model.js'
import { moneyUiOf } from './money-view.js'

/**
 * The Money screen's actions: pay and a payment plan are requests to the platform's governed finance work units, reviewed
 * here and confirmed again under Your requests. They exist only when connected, so the demonstration sends nothing.
 */
const keep = (store, ui) => store.setViewState({ moneyUi: ui })
const WHAT = Object.freeze({ pay: 'Request a payment of my balance', plan: 'Request a payment plan for my balance' })

export const moneyBindings = {
  click: {
    'money-ask': (store, el) => {
      const state = store.getState(), model = moneyOf(state)
      if (!state.remote || !model || model.balanceCents <= 0 || !['pay', 'plan'].includes(el.dataset.what)) return { ok: false, code: 'NOT_AVAILABLE' }
      if (el.dataset.what === 'plan' && !model.offer) return { ok: false, code: 'NOT_AVAILABLE' }
      return keep(store, { confirm: el.dataset.what, notice: null })
    },
    'money-back': (store) => keep(store, { confirm: null, notice: null }),
    'money-send': async (store) => {
      const state = store.getState(), ui = moneyUiOf(state), model = moneyOf(state)
      if (!state.remote || !model || model.balanceCents <= 0 || !['pay', 'plan'].includes(ui.confirm) || (ui.confirm === 'plan' && !model.offer)) return { ok: false, code: 'NOT_CONFIRMED' }
      const pay = ui.confirm === 'pay'
      const response = await store.change(pay ? ACTION_PATHS.payment : ACTION_PATHS.paymentPlan, { payload: pay ? { amountCents: model.balanceCents } : { installments: model.offer.installments }, goal: WHAT[ui.confirm] })
      const sent = response?.status === 202
      const code = response?.body?.error?.code ?? response?.code ?? 'other'
      keep(store, sent ? { confirm: null, notice: { kind: 'sent' } } : { confirm: null, notice: { kind: 'refused', code } })
      return sent ? { ok: true } : { ok: false, code }
    },
  },
}
