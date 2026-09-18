/** Plan choice, balance pacing, and privacy-respecting dining support. */

const STORAGE_KEY = 'highered-dining-plan-studio-v1'

export const DINING_PLAN_VIEWS = Object.freeze([
  { id: 'plans', label: 'Plan selection', description: 'Compare what a plan supports before you request it.' },
  { id: 'balance', label: 'Balance tracking', description: 'See remaining meals, flex dollars, and the pace to term end.' },
  { id: 'accommodations', label: 'Dining accommodations', description: 'Request practical support through an authorized, private route.' },
])

export const DINING_PLAN_OPTIONS = Object.freeze([
  { id: 'unlimited', label: 'Residential Unlimited', price: '$3,180 / term', meals: 'Unlimited dining hall entries', flex: '$120 flex', bestFor: 'Students living on campus who want predictable access.' },
  { id: 'block', label: 'Block 120', price: '$2,460 / term', meals: '120 dining entries', flex: '$260 flex', bestFor: 'Students who balance dining halls with cooking or off-campus meals.' },
  { id: 'commuter', label: 'Commuter 60', price: '$1,180 / term', meals: '60 dining entries', flex: '$180 flex', bestFor: 'Commuters who want reliable campus meals between classes.' },
  { id: 'flex', label: 'Flex 300', price: '$300 / term', meals: 'No included entries', flex: '$300 flex', bestFor: 'Occasional purchases and maximum flexibility.' },
])

export const DINING_SERVICE_LOCATIONS = Object.freeze([
  { name: 'Oak Dining Hall', type: 'Dining hall', food: 'Hot bar · salad · allergen-aware station', hours: 'Open until 9 PM', occupancy: '62% occupied', delivery: 'Dine in · mobile pickup', distance: '4 min walk' },
  { name: 'Campus Market', type: 'Grab-and-go', food: 'Sandwiches · snacks · grocery basics', hours: 'Open until 11 PM', occupancy: '28% occupied', delivery: 'Mobile pickup · residence delivery', distance: '2 min walk' },
  { name: 'Riverside Kitchen', type: 'Retail dining', food: 'Bowls · coffee · vegetarian options', hours: 'Open until 7 PM', occupancy: '41% occupied', delivery: 'Dine in · mobile pickup', distance: '7 min walk' },
])

const DEFAULT_STATE = Object.freeze({ view: 'plans', selectedPlan: 'block', planRequested: false, balanceAlert: true, accommodationRequested: false })

export const normalizeDiningPlanState = (state = {}) => ({
  view: DINING_PLAN_VIEWS.some((view) => view.id === state.view) ? state.view : DEFAULT_STATE.view,
  selectedPlan: DINING_PLAN_OPTIONS.some((plan) => plan.id === state.selectedPlan) ? state.selectedPlan : DEFAULT_STATE.selectedPlan,
  planRequested: Boolean(state.planRequested),
  balanceAlert: Boolean(state.balanceAlert),
  accommodationRequested: Boolean(state.accommodationRequested),
})

const readState = () => {
  try { return normalizeDiningPlanState(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || '{}')) } catch { return normalizeDiningPlanState() }
}

const writeState = (state) => {
  try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(normalizeDiningPlanState(state))) } catch { /* browser-scoped demo preference */ }
}

export const buildDiningPlanView = (state = {}) => {
  const normalized = normalizeDiningPlanState(state)
  const selected = DINING_PLAN_OPTIONS.find((plan) => plan.id === normalized.selectedPlan) || DINING_PLAN_OPTIONS[0]
  const balance = selected.id === 'unlimited'
    ? { meals: 'Unlimited', flex: 86, expectedFlex: 72, note: 'You are within your flex-dollar pace for the term.' }
    : selected.id === 'block'
      ? { meals: 47, flex: 182, card: 24.8, expectedFlex: 156, note: 'You have 47 of 120 entries left; pace supports about 3 entries each week.' }
      : selected.id === 'commuter'
        ? { meals: 29, flex: 128, card: 18.4, expectedFlex: 112, note: 'Your remaining entries fit a two-campus-days-per-week pace.' }
        : { meals: 'No meal entries', flex: 218, card: 31.6, expectedFlex: 190, note: 'Flex balance is above the expected pace; review spending if that changes.' }
  if (selected.id === 'unlimited') balance.card = 36.2
  return { ...normalized, selected, balance, flexDelta: balance.flex - balance.expectedFlex, locations: DINING_SERVICE_LOCATIONS }
}

export const renderDiningPlanStudio = ({ escapeHtml }) => {
  const state = buildDiningPlanView(readState())
  const plans = `
    <div class="dining-plan-cards">${DINING_PLAN_OPTIONS.map((plan) => `<article class="${plan.id === state.selected.id ? 'is-selected' : ''}"><div><p class="eyebrow">${escapeHtml(plan.price)}</p><h4>${escapeHtml(plan.label)}</h4><p>${escapeHtml(plan.bestFor)}</p></div><dl><div><dt>Included</dt><dd>${escapeHtml(plan.meals)}</dd></div><div><dt>Flex</dt><dd>${escapeHtml(plan.flex)}</dd></div></dl><button type="button" class="${plan.id === state.selected.id ? 'secondary-button selected' : 'secondary-button'}" data-dining-plan-select="${plan.id}">${plan.id === state.selected.id ? 'Selected for review' : 'Compare this plan'}</button></article>`).join('')}</div>
    <div class="dining-plan-next"><div><p class="eyebrow">Selected for review</p><h4>${escapeHtml(state.selected.label)}</h4><p>Plan changes are checked against housing eligibility, the effective date, account status, and term policy before billing changes. This selection is not a charge.</p></div><button type="button" class="${state.planRequested ? 'secondary-button selected' : 'primary-button'}" data-dining-plan-action="request" ${state.planRequested ? 'disabled' : ''}>${state.planRequested ? 'Plan request submitted' : 'Request this plan'}</button></div>
  `
  const balance = `
    <div class="dining-balance-hero"><div><p class="eyebrow">${escapeHtml(state.selected.label)}</p><h4>${state.balance.meals} ${typeof state.balance.meals === 'number' ? 'meal entries remaining' : ''}</h4><p>${escapeHtml(state.balance.note)}</p></div><span>${state.flexDelta >= 0 ? `$${state.flexDelta} ahead of flex pace` : `$${Math.abs(state.flexDelta)} below flex pace`}</span></div>
    <div class="dining-balance-cards"><article><strong>${state.balance.meals}</strong><span>meal entries</span><small>Live count comes from the dining transaction service.</small></article><article><strong>$${state.balance.flex}</strong><span>flex dollars remaining</span><small>$${state.balance.expectedFlex} is the projected pace today.</small></article><article><strong>$${state.balance.card.toFixed(2)}</strong><span>campus card balance</span><small>Usable at eligible dining and campus service locations.</small></article><article><strong>${state.balanceAlert ? 'On' : 'Off'}</strong><span>low-balance alert</span><small>Notify only when the balance crosses your selected threshold.</small></article></div>
    <div class="dining-balance-actions"><button type="button" class="secondary-button" data-dining-plan-action="alert">${state.balanceAlert ? 'Pause low-balance alert' : 'Enable low-balance alert'}</button><span>GET /v1/dining/balances returns authorized balance, pace, and recent transaction summaries.</span></div>
    <div class="dining-location-head"><div><p class="eyebrow">Food service now</p><h4>Choose a location by food, wait, hours, or delivery—not a static dining list.</h4></div><span>Occupancy refreshes from the dining-service feed</span></div>
    <div class="dining-location-grid">${state.locations.map((location) => `<article><div><p class="eyebrow">${escapeHtml(location.type)}</p><h4>${escapeHtml(location.name)}</h4><p>${escapeHtml(location.food)}</p></div><dl><div><dt>Hours</dt><dd>${escapeHtml(location.hours)}</dd></div><div><dt>Now</dt><dd>${escapeHtml(location.occupancy)}</dd></div><div><dt>Access</dt><dd>${escapeHtml(location.delivery)}</dd></div><div><dt>Distance</dt><dd>${escapeHtml(location.distance)}</dd></div></dl></article>`).join('')}</div>
  `
  const accommodations = `
    <div class="dining-accommodation-hero"><div><p class="eyebrow">Private dining support</p><h4>${state.accommodationRequested ? 'Your request is routed to the authorized dining-support team.' : 'Tell us what access support would make dining work better.'}</h4><p>${state.accommodationRequested ? 'You will receive the next step through your approved channel. The general dining workspace shows only request state, not sensitive detail.' : 'You can request allergen-aware service, ingredient information, alternative access, cultural or religious meal support, or a conversation with dining staff.'}</p></div><button type="button" class="${state.accommodationRequested ? 'secondary-button selected' : 'primary-button'}" data-dining-plan-action="accommodation" ${state.accommodationRequested ? 'disabled' : ''}>${state.accommodationRequested ? 'Support request submitted' : 'Request dining support'}</button></div>
    <div class="dining-accommodation-steps"><article><strong>1. Private intake</strong><span>Share only what is needed through the authorized accessibility or dining-support route.</span></article><article><strong>2. Practical plan</strong><span>Staff confirm safe service, ingredient information, access, and escalation contacts.</span></article><article><strong>3. Ongoing update</strong><span>Notify you about meaningful changes without displaying health information to general dining staff.</span></article></div>
    <div class="dining-accommodation-note"><strong>Privacy boundary.</strong><span>AI can explain dining options and prepare a request, but it does not diagnose, infer, or expose health information. Accommodation decisions and sensitive records remain with authorized staff and systems.</span></div>
    <div class="dining-accommodation-api"><code>POST /v1/dining/accommodation-intakes</code><span>Authorized intake → minimum necessary context → owned support case and audit trace</span></div>
  `
  const content = state.view === 'balance' ? balance : state.view === 'accommodations' ? accommodations : plans
  return `
    <section class="panel dining-plan-studio" data-dining-plan-studio><div class="section-heading"><div><p class="eyebrow">Cafeteria and food plans</p><h3>Choose, track, and get dining support without the runaround</h3><p>Start with the plan or balance decision in front of you; open private accommodation support only when it is needed. AI does not diagnose, infer, or expose health information.</p></div></div><div class="dining-plan-tabs" role="tablist" aria-label="Dining plan views">${DINING_PLAN_VIEWS.map((view) => `<button type="button" role="tab" class="${state.view === view.id ? 'is-active' : ''}" aria-selected="${state.view === view.id}" data-dining-plan-view="${view.id}"><strong>${escapeHtml(view.label)}</strong><small>${escapeHtml(view.description)}</small></button>`).join('')}</div><div class="dining-plan-window" role="tabpanel">${content}</div></section>
  `
}

export const bindDiningPlanStudio = (renderApp) => {
  document.querySelectorAll('[data-dining-plan-view]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), view: button.dataset.diningPlanView })
    renderApp()
  }))
  document.querySelectorAll('[data-dining-plan-select]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), selectedPlan: button.dataset.diningPlanSelect, planRequested: false })
    renderApp()
  }))
  document.querySelectorAll('[data-dining-plan-action]').forEach((button) => button.addEventListener('click', () => {
    const state = readState()
    const action = button.dataset.diningPlanAction
    writeState(action === 'request' ? { ...state, planRequested: true } : action === 'alert' ? { ...state, balanceAlert: !state.balanceAlert } : action === 'accommodation' ? { ...state, accommodationRequested: true } : state)
    renderApp()
  }))
}
