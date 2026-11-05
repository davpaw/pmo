import path from 'node:path'
import { isLocalMode } from './dev-tokens.js'

/**
 * Whether the server may start without an audit checkpoint location (PLATFORM_AUDIT_CHECKPOINT_FILE).
 *
 * The checkpoint file keeps the newest ledger position outside the ledger, so a ledger that has been cut back to an
 * earlier state is refused at start. It only helps if someone who can rewrite the data directory cannot also rewrite
 * it, so it must be an absolute path outside PLATFORM_DATA_DIR. The same local-mode test as the audit signing key
 * decides the rest: NODE_ENV not "production" and a loopback host may start without it, with a warning; anywhere else
 * the server does not start.
 *
 * @returns {{ local: boolean, set: boolean, file: string | null, problems: string[], warning: string | null }}
 */
export const auditCheckpointPolicy = ({ env = {}, host = '127.0.0.1', dataDir = null } = {}) => {
  const local = isLocalMode({ env, host })
  const configured = String(env.PLATFORM_AUDIT_CHECKPOINT_FILE ?? '').trim()
  if (configured) {
    const problems = []
    if (!path.isAbsolute(configured)) {
      problems.push('PLATFORM_AUDIT_CHECKPOINT_FILE must be an absolute path, so it does not depend on where the server is started from.')
    } else if (dataDir) {
      const relative = path.relative(path.resolve(dataDir), path.resolve(configured))
      if (relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))) {
        problems.push('PLATFORM_AUDIT_CHECKPOINT_FILE is inside the data directory, where anyone who can rewrite the ledger could rewrite it too. Name a location outside PLATFORM_DATA_DIR that the server account can append to but not rewrite.')
      }
    }
    return { local, set: true, file: problems.length ? null : path.resolve(configured), problems, warning: null }
  }
  if (local) {
    return {
      local, set: false, file: null, problems: [],
      warning: 'PLATFORM_AUDIT_CHECKPOINT_FILE is not set: a ledger cut back to an earlier state would not be detected.',
    }
  }
  return {
    local, set: false, file: null, warning: null,
    problems: ['PLATFORM_AUDIT_CHECKPOINT_FILE is required when this is not local mode (NODE_ENV "production" or a PLATFORM_HOST that is not loopback): without it a ledger cut back to an earlier state would not be detected. Give an absolute path outside the data directory that the server account can append to but not rewrite.'],
  }
}
