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
 * `driver` is the URL or specifier of a module whose default export is
 * `async (config) => ({ query(sql, params) => Promise<{ rows }>, end() })`.
 * The connection string travels in `config` to the worker and nowhere else; it
 * is not put in an error message.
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

  const call = (message, waitMs) => {
    if (closed) throw new Error('The database connection is closed.')
    if (broken) throw broken
    Atomics.store(signal, 0, 0)
    local.postMessage(message)
    if (Atomics.wait(signal, 0, 0, waitMs) === 'timed-out') {
      broken = new Error(`The database did not answer within ${waitMs} ms.`)
      broken.code = 'DB_TIMEOUT'
      void worker.terminate()
      throw broken
    }
    const reply = receiveMessageOnPort(local)?.message
    if (!reply) throw new Error('The database connection returned nothing.')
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
