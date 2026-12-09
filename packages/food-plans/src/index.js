import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const WORKSPACE_ID = 'food-plans'

export const createFoodPlansService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { diningPlans, diningAccounts } = base.tables
  return Object.freeze({
    ...base,
    plans: () => diningPlans.map((plan) => ({ ...plan })),
    account: (studentId) => {
      const account = diningAccounts.find((item) => item.studentId === studentId)
      if (!account) return null
      const plan = diningPlans.find((item) => item.id === account.planId)
      return { ...account, plan: { id: plan.id, name: plan.name, swipes: plan.swipes, flexCents: plan.flexCents } }
    },
    /** Share of the term elapsed, and how many accounts have used less than that share of their swipes. */
    pace: () => base.answer().data,
  })
}
export * from './service.js'
export * from './decisions.js'

export const foodPlansPackage = Object.freeze({
  name: '@highered/food-plans',
  scope: 'institution',
  title: 'Food plans',
  summary: 'dining plans, balances and term pace.',
  policies: ['Read-only over the synthetic dataset; projections omit what a role is not entitled to see.'],
})

export default foodPlansPackage

export { createDiningBalanceFeed } from './balance-feed.js'
export * from './actions.js'
