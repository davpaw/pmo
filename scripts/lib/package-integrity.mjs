/**
 * Package integrity: a content digest per workspace package, a lock of the digests a release shipped with, and
 * the declared patches a customer applies on top.
 *
 * The digest is SHA-256 over the package's files (relative path plus content hash, in path order), so it does
 * not depend on where the package sits on disk, on timestamps or on permissions. It detects change; it does not
 * prove who made it. For that, sign the release tag or the lock file.
 */

import { createHash } from 'node:crypto'
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'

export const LOCK_VERSION = 1
const SKIP_DIRECTORIES = new Set(['node_modules', 'dist', '.git', '.data', 'coverage'])
const SKIP_FILE = /^(\.DS_Store|.*\.orig|.*\.rej)$/

const walk = async (directory, prefix = '') => {
  const found = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) {
      if (!SKIP_DIRECTORIES.has(entry.name)) found.push(...await walk(join(directory, entry.name), `${prefix}${entry.name}/`))
    } else if (entry.isFile() && !SKIP_FILE.test(entry.name)) found.push(`${prefix}${entry.name}`)
  }
  return found
}

export const listPackageFiles = async (directory) => (await walk(directory)).sort()

export const hashPackage = async (directory) => {
  const files = await listPackageFiles(directory)
  const outer = createHash('sha256')
  for (const file of files) {
    outer.update(`${file}\0${createHash('sha256').update(await readFile(join(directory, file))).digest('hex')}\n`)
  }
  return { digest: `sha256-${outer.digest('hex')}`, files: files.length }
}

const packageDirectories = async (root) =>
  (await readdir(join(root, 'packages'), { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()

/** `{ '@highered/name': 'sha256-...' }` for every package under `packages/`. */
export const hashAllPackages = async (root) => {
  const digests = {}
  for (const directory of await packageDirectories(root)) digests[`@highered/${directory}`] = (await hashPackage(join(root, 'packages', directory))).digest
  return digests
}

export const createLock = (packages) => ({ version: LOCK_VERSION, algorithm: 'sha256', packages: Object.fromEntries(Object.entries(packages).sort(([a], [b]) => a.localeCompare(b))) })

export const readLock = async (path) => {
  const lock = JSON.parse(await readFile(path, 'utf8'))
  if (lock?.version !== LOCK_VERSION || !lock.packages || typeof lock.packages !== 'object') throw new Error(`${path} is not a version ${LOCK_VERSION} integrity lock`)
  return lock
}

export const writeLock = async (path, lock) => writeFile(path, `${JSON.stringify(lock, null, 2)}\n`)

/**
 * pristine: as released. patched: matches the result digest a declared patch promised. modified: anything else,
 * which is an undeclared change. unknown: the release lock has never heard of it.
 */
export const classifyPackage = ({ current, locked, patch }) => {
  if (!locked) return { state: 'unknown', reason: 'not in the integrity lock' }
  if (current === locked) return { state: 'pristine', reason: patch ? 'a patch is declared but not applied' : '' }
  if (patch && current === patch.resultDigest) return { state: 'patched', reason: patch.reason || '' }
  return { state: 'modified', reason: patch ? 'matches neither the released digest nor the declared patch result' : 'differs from the released digest and no patch declares the change' }
}

/** Compare the packages on disk with the lock. `overlay.patches` explains declared changes. */
export const verifyPackages = async ({ root, lock, overlay = null }) => {
  const current = await hashAllPackages(root)
  const patches = new Map((overlay?.patches || []).map((patch) => [patch.package, patch]))
  const rows = []
  const problems = []
  for (const [name, digest] of Object.entries(current)) {
    const patch = patches.get(name)
    const verdict = classifyPackage({ current: digest, locked: lock.packages[name], patch })
    rows.push({ packageName: name, ...verdict })
    if (verdict.state === 'modified' || verdict.state === 'unknown') problems.push(`${name} is ${verdict.state}: ${verdict.reason}`)
    if (patch && lock.packages[name] && patch.baseDigest !== lock.packages[name]) problems.push(`${name}: the patch was made against a different release than the lock (stale); re-base it`)
  }
  for (const name of Object.keys(lock.packages)) if (!(name in current)) problems.push(`${name} is in the lock but not on disk`)
  return { rows, problems }
}

/** A patch may only touch files inside the package it is applied to. */
export const patchPathProblems = (patchText) => {
  const problems = []
  for (const line of patchText.split('\n')) {
    const match = /^(?:--- |\+\+\+ |diff --git )(.+)$/.exec(line)
    if (!match) continue
    for (const raw of match[1].split(/\s+/).map((part) => part.replace(/\t.*$/, '')).filter(Boolean)) {
      const path = raw.replace(/^[ab]\//, '')
      if (path === '/dev/null') continue
      if (path.startsWith('/') || path.split('/').includes('..')) problems.push(`patch touches "${raw}", which is outside the package`)
    }
  }
  return [...new Set(problems)]
}

const runPatch = (directory, patchFile, extra = []) =>
  spawnSync('patch', ['-p1', '-s', ...extra, '-d', directory, '-i', patchFile], { encoding: 'utf8' })

const readPatch = async (patchFile) => {
  const text = await readFile(patchFile, 'utf8')
  const problems = patchPathProblems(text)
  if (problems.length) throw new Error(problems.join('; '))
}

/** Work out the base and result digests for a patch by applying it to a scratch copy of the package. */
export const sealPatch = async ({ packageDirectory, patchFile }) => {
  await readPatch(patchFile)
  const base = (await hashPackage(packageDirectory)).digest
  const scratch = await mkdtemp(join(tmpdir(), 'highered-seal-'))
  try {
    await cp(packageDirectory, scratch, { recursive: true, filter: (source) => !SKIP_DIRECTORIES.has(source.split(sep).pop()) })
    const applied = runPatch(scratch, patchFile)
    if (applied.status !== 0) throw new Error(`the patch does not apply: ${(applied.stdout + applied.stderr).trim()}`)
    return { baseDigest: base, resultDigest: (await hashPackage(scratch)).digest }
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}

/**
 * Apply each declared patch. A patch is applied only to a package that still matches its base digest, is
 * checked first, and is rolled back if the result is not the digest it promised.
 */
export const applyOverlayPatches = async ({ root, overlay, overlayDirectory, dryRun = false }) => {
  const results = []
  for (const patch of overlay?.patches || []) {
    const packageDirectory = join(root, 'packages', patch.package.replace('@highered/', ''))
    const outcome = (status, reason = '') => results.push({ package: patch.package, status, reason })
    try {
      const patchFile = resolve(overlayDirectory, patch.file)
      if (!patchFile.startsWith(`${resolve(overlayDirectory)}${sep}`)) { outcome('failed', 'the patch file is outside the overlay folder'); continue }
      await readPatch(patchFile)
      const current = (await hashPackage(packageDirectory)).digest
      if (current === patch.resultDigest) { outcome('already-applied'); continue }
      if (current !== patch.baseDigest) { outcome('failed', 'the package no longer matches the patch base; re-base the patch'); continue }
      const check = runPatch(packageDirectory, patchFile, ['--dry-run'])
      if (check.status !== 0) { outcome('failed', `the patch does not apply: ${(check.stdout + check.stderr).trim()}`); continue }
      if (dryRun) { outcome('would-apply'); continue }
      const applied = runPatch(packageDirectory, patchFile)
      if (applied.status !== 0) { outcome('failed', `the patch did not apply cleanly: ${(applied.stdout + applied.stderr).trim()}`); continue }
      if ((await hashPackage(packageDirectory)).digest !== patch.resultDigest) {
        runPatch(packageDirectory, patchFile, ['-R'])
        outcome('failed', 'the result is not the digest the patch declared; it was rolled back')
        continue
      }
      outcome('applied')
    } catch (error) {
      outcome('failed', error.message)
    }
  }
  return results
}
