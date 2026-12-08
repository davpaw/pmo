import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fixture } from '../entities.test.js'
import { scanEntities, contentIdentity } from './entity-scan.js'

test('repeated immutable evidence is checked once per scan without sharing trust across hashes or later scans', t => {
  const root = mkdtempSync(join(tmpdir(), 'pmo-evidence-cache-'));t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'pmo/data'), { recursive: true });mkdirSync(join(root, 'src'))
  writeFileSync(join(root, 'pmo/data/plan.json'), '{}');const text = '// public declaration\n';writeFileSync(join(root, 'src/person.js'), text)
  execFileSync('git', ['init', '-q', root]);execFileSync('git', ['add', '.'], { cwd: root });execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'public fixture'], { cwd: root })
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), base = fixture().entities[0]
  const metadata = fixture();metadata.entities = Array.from({ length: 12 }, (_, index) => ({ ...structuredClone(base), id: `person:variant-${index}`, variant: `reviewed-${index}` }))
  for (const entity of metadata.entities) Object.assign(entity.evidence[0], { revision, sha256: contentIdentity(text) })
  metadata.entities[10].evidence[0].sha256 = '0'.repeat(64)
  metadata.entities[11].evidence[0].revision = '0'.repeat(40)
  let commands = []
  const git = (command, args, options) => { commands.push(args);return execFileSync(command, args, options) }
  const scan = () => scanEntities({ root, publicMetadata: metadata, git })
  const result = scan()
  assert.ok(result.entities.slice(0, 10).every(entity => entity.evidence[0].verifiedRevision))
  assert.equal(result.entities[10].evidence[0].verifiedRevision, false);assert.equal(result.entities[11].evidence[0].verifiedRevision, false)
  assert.equal(commands.filter(args => args[0] === 'merge-base').length, 2)
  assert.equal(commands.filter(args => args[0] === 'show').length, 1)
  assert.ok(commands.filter(args => args[0] === 'merge-base').every(args => args.at(-1) === revision))
  commands = [];writeFileSync(join(root, 'src/person.js'), '// changed current declaration\n')
  assert.equal(scan().entities[0].evidence[0].verifiedCurrentContent, false)
  assert.equal(commands.filter(args => args[0] === 'show').length, 1, 'later scans perform fresh verification')
})
