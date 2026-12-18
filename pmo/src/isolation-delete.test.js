import test from 'node:test'
import assert from 'node:assert/strict'
import { checkChangedFiles } from './isolation.js'

const project = {
  frozenPaths: [
    { glob: 'local.conf', reason: 'Local configuration never enters a step.', deleteUnlessExtra: true },
    { glob: 'other.conf', reason: 'Frozen.' },
    { glob: 'edit.conf', reason: 'Frozen, lifted by a named extra.', unlessExtra: true },
  ],
}
const branch = { kind: 'step', ok: true, stepId: '2.3.1' }
const step = (extra = []) => ({ id: '2.3.1', modules: ['alpha'], status: 'incomplete', scope: { extra } })
const rule = (files, s, options) => checkChangedFiles(files, branch, s, project, {}, options)[0]?.rule

test('a frozen path that opts in can be deleted when scope.extra names it', () => {
  assert.deepEqual(checkChangedFiles(['local.conf'], branch, step(['local.conf']), project, {}, { deleted: ['local.conf'] }), [])
})

test('the same deletion is frozen when scope.extra does not name the path', () => {
  assert.equal(rule(['local.conf'], step(), { deleted: ['local.conf'] }), 'frozen')
})

test('an added or modified frozen path stays frozen even when scope.extra names it', () => {
  assert.equal(rule(['local.conf'], step(['local.conf']), { deleted: [] }), 'frozen')
  assert.equal(rule(['local.conf'], step(['local.conf'])), 'frozen', 'no deletion information means no exemption')
})

test('a frozen path whose entry does not opt in stays frozen when deleted', () => {
  assert.equal(rule(['other.conf'], step(['other.conf']), { deleted: ['other.conf'] }), 'frozen')
})

test('unlessExtra keeps working as before', () => {
  assert.deepEqual(checkChangedFiles(['edit.conf'], branch, step(['edit.conf']), project, {}), [])
})
