import test from 'node:test'
import assert from 'node:assert/strict'
import { createSyncConnection } from './sync-connection.js'

const driver = new URL('./sync-connection.test-driver.mjs', import.meta.url).href

test('a notification without this statement result cannot complete a database query', () => {
  const connection = createSyncConnection({ driver, timeoutMs: 2000 })
  try {
    assert.deepEqual(connection.query('late-wake'), { rows: [{ statement: 'late-wake' }] })
    assert.deepEqual(connection.query('next'), { rows: [{ statement: 'next' }] })
  } finally { connection.close() }
})

test('a response for another statement fails closed and cannot be reused by a later query', () => {
  const connection = createSyncConnection({ driver, timeoutMs: 2000 })
  try {
    assert.throws(() => connection.query('stale-reply'), { code: 'DB_PROTOCOL' })
    assert.throws(() => connection.query('next'), { code: 'DB_PROTOCOL' })
  } finally { connection.close() }
})

test('unregistered driver source is never loaded or repeated in an error', () => {
  const connection = createSyncConnection({ driver: 'data:text/javascript,throw new Error("PRIVATE_DRIVER_CANARY")' })
  try {
    assert.throws(() => connection.query('next'), error => error.code === 'DB_DRIVER_NOT_REGISTERED' && !error.message.includes('PRIVATE_DRIVER_CANARY'))
  } finally { connection.close() }
})
