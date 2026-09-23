/** Arrival services coordinate resident help and shared inventory without turning housing into a checkout flow. */

const STORAGE_KEY = 'highered-housing-arrival-studio-v1'

export const HOUSING_ARRIVAL_VIEWS = Object.freeze([
  { id: 'arrival', label: 'Arrival plan', description: 'Get help for the move-in moment that needs it.' },
  { id: 'reservations', label: 'Shared resources', description: 'Reserve short-use storage, carts, and trolleys.' },
  { id: 'guests', label: 'Guest access', description: 'Prepare a guest and temporary parking before arrival.' },
  { id: 'operations', label: 'Operations view', description: 'See capacity, safety checks, and exceptions at a glance.' },
])

export const HOUSING_ARRIVAL_SERVICES = Object.freeze({
  help: [
    { id: 'arrival-guide', label: 'Move-in arrival guide', availability: 'Open · 18 guides available', detail: 'Request a check-in guide, unloading direction, or a quick route to your building.', action: 'Request arrival help' },
    { id: 'access-support', label: 'Accessible move-in support', availability: 'Open · coordinated route', detail: 'Arrange practical arrival support through the authorized housing and accessibility team.', action: 'Request private support' },
    { id: 'late-arrival', label: 'Late arrival plan', availability: 'Open until 10 PM', detail: 'Tell housing when travel changes so access and handoff instructions stay current.', action: 'Register late arrival' },
  ],
  storage: [
    { id: 'storage-am', label: 'Morning drop-off', availability: '12 of 20 spaces', detail: 'Aug. 19 · 8:00–11:00 AM · North garage staging', action: 'Reserve morning storage' },
    { id: 'storage-pm', label: 'Afternoon drop-off', availability: '7 of 20 spaces', detail: 'Aug. 19 · 1:00–4:00 PM · North garage staging', action: 'Reserve afternoon storage' },
  ],
  carts: [
    { id: 'cart-early', label: 'Early unloading window', availability: '6 carts · 2 trolleys', detail: 'Aug. 20 · 8:00–9:00 AM · Linden Hall', action: 'Reserve early equipment' },
    { id: 'cart-midday', label: 'Midday unloading window', availability: '4 carts · 3 trolleys', detail: 'Aug. 20 · 12:00–1:00 PM · Linden Hall', action: 'Reserve midday equipment' },
  ],
})

const DEFAULT_STATE = Object.freeze({ view: 'arrival', helpRequested: '', storageReservation: '', cartReservation: '', guestRegistered: false, temporaryParkingRequested: false })

export const normalizeHousingArrivalState = (state = {}) => ({
  view: HOUSING_ARRIVAL_VIEWS.some((view) => view.id === state.view) ? state.view : DEFAULT_STATE.view,
  helpRequested: HOUSING_ARRIVAL_SERVICES.help.some((service) => service.id === state.helpRequested) ? state.helpRequested : '',
  storageReservation: HOUSING_ARRIVAL_SERVICES.storage.some((service) => service.id === state.storageReservation) ? state.storageReservation : '',
  cartReservation: HOUSING_ARRIVAL_SERVICES.carts.some((service) => service.id === state.cartReservation) ? state.cartReservation : '',
  guestRegistered: Boolean(state.guestRegistered),
  temporaryParkingRequested: Boolean(state.temporaryParkingRequested),
})

const readState = () => {
  try { return normalizeHousingArrivalState(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || '{}')) } catch { return normalizeHousingArrivalState() }
}

const writeState = (state) => {
  try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(normalizeHousingArrivalState(state))) } catch { /* browser-scoped arrival plan */ }
}

export const buildHousingArrivalView = (state = {}) => {
  const normalized = normalizeHousingArrivalState(state)
  const reservations = [normalized.storageReservation, normalized.cartReservation].filter(Boolean)
  const requestedServices = [normalized.helpRequested, ...reservations, normalized.guestRegistered ? 'guest' : '', normalized.temporaryParkingRequested ? 'parking' : ''].filter(Boolean)
  return {
    ...normalized,
    reservations,
    requestedServices,
    operations: [
      { value: '82%', label: 'arrival windows staffed', note: 'Guides and desk coverage are scheduled against confirmed arrivals.' },
      { value: '29', label: 'shared items available', note: 'Carts and trolleys are released only for their reservation window.' },
      { value: '6', label: 'access exceptions', note: 'Late arrival, accessibility, and security handoffs need an owner.' },
      { value: '2', label: 'parking conflicts', note: 'Temporary permits need an alternate zone before check-in.' },
    ],
  }
}

const renderServiceCard = (service, state, group, escapeHtml) => {
  const selected = group === 'help' ? state.helpRequested === service.id : group === 'storage' ? state.storageReservation === service.id : state.cartReservation === service.id
  return `<article class="housing-arrival-card ${selected ? 'is-selected' : ''}"><div><p class="eyebrow">${escapeHtml(service.availability)}</p><h4>${escapeHtml(service.label)}</h4><p>${escapeHtml(service.detail)}</p></div><button type="button" class="${selected ? 'secondary-button selected' : 'secondary-button'}" data-housing-arrival-action="${group}" data-housing-arrival-option="${service.id}" ${selected ? 'disabled' : ''}>${selected ? 'Reserved or requested' : escapeHtml(service.action)}</button></article>`
}

export const renderHousingArrivalStudio = ({ escapeHtml }) => {
  const state = buildHousingArrivalView(readState())
  const arrival = `
    <div class="housing-arrival-hero"><div><p class="eyebrow">Move-in, without the maze</p><h4>${state.helpRequested ? 'Your arrival support request is in the housing queue.' : 'Build only the arrival plan you need.'}</h4><p>Use one request for each service. Availability, eligibility, and staffing are confirmed before housing creates a reservation or sends an access instruction.</p></div><span>${state.requestedServices.length} service${state.requestedServices.length === 1 ? '' : 's'} in plan</span></div>
    <div class="housing-arrival-grid">${HOUSING_ARRIVAL_SERVICES.help.map((service) => renderServiceCard(service, state, 'help', escapeHtml)).join('')}</div>
    <div class="housing-arrival-note"><strong>Human help stays reachable.</strong><span>AI can find an arrival option and prepare the request. It cannot infer an accommodation, grant building access, or substitute for an on-site safety decision.</span></div>
  `
  const reservations = `
    <div class="housing-arrival-section-head"><div><p class="eyebrow">Shared, short-use inventory</p><h4>Reserve a window, not a possession.</h4><p>Storage, carts, and trolleys return to the common pool when a window closes. Staff see unmet demand early enough to add capacity or direct an alternate path.</p></div><span>${state.reservations.length} reservation${state.reservations.length === 1 ? '' : 's'} held</span></div>
    <div class="housing-arrival-group"><h4>Temporary storage</h4><div class="housing-arrival-grid">${HOUSING_ARRIVAL_SERVICES.storage.map((service) => renderServiceCard(service, state, 'storage', escapeHtml)).join('')}</div></div>
    <div class="housing-arrival-group"><h4>Carts and trolleys</h4><div class="housing-arrival-grid">${HOUSING_ARRIVAL_SERVICES.carts.map((service) => renderServiceCard(service, state, 'carts', escapeHtml)).join('')}</div></div>
    <div class="housing-arrival-api"><code>GET /v1/housing/arrival-resources/availability</code><span>Live availability → eligibility check → held reservation → release or exception notification</span></div>
  `
  const guests = `
    <div class="housing-guest-grid"><article><p class="eyebrow">Guest registration</p><h4>${state.guestRegistered ? 'Guest visit prepared for security review' : 'Let security know who to expect.'}</h4><p>Registration creates a time-bounded visitor request. Security validates access at arrival; housing never treats it as a standing building credential.</p><button type="button" class="${state.guestRegistered ? 'secondary-button selected' : 'primary-button'}" data-housing-arrival-action="guest" ${state.guestRegistered ? 'disabled' : ''}>${state.guestRegistered ? 'Guest request submitted' : 'Register a move-in guest'}</button></article><article><p class="eyebrow">Temporary parking</p><h4>${state.temporaryParkingRequested ? 'Temporary parking is queued for review' : 'Request unloading parking for your guest.'}</h4><p>Parking confirms the approved zone, time window, vehicle information, and accessible route separately from the guest request.</p><button type="button" class="${state.temporaryParkingRequested ? 'secondary-button selected' : 'primary-button'}" data-housing-arrival-action="parking" ${state.temporaryParkingRequested ? 'Temporary parking requested' : 'Request temporary parking'}</button></article></div>
    <div class="housing-arrival-note"><strong>Security boundary.</strong><span>Visitor and vehicle details are visible only to authorized security and parking teams for the approved window. A declined or expired request does not expose personal details to residence staff.</span></div>
    <div class="housing-arrival-api"><code>POST /v1/housing/guest-access-requests</code><span>Resident request → time-bounded security review → parking-zone decision and arrival notice</span></div>
  `
  const operations = `
    <div class="housing-arrival-operations">${state.operations.map((metric) => `<article><strong>${metric.value}</strong><span>${escapeHtml(metric.label)}</span><small>${escapeHtml(metric.note)}</small></article>`).join('')}</div>
    <div class="housing-arrival-exceptions"><div><p class="eyebrow">Exceptions needing a decision</p><h4>Work the constraint, then update every affected arrival plan.</h4></div><ul><li><strong>Accessible unloading route</strong><span>Facilities confirmation is due before the resident receives directions.</span></li><li><strong>Guest parking overlap</strong><span>Offer an alternate time or zone before approving a temporary permit.</span></li><li><strong>Storage demand spike</strong><span>Open the overflow area only after staffing and safety checks clear.</span></li></ul></div>
    <div class="housing-arrival-api"><code>GET /v1/housing/arrival-operations/exceptions</code><span>Authorized demand, capacity, safety, and service data—available to dashboards, voice, text, and governed AI queries.</span></div>
  `
  const content = state.view === 'reservations' ? reservations : state.view === 'guests' ? guests : state.view === 'operations' ? operations : arrival
  return `<section class="panel housing-arrival-studio" data-housing-arrival-studio><div class="section-heading"><div><p class="eyebrow">Arrival services</p><h3>Move-in support that respects time, capacity, and safety</h3><p>One calm plan for residents; a capacity-and-exception view for housing, security, parking, and facilities teams.</p></div></div><div class="housing-arrival-tabs" role="tablist" aria-label="Housing arrival service views">${HOUSING_ARRIVAL_VIEWS.map((view) => `<button type="button" role="tab" class="${state.view === view.id ? 'is-active' : ''}" aria-selected="${state.view === view.id}" data-housing-arrival-view="${view.id}"><strong>${escapeHtml(view.label)}</strong><small>${escapeHtml(view.description)}</small></button>`).join('')}</div><div class="housing-arrival-window" role="tabpanel">${content}</div></section>`
}

export const bindHousingArrivalStudio = (renderApp) => {
  document.querySelectorAll('[data-housing-arrival-view]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), view: button.dataset.housingArrivalView })
    renderApp()
  }))
  document.querySelectorAll('[data-housing-arrival-action]').forEach((button) => button.addEventListener('click', () => {
    const state = readState()
    const action = button.dataset.housingArrivalAction
    const option = button.dataset.housingArrivalOption || ''
    const next = action === 'help' ? { ...state, helpRequested: option } : action === 'storage' ? { ...state, storageReservation: option } : action === 'carts' ? { ...state, cartReservation: option } : action === 'guest' ? { ...state, guestRegistered: true } : action === 'parking' ? { ...state, temporaryParkingRequested: true } : state
    writeState(next)
    renderApp()
  }))
}
