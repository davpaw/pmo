import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { releaseArtifacts, imageIdentity } from './artifacts.mjs'
const identity = { revision: 'a'.repeat(40), version: 'v1.2.3-beta.1', imageId: `sha256:${'b'.repeat(64)}` }
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-artifacts-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const write = (name, value) => fs.writeFileSync(path.join(dir, name), JSON.stringify(value))
  write('platform.spdx.json', { spdxVersion: 'SPDX-2.3', packages: [{ name: 'node' }] })
  write('source-secrets.json', [])
  write('image-scan.json', { SchemaVersion: 2, Metadata: { ImageID: identity.imageId, ImageConfig: { config: { Labels: { 'org.opencontainers.image.revision': identity.revision, 'org.opencontainers.image.version': identity.version } } } }, Results: [{ Vulnerabilities: [{ Severity: 'HIGH' }] }] })
  fs.writeFileSync(path.join(dir, 'runtime-licences.txt'), 'Secrets: none found\nLicences: reviewed runtime closure\n')
  fs.writeFileSync(path.join(dir, 'INSTALL.md'), 'Reviewed install instructions\n')
  return { dir, write, read: name => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) }
}
test('release preserves vulnerability findings, exact image/source identity and verifiable checksums', t => {
  const { dir } = fixture(t), result = releaseArtifacts(dir, identity)
  assert.equal(result.vulnerabilityCounts.HIGH, 1)
  assert.equal(result.sourceRevision, identity.revision)
  for (const line of fs.readFileSync(path.join(dir, 'SHA256SUMS'), 'utf8').trim().split('\n')) {
    const [hash, name] = line.split('  ')
    assert.equal(createHash('sha256').update(fs.readFileSync(path.join(dir, name))).digest('hex'), hash)
  }
})
test('missing scans, empty SBOMs, a different scanned image and secret findings block publication', t => {
  for (const corrupt of [
    f => fs.unlinkSync(path.join(f.dir, 'runtime-licences.txt')),
    f => f.write('platform.spdx.json', { spdxVersion: 'SPDX-2.3', packages: [] }),
    f => f.write('source-secrets.json', [{ RuleID: 'synthetic-finding' }]),
    f => f.write('image-scan.json', { SchemaVersion: 2, Metadata: { ImageID: 'other' }, Results: [] }),
    f => { const scan = f.read('image-scan.json'); scan.Results = [{ Secrets: [{ RuleID: 'synthetic-finding' }] }]; f.write('image-scan.json', scan) },
    f => { const scan = f.read('image-scan.json'); scan.Metadata.ImageConfig.config.Labels['org.opencontainers.image.revision'] = 'c'.repeat(40); f.write('image-scan.json', scan) },
    f => { const scan = f.read('image-scan.json'); scan.Metadata.ImageConfig.config.Labels['org.opencontainers.image.version'] = 'v9.9.9'; f.write('image-scan.json', scan) },
  ]) { const f = fixture(t); corrupt(f); assert.throws(() => releaseArtifacts(f.dir, identity)) }
})
test('an unversioned or uncommitted build cannot be described as a release', t => {
  const { dir } = fixture(t)
  for (const change of [{ revision: `${identity.revision}-working-tree` }, { version: 'main' }, { version: 'v1.0.0;echo unsafe' }, { imageId: 'platform:latest' }]) assert.throws(() => releaseArtifacts(dir, { ...identity, ...change }))
})
test('classic and containerd archives identify the same configuration bytes and refuse ambiguous manifests', t => {
  const { dir } = fixture(t), bytes = Buffer.from(JSON.stringify({ architecture: 'amd64', config: { Labels: {} } }))
  const hash = createHash('sha256').update(bytes).digest('hex')
  for (const config of [`${hash}.json`, `blobs/sha256/${hash}`]) {
    fs.mkdirSync(path.dirname(path.join(dir, config)), { recursive: true })
    fs.writeFileSync(path.join(dir, config), bytes)
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify([{ Config: config, Layers: [] }]))
    const archive = path.join(dir, 'image.tar')
    execFileSync('tar', ['-cf', archive, '-C', dir, 'manifest.json', config])
    assert.equal(imageIdentity(archive), `sha256:${hash}`)
  }
  for (const manifests of [[], [{ Config: '../outside' }], [{ Config: `${hash}.json` }, { Config: `${hash}.json` }]]) {
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifests))
    const archive = path.join(dir, 'refused.tar'); execFileSync('tar', ['-cf', archive, '-C', dir, 'manifest.json'])
    assert.throws(() => imageIdentity(archive))
  }
})
