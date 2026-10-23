// Starts the module launcher: a local page that starts and stops each module's dev script.
//
//   npm --workspace @highered/module-launcher run start
//
// Localhost only. It listens on 127.0.0.1 (there is no address setting), refuses to run when NODE_ENV is production or
// where a hosted build or CI is detected, and prints a one-time address that carries this run's token. It runs only
// commands recorded in packages/pmo/data/catalog.generated.json and project.json.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildAllowlist } from '../src/allowlist.js'
import { startRefusal } from '../src/guard.js'
import { createProcessManager } from '../src/processes.js'
import { DEFAULT_PORT, createLauncherServer } from '../src/server.js'

const refusal = startRefusal(process.env)
if (refusal) {
  console.error(`The module launcher did not start. ${refusal}`)
  process.exit(1)
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(root, 'packages', 'pmo', 'data', file), 'utf8'))
let catalog
let project
try {
  catalog = readJson('catalog.generated.json')
  project = readJson('project.json')
} catch {
  console.error('The module launcher did not start: run "npm run pmo:build" so the catalog exists.')
  process.exit(1)
}

const entries = buildAllowlist({ catalog, project })
const manager = createProcessManager({ entries, root })
const launcher = createLauncherServer({ manager, entries, port: DEFAULT_PORT })
let port
try {
  port = await launcher.listen(DEFAULT_PORT)
} catch (error) {
  console.error(error.code === 'EADDRINUSE' ? `The module launcher did not start: port ${DEFAULT_PORT} is in use.` : 'The module launcher did not start.')
  process.exit(1)
}

let stopping = false
const stop = (code) => {
  if (stopping) return
  stopping = true
  manager.stopAll()
  launcher.close().finally(() => setTimeout(() => process.exit(code), 150))
}
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
process.on('exit', () => manager.stopAllNow())

console.log(`Module launcher (localhost only) with ${entries.filter((entry) => entry.startable).length} modules and servers.`)
console.log(`Open  http://127.0.0.1:${port}/#token=${launcher.token}`)
console.log('The token changes every run. Stopping the launcher stops every module it started.')
