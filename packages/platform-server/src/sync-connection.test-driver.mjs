import { workerData } from 'node:worker_threads'

/** Explicit fixture adapter for connection failures and completion-order regressions. */
export default async function connect({ mode, url } = {}) {
  if (mode === 'leaky-open') throw new Error(`connect failed for ${url} (user app_user)`)
  return {
    async query(sql) {
      if (mode === 'never-answer') return new Promise(() => {})
      if (sql === 'late-wake') {
        Atomics.notify(workerData.signal, 0)
        await new Promise(resolve => setTimeout(resolve, 40))
      }
      if (sql === 'stale-reply') workerData.port.postMessage({ requestId: 0, rows: [{ statement: 'previous' }] })
      return { rows: [{ statement: sql }] }
    },
    async end() {},
  }
}
