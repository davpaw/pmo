import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { git } from './git.js'
import { gatherFacts } from './preflight.js'

test('empty process environment values are missing, and configured values never leave preflight', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pmo-env-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  git(root, ['init', '-b', 'main'])
  git(root, ['-c', 'user.name=PMO Test', '-c', 'user.email=pmo@example.test', 'commit', '--allow-empty', '-m', 'init'])
  const input = { root, project: { remote: 'origin', mainBranch: 'main' }, keys: ['TEST_CREDENTIAL'] }
  for (const value of ['', '   ']) assert.deepEqual((await gatherFacts({ ...input, env: { TEST_CREDENTIAL: value } })).env.missingKeys, ['TEST_CREDENTIAL'])
  const facts = await gatherFacts({ ...input, env: { TEST_CREDENTIAL: 'test-value-not-for-status' } })
  assert.deepEqual(facts.env.missingKeys, [])
  assert.ok(!JSON.stringify(facts).includes('test-value-not-for-status'))
})
