/** Student-controlled room and roommate discovery; suggestions never assign housing. */

const STORAGE_KEY = 'highered-housing-match-studio-v1'

export const HOUSING_MATCH_VIEWS = Object.freeze([
  { id: 'discover', label: 'Find a room or roommate', description: 'Supply and demand listings with just enough context to decide.' },
  { id: 'matches', label: 'Suggested matches', description: 'Explainable introductions based on stated living preferences.' },
  { id: 'profile', label: 'My match profile', description: 'Control preferences and optional social-interest import.' },
  { id: 'post', label: 'Post a listing', description: 'Offer an opening or describe what you need.' },
])

const ROOM_LISTINGS = Object.freeze([
  { id: 'room-linden', kind: 'Room available', title: 'Linden Hall · double opening', detail: 'North campus · furnished double · move-in Aug. 20', tags: ['Quiet hours 10 PM', 'Near engineering quad', '2,100 / term'], score: '91% preference alignment', reason: 'Matches your quiet hours and weekday schedule.' },
  { id: 'room-riverside', kind: 'Room available', title: 'Riverside Commons · suite bed', detail: 'East campus · shared suite · accessible route nearby', tags: ['Kitchenette', 'Study lounge', '2,320 / term'], score: '84% preference alignment', reason: 'Matches your study-space and guest preferences.' },
  { id: 'room-maple', kind: 'Seeking room', title: 'Seeking a room near main library', detail: 'Move-in Aug. 20 · budget up to 2,250 / term', tags: ['Evening study', 'No smoking', 'Open to double'], score: 'Room need', reason: 'A student need that housing staff or residents can respond to.' },
])

const ROOMMATE_LISTINGS = Object.freeze([
  { id: 'mate-jordan', kind: 'Seeking roommate', title: 'Engineering student · second year', detail: 'Looking for a double or suite roommate', tags: ['Early weekday schedule', 'Quiet study', 'Guests by agreement'], score: '94% preference alignment', reason: 'Shared quiet-hours, study rhythm, and guest expectations.', profile: { alias: 'J', name: 'Jordan', imageSlot: 2 } },
  { id: 'mate-sam', kind: 'Has room opening', title: 'Arts & sciences student · first year', detail: 'One opening in Linden Hall double', tags: ['Night owl', 'Weekly cleaning plan', 'Music with headphones'], score: '78% preference alignment', reason: 'Shared cleaning preference; sleep timing needs a conversation.', profile: { alias: 'S', name: 'Sam', imageSlot: 1 } },
  { id: 'mate-riley', kind: 'Seeking roommate', title: 'Graduate student', detail: 'Open to apartment-style campus housing', tags: ['Morning routine', 'Low-key weekends', 'Transit user'], score: '86% preference alignment', reason: 'Shared schedule and transit routine; confirm room type.', profile: { alias: 'R', name: 'Riley', imageSlot: 3 } },
])

const DEFAULT_STATE = Object.freeze({ view: 'discover', listingFilter: 'all', socialConsent: false, notifications: false, savedListing: false, listingType: 'need', listingTitle: '', introRequested: '', revealedListing: '' })
const clampText = (value, limit = 90) => String(value || '').trim().slice(0, limit)

export const normalizeHousingMatchState = (state = {}) => ({
  view: HOUSING_MATCH_VIEWS.some((view) => view.id === state.view) ? state.view : DEFAULT_STATE.view,
  listingFilter: ['all', 'rooms', 'roommates'].includes(state.listingFilter) ? state.listingFilter : 'all',
  socialConsent: Boolean(state.socialConsent),
  notifications: Boolean(state.notifications),
  savedListing: Boolean(state.savedListing),
  listingType: ['need', 'opening'].includes(state.listingType) ? state.listingType : 'need',
  listingTitle: clampText(state.listingTitle),
  introRequested: clampText(state.introRequested, 50),
  revealedListing: clampText(state.revealedListing, 50),
})

const readState = () => {
  try { return normalizeHousingMatchState(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || '{}')) } catch { return normalizeHousingMatchState() }
}

const writeState = (state) => {
  try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(normalizeHousingMatchState(state))) } catch { /* browser-scoped preference */ }
}

export const buildHousingMatchView = (state = {}) => {
  const normalized = normalizeHousingMatchState(state)
  const listings = normalized.listingFilter === 'rooms' ? ROOM_LISTINGS : normalized.listingFilter === 'roommates' ? ROOMMATE_LISTINGS : [...ROOM_LISTINGS, ...ROOMMATE_LISTINGS]
  return {
    ...normalized,
    listings,
    matchSignals: ['Quiet hours: 10 PM–7 AM', 'Study rhythm: weekday evenings', 'Guest expectation: agree first', 'Cleaning: shared weekly plan'],
    importedInterests: normalized.socialConsent ? ['Campus hiking', 'Indie films', 'Community volunteering'] : [],
  }
}

const renderListing = (listing, escapeHtml, state, action = 'intro') => {
  const profileRevealed = Boolean(listing.profile && state.revealedListing === listing.id)
  const introRequested = state.introRequested === listing.id
  const identity = listing.profile
    ? profileRevealed
      ? `<div class="housing-profile-image housing-profile-image-${listing.profile.imageSlot}" role="img" aria-label="${escapeHtml(listing.profile.name)} chose to share this profile image"></div>`
      : `<div class="housing-avatar" aria-label="Anonymous listing avatar"><span>${escapeHtml(listing.profile.alias)}</span><small>Avatar only</small></div>`
    : `<div class="housing-avatar housing-room-avatar" aria-label="Room listing"><span>⌂</span><small>Room</small></div>`
  const title = profileRevealed ? `${listing.profile.name} · ${listing.title}` : listing.title
  const actionLabel = action === 'save'
    ? 'Save listing'
    : profileRevealed
      ? 'Profile image shared'
      : introRequested
        ? 'Introduction requested'
        : 'Ask to introduce'
  const mutualControl = listing.profile && introRequested && !profileRevealed
    ? `<button type="button" class="secondary-button" data-housing-match-action="reveal" data-housing-listing="${listing.id}">Record mutual image consent</button><small class="housing-consent-prompt">For this demo, both people decide before an image is revealed.</small>`
    : ''
  return `
    <article class="housing-listing"><div class="housing-listing-identity">${identity}<div><p class="eyebrow">${escapeHtml(listing.kind)}</p><h4>${escapeHtml(title)}</h4><p>${escapeHtml(listing.detail)}</p><div class="housing-listing-tags">${listing.tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join('')}</div></div></div><div class="housing-listing-fit"><strong>${escapeHtml(listing.score)}</strong><small>${escapeHtml(listing.reason)}</small><button type="button" class="secondary-button" data-housing-match-action="${action}" data-housing-listing="${listing.id}" ${profileRevealed ? 'disabled' : ''}>${actionLabel}</button>${mutualControl}</div></article>
  `
}

export const renderHousingMatchStudio = ({ escapeHtml }) => {
  const state = buildHousingMatchView(readState())
  const discover = `
    <div class="housing-discovery-head"><div><p class="eyebrow">Supply and demand</p><h4>Find an opening, share a need, or start a conversation.</h4><p>A listing is an invitation to connect—not a housing assignment or a public profile.</p></div><div class="housing-filter-row">${[['all', 'All listings'], ['rooms', 'Rooms'], ['roommates', 'Roommates']].map(([id, label]) => `<button type="button" class="secondary-button ${state.listingFilter === id ? 'selected' : ''}" data-housing-listing-filter="${id}">${label}</button>`).join('')}</div></div>
    <div class="housing-listings">${state.listings.map((listing) => renderListing(listing, escapeHtml, state)).join('')}</div>
    <div class="housing-match-note"><strong>AI narrows; people choose.</strong><span>Compatibility uses stated living preferences and approved profile signals. Listings show an abstract avatar first; a profile image requires a mutually recorded reveal. Housing rules, accessibility needs, and a resident’s final choice are always checked separately.</span></div>
  `
  const matches = `
    <div class="housing-match-hero"><div><p class="eyebrow">Your strongest introductions</p><h4>Two conversations worth considering</h4><p>These suggestions use the match profile below. They are not rankings of people, and no one is automatically assigned a room or roommate.</p></div><span>${state.socialConsent ? 'Optional interests included' : 'Preferences only'}</span></div>
    <div class="housing-match-grid">${[ROOMMATE_LISTINGS[0], ROOM_LISTINGS[0]].map((listing) => renderListing(listing, escapeHtml, state)).join('')}</div>
    <div class="housing-match-signals"><strong>What informed these suggestions</strong><div>${state.matchSignals.map((signal) => `<span>${escapeHtml(signal)}</span>`).join('')}${state.importedInterests.map((interest) => `<span class="is-imported">Optional interest · ${escapeHtml(interest)}</span>`).join('')}</div></div>
    <div class="housing-match-note"><strong>Potential-match notifications</strong><span>${state.notifications ? 'Enabled: we will notify you only when a new compatible listing or mutually interested person appears. You can turn this off at any time.' : 'Off: enable notifications only if you want updates when a potential match is identified.'}</span><button type="button" class="secondary-button" data-housing-match-action="notifications">${state.notifications ? 'Turn off notifications' : 'Enable match notifications'}</button></div>
  `
  const profile = `
    <div class="housing-profile-grid"><div class="housing-profile-card"><p class="eyebrow">Living preferences</p><h4>What you chose to share</h4>${state.matchSignals.map((signal) => `<div><strong>${escapeHtml(signal.split(':')[0])}</strong><span>${escapeHtml(signal.split(':').slice(1).join(':').trim())}</span></div>`).join('')}</div><div class="housing-profile-card"><p class="eyebrow">Optional social interests</p><h4>${state.socialConsent ? 'Interest summary ready for review' : 'Nothing connected'}</h4><p>${state.socialConsent ? 'You approved a small, reviewable interest summary. It may help start a conversation; it cannot determine an assignment.' : 'Connect a social profile only to import interests you review and approve. The demo does not contact or scrape a social service.'}</p>${state.socialConsent ? `<div class="housing-imported-interests">${state.importedInterests.map((interest) => `<span>${escapeHtml(interest)}</span>`).join('')}</div>` : ''}<button type="button" class="secondary-button" data-housing-match-action="social">${state.socialConsent ? 'Remove imported interests' : 'Review optional interest import'}</button></div></div>
    <div class="housing-match-note"><strong>Privacy controls.</strong><span>Imported data is opt-in, minimized to the approved interest summary, and can be removed here. It excludes protected traits, relationship graph, private messages, location history, and sensitive personal information.</span></div>
    <div class="housing-service-contract"><code>POST /v1/housing/matches/notifications</code><span>Authorized interface → stated preferences + consented profile summary → explainable potential match or no result</span></div>
  `
  const post = `
    <div class="housing-post-form"><label>Listing type<select data-housing-listing-type><option value="need" ${state.listingType === 'need' ? 'selected' : ''}>I need a room or roommate</option><option value="opening" ${state.listingType === 'opening' ? 'selected' : ''}>I have a room opening</option></select></label><label>Listing headline<input maxlength="90" placeholder="e.g. Looking for a quiet double near the library" value="${escapeHtml(state.listingTitle)}" data-housing-listing-title /></label><button type="button" class="primary-button" data-housing-match-action="post">${state.savedListing ? 'Listing draft saved' : 'Save listing draft'}</button></div>
    <div class="housing-match-note"><strong>Before publication.</strong><span>${state.savedListing ? 'Your draft is ready for housing-rule and visibility review. It is not public or assigned to anyone yet.' : 'We check housing eligibility, room inventory, visibility, and safety rules before a listing can be shared.'}</span></div>
  `
  const content = state.view === 'matches' ? matches : state.view === 'profile' ? profile : state.view === 'post' ? post : discover
  return `
    <section class="panel housing-match-studio" data-housing-match-studio><div class="section-heading"><div><p class="eyebrow">Room and roommate finder</p><h3>Make housing discovery feel human, clear, and safe</h3><p>Start with real openings and needs. Let AI surface explainable introductions, then let students and housing staff make the final decision.</p></div></div><div class="housing-match-tabs" role="tablist" aria-label="Housing matching views">${HOUSING_MATCH_VIEWS.map((view) => `<button type="button" role="tab" class="${state.view === view.id ? 'is-active' : ''}" aria-selected="${state.view === view.id}" data-housing-match-view="${view.id}"><strong>${escapeHtml(view.label)}</strong><small>${escapeHtml(view.description)}</small></button>`).join('')}</div><div class="housing-match-window" role="tabpanel">${content}</div></section>
  `
}

export const bindHousingMatchStudio = (renderApp) => {
  document.querySelectorAll('[data-housing-match-view]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), view: button.dataset.housingMatchView })
    renderApp()
  }))
  document.querySelectorAll('[data-housing-listing-filter]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), listingFilter: button.dataset.housingListingFilter })
    renderApp()
  }))
  document.querySelectorAll('[data-housing-listing-type]').forEach((select) => select.addEventListener('change', () => {
    writeState({ ...readState(), listingType: select.value, savedListing: false })
    renderApp()
  }))
  document.querySelectorAll('[data-housing-listing-title]').forEach((input) => input.addEventListener('input', () => {
    writeState({ ...readState(), listingTitle: input.value, savedListing: false })
  }))
  document.querySelectorAll('[data-housing-match-action]').forEach((button) => button.addEventListener('click', () => {
    const state = readState()
    const action = button.dataset.housingMatchAction
    const nextState = action === 'social'
      ? { ...state, socialConsent: !state.socialConsent }
      : action === 'notifications'
        ? { ...state, notifications: !state.notifications }
        : action === 'post'
          ? { ...state, savedListing: true }
          : action === 'intro'
            ? { ...state, introRequested: button.dataset.housingListing || state.introRequested }
            : action === 'reveal' && state.introRequested === button.dataset.housingListing
              ? { ...state, revealedListing: button.dataset.housingListing }
              : state
    writeState(nextState)
    renderApp()
  }))
}
