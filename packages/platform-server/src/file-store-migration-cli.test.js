import test from 'node:test'
import assert from 'node:assert/strict'
import { createPlatformPostgresStorage } from './postgres-storage.js'
import { createSyncConnection } from './sync-connection.js'
import { runFileStoreMigrationCli } from './file-store-migration-cli.js'
import { fileMigrationFixture } from './file-store-migration-fixture.js'
import path from 'node:path'

const env = { HIGHERED_DATABASE_URL: 'postgres://private-user:private-password@private-host/college' }
const capture = () => { const lines = []; return { lines, out: { log: (value) => lines.push(value), error: (value) => lines.push(value) } } }

test('help and malformed command arguments never open the target database', () => {
  let opened = 0
  const open = () => { opened++; throw new Error('must not open') }
  const help = capture()
  assert.equal(runFileStoreMigrationCli({ argv: ['--help'], env: {}, open, out: help.out }), 0)
  assert.match(help.lines.join('\n'), /Dry run is the default/)
  for (const argv of [[], ['--apply'], ['--source'], ['--source', 'copy', '--apply', '--dry-run'], ['--source', 'copy', '--source', 'other'], ['--unknown']]) {
    assert.equal(runFileStoreMigrationCli({ argv, env, open, out: capture().out }), 1)
  }
  assert.equal(runFileStoreMigrationCli({ argv: ['--source', 'copy'], env: {}, open, out: capture().out }), 1)
  assert.equal(opened, 0)
})

test('CLI defaults to a dry run, applies only explicitly, returns a safe report and always closes the destination', async (t) => {
  const { root, sourceRoot } = await fileMigrationFixture(t)
  const connection = createSyncConnection({ driver: new URL('./standin-driver.js', import.meta.url).href, config: { file: path.join(root, 'cli.db') } })
  t.after(() => connection.close())
  const destination = createPlatformPostgresStorage({ connection, migrate: true })
  // An arbitrary historical key or field name can itself be identifying; reports omit both.
  const fs = await import('node:fs')
  fs.writeFileSync(path.join(sourceRoot, 'records', 'private-student-id.json'), JSON.stringify({ 'private-student-id': ['private-record'] }))
  let closed = 0
  const open = () => ({ storage: destination, close: () => { closed++ } })
  const dry = capture()
  assert.equal(runFileStoreMigrationCli({ argv: ['--source', sourceRoot], env, open, out: dry.out }), 0)
  assert.equal(JSON.parse(dry.lines[0]).dryRun, true)
  assert.deepEqual(destination.records.keys(), [])
  const apply = capture()
  assert.equal(runFileStoreMigrationCli({ argv: ['--source', sourceRoot, '--apply'], env, open, out: apply.out }), 0)
  assert.equal(JSON.parse(apply.lines[0]).audit.after.valid, true)
  assert.equal(closed, 2)
  for (const output of [...dry.lines, ...apply.lines]) {
    assert.equal(output.includes('private-password'), false)
    assert.equal(output.includes('student-1'), false)
    assert.equal(output.includes('Computer Science'), false)
    assert.equal(output.includes('private-student-id'), false)
    assert.equal(output.includes('private-record'), false)
  }
})

test('connection failures and driver details never expose secrets or stored records in command output', () => {
  const output = capture()
  assert.equal(runFileStoreMigrationCli({ argv: ['--source', 'copy'], env, out: output.out, open: () => { throw new Error(`${env.HIGHERED_DATABASE_URL} sensitive row contents`) } }), 1)
  assert.equal(output.lines.join('').includes('private-password'), false)
  assert.equal(output.lines.join('').includes('sensitive row'), false)
})

test('the CLI closes a target even when a source or destination preflight fails', () => {
  let closed = false
  const output = capture()
  assert.equal(runFileStoreMigrationCli({ argv: ['--source', 'copy'], env, out: output.out, open: () => ({ storage: { kind: 'file' }, close: () => { closed = true } }) }), 1)
  assert.equal(closed, true)
  assert.match(output.lines[0], /DESTINATION_INVALID/)
})
