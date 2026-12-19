import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { LAUNCHER_HOST } from './guard.js'

/**
 * The launcher is for localhost only and never runs on Vercel. These pin the structure that keeps it there, as
 * facts about the repository, so a later change that would put it in a build or a deployment fails here.
 */
const here = path.dirname(fileURLToPath(import.meta.url))
const packageDir = path.resolve(here, '..')
const root = path.resolve(packageDir, '..', '..')
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8')
const manifest = JSON.parse(fs.readFileSync(path.join(packageDir, 'package.json'), 'utf8'))

test('the package is private, has no build script and no output directory, so no build or deployment produces anything for it', () => {
  assert.equal(manifest.private, true)
  for (const script of ['build', 'prebuild', 'postbuild', 'vercel-build', 'preview', 'dev']) assert.equal(manifest.scripts?.[script], undefined, script)
  assert.ok(manifest.scripts.start && manifest.scripts.test)
  for (const dir of ['dist', 'build', 'public', 'api', '.vercel']) assert.equal(fs.existsSync(path.join(packageDir, dir)), false, dir)
  assert.equal(fs.existsSync(path.join(packageDir, 'vite.config.js')), false)
  assert.equal(fs.existsSync(path.join(packageDir, 'index.html')), false)
})

test('the root build excludes the launcher; only the explicit local selection command names it', () => {
  const scripts = JSON.parse(read('package.json')).scripts
  assert.match(scripts['build:all'], /--workspaces --if-present/)
  assert.equal(scripts.ui, 'npm --workspace @highered/module-launcher run select --')
  for (const [name, command] of Object.entries(scripts)) if (name !== 'ui') assert.equal(command.includes('module-launcher'), false, name)
})

const BETA_EXTRACTION_TESTS = ['scripts/extract-beta.test.js', 'scripts/validate-beta-manifest.test.js']

test('nothing that gets built or deployed imports or names the launcher', () => {
  const offenders = []
  const scan = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', 'dist', '.git', 'module-launcher', '.run'].includes(entry.name)) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) scan(full)
      else if (/\.(js|mjs|html|json|css)$/.test(entry.name) && !/(plan|catalog\.generated|live|package-lock)\.json$/.test(entry.name) && !/pmo[\\/]/.test(full)) {
        // The work-unit registry must classify every workspace package; it names the launcher as an excluded utility and imports nothing from it.
        if (path.relative(root, full) === path.join('src', 'contracts', 'gw-mcp-work-units.js')) continue
        // The beta extraction tests assert that the launcher is alpha-only and stays out of the beta, so they must name it. Exactly these two.
        if (BETA_EXTRACTION_TESTS.includes(path.relative(root, full))) continue
        if (fs.readFileSync(full, 'utf8').includes('module-launcher')) offenders.push(path.relative(root, full))
      }
    }
  }
  for (const dir of ['src', 'packages', 'scripts']) scan(path.join(root, dir))
  assert.deepEqual(offenders, [])
})

test('there is no vercel configuration that would build or serve it, and the server has no address setting', () => {
  for (const file of ['vercel.json', 'packages/module-launcher/vercel.json']) {
    if (fs.existsSync(path.join(root, file))) assert.equal(read(file).includes('module-launcher'), false, file)
  }
  const server = fs.readFileSync(path.join(here, 'server.js'), 'utf8')
  assert.match(server, /server\.listen\(wanted, LAUNCHER_HOST/)
  assert.equal(LAUNCHER_HOST, '127.0.0.1')
  assert.doesNotMatch(server, /process\.env/)
})

test('the launcher guard exempts exactly the two beta extraction tests, and they are the only files that name it besides the registry', () => {
  assert.deepEqual(BETA_EXTRACTION_TESTS, ['scripts/extract-beta.test.js', 'scripts/validate-beta-manifest.test.js'])
  for (const file of BETA_EXTRACTION_TESTS) assert.ok(read(file).includes('module-launcher'), `${file} names the launcher, which is why it is exempt`)
})
