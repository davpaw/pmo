import { validateEvent } from '../../../src/contracts/event.js'

/**
 * Append-only, hash-chained audit log.
 *
 * Separate from the 100-event UI trace in store.js: that trace exists to show
 * a demo's hand-off and is allowed to forget; this log records who did what,
 * on which intent and proposal, under which policy versions, and what the
 * decision was, and it never drops an entry. Each entry commits to the one
 * before it, so editing or deleting history is detectable by `verify()`.
 *
 * The hash is SHA-256 computed synchronously in plain JS so the log works in
 * the browser and in tests alike. This is tamper-evident, not tamper-proof: a
 * client-side log can be replaced wholesale. A server event store behind the
 * same interface is the production answer.
 *
 * A server can add a `signer` ({ sign(hash), verify(hash, mac) }, for example an
 * HMAC with a key kept outside the data directory). Every entry then carries a
 * `mac` over its hash. Because the hash commits to the whole chain before it, a
 * signature on the newest entry vouches for all history, and someone who can
 * write the disk but does not hold the key cannot rewrite the chain consistently.
 * Entries before the first signed one may be unsigned (a ledger that predates
 * the key); after it, every entry must be signed. The key does not defend
 * against truncation back to the unsigned part: keep the head hash somewhere
 * the disk's owner cannot write if that matters.
 */
export const AUDIT_LOG_KEY = 'highered-audit-log-v1'
export const AUDIT_GENESIS_HASH = '0'.repeat(64)

const PRIMES = []
for (let n = 2; PRIMES.length < 64; n += 1) if (PRIMES.every((prime) => n % prime)) PRIMES.push(n)
const fraction = (value) => Math.floor((value - Math.floor(value)) * 2 ** 32)
const ROUND_CONSTANTS = PRIMES.map((prime) => fraction(Math.cbrt(prime)))
const INITIAL_HASH = PRIMES.slice(0, 8).map((prime) => fraction(Math.sqrt(prime)))
const rotr = (value, bits) => (value >>> bits) | (value << (32 - bits))

/** SHA-256 of a string as lowercase hex. */
export const sha256Hex = (input) => {
  const bytes = new TextEncoder().encode(String(input))
  const total = ((bytes.length + 9 + 63) >> 6) << 6
  const buffer = new Uint8Array(total)
  buffer.set(bytes)
  buffer[bytes.length] = 0x80
  const view = new DataView(buffer.buffer)
  const bitLength = bytes.length * 8
  view.setUint32(total - 8, Math.floor(bitLength / 2 ** 32))
  view.setUint32(total - 4, bitLength >>> 0)

  const state = Uint32Array.from(INITIAL_HASH)
  const schedule = new Uint32Array(64)
  for (let offset = 0; offset < total; offset += 64) {
    for (let i = 0; i < 16; i += 1) schedule[i] = view.getUint32(offset + i * 4)
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(schedule[i - 15], 7) ^ rotr(schedule[i - 15], 18) ^ (schedule[i - 15] >>> 3)
      const s1 = rotr(schedule[i - 2], 17) ^ rotr(schedule[i - 2], 19) ^ (schedule[i - 2] >>> 10)
      schedule[i] = schedule[i - 16] + s0 + schedule[i - 7] + s1
    }
    let [a, b, c, d, e, f, g, h] = state
    for (let i = 0; i < 64; i += 1) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + ROUND_CONSTANTS[i] + schedule[i]) >>> 0
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0
      h = g; g = f; f = e; e = (d + t1) >>> 0
      d = c; c = b; b = a; a = (t1 + t2) >>> 0
    }
    state[0] += a; state[1] += b; state[2] += c; state[3] += d
    state[4] += e; state[5] += f; state[6] += g; state[7] += h
  }
  return [...state].map((word) => word.toString(16).padStart(8, '0')).join('')
}

/** JSON with sorted keys, so a hash does not depend on property order. */
export const canonicalJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value !== null && typeof value === 'object') {
    return `{${Object.keys(value).sort().filter((key) => value[key] !== undefined).map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value ?? null)
}

const hashEntry = ({ seq, event, decision, prevHash }) => sha256Hex(canonicalJson({ seq, event, decision, prevHash }))
const clone = (value) => JSON.parse(JSON.stringify(value))
// Entry bodies are JSON clones, so recursively freezing them never freezes caller-owned data.
const deepFreeze = (value) => {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child)
    Object.freeze(value)
  }
  return value
}

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const hashText = (value) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
const malformedEntry = (entry) => {
  if (!record(entry)) return 'entry must be an object'
  if (!Number.isSafeInteger(entry.seq) || entry.seq < 1) return 'entry sequence must be a positive integer'
  if (!hashText(entry.prevHash) || !hashText(entry.hash)) return 'entry hashes must be SHA-256 hex strings'
  if (!record(entry.event)) return 'entry event must be an object'
  // The contract validator expects an event-like object; malformed JSON may violate that assumption.
  try {
    const problems = validateEvent(entry.event)
    if (problems.length) return `entry event is invalid: ${problems.join('; ')}`
  } catch { return 'entry event is malformed' }
  if (!Object.hasOwn(entry, 'decision')) return 'entry decision is missing'
  if (entry.mac !== undefined && typeof entry.mac !== 'string') return 'entry signature must be a string'
  return null
}

/**
 * Check a chain from the genesis. Returns the first break so an investigator
 * knows where history stops being trustworthy.
 */
export const verifyAuditChain = (entries = [], { signer = null } = {}) => {
  const errors = []
  if (!Array.isArray(entries)) return {
    valid: false, entries: 0, head: AUDIT_GENESIS_HASH, firstBreak: { seq: null, reason: 'the ledger must be a list' },
    signatures: { checked: Boolean(signer), signed: 0 },
  }
  let prevHash = AUDIT_GENESIS_HASH
  let signed = 0
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index]
    const malformed = malformedEntry(entry)
    if (malformed) { errors.push({ seq: index + 1, reason: malformed }); break }
    if (entry.seq !== index + 1) errors.push({ seq: entry.seq, reason: `expected sequence ${index + 1}` })
    if (entry.prevHash !== prevHash) errors.push({ seq: entry.seq, reason: 'previous hash does not match the preceding entry' })
    if (hashEntry(entry) !== entry.hash) errors.push({ seq: entry.seq, reason: 'entry content does not match its hash' })
    if (signer) {
      if (typeof entry.mac === 'string') {
        signed += 1
        if (!signer.verify(entry.hash, entry.mac)) errors.push({ seq: entry.seq, reason: 'entry signature does not match' })
      } else if (signed > 0) {
        errors.push({ seq: entry.seq, reason: 'entry is not signed but follows signed entries' })
      }
    }
    if (errors.length) break
    prevHash = entry.hash
  }
  return {
    valid: errors.length === 0, entries: entries.length, head: prevHash, firstBreak: errors[0] || null,
    signatures: { checked: Boolean(signer), signed },
  }
}

export const createMemoryStorage = () => {
  const values = new Map()
  return {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => { values.set(key, String(value)) },
  }
}

const browserStorage = () => {
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null
  } catch {
    return null
  }
}

/**
 * @param {{
 *   storage?: { getItem(key: string): string | null, setItem(key: string, value: string): void, withLock?(key: string, fn: () => any): any },
 *   key?: string,
 *   signer?: { sign(hash: string): string, verify(hash: string, mac: string): boolean } | null,
 * }} [options] A storage with `withLock` makes each append exclusive across processes.
 */
export const createAuditLog = ({ storage = browserStorage() || createMemoryStorage(), key = AUDIT_LOG_KEY, signer = null } = {}) => {
  const load = () => {
    try {
      const parsed = JSON.parse(storage.getItem(key) || '[]')
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }
  let entries = load()
  const exclusive = (fn) => (typeof storage.withLock === 'function' ? storage.withLock(key, fn) : fn())

  return {
    /**
     * @param {{ event: object, decision?: object | null }} input event follows
     *   src/contracts/event.js; decision is the policy decision summary, if any.
     */
    append({ event, decision = null } = {}) {
      const problems = validateEvent(event)
      if (problems.length) throw new Error(`Audit entry rejected: ${problems.join('; ')}`)
      return exclusive(() => {
        // Re-read so two writers (tabs, or processes sharing a locked store) cannot fork the chain.
        const stored = load()
        entries = stored.length > entries.length ? stored : entries
        const seq = entries.length + 1
        const prevHash = entries.length ? entries[entries.length - 1].hash : AUDIT_GENESIS_HASH
        const body = { seq, event: clone(event), decision: decision ? clone(decision) : null, prevHash }
        const hash = hashEntry(body)
        const entry = deepFreeze({ ...body, hash, ...(signer ? { mac: signer.sign(hash) } : {}) })
        entries = [...entries, entry]
        try {
          storage.setItem(key, JSON.stringify(entries))
        } catch {
          // A full store must not block the action, but the in-memory chain stays intact.
        }
        return entry
      })
    },
    entries: () => clone(entries),
    query({ proposalId, intentId, type } = {}) {
      return clone(entries.filter((entry) => (!proposalId || entry.event.causedBy?.proposalId === proposalId)
        && (!intentId || entry.event.causedBy?.intentId === intentId)
        && (!type || entry.event.type === type)))
    },
    head: () => (entries.length ? entries[entries.length - 1].hash : AUDIT_GENESIS_HASH),
    verify: () => verifyAuditChain(entries, { signer }),
    /**
     * Verify what is in storage now, not what this process remembers, so a rewrite made after start is seen.
     * Stored text that cannot be read is a break, not an empty ledger.
     */
    verifyStored() {
      let stored = []
      try {
        const raw = storage.getItem(key)
        stored = raw ? JSON.parse(raw) : []
        if (!Array.isArray(stored)) throw new TypeError('not a list')
      } catch {
        return { valid: false, entries: 0, head: AUDIT_GENESIS_HASH, firstBreak: { seq: null, reason: 'the stored ledger cannot be read' }, signatures: { checked: Boolean(signer), signed: 0 } }
      }
      return verifyAuditChain(stored, { signer })
    },
  }
}

let sharedLog = null
/** Process-wide log on browser storage (or memory when there is none). */
export const getAuditLog = () => {
  sharedLog ||= createAuditLog()
  return sharedLog
}
