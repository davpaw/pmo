import assert from 'node:assert/strict'
import test from 'node:test'
import { checkAttachments, createModuleShell, dependentsOf, loadOrder } from '../src/contracts/module-attachment.js'
import { checkRegistryAgainstPackages } from '../scripts/validate-module-attachment.mjs'

const mod = (packageName, scope, dependsOn = []) => ({ packageName, scope, title: packageName, dependsOn })
const REGISTRY = [
  mod('shared', 'shared'),
  mod('s-app', 'student', ['shared', 's-lib']),
  mod('s-lib', 'student', ['shared']),
  mod('i-ops', 'institution', ['shared']),
]

test('a sound graph has no problems and loads dependencies first', () => {
  assert.deepEqual(checkAttachments(REGISTRY), [])
  const order = loadOrder(REGISTRY)
  assert.ok(order.indexOf('s-lib') < order.indexOf('s-app'))
  assert.ok(order.indexOf('shared') < order.indexOf('s-lib'))
  assert.deepEqual(dependentsOf(REGISTRY, 'shared').sort(), ['i-ops', 's-app', 's-lib'])
})

test('a student module may not need an institution module, or the reverse; shared may not need a child', () => {
  const problems = checkAttachments([...REGISTRY, mod('s-bad', 'student', ['i-ops']), mod('i-bad', 'institution', ['s-lib']), mod('sh-bad', 'shared', ['s-lib'])])
  assert.equal(problems.length, 3)
  assert.match(problems[0], /s-bad \(student\) depends on the institution module i-ops/)
  assert.match(problems[1], /i-bad \(institution\) depends on the student module s-lib/)
  assert.match(problems[2], /sh-bad is shared but depends on the student module s-lib/)
})

test('unknown, missing, self and circular dependencies are reported, and a cycle is never started', () => {
  const registry = [mod('a', 'student', ['b']), mod('b', 'student', ['a']), mod('c', 'student', ['nope', 'c']), mod('ok', 'shared')]
  const problems = checkAttachments(registry, { knownPackages: new Set(['a', 'b', 'c']) })
  assert.ok(problems.some((item) => /circular dependency: a -> b -> a|circular dependency: b -> a -> b/.test(item)))
  assert.ok(problems.some((item) => /c depends on nope, which is not registered/.test(item)))
  assert.ok(problems.some((item) => /c depends on itself/.test(item)))
  assert.ok(problems.some((item) => /ok is registered but there is no such package/.test(item)))
  assert.deepEqual(loadOrder(registry).sort(), ['ok'])
  assert.ok(checkAttachments([mod('a', 'shared'), mod('a', 'shared')]).some((item) => /registered twice/.test(item)))
  assert.ok(checkAttachments([mod('x', 'galaxy')]).some((item) => /not one of/.test(item)))
})

test('a child that fails to start is isolated: its dependents are blocked and everything else attaches', async () => {
  const shell = createModuleShell(REGISTRY)
  const snapshot = await shell.attachAll({ 's-lib': () => { throw new Error('boom') } })
  assert.equal(shell.stateOf('s-lib'), 'failed')
  assert.equal(shell.stateOf('s-app'), 'blocked')
  assert.match(snapshot.parents.student.find((row) => row.packageName === 's-app').reason, /needs s-lib/)
  assert.equal(shell.stateOf('i-ops'), 'attached')
  assert.equal(shell.stateOf('shared'), 'attached')
  assert.deepEqual(snapshot.counts, { attached: 2, failed: 1, blocked: 1 })
})

test('an asynchronous mount is awaited, and an attached child can be re-attached after a fix', async () => {
  const shell = createModuleShell(REGISTRY)
  let attempts = 0
  const flaky = async () => { attempts += 1; if (attempts === 1) throw new Error('not ready') }
  await shell.attachAll({ 's-lib': flaky })
  assert.equal(shell.stateOf('s-app'), 'blocked')
  assert.equal((await shell.attach('s-lib', flaky)).ok, true)
  assert.equal((await shell.attach('s-app')).ok, true)
  assert.equal((await shell.attach('missing')).reason, 'not registered')
})

test('a module cannot be detached while an attached module still needs it', async () => {
  const shell = createModuleShell(REGISTRY)
  await shell.attachAll()
  const refused = shell.detach('s-lib')
  assert.equal(refused.ok, false)
  assert.match(refused.reason, /still needed by s-app/)
  assert.equal(shell.detach('s-app').ok, true)
  assert.equal(shell.detach('s-lib').ok, true)
  assert.equal(shell.stateOf('s-lib'), 'detached')
  assert.equal(shell.detach('missing').reason, 'not registered')
})

test('every registered module is a real package that attaches under its own side of the shell', async () => {
  const { problems, snapshot } = await checkRegistryAgainstPackages()
  assert.deepEqual(problems, [])
  assert.equal(snapshot.counts.attached, snapshot.shared.length + snapshot.parents.student.length + snapshot.parents.institution.length)
  assert.ok(snapshot.parents.student.length > 0 && snapshot.parents.institution.length > 0)
})

test('a registry entry whose manifest disagrees about its scope does not attach', async () => {
  const { problems } = await checkRegistryAgainstPackages([{ packageName: '@highered/dorms', scope: 'student', title: 'Dorms', dependsOn: [] }])
  assert.ok(problems.some((item) => /manifest scope is institution, registry says student/.test(item)))
})
