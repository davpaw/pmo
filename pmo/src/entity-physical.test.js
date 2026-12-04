import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { validateEntityMetadata, validateEntitySnapshot } from './entities.js'
import { physicalEntityGraph, entityPhysicalBindings, entityFieldSecurity } from './entity-physical.js'
import { scanEntities, contentIdentity } from './node/entity-scan.js'

import { physicalFixture } from './test-helpers/entity-physical-fixture.js'

test('v1 stays unchanged while v2 carries separate bounded physical/security declarations', () => {
  const metadata = physicalFixture(), legacy = { version: 1, coverage: metadata.coverage, entities: metadata.entities }
  assert.deepEqual(validateEntityMetadata(legacy), legacy)
  assert.deepEqual(validateEntityMetadata(metadata), metadata)
  assert.deepEqual(validateEntitySnapshot({ ...metadata, identity: 'b'.repeat(64) }).physical, metadata.physical)
  assert.deepEqual(physicalEntityGraph(legacy, legacy.entities).nodes, [])
  assert.equal(entityFieldSecurity(legacy, 'person', 'id'), null)
  assert.equal(entityPhysicalBindings(metadata, 'person').length, 2)
  assert.throws(() => validateEntityMetadata({ ...metadata, version: 1 }), /Invalid public/)
  assert.throws(() => validateEntityMetadata({ ...metadata, version: 3 }), /Invalid public/)
})

test('closed physical/security shapes reject values, defaults, key references, unsafe offices and unresolved keys', () => {
  const changes = [
    (m) => { m.physical[0].rows = ['ROW_CANARY'] },
    (m) => { m.physical[0].columns[0].default = 'VALUE_CANARY' },
    (m) => { m.security[0].keyRef = 'KEY_REFERENCE_CANARY' },
    (m) => { m.security[0].fields[0].value = 'FIELD_VALUE_CANARY' },
    (m) => { m.security[0].owner = 'vault://private-key-reference' },
    (m) => { m.security[0].fields[0].owner = 'private@example.invalid' },
    (m) => { m.security[0].fields[0].protection = 'unrecognized' },
    (m) => { m.physical[0].columns[0].type = "text DEFAULT 'VALUE_CANARY'" },
    (m) => { m.physical[0].entityId = 'missing' },
    (m) => { m.physical[0].columns[0].fieldId = 'missing' },
    (m) => { m.physical[0].columns[0].position = 0 },
    (m) => { m.physical[0].primaryKey = ['missing'] },
    (m) => { m.physical[0].foreignKeys[0].target = 'missing' },
    (m) => { m.physical[0].foreignKeys[0].targetColumns = ['missing'] },
    (m) => { m.physical[0].foreignKeys[0].target = 'person-file' },
    (m) => { m.physical[2].primaryKey = ['id'] },
    (m) => { m.physical[0].columns.push({ ...m.physical[0].columns[0] }) },
    (m) => { m.security[0].evidence = ['missing'] },
    (m) => { m.security[0].fields[0].fieldId = 'missing' },
  ]
  for (const change of changes) {
    const metadata = physicalFixture(); change(metadata)
    assert.throws(() => validateEntityMetadata(metadata), /Invalid public/)
    assert.throws(() => validateEntitySnapshot({ ...metadata, identity: 'b'.repeat(64) }), /Invalid public/)
  }
  const inherited = Object.create(physicalFixture())
  assert.throws(() => validateEntityMetadata(inherited), /Invalid public/)
})

test('physical graph uses declared tables/columns/FKs, preserves unknown security and has an equivalent filtered projection', () => {
  const metadata = validateEntityMetadata(physicalFixture())
  const graph = physicalEntityGraph(metadata, metadata.entities, 'table', true)
  assert.equal(graph.nodes.length, 2); assert.equal(graph.edges.length, 1)
  assert.equal(graph.edges[0].source, 'physical:person-table'); assert.equal(graph.edges[0].target, 'physical:unit-table')
  assert.match(graph.edges[0].label, /people_unit_fk/)
  assert.deepEqual(graph.edges[0].data.columns, ['unit_id'])
  assert.match(graph.edges[0].ariaLabel, /unit_id.*id/)
  assert.equal(graph.nodes[0].data.columns[0].primary, true)
  assert.equal(graph.nodes[0].data.columns[1].foreign, true)
  assert.equal(graph.nodes[0].data.columns[1].security.owner, 'Records Office')
  assert.equal(graph.nodes[1].data.columns[0].security, null)
  const filtered = physicalEntityGraph(metadata, [metadata.entities[0]])
  assert.equal(filtered.edges.length, 0); assert.equal(filtered.hiddenForeignKeys, 1)
  const csv = physicalEntityGraph(metadata, metadata.entities, 'csv')
  assert.equal(csv.nodes.length, 1); assert.equal(csv.edges.length, 0)
  metadata.entities[0].stale = true
  assert.equal(physicalEntityGraph(metadata, metadata.entities).nodes[0].data.stale, true)
})

test('scanner identities and stale flags cover v2 declarations without evaluating source', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pmo-physical-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  execFileSync('git', ['init', '-q', root]); mkdirSync(join(root, 'pmo/data'), { recursive: true }); mkdirSync(join(root, 'src'))
  writeFileSync(join(root, 'pmo/data/plan.json'), '{}')
  const source = '// public declared schema only\n', metadata = physicalFixture()
  for (const entity of metadata.entities) entity.evidence[0].sha256 = contentIdentity(source)
  writeFileSync(join(root, 'src/schema.js'), source)
  execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'add', '.'], { cwd: root })
  execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--no-gpg-sign', '-qm', 'Public fixture'], { cwd: root })
  const input = { root, publicMetadata: metadata, now: () => '2026-12-04T12:00:00.000Z' }
  const first = validateEntitySnapshot(scanEntities(input))
  assert.equal(first.version, 2); assert.equal(first.entities[0].stale, false)
  assert.deepEqual(first.physical, metadata.physical)
  assert.deepEqual(scanEntities(input), first)
  metadata.security[0].fields[0].protection = 'hash'
  assert.notEqual(scanEntities(input).identity, first.identity)
  writeFileSync(join(root, 'src/schema.js'), 'throw Error("MUST_NOT_EVALUATE")\n')
  const changed = scanEntities(input)
  assert.equal(changed.entities[0].stale, true)
  assert.equal(physicalEntityGraph(changed, changed.entities).nodes[0].data.stale, true)
})
