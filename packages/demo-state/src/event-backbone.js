import { validateEvent } from '../../../src/contracts/event.js'

/**
 * Event backbone: an append-only log of event envelopes plus typed
 * subscriptions.
 *
 * The 100-entry `events` trace in store.js exists to show a demo's hand-off and
 * is allowed to forget. This log is the record projections rebuild from, so it
 * keeps its full in-page history; browser persistence retains a bounded tail. A reset or scenario load writes a `scenario.loaded` or
 * `scenario.reset` event rather than deleting history, so a projection can
 * start a new timeline and `asOf` still answers for the old one.
 *
 * The in-browser log is a stand-in. A server event store behind the same
 * `append` / `all` / `subscribe` interface is the production answer; see
 * docs/EVENT-STORE-PLAN.md.
 */
export const EVENT_LOG_KEY = 'highered-event-log-v1'
const SESSION_EVENT_LOG_KEY = 'highered-event-log-session-v1'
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
const browserHistory = new WeakMap()
const MAX_BROWSER_ENTRIES = 1000
const MAX_BROWSER_BYTES = 256 * 1024
const internals = new WeakMap()
const validEntry = (entry) => {
  try { return Number.isSafeInteger(entry?.seq) && entry.seq > 0 && entry.event && typeof entry.event.id === 'string' && !validateEvent(entry.event).length } catch { return false }
}
const ordered = (entries) => [...new Map(entries.filter(validEntry).map((entry) => [entry.event.id, entry])).values()]
  .sort((a, b) => a.seq - b.seq || a.event.id.localeCompare(b.event.id))
const parse = (value) => { try { const rows = JSON.parse(value || '[]'); return Array.isArray(rows) ? rows : [] } catch { return [] } }
// Only an intact persisted suffix proves a missing prefix is unavailable. Do not
// infer eviction from messages, filtered corrupt records, or a sparse merged log.
const retainedTail = (storage, key) => {
  try {
    const rows = JSON.parse(storage?.getItem(key) || '[]')
    if (!Array.isArray(rows) || !rows.length || !rows.every(validEntry)) return []
    const entries = ordered(rows)
    if (entries.length !== rows.length || entries.some((entry, i) => i && entry.seq !== entries[i - 1].seq + 1)) return []
    return entries
  } catch { return [] }
}
const localStore = () => { try { return globalThis.localStorage || fallbackStorage } catch { return fallbackStorage } }
const sessionStore = () => { try { return globalThis.sessionStorage } catch { return null } }
const read = (storage, key) => { try { return parse(storage?.getItem(key)) } catch { return [] } }
const tailOf = (entries) => {
  let tail = entries.slice(-MAX_BROWSER_ENTRIES)
  while (tail.length > 1 && JSON.stringify(tail).length * 2 > MAX_BROWSER_BYTES) tail = tail.slice(Math.ceil(tail.length / 2))
  return tail
}

/** Resolved on every call, so a replaced `localStorage` (tests, private mode) is honoured. */
const browserStorage = {
  retained(key) {
    const tails = [retainedTail(localStore(), key), retainedTail(key === EVENT_LOG_KEY ? sessionStore() : null, SESSION_EVENT_LOG_KEY)]
    // Use the oldest available prefix: a tab's session backup may still fill a
    // hole that has disappeared from the shared localStorage tail.
    return tails.filter((tail) => tail.length).sort((a, b) => a[0].seq - b[0].seq)[0] || []
  },
  getItem(key) {
    const local = localStore()
    const memory = browserHistory.get(local)?.get(key) || []
    return JSON.stringify(ordered([...memory, ...read(local, key), ...read(key === EVENT_LOG_KEY ? sessionStore() : null, SESSION_EVENT_LOG_KEY)]))
  },
  setItem(key, value) {
    const local = localStore()
    if (!browserHistory.has(local)) browserHistory.set(local, new Map())
    const entries = ordered(parse(value))
    browserHistory.get(local).set(key, entries)
    let tail = tailOf(entries)
    while (tail.length) {
      try {
        const encoded = JSON.stringify(tail)
        if (encoded.length * 2 > MAX_BROWSER_BYTES) break
        local.setItem(key, encoded)
        break
      } catch {
        if (tail.length === 1) break
        tail = tail.slice(Math.ceil(tail.length / 2))
      }
    }
    const session = key === EVENT_LOG_KEY ? sessionStore() : null
    // Session storage survives a reload in this tab, even if another key has filled localStorage.
    // If both stores are blocked, the full history still remains readable for this page's lifetime. A single
    // event larger than the browser budget also remains in memory only.
    try {
      const backup = JSON.stringify(tailOf(entries))
      if (backup.length * 2 <= MAX_BROWSER_BYTES) session?.setItem(SESSION_EVENT_LOG_KEY, backup)
    } catch { /* memory remains available */ }
  },
}

/**
 * @param {{ storage?: { getItem(key: string): string | null, setItem(key: string, value: string): void }, key?: string }} [options]
 */
export const createEventLog = ({ storage = browserStorage, key = EVENT_LOG_KEY } = {}) => {
  const received = new Map()
  const storedTail = () => storage === browserStorage ? browserStorage.retained(key) : retainedTail(storage, key)
  let writtenTail = null
  let priorTail = []
  const retained = () => {
    const tail = storedTail()
    return JSON.stringify(tail) === writtenTail ? priorTail : tail
  }
  // Sort old stores as well as remote messages; seq survives tail compaction and reload.
  const load = () => ordered([...read(storage, key), ...[...received.values()].map(clone)])
  const log = {
    /** Validate and append an envelope, returning the stored entry with its sequence number. */
    append(event) {
      const problems = validateEvent(event)
      if (problems.length) throw new Error(`Event rejected: ${problems.join('; ')}`)
      const entries = load()
      const entry = Object.freeze({ seq: (entries.at(-1)?.seq || 0) + 1, event: clone(event) })
      priorTail = retained()
      storage.setItem(key, JSON.stringify([...entries, entry]))
      // Our append may turn queued out-of-order messages into a contiguous
      // suffix. It cannot manufacture proof that their earlier events were lost.
      writtenTail = JSON.stringify(storedTail())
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
  internals.set(log, {
    entries: load,
    retained,
    receive(entry) { received.set(entry.event.id, clone(entry)) },
  })
  return log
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
  const internal = internals.get(log)
  const initial = internal?.entries() || []
  const seen = new Set(initial.map((entry) => entry.event.id))
  let cursor = initial.at(-1)?.seq || 0
  const pending = new Map()
  const recoveryListeners = new Set()
  const gaps = initial.length && initial[0].seq > 1 ? [{ from: 1, to: initial[0].seq - 1 }] : []
  let lastRecovery = null
  let draining = false
  const status = () => ({ cursor, completeHistory: !gaps.length, gaps: clone(gaps), requiresRebuild: !!gaps.length })
  const skipped = (seq) => gaps.some(({ from, to }) => seq >= from && seq <= to)
  const drain = () => {
    if (draining) return
    draining = true
    try {
      while (true) {
        for (const entry of internal?.entries() || []) {
          if (!seen.has(entry.event.id) && !skipped(entry.seq)) pending.set(entry.event.id, entry)
        }
        const entry = ordered([...pending.values()])[0]
        if (!entry) break
        if (entry.seq > cursor + 1) {
          const tail = internal?.retained() || []
          if (!tail.length || tail[0].seq <= cursor + 1 || entry.seq < tail[0].seq) break
          const missing = { from: cursor + 1, to: tail[0].seq - 1 }
          gaps.push(missing)
          cursor = missing.to
          lastRecovery = { ...status(), type: 'event-gap', missing, resumeAt: tail[0].seq, events: log.all() }
          // This is a control notification, not a fabricated institutional event.
          // Rebuild/refresh handlers run before any resumed event callbacks. The
          // available events are NOT an authoritative snapshot of lost history.
          for (const listener of [...recoveryListeners]) {
            try { listener(clone(lastRecovery)) } catch { /* isolated */ }
          }
          continue
        }
        pending.delete(entry.event.id)
        if (seen.has(entry.event.id) || skipped(entry.seq)) continue
        cursor = Math.max(cursor, entry.seq)
        seen.add(entry.event.id)
        bus.publish(entry.event)
      }
    } finally { draining = false }
  }
  if (crossTab) {
    const remote = getChannel()
    if (remote) {
      remote.addEventListener('message', (message) => {
        const event = message?.data?.event
        if (message?.data?.type !== 'demo-event' || !validEntry({ seq: 1, event }) || seen.has(event.id)) return
        const seq = message.data.seq ?? internal?.entries().find((entry) => entry.event.id === event.id)?.seq
        if (!Number.isSafeInteger(seq) || seq < 1 || skipped(seq)) return
        const entry = { seq, event }
        internal?.receive(entry)
        pending.set(event.id, entry)
        drain()
      })
    }
  }
  return {
    publish(event) {
      // Check the existing store before our append can rewrite a sparse history.
      drain()
      const entry = log.append(event)
      pending.set(event.id, entry)
      drain()
      if (crossTab) {
        try { getChannel()?.postMessage({ type: 'demo-event', seq: entry.seq, event }) } catch { /* a closed channel is not fatal */ }
      }
      return entry
    },
    /** Incomplete history stays explicit, including for readers joining later. */
    deliveryStatus: status,
    /** Refresh authoritative state or rebuild available projections; never claim full replay. */
    subscribeRecovery(listener) {
      recoveryListeners.add(listener)
      if (lastRecovery) {
        try { listener(clone({ ...lastRecovery, ...status(), events: log.all() })) } catch { /* isolated */ }
      }
      return () => { recoveryListeners.delete(listener) }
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
