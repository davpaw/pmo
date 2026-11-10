/**
 * The shared demo store.
 *
 * There is no backend in this repo — every surface persists to its own
 * localStorage namespace, so an action taken in one is invisible to the others.
 * That is fine for four independent prototypes and fatal for a demo, because
 * every compelling higher-ed story is a hand-off.
 *
 * This is one namespaced key, one schema, plus a BroadcastChannel so surfaces
 * open at the same time update live. Reads go through selectors and writes
 * through named actions, so the storage layer can be swapped for HTTP later
 * without touching a caller.
 */

import { createEvent, validateEvent } from '../../../src/contracts/event.js'
import { getEventBackbone } from './event-backbone.js'

export const STORE_KEY = 'highered-demo-state-v1'
export const STORE_VERSION = 1
const CHANNEL_NAME = 'highered-demo-state'

/** @typedef {{ status?: Record<string, unknown>, registrationPlanId?: string, submittedAt?: string }} StudentOverride */

export const emptyState = () => ({
  version: STORE_VERSION,
  scenario: null,
  /** Per-student overrides merged over the sample data by each surface. */
  students: {},
  /** Messages published by campus-life, read by the student portal feed. */
  campusMessages: [],
  /** Course rosters, keyed by course code, written when a student registers. */
  rosters: {},
  /** Append-only trace of what happened, so a demo can show the hand-off. */
  events: [],
})

const hasStorage = () => {
  try {
    return typeof globalThis.localStorage !== 'undefined'
  } catch {
    return false
  }
}

/** Coerce anything read from storage into a valid state object. */
export const normalizeState = (raw) => {
  const base = emptyState()
  if (!raw || typeof raw !== 'object') {
    return base
  }
  return {
    ...base,
    scenario: typeof raw.scenario === 'string' ? raw.scenario : null,
    students: raw.students && typeof raw.students === 'object' ? raw.students : {},
    campusMessages: Array.isArray(raw.campusMessages) ? raw.campusMessages : [],
    rosters: raw.rosters && typeof raw.rosters === 'object' ? raw.rosters : {},
    events: Array.isArray(raw.events) ? raw.events.slice(-100) : [],
  }
}

export const readState = () => {
  if (!hasStorage()) return emptyState()
  try {
    const stored = globalThis.localStorage.getItem(STORE_KEY)
    if (!stored) return emptyState()
    const parsed = JSON.parse(stored)
    // a state written by an older schema is discarded rather than guessed at
    if (parsed?.version !== STORE_VERSION) return emptyState()
    return normalizeState(parsed)
  } catch {
    return emptyState()
  }
}

let channel = null
const listeners = new Set()
const getChannel = () => {
  if (channel !== null) return channel
  try {
    if (typeof globalThis.BroadcastChannel !== 'function') {
      channel = false
      return channel
    }
    const bus = new globalThis.BroadcastChannel(CHANNEL_NAME)
    // Node's BroadcastChannel holds the event loop open, which would hang any
    // test process that touches the store. Browsers have no unref.
    if (typeof bus.unref === 'function') bus.unref()
    channel = bus
  } catch {
    channel = false
  }
  return channel
}

const notifyListeners = (state) => {
  for (const listener of Array.from(listeners)) {
    try {
      listener(normalizeState(state))
    } catch {
      // individual listeners are isolated from one another
    }
  }
}

export const writeState = (next) => {
  const state = normalizeState(next)
  if (hasStorage()) {
    try {
      globalThis.localStorage.setItem(STORE_KEY, JSON.stringify(state))
    } catch {
      // a full or blocked store must not take the demo down
      return null
    }
  }
  const bus = getChannel()
  if (bus) {
    try {
      bus.postMessage({ type: 'demo-state', state })
    } catch {
      // a closed channel is not fatal
    }
  }
  notifyListeners(state)
  return state
}

/**
 * Apply a change and record what it was, so the demo can show the hand-off
 * rather than asserting it happened.
 *
 * The `{ type, detail }` trace stays for the demo UI. When an event is given
 * the same change is also emitted as a full envelope
 * (src/contracts/event.js) to the event backbone, which is what projections
 * and typed subscriptions consume.
 *
 * @param {(state: ReturnType<emptyState>) => ReturnType<emptyState>} change
 * @param {{
 *   type: string, detail?: string,
 *   entityRefs?: { type: string, id: string }[],
 *   actor?: { kind?: string, id?: string },
 *   causedBy?: { intentId?: string, proposalId?: string, eventId?: string } | null,
 *   policyVersions?: { id: string, version: string }[],
 *   payload?: object,
 * }} [event]
 */
export const update = (change, event) => {
  const current = readState()
  const next = normalizeState(change(structuredClone(current)))
  const at = new Date().toISOString()
  // build the envelope before writing, so an invalid event cannot leave a half-applied change
  const envelope = event?.type
    ? createEvent({
      type: event.type,
      entityRefs: event.entityRefs,
      actor: event.actor,
      causedBy: event.causedBy,
      policyVersions: event.policyVersions,
      at,
      payload: { detail: event.detail || '', ...(event.payload || {}) },
    })
    : null
  if (envelope) {
    const problems = validateEvent(envelope)
    if (problems.length) throw new Error(`Event rejected: ${problems.join('; ')}`)
  }
  if (event?.type) {
    next.events = [
      ...next.events,
      { type: event.type, detail: event.detail || '', at, payload: { ...(event.payload || {}) } },
    ].slice(-100)
  }
  const written = writeState(next)
  if (written === null) return null
  if (envelope) getEventBackbone().publish(envelope)
  return written
}

/**
 * Observe changes from this tab and from any other surface.
 *
 * @param {(state: ReturnType<emptyState>) => void} listener
 * @returns {() => void} unsubscribe
 */
export const subscribe = (listener) => {
  listeners.add(listener)
  const onMessage = (event) => {
    if (event?.data?.type === 'demo-state') listener(normalizeState(event.data.state))
  }
  const onStorage = (event) => {
    if (event.key === STORE_KEY) listener(readState())
  }
  const bus = getChannel()
  if (bus) bus.addEventListener('message', onMessage)
  if (typeof globalThis.addEventListener === 'function') {
    globalThis.addEventListener('storage', onStorage)
  }
  return () => {
    listeners.delete(listener)
    if (bus) bus.removeEventListener('message', onMessage)
    if (typeof globalThis.removeEventListener === 'function') {
      globalThis.removeEventListener('storage', onStorage)
    }
  }
}

/** Back to an empty store. Recorded as `scenario.reset` so projections start a new timeline. */
export const clearState = () => {
  const state = writeState(emptyState())
  getEventBackbone().publish(createEvent({ type: 'scenario.reset' }))
  return state
}
