/**
 * Audit ledger: an append-only, hash-chained list. Pure and deterministic.
 * Mirrors the server ledger in `packages/platform-server`.
 */

export const hashString = (text, seed = 0) => {
  let h1 = 0xdeadbeef ^ seed
  let h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507)
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507)
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0')
}

export const GENESIS_HASH = '0'.repeat(14)

const canonical = (entry) => JSON.stringify([
  entry.seq, entry.prevHash, entry.at, entry.actor, entry.action, entry.subject, entry.summary, Boolean(entry.restricted),
])

export const appendEntry = (ledger, body) => {
  const prev = ledger[ledger.length - 1]
  const entry = {
    seq: prev ? prev.seq + 1 : 1,
    prevHash: prev ? prev.hash : GENESIS_HASH,
    at: body.at,
    actor: body.actor,
    action: body.action,
    subject: body.subject,
    summary: body.summary,
    restricted: Boolean(body.restricted),
  }
  return [...ledger, { ...entry, hash: hashString(canonical(entry)) }]
}

/** Recomputes the whole chain. Reports the first entry that does not match. */
export const verifyLedger = (ledger) => {
  let expectedPrev = GENESIS_HASH
  for (const entry of ledger) {
    if (entry.prevHash !== expectedPrev || entry.hash !== hashString(canonical(entry))) {
      return { ok: false, brokenAt: entry.seq, length: ledger.length, head: null }
    }
    expectedPrev = entry.hash
  }
  return { ok: true, brokenAt: null, length: ledger.length, head: expectedPrev }
}

/** Alters one entry without resealing it, as a tampering attempt would. */
export const tamperLedger = (ledger, index = Math.floor(ledger.length / 2)) => {
  const target = Math.min(Math.max(index, 0), ledger.length - 1)
  return ledger.map((entry, i) => (i === target ? { ...entry, summary: `${entry.summary} (edited)` } : entry))
}

export const LEDGER_FILTERS = Object.freeze(['all', 'proposal', 'policy', 'consent', 'access', 'platform'])

export const filterLedger = (ledger, filter) => (filter === 'all' ? ledger : ledger.filter((entry) => entry.action.startsWith(`${filter}.`)))


/** Builds a ledger from seed events. Each event says how many minutes ago it happened. */
export const seedLedger = (clock = () => new Date(), events = []) => events.reduce((ledger, event) => appendEntry(ledger, {
  at: new Date(clock().getTime() - event.ago * 60_000).toISOString(),
  actor: event.actor, action: event.action, subject: event.subject, summary: event.summary, restricted: event.restricted,
}), [])
