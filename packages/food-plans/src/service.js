import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const DINING_WORKSPACE_ID = 'food-plans'

export const SMALL_DINING_COUNT = 5
export const maskSmallDining = (count) => (count > 0 && count < SMALL_DINING_COUNT ? `fewer than ${SMALL_DINING_COUNT}` : count)

/** How far, in percent of a plan's swipes, an account may be from the share of the term gone before it is flagged. */
export const DEFAULT_DINING_RULE = Object.freeze({ paceTolerancePct: 15 })
export const DINING_RULE_LIMITS = Object.freeze({ paceTolerancePct: Object.freeze({ min: 5, max: 40 }) })

export const validateDiningRule = (rule) => {
  const { min, max } = DINING_RULE_LIMITS.paceTolerancePct
  return !Number.isInteger(rule?.paceTolerancePct) || rule.paceTolerancePct < min || rule.paceTolerancePct > max
    ? [`The pace tolerance is between ${min} and ${max} whole percent.`]
    : []
}

export const applyDiningRuleChange = (current, patch = {}) => {
  const next = { ...current, ...Object.fromEntries(Object.entries(patch).filter(([key]) => key in current)) }
  const errors = validateDiningRule(next)
  return errors.length ? { ok: false, errors } : { ok: true, rule: Object.freeze(next) }
}

export const createDiningService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(DINING_WORKSPACE_ID, dataset)
  const { diningPlans, diningAccounts } = base.tables
  const termProgress = base.answer().data.termProgress
  const usedShare = (account) => {
    const plan = diningPlans.find((item) => item.id === account.planId)
    return plan?.swipes > 0 ? 1 - account.swipesRemaining / plan.swipes : null
  }
  const stateOf = (account, rule) => {
    const used = usedShare(account)
    if (used === null) return 'not-applicable'
    const gap = (used - termProgress) * 100
    return gap > rule.paceTolerancePct ? 'running-low' : gap < -rule.paceTolerancePct ? 'underused' : 'on-pace'
  }

  return Object.freeze({
    ...base,
    termProgress,
    /** One student's balance and where they stand against the term. */
    balanceFor: (studentId, rule = DEFAULT_DINING_RULE) => {
      const account = diningAccounts.find((item) => item.studentId === studentId)
      if (!account) return null
      const plan = diningPlans.find((item) => item.id === account.planId)
      return {
        plan: plan.name, swipesRemaining: account.swipesRemaining, swipesInPlan: plan.swipes,
        flexRemainingCents: account.flexRemainingCents, termProgressPct: Math.round(termProgress * 100), pace: stateOf(account, rule),
      }
    },
    /** Counts only: how many accounts are running low or barely used, small groups as a floor. */
    pace: (rule = DEFAULT_DINING_RULE) => {
      const states = diningAccounts.map((account) => stateOf(account, rule))
      const count = (name) => states.filter((item) => item === name).length
      return {
        accounts: diningAccounts.length, termProgressPct: Math.round(termProgress * 100), paceTolerancePct: rule.paceTolerancePct,
        runningLow: maskSmallDining(count('running-low')), underused: maskSmallDining(count('underused')), onPace: count('on-pace'),
      }
    },
    /** Exact count, for the pilot's own tests. */
    runningLowCount: (rule = DEFAULT_DINING_RULE) => diningAccounts.filter((account) => stateOf(account, rule) === 'running-low').length,
  })
}

export const createDiningReadHandlers = (service = createDiningService()) => Object.freeze({
  'highered.dining.meal-plan-balance': ({ subject }) => {
    const balance = service.balanceFor(subject)
    return balance ? { found: true, ...balance } : { found: false, message: 'No dining plan is on file for this person.' }
  },
})
