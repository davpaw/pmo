import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { licenceClosure, licenceProblems, scanSecrets } from '../scripts/security-scan.mjs'

test('the package holds no credential-shaped value outside the excused test fixtures', () => {
  assert.deepEqual(scanSecrets().filter((hit) => !hit.fixture), [])
})

test('the scan finds a planted credential, and excuses a made-up connection password only in a test', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-scan-'))
  const fake = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('')
  fs.writeFileSync(path.join(dir, 'config.js'), `export const key = '${fake}'\nexport const db = 'postgres://app:hunter22@db.example.test/x'\n`)
  fs.writeFileSync(path.join(dir, 'config.test.js'), "const db = 'postgres://app:hunter22@db.example.test/x'\n")
  const hits = scanSecrets(dir)
  assert.deepEqual(hits.filter((hit) => !hit.fixture).map((hit) => `${hit.file}:${hit.kind}`).sort(), ['config.js:AWS access key id', 'config.js:URL with a password'])
  assert.deepEqual(hits.filter((hit) => hit.fixture).map((hit) => hit.file), ['config.test.js'])
})

test('every third-party package the server runs with carries an allowed licence, and every dependency is installed', () => {
  const closure = licenceClosure()
  assert.deepEqual(closure.unresolved, [])
  assert.deepEqual(licenceProblems(closure), [])
  assert.ok(closure.packages.some((item) => item.name === 'pg' && item.licence === 'MIT'))
})
