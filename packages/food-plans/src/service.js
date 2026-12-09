import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'
import { DINING_MEAL_PERIODS, validateDiningMenuImport } from '../../../src/contracts/dining-imports.js'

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

/** A menu as the import contract describes it, reduced to what a student needs: no source record, no link out. */
const menuView = (record, locations) => ({
  menuId: record.menu_id,
  location: locations.get(record.location_id) ?? record.location_id,
  date: record.service_date,
  meal: record.meal_period,
  serviceStart: record.service_start,
  serviceEnd: record.service_end,
  updatedAt: record.last_updated_at,
  items: record.items.map((item) => ({
    id: item.item_id, name: item.name, description: item.description ?? null, status: item.status,
    price: Number.isFinite(item.price) ? item.price : null, currency: item.currency ?? null,
    dietaryTags: [...(item.dietary_tags ?? [])], allergens: [...(item.allergens ?? [])],
    // A provider that sent no allergen list has not said the item is free of allergens; it has said nothing.
    allergensKnown: Array.isArray(item.allergens),
  })),
})

const labels = (list) => (Array.isArray(list) ? [...new Set(list.map((value) => String(value).trim().toLowerCase()).filter(Boolean))].slice(0, 20) : [])

/**
 * Narrow menus to a student's accommodation. `avoid` names allergens to keep away from and `diet` names dietary tags every
 * item must carry. An item that lists an allergen to avoid is dropped. An item whose provider gave no allergen list is kept
 * and marked `unknown`, never `avoids`, because silence is not a guarantee. Labels are the provider's and informational.
 */
export const filterMenusForAccommodation = (menus, { avoid, diet } = {}) => {
  const keepAway = labels(avoid)
  const needed = labels(diet)
  if (!keepAway.length && !needed.length) return menus
  return menus.map((menu) => ({
    ...menu,
    items: menu.items
      .filter((item) => needed.every((tag) => item.dietaryTags.map((value) => value.toLowerCase()).includes(tag)))
      .filter((item) => !item.allergensKnown || !keepAway.some((allergen) => item.allergens.map((value) => value.toLowerCase()).includes(allergen)))
      .map((item) => ({ ...item, allergenFit: !keepAway.length ? 'not-asked' : item.allergensKnown ? 'avoids' : 'unknown' })),
  }))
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
    /** The plans on offer: what each includes and its price. Public facts with no person in them. */
    planCatalog: () => diningPlans.map((plan) => ({ id: plan.id, name: plan.name, swipes: plan.swipes, flexCents: plan.flexCents, priceCents: plan.priceCents })),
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
    /**
     * Published menus from a `diningMenus` table of import-contract records (highered.dining.menu.v1) and, for place
     * names, a `diningLocations` table of { location_id, name }. A record the contract rejects is left out. `date`
     * defaults to the data's as-of day; `meal` and `location` narrow. Null until a college publishes menus.
     */
    menus: ({ date, meal, location, avoid, diet } = {}) => {
      const records = base.tables.diningMenus
      if (!Array.isArray(records)) return null
      const locations = new Map((base.tables.diningLocations ?? []).map((row) => [row.location_id, row.name]))
      const day = /^\d{4}-\d{2}-\d{2}$/.test(String(date ?? '')) ? String(date) : String(dataset.meta?.asOf ?? '').slice(0, 10)
      const period = DINING_MEAL_PERIODS.includes(meal) ? meal : null
      const place = typeof location === 'string' && location ? location.slice(0, 80) : null
      return filterMenusForAccommodation(records.filter((record) => validateDiningMenuImport(record).valid)
        .filter((record) => record.service_date === day && (!period || record.meal_period === period) && (!place || record.location_id === place))
        .sort((a, b) => Date.parse(a.service_start) - Date.parse(b.service_start))
        .map((record) => menuView(record, locations)), { avoid, diet })
    },
    /** Exact count, for the pilot's own tests. */
    runningLowCount: (rule = DEFAULT_DINING_RULE) => diningAccounts.filter((account) => stateOf(account, rule) === 'running-low').length,
  })
}

export const createDiningReadHandlers = (service = createDiningService()) => Object.freeze({
  /**
   * What is being served: public facts with no person in them. Allergen labels are the provider's and informational only;
   * the answer says so each time.
   */
  'highered.dining.menu': ({ query }) => {
    const menus = service.menus({ date: query?.date, meal: query?.meal, location: query?.location, avoid: query?.avoid, diet: query?.diet })
    if (menus === null) return { found: false, message: 'Menus are not recorded in the data yet, so there is nothing to show.' }
    if (!menus.length) return { found: false, message: 'No menu is published for that day, meal or place.' }
    return { found: true, menus: menus.slice(0, 20), notice: 'Allergen and dietary labels come from the dining provider and are for information only; ask the dining location about a food allergy.' }
  },
  'highered.dining.plan-catalog': () => ({ found: true, plans: service.planCatalog(), notice: 'Choosing a plan records a request; it is not a charge.' }),
  'highered.dining.meal-plan-balance': ({ subject }) => {
    const balance = service.balanceFor(subject)
    return balance ? { found: true, ...balance } : { found: false, message: 'No dining plan is on file for this person.' }
  },
})
