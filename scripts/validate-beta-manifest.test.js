import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { checkManifest, entryFor, importsOf } from './validate-beta-manifest.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tree = (files) => ({ files: Object.keys(files), read: (file) => { if (!(file in files)) throw Error('missing'); return files[file] } })
const entry = (p, cls, extra = {}) => ({ path: p, class: cls, reason: 'A reason that is long enough.', ...extra })
const check = (entries, files, extra = {}) => checkManifest({ manifest: { entries, ...extra }, ...tree(files) })
const BASE = {
  'packages/a/package.json': JSON.stringify({ name: '@highered/a', dependencies: {} }),
  'packages/a/src/index.js': "export const a = 1\n",
  'packages/demo/package.json': JSON.stringify({ name: '@highered/demo' }),
  'packages/demo/src/index.js': 'export const d = 1\n',
  'README.md': '# x',
}
const ENTRIES = [entry('packages/a', 'core'), entry('packages/demo', 'alpha-only'), entry('README.md', 'core')]

test('the most specific entry wins', () => {
  const entries = [entry('src', 'alpha-only'), entry('src/contracts', 'core'), entry('src/contracts/old.js', 'removed')]
  assert.equal(entryFor(entries, 'src/app.js').class, 'alpha-only')
  assert.equal(entryFor(entries, 'src/contracts/x.js').class, 'core')
  assert.equal(entryFor(entries, 'src/contracts/old.js').class, 'removed')
  assert.equal(entryFor(entries, 'srcx/y.js'), null, 'a folder name is not a prefix of a longer name')
})

test('a clean manifest has no problem and no violation', () => {
  const result = check(ENTRIES, BASE)
  assert.deepEqual(result.problems, [])
  assert.deepEqual(result.violations, [])
  assert.deepEqual(result.counts, { core: 3, 'alpha-only': 2, removed: 0, excludedFromCore: 0 })
})

test('an uncovered file, an entry that matches nothing, a repeated entry, a bad class and a package with no entry of its own are refused', () => {
  const files = { ...BASE, 'extra.txt': 'x', 'packages/b/package.json': '{}' }
  const problems = check([...ENTRIES, entry('ghost', 'core'), entry('README.md', 'core'), entry('packages', 'core'), { path: 'extra.txt', class: 'maybe', reason: 'x' }], files).problems.join('\n')
  assert.match(problems, /ghost: matches no tracked file/)
  assert.match(problems, /entry listed twice: README\.md/)
  assert.match(problems, /packages\/b: every package needs an entry of its own/)
  assert.match(problems, /extra\.txt: class must be one of/)
  assert.match(problems, /extra\.txt: give a reason/)
  assert.doesNotMatch(problems, /no entry covers this file/, 'the folder entry covers the rest')
  assert.match(check(ENTRIES, { ...BASE, 'loose.txt': 'x' }).problems.join('\n'), /loose\.txt: no entry covers this file/)
})

test('a core package that depends on or imports an alpha-only package is a violation, by dependency, @highered import and relative path', () => {
  const files = {
    ...BASE,
    'packages/a/package.json': JSON.stringify({ name: '@highered/a', dependencies: { '@highered/demo': '1' }, devDependencies: { '@highered/a2': '1' } }),
    'packages/a/src/uses.js': "import { d } from '@highered/demo'\nimport x from '../../demo/src/index.js'\nconst y = await import('../../demo/src/index')\nexport { d, x, y }\n",
    'packages/a/src/safe.js': "import { a } from './index.js'\nexport default a\n",
  }
  const { violations } = check(ENTRIES, files)
  assert.deepEqual(violations.map((item) => `${item.from} ${item.kind} ${item.to}`).sort(), [
    'packages/a/package.json dependency @highered/demo',
    'packages/a/src/uses.js import @highered/demo',
    'packages/a/src/uses.js relative import packages/demo/src/index.js',
    'packages/a/src/uses.js relative import packages/demo/src/index.js',
  ].sort())
  // an alpha-only file may import anything
  assert.deepEqual(check(ENTRIES, { ...BASE, 'packages/demo/src/more.js': "import { a } from '../../a/src/index.js'\n" }).violations, [])
})

test('a rewrite acknowledges a violation, and a stale or misplaced rewrite is refused', () => {
  const files = { ...BASE, 'packages/a/src/uses.js': "import { d } from '@highered/demo'\nexport { d }\n" }
  const rewrites = [{ path: 'packages/a/src/uses.js', reason: 'Drops the demo import in the beta.' }]
  const ok = check(ENTRIES, files, { rewrites })
  assert.deepEqual(ok.problems, [])
  assert.deepEqual(ok.violations, [])
  assert.equal(ok.rewrites.length, 1)
  const stale = check(ENTRIES, BASE, { rewrites: [{ path: 'packages/a/src/index.js', reason: 'Nothing to rewrite here.' }, { path: 'packages/demo/src/index.js', reason: 'Alpha-only file named by mistake.' }, { path: 'gone.js', reason: 'File does not exist at all.' }] }).problems.join('\n')
  assert.match(stale, /packages\/a\/src\/index\.js: reaches nothing alpha-only any more/)
  assert.match(stale, /packages\/demo\/src\/index\.js: only a core file needs a rewrite/)
  assert.match(stale, /gone\.js: matches no tracked file/)
})

test('an exclude leaves files out of core; importing one is a violation unless the extractor writes it', () => {
  const files = { ...BASE, 'packages/a/data/plan.json': '{}', 'packages/a/src/main.js': "import plan from '../data/plan.json'\nexport default plan\n" }
  const entries = [entry('packages/a', 'core', { exclude: ['packages/a/data/plan.json'] }), ...ENTRIES.slice(1)]
  const bad = check(entries, files)
  assert.deepEqual(bad.violations.map((item) => item.kind), ['relative import of an excluded path'])
  assert.equal(bad.counts.excludedFromCore, 1)
  const generated = [entry('packages/a', 'core', { exclude: ['packages/a/data/plan.json'], generated: ['packages/a/data/plan.json'] }), ...ENTRIES.slice(1)]
  assert.deepEqual(check(generated, files).violations, [])
  const wrong = check([entry('packages/a', 'core', { exclude: ['elsewhere/x'], generated: ['packages/a/nope.json'] }), ...ENTRIES.slice(1)], files).problems.join('\n')
  assert.match(wrong, /exclude elsewhere\/x is outside the entry/)
  assert.match(wrong, /generated packages\/a\/nope\.json must also be listed in exclude/)
  assert.match(check([entry('packages/demo', 'alpha-only', { exclude: ['packages/demo/src'] }), entry('packages/a', 'core'), entry('README.md', 'core')], BASE).problems.join('\n'), /only a core entry can exclude paths/)
})

test('the pilot report counts the word in core files by kind and ignores alpha-only files', () => {
  const files = {
    ...BASE,
    'packages/a/src/pilot-roles.js': '// pilot\nexport const pilot = 1\n',
    'packages/a/src/x.test.js': 'test("pilot")\n',
    'packages/a/src/shell-copy.js': 'export const m = "Pilot module"\n',
    'packages/a/README.md': 'a pilot module',
    'packages/demo/src/pilot.js': 'pilot pilot pilot\n',
  }
  const { pilot } = check(ENTRIES, { ...files, 'packages/a/package.json': JSON.stringify({ name: '@highered/a', description: 'Pilot module: a' }) })
  assert.equal(pilot.groups['file or folder names'].length, 1)
  assert.equal(pilot.groups['package descriptions and ids'].length, 1)
  assert.equal(pilot.groups.tests.length, 1)
  assert.equal(pilot.groups['copy and dictionary text'].length, 1)
  assert.equal(pilot.groups['docs and config'].length, 1)
  assert.equal(pilot.groups['source code and ids'][0].count, 2)
  assert.equal(pilot.total, 7)
  assert.ok(!JSON.stringify(pilot).includes('packages/demo'), 'alpha-only files are not counted')
})

test('imports are found in every common form', () => {
  const text = "import a from './a.js'\nimport { b } from \"../b\"\nimport './side.js'\nexport * from './c.js'\nexport { d } from './d.js'\nconst e = await import('./e.js')\nconst f = require('./f.cjs')\nconst note = 'not an import'\n"
  assert.deepEqual(importsOf(text), ['./a.js', '../b', './side.js', './c.js', './d.js', './e.js', './f.cjs'])
})

test('the real manifest covers every tracked file and no core file reaches an alpha-only one', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'docs', 'beta-core-manifest.json'), 'utf8'))
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter((file) => file && fs.existsSync(path.join(root, file)))
  const result = checkManifest({ manifest, files, read: (file) => fs.readFileSync(path.join(root, file), 'utf8') })
  assert.deepEqual(result.problems, [])
  assert.deepEqual(result.violations, [])
  assert.ok(result.counts.core > 2000)
  // the decisions the owner asked for
  const classOf = (file) => entryFor(manifest.entries, file)?.class
  for (const file of ['packages/platform-server/src/login-page.js', 'packages/ui-kernel/src/shell.js', 'packages/ui-registrar/package.json', 'packages/admissions/package.json', 'packages/setup-orchestrator/src/main.js', 'src/contracts/data-dictionary.js']) assert.equal(classOf(file), 'core', file)
  for (const file of ['index.html', 'features.html', 'ai.html', 'packages/ui-prototype/package.json', 'packages/suite-showcase/package.json', 'packages/student-portal/package.json', 'packages/module-launcher/package.json']) assert.equal(classOf(file), 'alpha-only', file)
  assert.equal(classOf('integrity.lock.json'), 'removed')
  // a tracked .env was untracked in step 6.1.96, so the manifest has no entry for it (an entry must match a tracked file)
  assert.equal(classOf('.env'), undefined)
})
