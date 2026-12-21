import { MessageChannel, Worker, receiveMessageOnPort } from 'node:worker_threads'

/**
 * A synchronous face on an asynchronous database driver.
 *
 * The stores behind `getItem` and `setItem` are synchronous, and the audit log,
 * proposals and policies call them that way (docs/EVENT-STORE-PLAN.md, "Drivers
 * are asynchronous"). Rather than widen that interface across every caller, the
 * driver lives in a worker thread and each query blocks the caller until the
 * worker answers (`Atomics.wait` on a shared flag). Every statement therefore
 * runs on one database session, in order, with real transactions.
 *
 * `driver` is a module URL registered in the worker's reviewed literal mapping, whose default export is
 * `async (config) => ({ query(sql, params) => Promise<{ rows }>, end() })`.
 * The connection string travels in `config` to the worker and nowhere else; it
 * is not put in an error message. Adding an adapter requires a literal mapping entry rather than computed imports.
 */
const WORKER = new URL('./sync-connection-worker.js', import.meta.url)
const DEFAULT_TIMEOUT_MS = 30_000
const CLOSE_TIMEOUT_MS = 5_000

export const createSyncConnection = ({ driver, config = {}, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) => {
  if (typeof driver !== 'string' || !driver) throw new TypeError('createSyncConnection needs a driver module.')
  const signal = new Int32Array(new SharedArrayBuffer(4))
  const { port1: local, port2: remote } = new MessageChannel()
  // execArgv is emptied so the worker does not inherit the parent's flags (for example a `-e` script or a debugger).
  const worker = new Worker(WORKER, { workerData: { driver, config, signal, port: remote }, transferList: [remote], execArgv: [] })
  worker.unref()
  let closed = false
  let broken = null
  let sequence = 0

  const stop = (message, code) => {
    broken = Object.assign(new Error(message), { code })
    void worker.terminate()
    throw broken
  }

  const call = (message, waitMs) => {
    if (closed) throw new Error('The database connection is closed.')
    if (broken) throw broken
    const requestId = sequence = (sequence + 1) | 0
    const deadline = performance.now() + waitMs
    local.postMessage({ ...message, requestId })
    // A late notification from the previous query must not complete this one.
    // Keep waiting for this request's completion value, within the original deadline.
    while (Atomics.load(signal, 0) !== requestId) {
      const observed = Atomics.load(signal, 0)
      if (observed === requestId) break
      const remaining = deadline - performance.now()
      if (remaining <= 0 || Atomics.wait(signal, 0, observed, remaining) === 'timed-out') stop(`The database did not answer within ${waitMs} ms.`, 'DB_TIMEOUT')
    }
    const reply = receiveMessageOnPort(local)?.message
    if (!reply || reply.requestId !== requestId) stop('The database connection returned an uncorrelated response.', 'DB_PROTOCOL')
    if (reply.error) throw Object.assign(new Error(reply.error.message), reply.error.code ? { code: reply.error.code } : {})
    return reply
  }

  return Object.freeze({
    /** Runs one statement and returns `{ rows }`. */
    query(sql, params = []) {
      const { rows } = call({ sql, params }, timeoutMs)
      return { rows }
    },
    close() {
      if (closed) return
      try { if (!broken) call({ close: true }, CLOSE_TIMEOUT_MS) } catch { /* closing a failed connection */ }
      closed = true
      local.close()
      void worker.terminate()
    },
  })
}
