import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readPrState } from './pull-requests.js'

const pending = new Map()
/** CLI discovery performs synchronous git/GitHub reads in a child, keeping the local HTTP loop responsive. */
export const syncPrStateInChild = ({ root, launch = spawn, read = readPrState, timeout = 240000 }) => {
  if (pending.has(root)) return pending.get(root)
  const result = new Promise((resolve, reject) => {
    const child = launch(process.execPath, [fileURLToPath(new URL('../../scripts/pmo.mjs', import.meta.url)), 'prs', 'sync'], { cwd: root, stdio: ['ignore', 'ignore', 'ignore'], timeout, killSignal: 'SIGTERM' })
    child.once('error', () => reject(Error('PR sync could not start.')))
    child.once('close', code => {
      if (code !== 0) { reject(Error('PR sync failed or timed out.')); return }
      try { const state = read(root); state ? resolve(state) : reject(Error('PR tracking is unavailable.')) } catch { reject(Error('PR tracking is unavailable.')) }
    })
  }).finally(() => pending.delete(root))
  pending.set(root, result)
  return result
}
