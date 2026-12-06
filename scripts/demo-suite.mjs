#!/usr/bin/env node
// One command for a server-backed buyer demo (local only).
//
//   npm run demo:suite                  start the platform server (demonstration data), ui-suite and the showcase
//   npm run demo:suite:stop             stop a stack that another terminal started
//   options: --api-port N --suite-port N --showcase-port N   --reset (empty the demo data first)   --with-env-local (use model keys in .env.local)
//
// Press Ctrl-C to stop everything. Nothing here deploys anything; see packages/platform-server/src/demo-suite.js.
import { DEMO_PORTS, startDemoSuite, stopDemoSuite } from '../packages/platform-server/src/demo-suite.js'
import { GOOGLE_EXPECTED_ROLES } from '../packages/platform-server/src/simulated-google.js'

const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const value = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  if (index < 0) return fallback
  const number = Number(args[index + 1])
  if (!Number.isInteger(number) || number < 1024 || number > 65535) { console.error(`--${name} needs a port from 1024 to 65535.`); process.exit(2) }
  return number
}

if (args[0] === 'stop') {
  const result = stopDemoSuite()
  console.log(result.stopped ? `Stopped the demo stack (${result.signalled} process groups signalled).` : result.reason)
  process.exit(0)
}

const ports = { api: value('api-port', DEMO_PORTS.api), suite: value('suite-port', DEMO_PORTS.suite), showcase: value('showcase-port', DEMO_PORTS.showcase) }
console.log('Starting the demo stack on this machine (first start takes a few seconds)...')
let stack
try {
  stack = await startDemoSuite({ ports, reset: flag('reset'), withEnvLocal: flag('with-env-local') })
} catch (error) {
  console.error(error.message)
  process.exit(1)
}
console.log(`
HigherEd buyer demo is running (local only, simulated sign-in, demonstration data)

  Suite        ${stack.urls.suite}
  Showcase     ${stack.urls.showcase}
  Platform API ${stack.urls.api}/v1/platform/health

Sign in as one of: ${Object.keys(GOOGLE_EXPECTED_ROLES).join(', ')}
For the provost story use "exec" (the executive role).
${flag('with-env-local') ? 'Model keys from .env.local are in use.' : 'Models: none configured; requests are read by built-in rules (add --with-env-local to use keys).'}

Ctrl-C stops everything, or run: npm run demo:suite:stop
`)
const shutdown = async () => { await stack.stop(); process.exit(0) }
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
setInterval(() => {}, 1 << 30)
