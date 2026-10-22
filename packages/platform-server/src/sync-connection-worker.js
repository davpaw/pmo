import { workerData } from 'node:worker_threads'

/**
 * Worker side of createSyncConnection: opens the driver on the first request,
 * answers one request at a time, then raises the shared flag the caller waits
 * on. A failure to load or connect the driver is answered as an error to every
 * request, so the caller sees the reason instead of waiting.
 */
const { driver, config, signal, port } = workerData
let ready = null
const open = () => { ready ??= import(driver).then((module) => (module.default || module.connect)(config)); return ready }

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
  port.postMessage(reply)
  Atomics.store(signal, 0, 1)
  Atomics.notify(signal, 0)
})
