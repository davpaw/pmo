#!/usr/bin/env node
/**
 * Package integrity and customer overlays.
 *
 *   update                       write integrity.lock.json from the packages on disk (done at release time)
 *   verify  [--overlay file]     compare the packages with the lock; exits 1 on undeclared change
 *   check   --overlay file       validate the overlay against the registry and the lock
 *   apply   --overlay file [--dry-run]   apply the overlay's declared patches
 *   seal    <package> <patch>    print the base and result digests to put in an overlay's patch entry
 *
 * Make a patch from inside the package with `git diff --relative` so its paths are relative to the package.
 */

import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { modulePackageRegistry } from '../src/portal-data.js'
import { applyOverlay } from '../src/contracts/module-overlay.js'
import { applyOverlayPatches, createLock, hashAllPackages, readLock, sealPatch, verifyPackages, writeLock } from './lib/package-integrity.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
export const LOCK_PATH = join(root, 'integrity.lock.json')

export const loadOverlay = async (path) => ({ overlay: JSON.parse(await readFile(path, 'utf8')), directory: dirname(resolve(path)) })

/** Overlay problems plus integrity problems, for the `check` command and for tests. */
export const checkOverlayAgainstLock = async ({ overlay, lock, registry = modulePackageRegistry, root: base = root }) => {
  const { problems } = applyOverlay(registry, overlay)
  const verification = await verifyPackages({ root: base, lock, overlay })
  return { problems: [...problems, ...verification.problems], rows: verification.rows }
}

const argument = (name) => { const at = process.argv.indexOf(name); return at === -1 ? null : process.argv[at + 1] }

const main = async () => {
  const [command] = process.argv.slice(2)
  if (command === 'update') {
    const lock = createLock(await hashAllPackages(root))
    await writeLock(LOCK_PATH, lock)
    console.log(`Locked ${Object.keys(lock.packages).length} packages in integrity.lock.json`)
    return
  }
  if (command === 'seal') {
    const [, name, patch] = process.argv.slice(2)
    if (!name || !patch) throw new Error('usage: seal <package> <patch file>')
    const sealed = await sealPatch({ packageDirectory: join(root, 'packages', name.replace('@highered/', '')), patchFile: resolve(patch) })
    console.log(JSON.stringify({ package: name.startsWith('@') ? name : `@highered/${name}`, ...sealed }, null, 2))
    return
  }
  const lock = await readLock(LOCK_PATH)
  const overlayPath = argument('--overlay')
  const loaded = overlayPath ? await loadOverlay(overlayPath) : { overlay: null, directory: root }
  if (command === 'apply') {
    if (!loaded.overlay) throw new Error('apply needs --overlay')
    const results = await applyOverlayPatches({ root, overlay: loaded.overlay, overlayDirectory: loaded.directory, dryRun: process.argv.includes('--dry-run') })
    for (const result of results) console.log(`${result.status.padEnd(15)} ${result.package}${result.reason ? `  ${result.reason}` : ''}`)
    if (results.some((result) => result.status === 'failed')) process.exit(1)
    return
  }
  if (command === 'check' && !loaded.overlay) throw new Error('check needs --overlay')
  const report = loaded.overlay ? await checkOverlayAgainstLock({ overlay: loaded.overlay, lock }) : { ...(await verifyPackages({ root, lock })) }
  if (command === 'verify') {
    const states = report.rows.reduce((count, row) => ({ ...count, [row.state]: (count[row.state] || 0) + 1 }), {})
    for (const row of report.rows.filter((item) => item.state !== 'pristine')) console.log(`${row.state.padEnd(9)} ${row.packageName}${row.reason ? `  ${row.reason}` : ''}`)
    console.log(Object.entries(states).map(([state, count]) => `${count} ${state}`).join(', '))
  }
  if (report.problems.length) { console.error(`\n${report.problems.length} problem(s):\n${report.problems.map((item) => `  - ${item}`).join('\n')}`); process.exit(1) }
  if (command === 'check') console.log('Overlay is valid and matches the locked release.')
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch((error) => { console.error(error.message); process.exit(1) })
}
