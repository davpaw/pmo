import { validateEvent } from '../../../src/contracts/event.js'

/**
 * Event backbone: an append-only log of event envelopes plus typed
 * subscriptions.
 *
 * The 100-entry `events` trace in store.js exists to show a demo's hand-off and
 * is allowed to forget. This log is the record projections rebuild from, so it
 * is never capped. A reset or scenario load writes a `scenario.loaded` or
 * `scenario.reset` event rather than deleting history, so a projection can
 * start a new timeline and `asOf` still answers for the old one.
 *
 * The in-browser log is a stand-in. A server event store behind the same
 * `append` / `all` / `subscribe` interface is the production answer; see
 * docs/EVENT-STORE-PLAN.md.
 */
export const EVENT_LOG_KEY = 'highered-event-log-v1'
const EVENT_CHANNEL_NAME = 'highered-demo-events'

const clone = (value) => JSON.parse(JSON.stringify(value))

/**
 * Does `type` match `pattern`? A pattern is an exact type, a prefix such as
 * `aid.*`, or `*` for everything.
 */
export const matchesEventType = (pattern, type) => {
  if (pattern === '*') return true
  if (typeof pattern !== 'string' || typeof type !== 'string') return false
  if (pattern.endsWith('.*')) return type.startsWith(pattern.slice(0, -1))
  return pattern === type
}

export const createMemoryStorage = () => {
  const values = new Map()
  return {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => { values.set(key, String(value)) },
  }
}

const fallbackStorage = createMemoryStorage()

/** Resolved on every call, so a replaced `localStorage` (tests, private mode) is honoured. */
const browserStorage = {
  getItem: (key) => {
    try {
      return globalThis.localStorage ? globalThis.localStorage.getItem(key) : fallbackStorage.getItem(key)
    } catch {
      return fallbackStorage.getItem(key)
    }
  },
  setItem: (key, value) => {
    try {
      if (globalThis.localStorage) globalThis.localStorage.setItem(key, value)
      else fallbackStorage.setItem(key, value)
    } catch {
      // a full or blocked store must not take the demo down
      fallbackStorage.setItem(key, value)
    }
  },
}

/**
 * @param {{ storage?: { getItem(key: string): string | null, setItem(key: string, value: string): void }, key?: string }} [options]
 */
export const createEventLog = ({ storage = browserStorage, key = EVENT_LOG_KEY } = {}) => {
  // Re-read on every call so writers in other tabs are seen.
  const load = () => {
    try {
      const parsed = JSON.parse(storage.getItem(key) || '[]')
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }

  return {
    /** Validate and append an envelope, returning the stored entry with its sequence number. */
    append(event) {
      const problems = validateEvent(event)
      if (problems.length) throw new Error(`Event rejected: ${problems.join('; ')}`)
      const entries = load()
      const entry = Object.freeze({ seq: entries.length + 1, event: clone(event) })
      storage.setItem(key, JSON.stringify([...entries, entry]))
      return entry
    },
    /** Events in order. Filter by type pattern, entity, or an inclusive upper time bound. */
    all({ type, entity, until } = {}) {
      const bound = until ? Date.parse(until) : null
      return load()
        .map((entry) => entry.event)
        .filter((event) => (!type || matchesEventType(type, event.type))
          && (!entity || event.entityRefs.some((ref) => ref.type === entity.type && ref.id === entity.id))
          && (bound === null || Date.parse(event.at) <= bound))
    },
    count: () => load().length,
  }
}

/** In-process typed subscriptions. */
export const createEventBus = () => {
  const subscriptions = new Set()
  return {
    /**
     * @param {string | string[]} pattern exact type, prefix like `aid.*`, or `*`
     * @param {(event: object) => void} listener
     * @returns {() => void} unsubscribe
     */
    subscribe(pattern, listener) {
      const patterns = [].concat(pattern)
      const subscription = { patterns, listener }
      subscriptions.add(subscription)
      return () => { subscriptions.delete(subscription) }
    },
    publish(event) {
      for (const { patterns, listener } of [...subscriptions]) {
        if (!patterns.some((pattern) => matchesEventType(pattern, event.type))) continue
        // one bad listener must not stop the others or fail the write that caused the event
        try { listener(event) } catch { /* isolated */ }
      }
    },
  }
}

let channel = null
const getChannel = () => {
  if (channel !== null) return channel
  try {
    if (typeof globalThis.BroadcastChannel !== 'function') return (channel = false)
    const bus = new globalThis.BroadcastChannel(EVENT_CHANNEL_NAME)
    // Node holds the event loop open for a live channel; browsers have no unref.
    if (typeof bus.unref === 'function') bus.unref()
    channel = bus
  } catch {
    channel = false
  }
  return channel
}

/**
 * A log and a bus wired together. `publish` appends first and notifies after,
 * so a subscriber that reads the log always sees the event it was told about.
 */
export const createEventBackbone = ({ log = createEventLog(), bus = createEventBus(), crossTab = false } = {}) => {
  const seen = new Set()
  if (crossTab) {
    const remote = getChannel()
    if (remote) {
      remote.addEventListener('message', (message) => {
        const event = message?.data?.event
        if (message?.data?.type !== 'demo-event' || !event || seen.has(event.id)) return
        seen.add(event.id)
        bus.publish(event)
      })
    }
  }
  return {
    publish(event) {
      const entry = log.append(event)
      seen.add(event.id)
      bus.publish(event)
      if (crossTab) {
        try { getChannel()?.postMessage({ type: 'demo-event', event }) } catch { /* a closed channel is not fatal */ }
      }
      return entry
    },
    subscribe: (pattern, listener) => bus.subscribe(pattern, listener),
    events: (filter) => log.all(filter),
    count: () => log.count(),
  }
}

let sharedBackbone = null
/** Process-wide backbone on browser storage (or memory when there is none). */
export const getEventBackbone = () => {
  sharedBackbone ||= createEventBackbone({ crossTab: true })
  return sharedBackbone
}

/** Typed subscription on the shared backbone, alongside `subscribe` for whole-state changes. */
export const subscribeToEvents = (pattern, listener) => getEventBackbone().subscribe(pattern, listener)

/** Events from the shared log, in order. */
export const getEventLog = (filter) => getEventBackbone().events(filter)
