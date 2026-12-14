import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { GROUPS, affectedBy, assignGroups, check, dependentsOf, groupOf, groupsRunByWorkflows, listTestFiles, planRuns } from './test-groups.mjs'

const plain = () => 'import test from "node:test"'

test('a test file belongs to the first matching group', () => {
  const browser = () => 'const chrome = launch("google-chrome")'
  assert.equal(groupOf('packages/ui-student/src/profile-browser.test.js', browser), 'e2e')
  assert.equal(groupOf('packages/platform-server/src/x.test.js', () => 'process.env.HIGHERED_TEST_DATABASE_URL'), 'e2e')
  assert.equal(groupOf('test/smoke.test.js', () => "import { run } from './smoke/runner.js'"), 'e2e')
  assert.equal(groupOf('test/pmo-entity-evaluation.test.mjs', plain), 'pmo-entity')
  assert.equal(groupOf('.github/workflows/release-tools/artifacts.test.mjs', plain), 'release-tools')
  assert.equal(groupOf('test/module-atlas.test.js', plain), 'root')
  assert.equal(groupOf('src/landing.test.js', plain), 'root')
  assert.equal(groupOf('scripts/test-groups.test.mjs', plain), 'root')
  assert.equal(groupOf('packages/pmo/src/schema.test.js', plain), 'pmo')
  assert.equal(groupOf('packages/platform-server/src/api.test.js', plain), 'platform-server')
  for (const pkg of ['ui-suite', 'ui-kernel', 'student-portal', 'suite-showcase', 'shared-ui', 'shared-personalization', 'map-views', 'campus-life']) {
    assert.equal(groupOf(`packages/${pkg}/src/a.test.js`, plain), 'ui', pkg)
  }
  assert.equal(groupOf('packages/catalog/src/a.test.js', plain), 'domain')
  assert.equal(groupOf('packages/student-aid/src/a.test.js', plain), 'domain')
  // a file that needs a browser wins over its package group
  assert.equal(groupOf('packages/pmo/src/node/entity-physical-browser.test.js', browser), 'e2e')
})

test('every test file in this repository is in exactly one group and CI runs every group', () => {
  const files = listTestFiles()
  const groups = assignGroups(files)
  assert.deepEqual(Object.keys(groups), [...GROUPS])
  assert.equal(Object.values(groups).flat().length, files.length)
  assert.equal(new Set(Object.values(groups).flat()).size, files.length)
  assert.deepEqual(check(), [])
  const run = groupsRunByWorkflows()
  for (const group of GROUPS) assert.ok(run.has(group), `${group} must be run by a workflow`)
})

test('check fails for a group no workflow runs, and for a group name that does not exist', () => {
  const root = mkdtempSync(join(tmpdir(), 'groups-'))
  const put = (file, text = 'x') => { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), text) }
  try {
    put('test/a.test.js')
    put('packages/ui-x/src/b.test.js')
    put('.github/workflows/ci.yml', 'jobs:\n  t:\n    steps:\n      - run: node scripts/test-groups.mjs run root\n')
    assert.match(check(root, plain).join('\n'), /no workflow runs the "ui" group \(1 files\)/)
    put('.github/workflows/ci.yml', 'jobs:\n  t:\n    strategy:\n      matrix:\n        group: [root, ui]\n    steps:\n      - run: node scripts/test-groups.mjs run ${{ matrix.group }}\n')
    assert.deepEqual(check(root, plain), [])
    put('.github/workflows/ci.yml', 'jobs:\n  t:\n    steps:\n      - run: node scripts/test-groups.mjs run root uii\n')
    assert.match(check(root, plain).join('\n'), /unknown group "uii"/)
    put('.github/workflows/ci.yml', 'jobs:\n  t:\n    steps:\n      - run: node scripts/test-groups.mjs run all\n')
    assert.deepEqual(check(root, plain), [])
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('package files run once per package from that package, no group skips tests by name', () => {
  const runs = planRuns('domain', ['packages/a/src/x.test.js', 'packages/a/src/y.test.js', 'packages/b/src/z.test.js'])
  assert.equal(runs.length, 2)
  assert.deepEqual(runs[0].args, ['--test', 'src/x.test.js', 'src/y.test.js'])
  assert.match(runs[0].dir, /packages\/a$/)
  const root = planRuns('root', ['test/a.test.js', 'src/b.test.js'])
  assert.equal(root.length, 1)
  assert.deepEqual(root[0].args, ['--test', 'test/a.test.js', 'src/b.test.js'])
  assert.ok(!root[0].args.some((a) => a.startsWith('--test-skip-pattern')))
  assert.ok(!planRuns('pmo', ['packages/pmo/src/a.test.js'])[0].args.some((a) => a.startsWith('--test-skip-pattern')))
})

const manifests = {
  base: { dependencies: {} },
  mid: { dependencies: { '@highered/base': '*' } },
  top: { devDependencies: { '@highered/mid': '*' } },
  other: { dependencies: { '@highered/unrelated': '*' } },
}

test('dependents are found through the whole chain and unrelated packages are left out', () => {
  assert.deepEqual([...dependentsOf(['base'], manifests)].sort(), ['base', 'mid', 'top'])
  assert.deepEqual([...dependentsOf(['top'], manifests)], ['top'])
  assert.deepEqual([...dependentsOf(['other'], manifests)], ['other'])
})

test('a changed file selects its package, its dependents, and root tests only when root files changed', () => {
  const groups = { root: ['test/a.test.js'], domain: ['packages/base/src/a.test.js', 'packages/mid/src/a.test.js', 'packages/top/src/a.test.js', 'packages/other/src/a.test.js'] }
  const pkg = affectedBy(['packages/base/src/index.js'], manifests, groups)
  assert.deepEqual(pkg.packages, ['base', 'mid', 'top'])
  assert.equal(pkg.rootChanged, false)
  assert.deepEqual(pkg.files, ['packages/base/src/a.test.js', 'packages/mid/src/a.test.js', 'packages/top/src/a.test.js'])
  const root = affectedBy(['src/landing.js'], manifests, groups)
  assert.equal(root.rootChanged, true)
  assert.deepEqual(root.files, ['test/a.test.js'])
  for (const file of ['src/contracts/event.js', 'package-lock.json', '.github/workflows/ci.yml']) {
    const all = affectedBy([file], manifests, groups)
    assert.equal(all.everything, true, file)
    assert.equal(all.files.length, 5, file)
  }
})

test('diagnostic retries never turn a first-attempt failure green and later files still run', async () => {
  const { runGroup } = await import('./test-groups.mjs')
  for (const group of ['e2e', 'pmo-entity']) {
    const outcomes = [false, true, true], logs = [], calls = []
    assert.equal(runGroup(group, ['test/first.test.mjs', 'test/second.test.mjs'], { run: r => { calls.push(r); return outcomes.shift() }, log: s => logs.push(s) }), false)
    assert.equal(calls.length, 3)
    assert.match(logs.join(' '), /first failure still fails quality/)
    assert.equal(runGroup(group, ['test/first.test.mjs'], { run: () => true, log: () => {} }), true)
  }
})
