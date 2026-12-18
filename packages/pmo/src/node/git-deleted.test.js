import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { git, deletedFiles } from './git.js'

const repo = (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pmo-deleted-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const args of [['init', '-q', '-b', 'main'], ['config', 'user.email', 't@example.invalid'], ['config', 'user.name', 't'], ['config', 'commit.gpgsign', 'false']]) git(root, args)
  writeFileSync(join(root, 'local.conf'), 'A=1\n')
  writeFileSync(join(root, 'keep.txt'), 'keep\n')
  mkdirSync(join(root, 'dir'))
  writeFileSync(join(root, 'dir', 'gone.txt'), 'x\n')
  git(root, ['add', '-A'])
  git(root, ['commit', '-q', '-m', 'base'])
  git(root, ['switch', '-q', '-c', 'step/1.1.1-x'])
  return root
}

test('deletedFiles reports a committed, a staged and an unstaged deletion, and a file taken out of the index but left on disk', (t) => {
  const root = repo(t)
  git(root, ['rm', '-q', 'dir/gone.txt'])
  git(root, ['commit', '-q', '-m', 'remove one'])
  assert.deepEqual(deletedFiles(root, 'main'), ['dir/gone.txt'])
  git(root, ['rm', '-q', '--cached', 'local.conf'])
  writeFileSync(join(root, '.gitignore'), 'local.conf\n')
  assert.deepEqual(deletedFiles(root, 'main'), ['dir/gone.txt', 'local.conf'], 'removed from the index, still on disk and ignored')
  rmSync(join(root, 'keep.txt'))
  assert.deepEqual(deletedFiles(root, 'main'), ['dir/gone.txt', 'keep.txt', 'local.conf'], 'deleted in the working tree only')
})

test('deletedFiles does not report a file that is back, or one that is on disk and not ignored', (t) => {
  const root = repo(t)
  git(root, ['rm', '-q', '--cached', 'local.conf'])
  assert.deepEqual(deletedFiles(root, 'main'), [], 'untracked and not ignored means it would be added again')
  git(root, ['add', 'local.conf'])
  assert.deepEqual(deletedFiles(root, 'main'), [])
})
