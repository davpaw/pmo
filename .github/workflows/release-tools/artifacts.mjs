/** Validate scan provenance before publishing. No registry, GitHub write or deployment capability. */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

// Docker's classic and containerd image stores return different .Id kinds. Bind scans to the
// actual configuration bytes in the saved image, independent of that engine implementation.
export function imageIdentity(archive) {
  const manifests = JSON.parse(execFileSync('tar', ['-xOf', archive, 'manifest.json'], { encoding: 'utf8' }))
  assert.equal(manifests.length, 1, 'A single platform image is required.')
  const config = manifests[0].Config
  assert.match(config, /^(?:blobs\/sha256\/)?[a-f0-9]{64}(?:\.json)?$/)
  const bytes = execFileSync('tar', ['-xOf', archive, config], { maxBuffer: 4 * 1024 * 1024 })
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`
}

export function releaseArtifacts(directory, { revision, version, imageId }) {
  assert.match(revision || '', /^[a-f0-9]{40}$/, 'An exact source commit is required.')
  assert.match(version || '', /^v\d+\.\d+\.\d+(?:-[a-zA-Z0-9][a-zA-Z0-9.-]*)?$/, 'A version tag is required.')
  assert.match(imageId || '', /^sha256:[a-f0-9]{64}$/, 'A built image identity is required.')
  const read = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'))
  const sbom = read('platform.spdx.json')
  assert.match(sbom.spdxVersion || '', /^SPDX-2\./)
  assert.ok(sbom.packages?.length > 0, 'An empty SBOM cannot be released.')
  const secrets = read('source-secrets.json')
  assert.ok(Array.isArray(secrets) && secrets.length === 0, 'Source secret findings block publication.')
  const scan = read('image-scan.json')
  assert.equal(scan.SchemaVersion, 2)
  assert.equal(scan.Metadata?.ImageID, imageId, 'The scan must describe the built image.')
  assert.equal(scan.Metadata?.ImageConfig?.config?.Labels?.['org.opencontainers.image.revision'], revision, 'The image must carry the exact released source revision.')
  assert.equal(scan.Metadata?.ImageConfig?.config?.Labels?.['org.opencontainers.image.version'], version, 'The image must carry the released version.')
  assert.ok(Array.isArray(scan.Results), 'A complete image scan is required.')
  assert.equal(scan.Results.flatMap(result => result.Secrets || []).length, 0, 'Image secret findings block publication.')
  const vulnerabilities = scan.Results.flatMap(result => result.Vulnerabilities || [])
  // Do not claim a clean image or invent a vulnerability waiver: publish the complete findings and counts.
  const counts = Object.fromEntries(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'].map(severity => [severity, vulnerabilities.filter(row => row.Severity === severity).length]))
  assert.match(fs.readFileSync(path.join(directory, 'runtime-licences.txt'), 'utf8'), /Secrets: none found/)
  const manifest = { version, sourceRevision: revision, imageId, vulnerabilityCounts: counts, deployment: 'none' }
  fs.writeFileSync(path.join(directory, 'provenance.json'), JSON.stringify(manifest, null, 2) + '\n')
  const names = ['platform.spdx.json', 'source-secrets.json', 'image-scan.json', 'runtime-licences.txt', 'provenance.json', 'INSTALL.md']
  fs.writeFileSync(path.join(directory, 'SHA256SUMS'), names.map(name => `${createHash('sha256').update(fs.readFileSync(path.join(directory, name))).digest('hex')}  ${name}\n`).join(''))
  return manifest
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--image-id') console.log(imageIdentity(process.argv[3]))
  else console.log(JSON.stringify(releaseArtifacts(process.argv[2], { revision: process.env.SOURCE_REVISION, version: process.env.RELEASE_VERSION, imageId: process.env.IMAGE_ID })))
}
