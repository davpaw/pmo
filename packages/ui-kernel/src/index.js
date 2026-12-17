export { PILOT_PLATFORM_ROLES, ROLE_DIRECTORY, personOf, pilotRolesOf, platformRolesOf, roleLabel, roleOf } from './roles.js'
export { BASE_ERRORS } from './errors.js'
export {
  GENESIS_HASH, LEDGER_FILTERS, appendEntry, filterLedger, hashString, seedLedger, tamperLedger, verifyLedger,
} from './ledger.js'
export { OUTCOME, bar, chip, money, pausedNote, renderTimeline, when } from './ui.js'
export { definePart, defineModule } from './part.js'
export { platformPart } from './platform.js'
export { isRouteLabel, isRouteMessage, routeLabel, routeLabelText } from './route-label.js'
export { hasMobileShell } from './compact-header.js'
export { MAX_EXPLAIN_WORDS, explanationOf } from './asks.js'
export { TEXT_BUDGET, measureMarkup, measureScreen, budgetViolations } from './text-budget.js'
export { MAX_ASKS, MAX_BOXES, asksFor, asksOf, boxesFor, boxesOf, isOptionsAsk } from './asks.js'
export { renderBoxes } from './boxes.js'
export { MAX_MOBILE_CARDS, MAX_MOBILE_QUESTIONS, mobileCards, mobileCardsOf } from './mobile-cards.js'
export { routeAssistant } from './assistant.js'
export { createHost } from './host.js'
export { renderApp, renderAppHtml } from './shell.js'
export {
  BLOCKING_STATUSES, READ_STATUS, SESSION_STATUSES, classifyRead, readGate, readWording, renderReadNotice, renderSessionBanner,
} from './reads.js'

export { renderApiRecord } from './api-view.js'

/** Template helpers for composition hosts (such as the suite's host views) that depend only on the kernel. */
export { button, html, linkButton, raw, statusPill, toHtml } from '@highered/shared-ui'
