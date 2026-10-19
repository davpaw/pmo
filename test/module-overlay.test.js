import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyOverlay, checkOverlay } from '../src/contracts/module-overlay.js'
import { checkAttachments } from '../src/contracts/module-attachment.js'
import { modulePackageRegistry } from '../src/portal-data.js'
import { checkRegistryAgainstPackages } from '../scripts/validate-module-attachment.mjs'

const digest = (character) => `sha256-${character.repeat(64)}`
const REGISTRY = [
  { packageName: 'shared', scope: 'shared', title: 'Shared', summary: '', replaceable: false, branding: 'b', dependsOn: [] },
  { packageName: 'cat', scope: 'institution', title: 'Catalog', summary: '', replaceable: true, branding: 'b', dependsOn: ['shared'] },
  { packageName: 'reg', scope: 'student', title: 'Registration', summary: '', replaceable: true, branding: 'b', dependsOn: ['shared'] },
  { packageName: 'ops', scope: 'institution', title: 'Ops', summary: '', replaceable: true, branding: 'b', dependsOn: ['shared', 'cat'] },
  { packageName: 'locked', scope: 'student', title: 'Locked', summary: '', replaceable: false, branding: 'b', dependsOn: [] },
]
const overlay = (extra = {}) => ({ version: 1, customer: 'acme', ...extra })

test('an empty overlay is valid and changes nothing', () => {
  const { registry, problems } = applyOverlay(REGISTRY, overlay())
  assert.deepEqual(problems, [])
  assert.deepEqual(registry, REGISTRY)
})

test('config may set title, summary, branding and settings, and nothing the package owns', () => {
  const { registry, problems } = applyOverlay(REGISTRY, overlay({ config: { reg: { title: 'Course sign-up', settings: { waitlist: true } } } }))
  assert.deepEqual(problems, [])
  const changed = registry.find((item) => item.packageName === 'reg')
  assert.equal(changed.title, 'Course sign-up')
  assert.deepEqual(changed.customizations, ['config'])
  const refused = checkOverlay(REGISTRY, overlay({ config: { reg: { scope: 'institution', dependsOn: [], adminConfig: {} }, nope: { title: 'x' } } }))
  assert.equal(refused.filter((item) => /may not set/.test(item)).length, 3)
  assert.ok(refused.some((item) => /nope, which is not registered/.test(item)))
})

test('a replacement keeps the replaced module\'s side and dependencies, and dependents follow it', () => {
  const { registry, problems } = applyOverlay(REGISTRY, overlay({ replacements: [{ replaces: 'cat', packageName: '@acme/catalog', entry: 'catalog/index.js' }] }))
  assert.deepEqual(problems, [])
  const replacement = registry.find((item) => item.packageName === '@acme/catalog')
  assert.equal(replacement.scope, 'institution')
  assert.deepEqual(replacement.dependsOn, ['shared'])
  assert.equal(replacement.replacesPackage, 'cat')
  assert.deepEqual(registry.find((item) => item.packageName === 'ops').dependsOn, ['shared', '@acme/catalog'])
  assert.deepEqual(checkAttachments(registry), [])
  assert.ok(REGISTRY.some((item) => item.packageName === 'cat'), 'the upstream registry is not mutated')
})

test('replacement rules: replaceable only, own namespace, unique name, one per module, safe entry path', () => {
  const problems = checkOverlay(REGISTRY, overlay({ replacements: [
    { replaces: 'locked', packageName: '@acme/locked', entry: 'a.js' },
    { replaces: 'cat', packageName: '@highered/catalog', entry: 'a.js' },
    { replaces: 'cat', packageName: 'reg', entry: '../outside.js' },
    { replaces: 'ghost', packageName: '@acme/ghost', entry: 'a.js' },
  ] }))
  for (const expected of [/locked is not replaceable/, /uses the upstream @highered\/ namespace/, /cat is replaced more than once/, /reg is already in use/, /needs an entry path inside the overlay folder/, /ghost, which is not registered/]) {
    assert.ok(problems.some((item) => expected.test(item)), `expected ${expected}`)
  }
})

test('a patch needs both digests, a reason, a safe path, one per package, and not on a replaced module', () => {
  const good = { package: 'reg', file: 'reg.patch', baseDigest: digest('a'), resultDigest: digest('b'), reason: 'hotfix 4411' }
  assert.deepEqual(checkOverlay(REGISTRY, overlay({ patches: [good] })), [])
  const bad = checkOverlay(REGISTRY, overlay({ patches: [{ ...good, baseDigest: 'abc', reason: ' ' }, { ...good, file: '/etc/passwd' }, { ...good, package: 'cat' }], replacements: [{ replaces: 'cat', packageName: '@acme/cat', entry: 'c.js' }] }))
  for (const expected of [/baseDigest must be a sha256 digest/, /needs a reason/, /needs a patch file inside the overlay folder/, /reg has more than one patch/, /cat is replaced, so it cannot also be patched/]) {
    assert.ok(bad.some((item) => expected.test(item)), `expected ${expected}`)
  }
  assert.deepEqual(applyOverlay(REGISTRY, overlay({ patches: [good] })).registry.find((item) => item.packageName === 'reg').customizations, ['patched'])
})

test('problems leave the upstream registry untouched; a bad version or missing customer is reported', () => {
  const { registry, problems } = applyOverlay(REGISTRY, { version: 9, config: { reg: { title: 'x' } } })
  assert.ok(problems.some((item) => /version 9/.test(item)) && problems.some((item) => /customer id/.test(item)))
  assert.deepEqual(registry, REGISTRY)
  assert.deepEqual(checkOverlay(REGISTRY, null), ['the overlay must be an object'])
})

test('a customer package replaces a real upstream module and still attaches under the shell', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'highered-overlay-'))
  try {
    await mkdir(join(folder, 'dorms'))
    await writeFile(join(folder, 'dorms', 'index.js'), "export default { name: '@acme/dorms', scope: 'institution', title: 'Acme housing', summary: 'Customer-owned housing.' }\n")
    const custom = overlay({ replacements: [{ replaces: '@highered/dorms', packageName: '@acme/dorms', entry: 'dorms/index.js' }] })
    const { problems, snapshot } = await checkRegistryAgainstPackages(modulePackageRegistry, { overlay: custom, overlayDirectory: folder })
    assert.deepEqual(problems, [])
    const names = snapshot.parents.institution.map((row) => row.packageName)
    assert.ok(names.includes('@acme/dorms') && !names.includes('@highered/dorms'))

    // a new file name, because Node caches a module by its URL
    const wrongSide = overlay({ replacements: [{ replaces: '@highered/dorms', packageName: '@acme/dorms', entry: 'dorms/wrong-side.js' }] })
    await writeFile(join(folder, 'dorms', 'wrong-side.js'), "export default { name: '@acme/dorms', scope: 'student', title: 'Acme housing', summary: 'Customer-owned housing, declared on the wrong side.' }\n")
    const result = await checkRegistryAgainstPackages(modulePackageRegistry, { overlay: wrongSide, overlayDirectory: folder })
    assert.ok(result.problems.some((item) => /manifest scope is student, registry says institution/.test(item)))
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})
