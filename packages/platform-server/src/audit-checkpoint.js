import fs from 'node:fs'
import path from 'node:path'

/**
 * Anchors the head of the audit ledger outside the data directory.
 *
 * The hash chain and the entry signatures catch an edited entry. They cannot
 * catch the newest entries being cut off, or an older copy being put back,
 * because a shorter ledger is still a valid chain. A checkpoint is a line
 * { seq, head, at, mac } written to a sink the server can only append to; the
 * ledger must still contain entry `seq` with that hash, or entries were removed
 * or an older copy was restored.
 *
 * Where the sink lives is what makes this work: put it on a volume, an
 * append-only file or a log service that the account running the server cannot
 * rewrite or truncate, and that is not backed up and restored together with the
 * data directory. This module only ever appends. The mac (the audit signing key
 * over the checkpoint) stops someone who can write the sink but not read the key
 * from inventing a checkpoint.
 */
export const CHECKPOINT_VERSION = 1
const DOMAIN = 'highered-audit-checkpoint-v1'
const HEX64 = /^[0-9a-f]{64}$/
const FILE_MODE = 0o600
const DIR_MODE = 0o700

/** What an operator does when the ledger and its checkpoints disagree. */
export const CHECKPOINT_RECOVERY = 'Restore the audit ledger from a backup that still contains the checkpointed entry, then start again. '
  + 'If this ledger is deliberately an older copy, or the checkpoint record is wrong, an administrator who controls the checkpoint '
  + 'location records the decision and moves the checkpoint file aside; the next start begins a new checkpoint chain from the '
  + 'ledger as it is. The server does not do this itself.'

export class LedgerCheckpointError extends Error {
  constructor(problem) {
    super(`The audit ledger does not match its checkpoint: ${problem.reason}. ${CHECKPOINT_RECOVERY}`)
    this.name = 'LedgerCheckpointError'
    this.code = 'LEDGER_CHECKPOINT'
    this.problem = problem
  }
}

/** A sink held in memory, for tests and for a deployment that has nothing better yet. */
export const createMemoryCheckpointSink = () => {
  const lines = []
  return { read: () => lines.join(''), append: (line) => { lines.push(line) } }
}

/** Appends to one file and never rewrites it. Put the file where the server account cannot truncate it. */
export const createFileCheckpointSink = ({ file, fsImpl = fs } = {}) => {
  if (!file || typeof file !== 'string') throw new TypeError('createFileCheckpointSink needs a file path.')
  const target = path.resolve(file)
  fsImpl.mkdirSync(path.dirname(target), { recursive: true, mode: DIR_MODE })
  return {
    read() {
      try { return fsImpl.readFileSync(target, 'utf8') } catch (error) {
        if (error.code === 'ENOENT') return ''
        throw error
      }
    },
    append(line) {
      const descriptor = fsImpl.openSync(target, 'a', FILE_MODE)
      try {
        fsImpl.writeSync(descriptor, line)
        fsImpl.fsyncSync(descriptor)
      } finally { fsImpl.closeSync(descriptor) }
    },
  }
}

/**
 * @param {{
 *   sink: { read(): string, append(line: string): void },
 *   signer?: { sign(text: string): string, verify(text: string, mac: string): boolean } | null,
 *   now?: () => string,
 * }} options
 */
export const createAuditCheckpoint = ({ sink, signer = null, now = () => new Date().toISOString() } = {}) => {
  if (!sink || typeof sink.read !== 'function' || typeof sink.append !== 'function') {
    throw new TypeError('createAuditCheckpoint needs a sink with read and append.')
  }
  const stamp = (seq, head, at) => `${DOMAIN}:${seq}:${head}:${at}`

  /** Write a checkpoint for an audit entry ({ seq, hash }). */
  const record = ({ seq, hash }) => {
    const at = now()
    const checkpoint = { v: CHECKPOINT_VERSION, seq, head: hash, at, ...(signer ? { mac: signer.sign(stamp(seq, hash, at)) } : {}) }
    sink.append(`${JSON.stringify(checkpoint)}\n`)
    return checkpoint
  }

  /**
   * Compare the checkpoints with the ledger's entries. Stops at the first
   * disagreement, which is returned as `problem`.
   */
  const check = (entries) => {
    const result = { configured: true, ok: true, records: 0, latest: null, uncheckpointed: entries.length, problem: null }
    const fail = (seq, reason) => { result.ok = false; result.problem = { seq, reason }; return result }
    let text
    try { text = String(sink.read() ?? '') } catch { return fail(null, 'the checkpoint record cannot be read') }
    const lines = text === '' ? [] : text.split('\n')
    if (lines.length && lines[lines.length - 1] === '') lines.pop()
    let signedSeen = false
    for (let index = 0; index < lines.length; index += 1) {
      let item
      try { item = JSON.parse(lines[index]) } catch { item = null }
      const valid = item && item.v === CHECKPOINT_VERSION && Number.isInteger(item.seq) && item.seq >= 1
        && HEX64.test(String(item.head)) && typeof item.at === 'string'
      if (!valid) return fail(null, `checkpoint record ${index + 1} cannot be read`)
      if (signer) {
        if (typeof item.mac === 'string') {
          signedSeen = true
          if (!signer.verify(stamp(item.seq, item.head, item.at), item.mac)) return fail(item.seq, `the checkpoint for entry ${item.seq} has a signature that does not match`)
        } else if (signedSeen) {
          return fail(item.seq, `the checkpoint for entry ${item.seq} is not signed but follows signed checkpoints`)
        }
      }
      const last = result.latest
      if (last && item.seq < last.seq) return fail(item.seq, `checkpoint records go backwards, from entry ${last.seq} to entry ${item.seq}`)
      if (last && item.seq === last.seq && item.head !== last.head) return fail(item.seq, `two different checkpoints exist for entry ${item.seq}`)
      if (item.seq > entries.length) {
        return fail(item.seq, `the ledger has ${entries.length} entries but a checkpoint was written at entry ${item.seq}: newer entries were removed or an older copy was restored`)
      }
      if (entries[item.seq - 1]?.hash !== item.head) return fail(item.seq, `entry ${item.seq} is not the entry the checkpoint recorded`)
      result.records += 1
      result.latest = { seq: item.seq, head: item.head, at: item.at }
    }
    result.uncheckpointed = entries.length - (result.latest?.seq ?? 0)
    return result
  }

  /** Write a checkpoint for the newest entry when the checkpoints are behind it; refuses to anchor a ledger that disagrees. */
  const sync = (entries) => {
    const state = check(entries)
    if (!state.ok) return state
    if (entries.length && state.uncheckpointed > 0) {
      const written = record(entries[entries.length - 1])
      state.latest = { seq: written.seq, head: written.head, at: written.at }
      state.records += 1
      state.uncheckpointed = 0
    }
    return state
  }

  return Object.freeze({ record, check, sync })
}

/**
 * The report behind GET /v1/platform/audit/verify: the chain result for what is
 * stored now, the entries that were never signed, and the checkpoint comparison.
 *
 * @param {{ audit: object, storage: { getItem(key: string): string | null }, key: string,
 *   checkpoint?: ReturnType<typeof createAuditCheckpoint> | null, failures?: () => number }} options
 */
export const createLedgerVerifier = ({ audit, storage, key, checkpoint = null, failures = () => 0 }) => () => {
  const chain = audit.verifyStored()
  let entries = null
  try {
    const raw = storage.getItem(key)
    entries = raw ? JSON.parse(raw) : []
  } catch { entries = null }
  // Stored text that cannot be read is already a break in the chain result.
  if (!Array.isArray(entries)) return { ...chain, checkpoint: checkpoint ? { configured: true, ok: false } : { configured: false } }

  const unsigned = entries.filter((entry) => typeof entry?.mac !== 'string')
  const anchor = checkpoint ? { ...checkpoint.check(entries), writeFailures: failures() } : { configured: false }
  return {
    ...chain,
    valid: chain.valid && anchor.ok !== false,
    firstBreak: chain.firstBreak || (anchor.problem ? { ...anchor.problem, recovery: CHECKPOINT_RECOVERY } : null),
    unsigned: { count: unsigned.length, throughSeq: unsigned.length ? unsigned[unsigned.length - 1].seq ?? null : null },
    checkpoint: anchor,
  }
}
