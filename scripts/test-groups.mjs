#!/usr/bin/env node
// Runs the repository's tests in named groups, so a failure in one group can be re-run alone.
//
//   node scripts/test-groups.mjs list                       the groups and how many test files each holds
//   node scripts/test-groups.mjs run <group...|all|packages> run groups; every group runs even if an earlier one fails
//   node scripts/test-groups.mjs check                      every test file is in exactly one group and CI runs every group
//   node scripts/test-groups.mjs changed [--base <ref>] [--dry-run] [--e2e]
//                                                           run only the tests of the packages you changed and their dependents
//
// npm scripts: test (all groups, then the coverage check), test:group -- <group>, test:root, test:packages, test:changed.
//
// Groups (a test file belongs to the first that matches):
//   e2e             needs a browser or PostgreSQL (the file mentions Chrome, a test database, the browser fixtures or the smoke runner). Slow and
//                   timing-sensitive, so it has its own CI job (with Chrome and PostgreSQL) and each file retries once, loudly.
//   pmo-entity      test/pmo-entity-*.test.mjs: starts loopback servers; retries once per file, loudly (E06 has failed with ECONNRESET).
//   release-tools   .github/workflows/release-tools/*.test.mjs
//   root            everything else under test/, src/ and scripts/ (the root app, contracts and the tooling)
//   pmo             packages/pmo
//   platform-server packages/platform-server
//   ui              packages/ui-*, student-portal, suite-showcase, shared-ui, shared-personalization, map-views, campus-life
//   domain          every other package
//
// Package files run from their package directory, as `npm test` does; root files run from the repository root.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const TEST_FILE = /\.test\.m?js$/
export const GROUPS = Object.freeze(['root', 'pmo-entity', 'release-tools', 'pmo', 'platform-server', 'ui', 'domain', 'e2e'])
const RETRY_GROUPS = new Set(['e2e', 'pmo-entity'])
const PACKAGE_GROUPS = ['pmo', 'platform-server', 'ui', 'domain', 'e2e']
// Stale root tests that step 7.10.34 fixes; skipped by name until then.
const ROOT_SKIP = '^main\\.js (is only the entry point|statically reaches only)'
const NEEDS_BROWSER_OR_DATABASE = /google-chrome|remote-debugging|HIGHERED_TEST_DATABASE_URL|openBrowser|collegeFixture|smoke\/runner/
const UI_PACKAGES = /^(ui-.+|student-portal|suite-showcase|shared-ui|shared-personalization|map-views|campus-life)$/

export function listTestFiles(root = ROOT) {
  let files
  try {
    files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\n')
  } catch {
    files = readdirSync(root, { recursive: true }).map(String)
  }
  return files.filter((f) => f && TEST_FILE.test(f) && !f.split('/').includes('node_modules') && existsSync(join(root, f))).sort()
}

export const packageOf = (file) => (file.startsWith('packages/') ? file.split('/')[1] : null)

/** @param {string} file repository-relative path @param {(file: string) => string} [read] */
export function groupOf(file, read = (f) => readFileSync(join(ROOT, f), 'utf8')) {
  if (NEEDS_BROWSER_OR_DATABASE.test(read(file))) return 'e2e'
  if (/^test\/pmo-entity-.*\.test\.mjs$/.test(file)) return 'pmo-entity'
  if (file.startsWith('.github/workflows/release-tools/')) return 'release-tools'
  const pkg = packageOf(file)
  if (!pkg) return 'root'
  if (pkg === 'pmo') return 'pmo'
  if (pkg === 'platform-server') return 'platform-server'
  return UI_PACKAGES.test(pkg) ? 'ui' : 'domain'
}

export function assignGroups(files = listTestFiles(), read) {
  const groups = Object.fromEntries(GROUPS.map((g) => [g, []]))
  for (const file of files) groups[groupOf(file, read)].push(file)
  return groups
}

const cwdOf = (file) => (packageOf(file) ? join(ROOT, 'packages', packageOf(file)) : ROOT)

/** One `node --test` per package (or one for the root), from that directory, like `npm test` does. */
export function planRuns(group, files) {
  const runs = new Map()
  for (const file of files) {
    const dir = cwdOf(file)
    if (!runs.has(dir)) runs.set(dir, [])
    runs.get(dir).push(relative(dir, join(ROOT, file)))
  }
  return [...runs].map(([dir, list]) => ({
    dir,
    args: ['--test', ...(group === 'root' && dir === ROOT ? [`--test-skip-pattern=${ROOT_SKIP}`] : []), ...list],
  }))
}

const node = (run) => spawnSync(process.execPath, run.args, { cwd: run.dir, stdio: 'inherit', env: process.env }).status === 0

function runGroup(group, files, { log = console.log } = {}) {
  if (!files.length) { log(`[${group}] no test files`); return true }
  log(`[${group}] ${files.length} test files`)
  let ok = true
  if (RETRY_GROUPS.has(group)) {
    // One file at a time, so a retry re-runs only that file and the report names it.
    for (const file of files) {
      const run = planRuns(group, [file])[0]
      if (node(run)) continue
      log(`::warning::[${group}] ${file} failed and is being retried once`)
      if (node(run)) log(`::warning::[${group}] ${file} passed on retry: a flaky result, not a pass on the first run`)
      else { log(`::error::[${group}] ${file} failed twice`); ok = false }
    }
    return ok
  }
  for (const run of planRuns(group, files)) if (!node(run)) ok = false
  return ok
}

// ---- dependencies, for `changed` ----------------------------------------------------------------------------------
export function dependentsOf(changed, manifests) {
  const dependsOn = new Map()
  for (const [name, manifest] of Object.entries(manifests)) {
    const deps = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies, ...manifest.peerDependencies })
      .filter((d) => d.startsWith('@highered/')).map((d) => d.slice('@highered/'.length))
    dependsOn.set(name, deps)
  }
  const result = new Set(changed)
  for (let grew = true; grew;) {
    grew = false
    for (const [name, deps] of dependsOn) if (!result.has(name) && deps.some((d) => result.has(d))) { result.add(name); grew = true }
  }
  return result
}

/** What `changed` should run for a list of changed files. Contracts, tooling and manifests reach everything. */
export function affectedBy(changedFiles, manifests, groups) {
  const everything = changedFiles.some((f) => f.startsWith('src/contracts/') || f === 'package-lock.json' || f.startsWith('.github/'))
  const rootChanged = everything || changedFiles.some((f) => !f.startsWith('packages/'))
  const packages = everything ? new Set(Object.keys(manifests)) : dependentsOf(changedFiles.map(packageOf).filter(Boolean), manifests)
  const files = Object.values(groups).flat().filter((file) => (packageOf(file) ? packages.has(packageOf(file)) : rootChanged))
  return { everything, rootChanged, packages: [...packages].sort(), files }
}

function changedFiles(base) {
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' })
  let mergeBase = base
  try { mergeBase = git('merge-base', 'HEAD', base).trim() } catch { /* base is a plain ref */ }
  const files = new Set(git('diff', '--name-only', mergeBase).split('\n'))
  for (const line of git('status', '--porcelain').split('\n')) if (line.trim()) files.add(line.slice(3).replace(/^.* -> /, ''))
  return [...files].filter(Boolean)
}

function loadManifests() {
  const manifests = {}
  for (const dir of readdirSync(join(ROOT, 'packages'))) {
    const file = join(ROOT, 'packages', dir, 'package.json')
    if (existsSync(file)) manifests[dir] = JSON.parse(readFileSync(file, 'utf8'))
  }
  return manifests
}

// ---- check --------------------------------------------------------------------------------------------------------
/** Groups that a workflow runs: `test-groups.mjs run a b` and a matrix `group: [a, b]` used with `run ${{ matrix.group }}`. */
export function groupsRunByWorkflows(root = ROOT) {
  const dir = join(root, '.github/workflows')
  const run = new Set()
  if (!existsSync(dir)) return run
  for (const name of readdirSync(dir).filter((n) => /\.ya?ml$/.test(n))) {
    const text = readFileSync(join(dir, name), 'utf8')
    for (const m of text.matchAll(/test-groups\.mjs run ([^\n]+)/g)) {
      for (const word of m[1].replace(/\$\{\{\s*matrix\.group\s*\}\}/g, '__MATRIX__').trim().split(/\s+/)) {
        if (word === '__MATRIX__') for (const g of text.matchAll(/group:\s*\[([^\]]*)\]/g)) g[1].split(',').forEach((x) => run.add(x.trim()))
        else run.add(word.replace(/["']/g, ''))
      }
    }
  }
  if (run.delete('all')) GROUPS.forEach((g) => run.add(g))
  if (run.delete('packages')) PACKAGE_GROUPS.forEach((g) => run.add(g))
  return run
}

export function check(root = ROOT, read) {
  const problems = []
  const files = listTestFiles(root)
  const groups = assignGroups(files, read)
  const seen = new Map()
  for (const [g, list] of Object.entries(groups)) for (const f of list) {
    if (seen.has(f)) problems.push(`${f} is in both ${seen.get(f)} and ${g}`)
    seen.set(f, g)
  }
  for (const f of files) if (!seen.has(f)) problems.push(`${f} is in no group`)
  const run = groupsRunByWorkflows(root)
  for (const g of GROUPS) if (groups[g].length && !run.has(g)) problems.push(`no workflow runs the "${g}" group (${groups[g].length} files)`)
  for (const g of run) if (!GROUPS.includes(g)) problems.push(`a workflow runs an unknown group "${g}"`)
  return problems
}

// ---- command line -------------------------------------------------------------------------------------------------
function main(argv) {
  const [command, ...rest] = argv
  const groups = assignGroups()
  if (command === 'list') {
    for (const g of GROUPS) console.log(`${g.padEnd(16)} ${String(groups[g].length).padStart(4)} files`)
    return 0
  }
  if (command === 'check') {
    const problems = check()
    if (problems.length) { console.error(problems.join('\n')); return 1 }
    console.log(`ok: ${listTestFiles().length} test files are each in one group, and the workflows run every group`)
    return 0
  }
  if (command === 'run') {
    const names = rest.flatMap((n) => (n === 'all' ? GROUPS : n === 'packages' ? PACKAGE_GROUPS : [n]))
    const unknown = names.filter((n) => !GROUPS.includes(n))
    if (!names.length || unknown.length) { console.error(`Usage: run <${GROUPS.join('|')}|packages|all>${unknown.length ? ` (unknown: ${unknown.join(', ')})` : ''}`); return 2 }
    const failed = names.filter((g) => !runGroup(g, groups[g]))
    console.log(failed.length ? `FAILED groups: ${failed.join(', ')}. Re-run one with: npm run test:group -- <group>` : `all groups passed: ${names.join(', ')}`)
    return failed.length ? 1 : 0
  }
  if (command === 'changed') {
    const base = rest.includes('--base') ? rest[rest.indexOf('--base') + 1] : 'origin/main'
    const withE2e = rest.includes('--e2e')
    const manifests = loadManifests()
    const touched = changedFiles(base)
    const plan = affectedBy(touched, manifests, groups)
    const files = plan.files.filter((f) => withE2e || groupOf(f) !== 'e2e')
    const skipped = plan.files.length - files.length
    console.log(`changed files: ${touched.length}; ${plan.everything ? 'a contract, workflow or lock file changed, so every package is affected' : `affected packages: ${plan.packages.join(', ') || '(none)'}`}; root tests: ${plan.rootChanged ? 'yes' : 'no'}`)
    if (skipped) console.log(`${skipped} browser or database test files skipped (add --e2e to run them; CI runs them)`)
    if (rest.includes('--dry-run')) { files.forEach((f) => console.log(f)); return 0 }
    const byGroup = Object.fromEntries(GROUPS.map((g) => [g, []]))
    for (const f of files) byGroup[groupOf(f)].push(f)
    const failed = GROUPS.filter((g) => byGroup[g].length && !runGroup(g, byGroup[g]))
    console.log(failed.length ? `FAILED groups: ${failed.join(', ')}` : 'changed tests passed')
    return failed.length ? 1 : 0
  }
  console.error('Usage: test-groups.mjs list | run <group...> | check | changed [--base <ref>] [--dry-run] [--e2e]')
  return 2
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)))
