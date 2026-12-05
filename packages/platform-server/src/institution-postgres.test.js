import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createSyncConnection } from './sync-connection.js'
import { migratePlatformDatabase, openPlatformStorage } from './storage-select.js'
import { INSTITUTION_BINDING_RECORD } from './institution-binding.js'
const url = process.env.HIGHERED_TEST_DATABASE_URL
const skip = !url && 'Set HIGHERED_TEST_DATABASE_URL to run isolated institution-binding tests on real Postgres.'
const driver = new URL('./pg-driver.js', import.meta.url).href
const schemaDatabase = t => {
 const schema = `institution_test_${randomBytes(8).toString('hex')}`
 const admin = createSyncConnection({ driver, config: { url }, timeoutMs: 20000 })
 admin.query(`CREATE SCHEMA ${schema}`)
 t.after(() => { try { admin.query(`DROP SCHEMA ${schema} CASCADE`) } finally { admin.close() } })
 const scoped = new URL(url); scoped.searchParams.set('options', `-csearch_path=${schema}`)
 const env = { HIGHERED_DATABASE_URL: scoped.href, HIGHERED_INSTITUTION_ID: 'college-a', HIGHERED_INSTITUTION_NAME: 'College A' }
 migratePlatformDatabase({ env })
 return env
}
test('real Postgres binds one college across restarts and refuses another without changing its records', { skip, timeout: 40000 }, t => {
 const env = schemaDatabase(t), first = openPlatformStorage({ env, recordEncryption: false })
 first.storage.records.setItem('private-fixture-v1', 'private fixture retained')
 const binding = first.storage.policy.getItem(INSTITUTION_BINDING_RECORD); first.close()
 assert.throws(() => openPlatformStorage({ env: { ...env, HIGHERED_INSTITUTION_ID: 'college-b' }, recordEncryption: false }), /different institution identity/)
 const restarted = openPlatformStorage({ env, recordEncryption: false })
 try { assert.equal(restarted.storage.policy.getItem(INSTITUTION_BINDING_RECORD), binding); assert.equal(restarted.storage.records.getItem('private-fixture-v1'), 'private fixture retained') }
 finally { restarted.close() }
})
test('real Postgres serializes competing first-start institution claims', { skip, timeout: 40000 }, async t => {
 const env = schemaDatabase(t)
 const script = `import { openPlatformStorage } from ${JSON.stringify(new URL('./storage-select.js', import.meta.url).href)};
 try { const opened = openPlatformStorage({env:process.env,recordEncryption:false}); opened.close(); console.log('bound'); }
 catch { console.log('refused'); process.exitCode=2; }`
 const claim = (id, name) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], { env: { PATH: process.env.PATH, HIGHERED_DATABASE_URL: env.HIGHERED_DATABASE_URL, HIGHERED_INSTITUTION_ID: id, HIGHERED_INSTITUTION_NAME: name }, stdio: ['ignore', 'pipe', 'pipe'] })
  t.after(() => { if (child.exitCode === null) child.kill() })
  let output = ''; child.stdout.on('data', chunk => { output += chunk }); child.stderr.on('data', () => {})
  child.once('error', reject); child.once('exit', code => resolve({ code, output: output.trim() }))
 })
 const results = await Promise.all([claim('college-a', 'College A'), claim('college-b', 'College B')])
 assert.deepEqual(results.map(result => result.code).sort(), [0, 2])
 assert.deepEqual(results.map(result => result.output).sort(), ['bound', 'refused'])
})
