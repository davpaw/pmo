import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  applyOverlayPatches, classifyPackage, createLock, hashAllPackages, hashPackage, patchPathProblems, sealPatch, verifyPackages,
} from '../scripts/lib/package-integrity.mjs'

const hasPatch = spawnSync('patch', ['--version']).status === 0
const sandbox = async (files) => {
  const root = await mkdtemp(join(tmpdir(), 'highered-integrity-'))
  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(root, path, '..'), { recursive: true })
    await writeFile(join(root, path), content)
  }
  return root
}
const PATCH = `--- a/src/index.js
+++ b/src/index.js
@@ -1,2 +1,2 @@
 export const name = 'registration'
-export const waitlist = false
+export const waitlist = true
`

test('a digest depends on content and file names, not on location, and ignores build output', async () => {
  const one = await sandbox({ 'a/src/index.js': 'x', 'a/package.json': '{}' })
  const two = await sandbox({ 'b/src/index.js': 'x', 'b/package.json': '{}', 'b/dist/out.js': 'built', 'b/node_modules/dep/index.js': 'dep', 'b/.DS_Store': 'junk' })
  try {
    const first = await hashPackage(join(one, 'a'))
    assert.match(first.digest, /^sha256-[0-9a-f]{64}$/)
    assert.equal(first.files, 2)
    assert.equal((await hashPackage(join(two, 'b'))).digest, first.digest)
    await writeFile(join(two, 'b/src/index.js'), 'y')
    assert.notEqual((await hashPackage(join(two, 'b'))).digest, first.digest)
    await writeFile(join(two, 'b/src/index.js'), 'x')
    await writeFile(join(two, 'b/src/extra.js'), '')
    assert.notEqual((await hashPackage(join(two, 'b'))).digest, first.digest, 'adding a file changes the digest')
  } finally {
    await rm(one, { recursive: true, force: true })
    await rm(two, { recursive: true, force: true })
  }
})

test('classification: pristine, patched, modified and unknown', () => {
  assert.equal(classifyPackage({ current: 'a', locked: 'a' }).state, 'pristine')
  assert.equal(classifyPackage({ current: 'b', locked: 'a', patch: { resultDigest: 'b', reason: 'fix' } }).state, 'patched')
  assert.equal(classifyPackage({ current: 'c', locked: 'a', patch: { resultDigest: 'b' } }).state, 'modified')
  assert.equal(classifyPackage({ current: 'c', locked: 'a' }).state, 'modified')
  assert.equal(classifyPackage({ current: 'c', locked: undefined }).state, 'unknown')
})

test('verify reports an undeclared edit, a package missing from the lock, and a lock entry with no package', async () => {
  const root = await sandbox({ 'packages/reg/src/index.js': 'one', 'packages/aid/src/index.js': 'two' })
  try {
    const lock = createLock(await hashAllPackages(root))
    assert.deepEqual((await verifyPackages({ root, lock })).problems, [])
    await writeFile(join(root, 'packages/reg/src/index.js'), 'edited')
    await mkdir(join(root, 'packages/new/src'), { recursive: true })
    await writeFile(join(root, 'packages/new/src/index.js'), 'fresh')
    const lockWithGhost = { ...lock, packages: { ...lock.packages, '@highered/gone': 'sha256-x' } }
    const { rows, problems } = await verifyPackages({ root, lock: lockWithGhost })
    assert.equal(rows.find((row) => row.packageName === '@highered/reg').state, 'modified')
    assert.equal(rows.find((row) => row.packageName === '@highered/new').state, 'unknown')
    assert.ok(problems.some((item) => /@highered\/gone is in the lock but not on disk/.test(item)))
    assert.equal(problems.length, 3)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a patch made against a different release than the lock is reported as stale', async () => {
  const root = await sandbox({ 'packages/reg/src/index.js': 'one' })
  try {
    const lock = createLock(await hashAllPackages(root))
    const overlay = { patches: [{ package: '@highered/reg', baseDigest: 'sha256-old', resultDigest: 'sha256-new' }] }
    assert.ok((await verifyPackages({ root, lock, overlay })).problems.some((item) => /stale/.test(item)))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('patch paths may not leave the package', () => {
  assert.deepEqual(patchPathProblems(PATCH), [])
  assert.equal(patchPathProblems('--- a/../../etc/passwd\n+++ b/../../etc/passwd\n').length, 2)
  assert.equal(patchPathProblems('--- /etc/passwd\n+++ /etc/passwd\n').length, 1)
  assert.deepEqual(patchPathProblems('--- /dev/null\n+++ b/new.js\n'), [])
})

test('seal, apply, re-run and roll back a patch', { skip: !hasPatch && 'the patch tool is not installed' }, async () => {
  const root = await sandbox({ 'packages/reg/src/index.js': "export const name = 'registration'\nexport const waitlist = false\n", 'overlay/reg.patch': PATCH })
  const packageDirectory = join(root, 'packages/reg')
  const patchFile = join(root, 'overlay/reg.patch')
  try {
    const { baseDigest, resultDigest } = await sealPatch({ packageDirectory, patchFile })
    assert.equal(baseDigest, (await hashPackage(packageDirectory)).digest, 'sealing does not touch the real package')
    assert.notEqual(baseDigest, resultDigest)
    const overlay = { patches: [{ package: '@highered/reg', file: 'reg.patch', baseDigest, resultDigest, reason: 'enable waitlist' }] }
    const overlayDirectory = join(root, 'overlay')

    assert.equal((await applyOverlayPatches({ root, overlay, overlayDirectory, dryRun: true }))[0].status, 'would-apply')
    assert.match(await readFile(join(packageDirectory, 'src/index.js'), 'utf8'), /waitlist = false/)

    assert.equal((await applyOverlayPatches({ root, overlay, overlayDirectory }))[0].status, 'applied')
    assert.match(await readFile(join(packageDirectory, 'src/index.js'), 'utf8'), /waitlist = true/)
    assert.equal((await hashPackage(packageDirectory)).digest, resultDigest)
    assert.equal((await applyOverlayPatches({ root, overlay, overlayDirectory }))[0].status, 'already-applied')

    const lock = createLock({ '@highered/reg': baseDigest })
    assert.equal((await verifyPackages({ root, lock, overlay })).rows[0].state, 'patched')

    await writeFile(join(packageDirectory, 'src/index.js'), 'drift')
    const drifted = (await applyOverlayPatches({ root, overlay, overlayDirectory }))[0]
    assert.equal(drifted.status, 'failed')
    assert.match(drifted.reason, /no longer matches the patch base/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a patch that promises the wrong result is rolled back, and a patch outside the overlay folder is refused', { skip: !hasPatch && 'the patch tool is not installed' }, async () => {
  const root = await sandbox({ 'packages/reg/src/index.js': "export const name = 'registration'\nexport const waitlist = false\n", 'overlay/reg.patch': PATCH })
  const packageDirectory = join(root, 'packages/reg')
  try {
    const { baseDigest } = await sealPatch({ packageDirectory, patchFile: join(root, 'overlay/reg.patch') })
    const wrong = { patches: [{ package: '@highered/reg', file: 'reg.patch', baseDigest, resultDigest: 'sha256-wrong', reason: 'x' }] }
    const result = (await applyOverlayPatches({ root, overlay: wrong, overlayDirectory: join(root, 'overlay') }))[0]
    assert.equal(result.status, 'failed')
    assert.match(result.reason, /rolled back/)
    assert.equal((await hashPackage(packageDirectory)).digest, baseDigest, 'the package is back to its base')

    const outside = { patches: [{ ...wrong.patches[0], file: '../reg.patch' }] }
    assert.match((await applyOverlayPatches({ root, overlay: outside, overlayDirectory: join(root, 'overlay') }))[0].reason, /outside the overlay folder/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
