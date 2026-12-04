import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { realpathSync } from 'node:fs'
import { scanEntities, contentIdentity } from './entity-scan.js'
import { validateEntitySnapshot } from '../entities.js'

const hostRoot = realpathSync(fileURLToPath(new URL('../../../../', import.meta.url)))
/** Only the reviewed, fixed syntax producer runs. No application module discovery,
 * dynamic imports, tenant paths, rows or client-configurable root/command. Its JSON
 * is subsequently checked by the byte-identical generic reader and closed format.
 */
export function scanHigherEdEntities({ root = hostRoot, now = () => new Date().toISOString(), mode = 'local' } = {}) {
  if (realpathSync(root) !== hostRoot || !['local', 'static'].includes(mode)) throw Error('Unsupported public metadata binding')
  const generatedAt = now()
  const output = execFileSync(process.execPath, ['packages/customer-onboarding/scripts/pmo-metadata.mjs', 'print'], {
    cwd: hostRoot, timeout: 10000, maxBuffer: 512 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
  })
  const metadata = JSON.parse(output)
  // Persistence provenance (6.1.52 producer, version 1). It must be bound to exactly the metadata printed above: a run
  // that saw other sources is not used, and persistence stays unknown. Evidence revisions are stamped below, which
  // changes the metadata identity, so the binding is renewed only after this check (approved exception, 6.1.53).
  const printedIdentity = contentIdentity(metadata)
  let persistence
  try {
    const document = JSON.parse(execFileSync(process.execPath, ['packages/customer-onboarding/scripts/pmo-metadata.mjs', 'persistence'], {
      cwd: hostRoot, timeout: 10000, maxBuffer: 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
    }))
    if (document?.base?.metadataIdentity === printedIdentity) persistence = document
  } catch { /* Producer failure or drift: no persistence document, so persistence is reported absent and unknown. */ }
  // The build producer deliberately leaves revision null. Bind only exact current
  // public bytes to this checkout's reachable commit; dirty bytes retain null.
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: hostRoot, timeout: 2000, encoding: 'utf8', maxBuffer: 4096 }).trim()
  const committed = new Map()
  for (const entity of metadata.entities) for (const evidence of entity.evidence) {
    if (!committed.has(evidence.path)) {
      try {
        const source = execFileSync('git', ['show', `${revision}:${evidence.path}`], { cwd: hostRoot, timeout: 2000, maxBuffer: 512 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
        committed.set(evidence.path, source)
      } catch { committed.set(evidence.path, null) }
    }
    if (committed.get(evidence.path) && contentIdentity(committed.get(evidence.path)) === evidence.sha256) evidence.revision = revision
  }
  const governance = { version: 1, generatedAt, mode, deployment: 'unverified', declarations: metadata.entities.map(entity => ({ entityId: entity.id, status: entity.coverage === 'complete' ? 'current public import contract; no customer extension installed' : 'scoped public declaration; field completeness unverified' })) }
  if (persistence) persistence.base.metadataIdentity = contentIdentity(metadata)
  const snapshot = scanEntities({ root: hostRoot, now: () => generatedAt, publicMetadata: metadata, governance, ...(persistence ? { persistence } : {}) })
  return validateEntitySnapshot({ ...snapshot, mode, stale: mode === 'static', workingTree: mode === 'static' ? 'dated build artifact; local and production freshness unverified' : snapshot.workingTree })
}