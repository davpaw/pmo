import { LIFECYCLE_DECISION_UNITS } from '../../../src/contracts/gw-mcp-work-units.js'
import { createDiningService } from './service.js'

const refuse = (code) => { throw Object.assign(new Error(code), { code }) }
export const HOUSING_STATUSES = Object.freeze(['housed', 'commuter', 'unknown'])

/**
 * A student's own meal-plan choice. It is a request recorded against a catalog plan, never a charge or a balance change:
 * billing stays with finance. One choice per student; choosing again before the offer deadline replaces it.
 * The owner cannot read enrollment, so it records the accepted-offer reference and deadline it is given.
 */
export const createDiningDecisionOwner = ({ createStore, catalog = () => createDiningService().planCatalog(), ...options }) => {
  const units = LIFECYCLE_DECISION_UNITS.filter((unit) => unit.moduleId === 'food-plans')
  const store = createStore({ ...options, owner: 'food-plans', workspace: 'food-plans', units })
  const actionHandlers = Object.fromEntries(units.map((unit) => [unit.id, (call) => store.execute(call, ({ tables, payload, subject, at }) => {
    const plan = catalog().find((item) => item.id === payload.planId)
    if (!plan) refuse('PLAN_NOT_OFFERED')
    if (!HOUSING_STATUSES.includes(payload.housingStatus)) refuse('HOUSING_STATUS_INVALID')
    if (typeof payload.acceptedOfferRef !== 'string' || !payload.acceptedOfferRef.trim() || payload.acceptedOfferRef.length > 200) refuse('ACCEPTED_OFFER_REQUIRED')
    if (!(Date.parse(payload.offerDeadline) > Date.parse(at))) refuse('OFFER_DEADLINE_PASSED')
    const choice = { studentId: subject, planId: plan.id, priceCents: plan.priceCents, housingStatus: payload.housingStatus, acceptedOfferRef: payload.acceptedOfferRef, status: 'requested', chosenAt: at }
    return { tables: { mealPlanChoices: [...(tables.mealPlanChoices || []).filter((row) => row.studentId !== subject), choice] }, result: { ok: true, evidenceRef: `meal-plan-choice:${subject}:${at}`, planId: plan.id, priceCents: plan.priceCents, status: 'requested' } }
  })]))
  return Object.freeze({ ...store, actionHandlers })
}
