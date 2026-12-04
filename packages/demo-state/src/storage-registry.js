/**
 * Every browser-storage key the suite writes, and what kind of state it holds.
 *
 * Each surface used to own its own key, so there was no way to say "clear what
 * a demo run produced but keep how I like my portal" or the reverse. Three
 * classes make that explicit:
 *
 *  - preference: how a person set things up (theme, layout, locale, view
 *    choices). Survives a demo reset. Cleared only by `resetPreferences`.
 *  - handoff:    state produced by acting in the demo (plans, tickets, drafts,
 *    messages, proposals). Cleared by `resetDemo`; never by `resetPreferences`.
 *  - system:     logs, registries and metrics. Never cleared by either reset.
 *
 * A key that is not listed here is never touched by a reset, and a test fails
 * when source code introduces a storage key that is not listed.
 *
 * This is client-only. When state moves to a server, an entry's class decides
 * where it goes (per-user preference endpoint, audited hand-off record) and
 * the two reset functions keep their signatures.
 */

import { clearState } from './store.js'

export const STORAGE_CLASSES = Object.freeze({
  PREFERENCE: 'preference',
  HANDOFF: 'handoff',
  SYSTEM: 'system',
})

const { PREFERENCE, HANDOFF, SYSTEM } = STORAGE_CLASSES

const local = (key, storageClass, owner, extra = {}) => ({ key, storage: 'local', class: storageClass, owner, ...extra })
const session = (key, storageClass, owner, extra = {}) => ({ key, storage: 'session', class: storageClass, owner, ...extra })

export const STORAGE_REGISTRY = Object.freeze([
  // student portal
  local('highered-student-portal-branding-v1', PREFERENCE, 'student-portal'),
  local('highered-student-portal-widgets-v1', PREFERENCE, 'student-portal'),
  local('highered-student-portal-theme-v1', PREFERENCE, 'student-portal'),
  local('highered-student-portal-icon-order-v1', PREFERENCE, 'student-portal'),
  local('highered-student-portal-top-row-order-v1', PREFERENCE, 'student-portal'),
  local('highered-student-portal-brand-source-v1', PREFERENCE, 'student-portal'),
  local('student-portal-locale', PREFERENCE, 'student-portal'),
  local('highered-student-portal-registration-plan-v1', HANDOFF, 'student-portal'),
  local('highered-student-portal-class-messages-v1', HANDOFF, 'student-portal'),
  local('highered-student-portal-class-attachments-v1', HANDOFF, 'student-portal'),
  local('highered-student-portal-support-ticket-v1', HANDOFF, 'student-portal'),
  local('highered-student-portal-support-ticket-result-v1', HANDOFF, 'student-portal'),
  // saved packages, payment status, receipts and certificates
  local('highered-student-portal-catalog-state-v1', HANDOFF, 'student-portal'),

  // shared look and feel
  local('highered-preferences-v1', PREFERENCE, 'shared-personalization'),
  local('highered-global-theme-v1', PREFERENCE, 'shared-personalization'),
  local('highered-theme', PREFERENCE, 'shell'),
  local('highered-custom-theme', PREFERENCE, 'shell'),
  session('highered-guided-tour-v1', PREFERENCE, 'shell'),
  local('highered-schedule-preferences', PREFERENCE, 'shell'),
  local('highered-campus-map-state', PREFERENCE, 'shell'),

  // shell work state
  local('highered-scenario', HANDOFF, 'shell'),
  local('highered-schedule-edits', HANDOFF, 'shell'),
  local('highered-catalog-workbench', HANDOFF, 'shell'),
  local('highered-recruiting-workbench', HANDOFF, 'shell'),
  local('highered-lifecycle-simulations', HANDOFF, 'shell'),
  local('highered-grades-state', HANDOFF, 'shell'),
  local('highered-friend-share-state', HANDOFF, 'shell'),
  local('highered-friend-share-log', HANDOFF, 'shell'),
  local('highered-friend-ai-state', HANDOFF, 'shell'),
  local('highered-financial-aid-work-portal-state', HANDOFF, 'shell'),
  local('highered-student-aid-discovery-state', HANDOFF, 'shell'),
  local('highered-system-email-inbox-state', HANDOFF, 'shell'),
  // a mixed record: language and channel sit beside inbox messages, so the
  // whole key is treated as hand-off rather than split
  local('highered-student-portal-state', HANDOFF, 'shell', { mixed: true }),

  // studios: view choices are preferences, plans and drafts are hand-offs
  local('highered-recruitment-funnel-view-v1', PREFERENCE, 'studios'),
  local('highered-finance-studio-view-v1', PREFERENCE, 'studios'),
  local('highered-application-status-cohorts-v1', PREFERENCE, 'studios'),
  local('highered-recruitment-geo-studio-v1', PREFERENCE, 'studios'),
  local('highered-dining-plan-studio-v1', PREFERENCE, 'studios'),
  local('highered-housing-match-studio-v1', PREFERENCE, 'studios'),
  local('highered-housing-notification-designer-v1', PREFERENCE, 'studios'),
  local('highered-enrollment-acceptance-studio-v1', HANDOFF, 'studios'),
  local('highered-housing-arrival-studio-v1', HANDOFF, 'studios'),
  local('highered-dining-operations-studio-v1', HANDOFF, 'studios'),
  local('highered-class-schedule-studio-v1', HANDOFF, 'studios'),
  session('highered-workspace-studio-v2', PREFERENCE, 'studios'),
  session('highered-demo-proposals-v1', HANDOFF, 'studios'),

  // other packages
  local('campus-life-messages-v1', HANDOFF, 'campus-life'),
  local('highered-degree-audit-archives-v1', HANDOFF, 'catalog'),
  local('highered-file-ingestion-manager', HANDOFF, 'file-ingestion-manager'),
  local('highered-intent-proposals-v1', HANDOFF, 'intent-experience'),
  session('highered-suite-showcase-workflow-v1', HANDOFF, 'suite-showcase'),

  // the shared demo store is cleared by clearState, which also records the
  // reset as an event, so the key sweep leaves it alone
  local('highered-demo-state-v1', HANDOFF, 'demo-state', { clearedBy: 'clearState' }),

  // never cleared
  local('highered-audit-log-v1', SYSTEM, 'demo-state'),
  local('highered-event-log-v1', SYSTEM, 'demo-state'),
  session('highered-event-log-session-v1', SYSTEM, 'demo-state'),
  local('highered-installations-v1', SYSTEM, 'setup-orchestrator'),
  local('highered-setup-runs-v1', SYSTEM, 'setup-orchestrator'),
  local('highered-screens-avoided-v1', SYSTEM, 'intent-experience'),
  // what the state sync last agreed with the server, per key; deleting it only makes the next sync start over
  local('highered-state-sync-v1', SYSTEM, 'demo-state'),
])

const byKey = new Map(STORAGE_REGISTRY.map((entry) => [entry.key, entry]))

export const getStorageEntry = (key) => byKey.get(key) || null
export const isRegisteredKey = (key) => byKey.has(key)
export const keysByClass = (storageClass) => STORAGE_REGISTRY
  .filter((entry) => entry.class === storageClass)
  .map((entry) => entry.key)

/**
 * Keys that may travel to the server: per-person state held in local storage,
 * not the shared demo store (cleared by clearState) and not system keys.
 */
export const isSyncableEntry = (entry) => Boolean(entry)
  && entry.storage === 'local'
  && !entry.clearedBy
  && (entry.class === PREFERENCE || entry.class === HANDOFF)
export const syncableEntries = () => STORAGE_REGISTRY.filter(isSyncableEntry)

export const defaultStorageBackends = () => {
  const read = (name) => {
    try {
      return globalThis[name] || null
    } catch {
      return null
    }
  }
  return { local: read('localStorage'), session: read('sessionStorage') }
}

const removeEntries = (entries, backends) => {
  const removed = []
  for (const entry of entries) {
    const backend = backends[entry.storage]
    if (!backend) continue
    try {
      if (backend.getItem(entry.key) === null) continue
      backend.removeItem(entry.key)
      removed.push(entry.key)
    } catch {
      // a blocked store must not stop the rest of the reset
    }
  }
  return removed
}

/**
 * Clear every preference key. Hand-offs, the demo store and system keys are
 * left exactly as they were.
 *
 * @param {{ backends?: { local?: Storage | null, session?: Storage | null } }} [options]
 * @returns {string[]} the keys that were cleared
 */
export const resetPreferences = ({ backends = defaultStorageBackends() } = {}) => removeEntries(
  STORAGE_REGISTRY.filter((entry) => entry.class === PREFERENCE),
  backends,
)

/**
 * Clear what a demo run produced: every hand-off key, then the shared demo
 * store (recorded as `scenario.reset`). Preferences and system keys, including
 * the audit and event logs, are left alone.
 *
 * @param {{ backends?: { local?: Storage | null, session?: Storage | null } }} [options]
 * @returns {{ cleared: string[], state: ReturnType<typeof clearState> }}
 */
export const resetDemo = ({ backends = defaultStorageBackends() } = {}) => {
  const cleared = removeEntries(
    STORAGE_REGISTRY.filter((entry) => entry.class === HANDOFF && !entry.clearedBy),
    backends,
  )
  return { cleared, state: clearState() }
}
