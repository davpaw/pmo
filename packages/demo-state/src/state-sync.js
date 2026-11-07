import { STORAGE_CLASSES, defaultStorageBackends, syncableEntries } from './storage-registry.js'

/**
 * Keeps a person's preferences and hand-offs in step with the platform server,
 * so a change on one device or surface is there on the others.
 *
 * Surfaces are not changed: they keep writing to local storage. Each sync
 * compares what is in storage with what was last agreed with the server (the
 * "sync meta") to find what changed locally, and with the server's versions to
 * find what changed remotely.
 *
 *  - Preferences: the newest write wins. A local change is pushed; if both
 *    sides changed, the local one is kept.
 *  - Hand-offs: the server's record wins a conflict. The local change is
 *    dropped, the server's version is applied, and the key is reported in
 *    `conflicts`. A deletion the server refuses is undone and reported in
 *    `refused`.
 *  - The first time a browser meets an account, what the server already holds
 *    wins; local-only keys are uploaded.
 *  - When a different person signs in on the same browser, the previous
 *    person's synced keys are removed from it before anything is read.
 *
 * Remote changes are written to storage and reach a surface the next time it
 * loads (`onRemoteChange` lets a caller do more). Polling, not push: a change
 * appears on another device at its next sync. Failures leave the key changed
 * locally, so it is retried at the next sync.
 *
 * A pass pins its token; it never substitutes fresh credentials for an old
 * account's write. getSession may supply an atomic { token, generation }
 * snapshot (generation changes on login/logout/switch, not token renewal).
 * Otherwise getToken is the legacy contract: observed token changes abort,
 * then a fresh server-verified pass may recover same-person local changes.
 * Tokens are held only for requests, never persisted in sync metadata.
 */
export const SYNC_META_KEY = 'highered-state-sync-v1'

export class StateSyncError extends Error {
  constructor(code, message, status = 0) {
    super(message)
    this.name = 'StateSyncError'
    this.code = code
    this.status = status
  }
}

/** A 53-bit string hash (cyrb53): detects change, not a security measure. */
const hash = (text) => {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

const BLOCKING_CODES = new Set(['STATE_TOO_LARGE', 'STATE_VALUE_INVALID', 'STATE_KEY_UNKNOWN'])
const LISTS = ['pulled', 'pushed', 'conflicts', 'refused', 'skipped']
const emptyMeta = () => ({ owner: null, keys: {} })

export const createStateSync = ({
  baseUrl, getToken, getSession = null, fetchImpl = globalThis.fetch, backends = defaultStorageBackends(), onRemoteChange = null,
} = {}) => {
  let origin
  try {
    const url = new URL(baseUrl)
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('protocol')
    origin = url.origin
  } catch {
    throw new TypeError('createStateSync needs the platform address, for example https://platform.college.edu.')
  }
  const store = backends.local
  if (!store) throw new TypeError('createStateSync needs local storage.')

  const loadMeta = () => {
    try {
      const parsed = JSON.parse(store.getItem(SYNC_META_KEY))
      if (parsed && typeof parsed === 'object' && parsed.keys && typeof parsed.keys === 'object') return { owner: parsed.owner || null, keys: parsed.keys, ...(parsed.generation !== undefined ? { generation: parsed.generation } : {}) }
    } catch { /* a missing or unreadable meta means "start over" */ }
    return emptyMeta()
  }
  const saveMeta = (meta) => store.setItem(SYNC_META_KEY, JSON.stringify(meta))

  // getSession is an atomic { token, generation } snapshot. Hosts advance the
  // generation on logout/login/account change, not on credential renewal.
  // Legacy opaque-token hosts cannot detect an unobserved logout/relogin with
  // the identical token; any observed token change cancels their current pass.
  const session = () => {
    if (!getSession) return { token: getToken?.() || null, generation: null }
    const current = getSession()
    if (!current) return { token: null, generation: null }
    if (!['string', 'number'].includes(typeof current.generation)) throw new StateSyncError('SESSION_INVALID', 'A session needs a login generation.')
    return { token: current.token || null, generation: current.generation }
  }
  const sameSession = (a, b) => a.token === b.token && a.generation === b.generation
  let pass = null
  let quarantine = null
  const cancel = (bound) => {
    if (bound.cancelled) return
    bound.cancelled = true
    // Remove protected values immediately. Only a server-verified same-person
    // renewal may restore them; credentials are never persisted.
    const meta = loadMeta()
    const current = session()
    quarantine = current.token && current.generation === bound.session.generation
      ? { owner: meta.owner || bound.actorId, generation: bound.session.generation, meta,
        values: Object.fromEntries(syncableEntries().map(({ key }) => [key, store.getItem(key)])) }
      : null
    for (const { key } of syncableEntries()) store.removeItem(key)
    store.removeItem(SYNC_META_KEY)
    bound.controller.abort()
  }
  const assertCurrent = (bound) => {
    if (!bound.cancelled && !sameSession(bound.session, session())) cancel(bound)
    if (bound.cancelled) throw new StateSyncError('SESSION_CHANGED', 'The sign-in changed; synchronize again.')
  }
  const request = async (bound, method, path, body) => {
    assertCurrent(bound)
    const token = bound.session.token
    let response
    try {
      response = await fetchImpl(`${origin}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        credentials: 'omit',
        signal: bound.controller.signal,
      })
    } catch {
      assertCurrent(bound)
      throw new StateSyncError('UNREACHABLE', 'The platform could not be reached.')
    }
    const payload = await response.json().catch(() => ({}))
    if (method === 'GET' && response.ok && typeof payload.actorId === 'string' && payload.actorId) bound.actorId = payload.actorId
    assertCurrent(bound)
    return { ok: response.ok, status: response.status, payload }
  }

  const readLocal = (key) => {
    const raw = store.getItem(key)
    return raw === null || raw === undefined ? null : raw
  }

  const runSync = async () => {
    const current = session()
    if (!current.token) {
      if (loadMeta().owner || quarantine) {
        for (const { key } of syncableEntries()) store.removeItem(key)
        store.removeItem(SYNC_META_KEY)
        quarantine = null
      }
      throw new StateSyncError('NO_TOKEN', 'Not signed in to the platform.', 401)
    }
    const bound = { session: current, controller: new AbortController(), cancelled: false, actorId: null }
    pass = bound
    const got = await request(bound, 'GET', '/v1/platform/state')
    if (!got.ok) return { ok: false, status: got.status, code: got.payload?.error?.code || 'ERROR' }
    const { actorId, entries: remote = {} } = got.payload
    if (typeof actorId !== 'string' || !actorId) throw new StateSyncError('STATE_IDENTITY_INVALID', 'The platform did not identify the state owner.')
    const result = { ok: true, actorId, pulled: [], pushed: [], conflicts: [], refused: [], skipped: [], switchedPerson: false }

    if (quarantine) {
      if (quarantine.owner === actorId && quarantine.generation === current.generation) {
        for (const [key, value] of Object.entries(quarantine.values)) {
          if (value != null && store.getItem(key) == null) store.setItem(key, value)
        }
        saveMeta(quarantine.meta)
      } else result.switchedPerson = true
      quarantine = null
    }
    let meta = loadMeta()
    if (meta.owner && (meta.owner !== actorId || (getSession && meta.generation !== undefined && meta.generation !== current.generation))) {
      for (const entry of syncableEntries()) store.removeItem(entry.key)
      meta = emptyMeta()
      result.switchedPerson = true
    }
    const firstAdoption = !meta.owner
    meta.owner = actorId
    if (getSession) meta.generation = current.generation
    // Claim ownership before the first await/write, including first adoption.
    saveMeta(meta)

    const applyRemote = (key, entry) => {
      assertCurrent(bound)
      if (entry.value === null) store.removeItem(key)
      else store.setItem(key, entry.value)
      meta.keys[key] = { version: entry.version, hash: entry.value === null ? null : hash(entry.value) }
    }

    for (const registered of syncableEntries()) {
      assertCurrent(bound)
      const { key } = registered
      const raw = readLocal(key)
      const localHash = raw === null ? null : hash(raw)
      const known = meta.keys[key] || { version: 0, hash: null }
      const held = remote[key] || null
      const remoteChanged = Boolean(held) && held.version > known.version
      const dirty = localHash !== known.hash

      let push = null
      if (!dirty && remoteChanged) {
        applyRemote(key, held)
        result.pulled.push(key)
      } else if (dirty && remoteChanged) {
        const handoff = registered.class === STORAGE_CLASSES.HANDOFF
        if (handoff || (firstAdoption && held.value !== null)) {
          applyRemote(key, held)
          result.conflicts.push(key)
        } else push = held.version
      } else if (dirty) push = known.version

      if (push === null) continue
      if (known.blocked && known.blocked === localHash) { result.skipped.push(key); continue }
      const written = await request(bound, 'PUT', `/v1/platform/state/${encodeURIComponent(key)}`, { value: raw, baseVersion: push })
      if (written.ok) {
        meta.keys[key] = { version: written.payload.entry.version, hash: localHash }
        result.pushed.push(key)
        continue
      }
      const code = written.payload?.error?.code
      const current = written.payload?.error?.details?.current
      if (code === 'STATE_CONFLICT' && current) { applyRemote(key, current); result.conflicts.push(key) } else if (code === 'STATE_DELETE_NOT_ALLOWED' && current) { applyRemote(key, current); result.refused.push(key) } else if (BLOCKING_CODES.has(code)) {
        meta.keys[key] = { ...known, blocked: localHash }
        result.skipped.push(key)
      } else {
        assertCurrent(bound)
        saveMeta(meta)
        return { ...result, ok: false, status: written.status, code: code || 'ERROR' }
      }
    }
    assertCurrent(bound)
    saveMeta(meta)
    const changed = [...result.pulled, ...result.conflicts, ...result.refused]
    if (changed.length || result.switchedPerson) onRemoteChange?.(changed, result)
    return result
  }

  let running = null
  let again = false
  const sync = () => {
    if (running) {
      if (pass && !sameSession(pass.session, session())) {
        cancel(pass)
        again = false
        // Different accounts never share a result or an old account's retry.
        return running.then(() => sync())
      }
      again = true
      return running
    }
    running = (async () => {
      try {
        let result = await runSync()
        while (again) {
          assertCurrent(pass)
          again = false
          const next = await runSync()
          // A change applied by the earlier pass must still be reported.
          result = result.ok && next.ok && result.actorId === next.actorId ? { ...next, ...Object.fromEntries(LISTS.map((name) => [name, [...new Set([...result[name], ...next[name]])]])), switchedPerson: result.switchedPerson || next.switchedPerson } : next
        }
        return result
      } catch (error) {
        return { ok: false, code: error?.code || 'ERROR', message: error?.message || 'Sync failed.' }
      } finally {
        running = null
        pass = null
        again = false
      }
    })()
    return running
  }

  /**
   * Sync now, then on a timer and when the page comes back online, is shown,
   * hidden or closed. `onFirstSync(result)` runs once, after the first sync that reached the server.
   */
  const start = ({ intervalMs = 60_000, onFirstSync = null } = {}) => {
    let stopped = false
    let first = true
    const tick = () => {
      const started = session()
      return sync().then((result) => {
        if (!stopped && first && result.ok && sameSession(started, session())) { first = false; onFirstSync?.(result) }
      })
    }
    const timer = setInterval(tick, intervalMs)
    timer.unref?.()
    const onVisibility = () => { sync() }
    const targets = [
      [globalThis, 'online', tick],
      [globalThis, 'pagehide', onVisibility],
      [globalThis.document, 'visibilitychange', onVisibility],
    ].filter(([target]) => target && typeof target.addEventListener === 'function')
    for (const [target, name, handler] of targets) target.addEventListener(name, handler)
    tick()
    return () => {
      stopped = true
      again = false
      if (pass) {
        pass.cancelled = true
        pass.controller.abort()
      }
      clearInterval(timer)
      for (const [target, name, handler] of targets) target.removeEventListener(name, handler)
    }
  }

  return { sync, start }
}

let active = null
export const getActiveStateSync = () => active

/**
 * Turn sync on for this page when the deployment has a platform address and a
 * way to get a token; otherwise do nothing, so nothing changes by default.
 * The address and a `getToken` can be set by the host page as
 * `globalThis.HIGHERED_PLATFORM = { baseUrl, getToken }` (or getSession for an
 * atomic token/login-generation snapshot), or, for development
 * only, passed in as `baseUrl` and `devToken` from the build environment.
 * If the first sync brought changes from the server, the page reloads once so
 * surfaces start from them.
 */
export const startStateSyncIfConfigured = ({
  baseUrl, devToken, globalRef = globalThis, intervalMs, reload = () => globalRef.location?.reload(), fetchImpl,
} = {}) => {
  if (active) return active
  const hook = globalRef.HIGHERED_PLATFORM || {}
  const address = hook.baseUrl || baseUrl
  const getToken = typeof hook.getToken === 'function' ? hook.getToken : (devToken ? () => devToken : null)
  const getSession = typeof hook.getSession === 'function' ? () => hook.getSession() : null
  if (!address || (!getToken && !getSession)) return null
  try {
    const instance = createStateSync({ baseUrl: address, getToken, getSession, ...(fetchImpl ? { fetchImpl } : {}) })
    instance.stop = instance.start({
      intervalMs,
      onFirstSync: (result) => { if (result.pulled.length || result.conflicts.length || result.refused.length || result.switchedPerson) reload() },
    })
    active = instance
    return instance
  } catch {
    return null
  }
}
