import { workerData } from 'node:worker_threads'

/**
 * Worker side of createSyncConnection: opens the driver on the first request,
 * answers one request at a time, then raises the shared flag the caller waits
 * on. A failure to load or connect the driver is answered as an error to every
 * request, so the caller sees the reason instead of waiting.
 */
const { driver, config, signal, port } = workerData
const DRIVER_MODULES = new Map([
  [new URL('./pg-driver.js', import.meta.url).href, () => import('./pg-driver.js')],
  [new URL('./standin-driver.js', import.meta.url).href, () => import('./standin-driver.js')],
  [new URL('./sync-connection.test-driver.mjs', import.meta.url).href, () => import('./sync-connection.test-driver.mjs')],
])
let ready = null
const loadDriver = () => {
  const load = DRIVER_MODULES.get(driver)
  return load ? load() : Promise.reject(Object.assign(new Error('Cannot find module in the reviewed database driver mapping.'), { code: 'DB_DRIVER_NOT_REGISTERED' }))
}
const open = () => { ready ??= loadDriver().then((module) => (module.default || module.connect)(config)); return ready }

port.on('message', async (message) => {
  let reply
  try {
    const client = await open()
    if (message.close) {
      await client.end()
      reply = { rows: [] }
    } else {
      const result = await client.query(message.sql, message.params)
      reply = { rows: (result?.rows || []).map((row) => ({ ...row })) }
    }
  } catch (error) {
    reply = { error: { message: String(error?.message || error), code: error?.code ? String(error.code) : undefined } }
  }
  port.postMessage({ ...reply, requestId: message.requestId })
  Atomics.store(signal, 0, message.requestId)
  Atomics.notify(signal, 0)
})
