/**
 * Every package under /packages, checked against the manifest contract.
 *
 * module-exports.test.js asserts specific fields for six packages by hand. This
 * covers all of them from the contract, so adding a package means the test
 * already applies to it rather than being silently unvalidated.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { validateModuleManifest, MODULE_SCOPES } from '../src/contracts/module-manifest.js'

const PACKAGES = fileURLToPath(new URL('../packages', import.meta.url))

const packageDirs = readdirSync(PACKAGES, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && existsSync(join(PACKAGES, entry.name, 'package.json')))
  .map((entry) => entry.name)
  .sort()

const readPackageJson = (dir) =>
  JSON.parse(readFileSync(join(PACKAGES, dir, 'package.json'), 'utf8'))

test('there are packages to validate', () => {
  assert.ok(packageDirs.length >= 13, `found only ${packageDirs.length} packages`)
})

test('every package.json declares the same baseline fields', () => {
  const problems = []
  for (const dir of packageDirs) {
    const pkg = readPackageJson(dir)
    if (pkg.name !== `@highered/${dir}`) {
      problems.push(`${dir}: name is "${pkg.name}"`)
    }
    // ESM everywhere; one package was silently CommonJS-parsed
    if (pkg.type !== 'module') {
      problems.push(`${dir}: missing "type": "module"`)
    }
    if (!pkg.private) {
      problems.push(`${dir}: should be private`)
    }
    if (!pkg.description) {
      problems.push(`${dir}: missing description`)
    }
    // a package with a src/index.js must be importable by name, or the
    // '@highered/*' specifier fails despite the workspace symlink existing
    if (existsSync(join(PACKAGES, dir, 'src', 'index.js')) && !pkg.exports && !pkg.main) {
      problems.push(`${dir}: has src/index.js but declares no main/exports`)
    }
    // a package with tests must be runnable the same way as the others
    const hasTests = readdirSync(join(PACKAGES, dir, 'src'), { withFileTypes: true })
      .some((f) => f.name.endsWith('.test.js'))
    if (hasTests && !pkg.scripts?.test) {
      problems.push(`${dir}: has tests but no test script`)
    }
  }
  assert.deepEqual(problems, [], problems.join('\n'))
})

test('every package is importable by its @highered name', async () => {
  const problems = []
  for (const dir of packageDirs) {
    const pkg = readPackageJson(dir)
    if (!pkg.exports && !pkg.main) continue
    try {
      await import(`@highered/${dir}`)
    } catch (error) {
      problems.push(`${dir}: ${error.code || error.message}`)
    }
  }
  assert.deepEqual(problems, [], problems.join('\n'))
})

test('every manifest satisfies the module contract', async () => {
  const problems = []
  for (const dir of packageDirs) {
    const pkg = readPackageJson(dir)
    if (!pkg.exports && !pkg.main) continue

    const mod = await import(`@highered/${dir}`)
    const manifest = mod.default
      || Object.values(mod).find((value) => value && typeof value === 'object' && value.name)

    if (!manifest) {
      problems.push(`${dir}: exports no manifest object`)
      continue
    }
    for (const problem of validateModuleManifest(manifest, { expectedName: `@highered/${dir}` })) {
      problems.push(`${dir}: ${problem}`)
    }
  }
  assert.deepEqual(problems, [], problems.join('\n'))
})

test('manifest export names follow one convention', async () => {
  // student-shell exported `studentShellModel` while everything else used
  // `*Module` / `*Package`, so a consumer had to know which.
  const problems = []
  for (const dir of packageDirs) {
    const pkg = readPackageJson(dir)
    if (!pkg.exports && !pkg.main) continue
    const mod = await import(`@highered/${dir}`)
    const named = Object.keys(mod).filter((key) => /(Module|Package)$/.test(key))
    if (named.length === 0) {
      problems.push(`${dir}: no export ending in Module or Package`)
    }
    if (!mod.default) {
      problems.push(`${dir}: no default export`)
    }
  }
  assert.deepEqual(problems, [], problems.join('\n'))
})

test('scopes partition the packages sensibly', async () => {
  const byScope = Object.fromEntries(MODULE_SCOPES.map((scope) => [scope, []]))
  for (const dir of packageDirs) {
    const pkg = readPackageJson(dir)
    if (!pkg.exports && !pkg.main) continue
    const mod = await import(`@highered/${dir}`)
    const manifest = mod.default
    if (manifest?.scope) byScope[manifest.scope].push(dir)
  }
  for (const scope of MODULE_SCOPES) {
    assert.ok(byScope[scope].length > 0, `no package claims scope "${scope}"`)
  }
})

test('a student-scoped module declares when it is active in the lifecycle', async () => {
  const problems = []
  for (const dir of packageDirs) {
    const pkg = readPackageJson(dir)
    if (!pkg.exports && !pkg.main) continue
    const manifest = (await import(`@highered/${dir}`)).default
    if (manifest?.scope !== 'student') continue
    // the shell orchestrates every stage, so it binds the contract instead
    if (manifest.lifecycleContract) continue
    if (!manifest.activeWhen?.length) {
      problems.push(`${dir}: student-scoped but declares no activeWhen stages`)
    }
  }
  assert.deepEqual(problems, [], problems.join('\n'))
})
