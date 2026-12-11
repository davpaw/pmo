/**
 * One local stack for a buyer demo: the platform server on demonstration data, the real ui-suite and the suite showcase.
 *
 * Local only, on purpose. The server binds loopback, answers from the demonstration dataset and signs people in through the
 * simulated identity provider, all of which the server itself refuses outside local mode; this module refuses first, with a
 * plain reason. Nothing here deploys anything. The browser reaches the API through the suite's own origin (a proxy for
 * /v1/), so the sign-in cookie, CORS and the redirect address all stay on one origin.
 *
 * .env.local is not loaded unless asked for: a demo must not pick up a real database address, a real identity provider or
 * real keys by accident. Pass `withEnvLocal` to use the model keys in it.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
export const LOOPBACK = '127.0.0.1'
export const DEMO_PORTS = Object.freeze({ api: 8787, suite: 5180, showcase: 5174 })
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])
const REAL_PROVIDER_SETTINGS = ['PLATFORM_OIDC_ISSUER', 'PLATFORM_OIDC_AUDIENCE', 'PLATFORM_OIDC_JWKS_URI', 'PLATFORM_OIDC_ROLE_MAP_FILE', 'PLATFORM_OIDC_ROLE_MAP_JSON']
const set = (value) => typeof value === 'string' && value.trim() !== ''

/** The reasons this environment is not a local run. An empty list means the demo may start. */
export const demoSuiteProblems = (env = process.env) => {
  const problems = []
  if (env.NODE_ENV === 'production') problems.push('NODE_ENV is production. The demo stack is for this machine only.')
  if (set(env.HIGHERED_DATABASE_URL)) problems.push('HIGHERED_DATABASE_URL is set. A database means real data, and demonstration data is refused beside it. Unset it for the demo.')
  if (set(env.PLATFORM_HOST) && !LOOPBACK_HOSTS.has(env.PLATFORM_HOST.trim())) problems.push(`PLATFORM_HOST is ${env.PLATFORM_HOST}. The demo binds ${LOOPBACK} only.`)
  const provider = REAL_PROVIDER_SETTINGS.filter((name) => set(env[name]))
  if (provider.length) problems.push(`Real identity provider settings are present (${provider.join(', ')}). The demo signs in through the simulated provider; unset them.`)
  return problems
}

const origins = (ports) => ({
  api: `http://${LOOPBACK}:${ports.api}`,
  suite: `http://${LOOPBACK}:${ports.suite}`,
  showcase: `http://${LOOPBACK}:${ports.showcase}/showcase/`,
})

/** The names a child process may inherit: the caller's, minus anything that configures the platform, the demo or the suite build. */
const inherited = (env) => Object.fromEntries(Object.entries(env).filter(([name, value]) => value !== undefined && !/^(PLATFORM_|HIGHERED_|VITE_|DEMO_)/.test(name)))

/** The settings the platform server gets. Exported so a test can check the stack is local and uses no secret. */
export const demoServerEnvironment = ({ ports = DEMO_PORTS, dataDir }) => ({
  NODE_ENV: 'development',
  PLATFORM_HOST: LOOPBACK,
  PLATFORM_PORT: String(ports.api),
  PLATFORM_DATA_DIR: dataDir,
  PLATFORM_DEMONSTRATION_DATA: 'true',
  PLATFORM_DEMO_PUBLISH_ACCESS_POLICY: 'true',
  PLATFORM_OIDC_STUB: 'true',
  PLATFORM_OIDC_REDIRECT_URI: `${origins(ports).suite}/v1/platform/auth/callback`,
  PLATFORM_ORIGINS: origins(ports).suite,
  PLATFORM_ALLOW_STATE_DELETE: 'true',
})

/**
 * Settings that mean real data. The guard reads the shell, but the server may also read .env.local (--with-env-local), so
 * each is passed as an empty value: the env-file loader never overrides a variable that is already set. Model settings are
 * not in this list and still reach the server.
 */
export const DEMO_BLANKED_SETTINGS = Object.freeze(['HIGHERED_DATABASE_URL', ...REAL_PROVIDER_SETTINGS])
export const demoBlankedEnvironment = () => Object.fromEntries(DEMO_BLANKED_SETTINGS.map((name) => [name, '']))
/** Everything the platform server process is given. */
export const demoApiEnvironment = ({ base, ports, dataDir }) => ({ ...base, ...demoBlankedEnvironment(), ...demoServerEnvironment({ ports, dataDir }) })

const freePort = (port) => new Promise((resolve) => {
  const probe = net.createServer()
  probe.once('error', () => resolve(false))
  probe.listen(port, LOOPBACK, () => probe.close(() => resolve(true)))
})

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const until = async (check, label, timeoutMs) => {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    try { if (await check()) return } catch { /* not up yet */ }
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}.`)
    await wait(250)
  }
}

/** Starts a child in its own process group so the whole tree can be stopped; keeps the last lines of output for a failure message. */
const launch = (name, command, args, { env, cwd }) => {
  const child = spawn(command, args, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
  const tail = []
  const keep = (chunk) => { for (const line of String(chunk).split('\n')) if (line.trim()) { tail.push(line); if (tail.length > 30) tail.shift() } }
  child.stdout.on('data', keep)
  child.stderr.on('data', keep)
  let exited = child.exitCode !== null
  child.on('exit', () => { exited = true })
  child.on('error', (error) => { keep(error.message); exited = true })
  const signal = (name_) => { try { process.kill(-child.pid, name_) } catch { /* already gone */ } }
  return {
    name, pid: child.pid, tail, alive: () => !exited,
    async stop() {
      if (exited) return
      signal('SIGTERM')
      for (let i = 0; i < 20 && !exited; i += 1) await wait(250)
      if (!exited) signal('SIGKILL')
    },
  }
}

/** @returns {Promise<{ urls: { api: string, suite: string, showcase: string }, pids: number[], stop: () => Promise<void> }>} */
export const startDemoSuite = async ({ ports = DEMO_PORTS, root = ROOT, env = process.env, withEnvLocal = false, reset = false, timeoutMs = 90000 } = {}) => {
  const problems = demoSuiteProblems(env)
  if (problems.length) throw new Error(`The demo stack did not start:\n- ${problems.join('\n- ')}`)
  for (const [name, port] of Object.entries(ports)) {
    if (!(await freePort(port))) throw new Error(`Port ${port} (${name}) is in use. Stop what is using it, or pass another with --${name}-port.`)
  }
  const dataDir = path.join(root, '.data', 'demo-suite')
  if (reset) fs.rmSync(dataDir, { recursive: true, force: true })
  fs.mkdirSync(dataDir, { recursive: true })
  const urls = origins(ports)
  // The guard reads `env`; the children always inherit this process's ordinary environment (PATH, HOME) minus platform settings.
  const base = inherited({ ...process.env, ...env })
  const skipEnvLocal = withEnvLocal ? [] : ['--import', 'data:text/javascript,process.loadEnvFile=()=>{}']
  const children = []
  const stop = async () => { await Promise.all(children.map((child) => child.stop())); fs.rmSync(path.join(dataDir, 'run.json'), { force: true }) }
  try {
    const api = launch('platform server', process.execPath, [...skipEnvLocal, path.join(root, 'scripts/serve-platform.mjs')], { cwd: root, env: demoApiEnvironment({ base, ports, dataDir }) })
    const suite = launch('ui-suite', 'npm', ['run', 'dev', '--workspace', '@highered/ui-suite', '--', '--config', path.join(root, 'scripts/demo-suite.vite.config.mjs'), '--host', LOOPBACK, '--port', String(ports.suite), '--strictPort'], { cwd: root, env: { ...base, DEMO_API_ORIGIN: urls.api, VITE_PLATFORM_API_URL: urls.suite } })
    const showcase = launch('suite showcase', 'npm', ['run', 'dev', '--workspace', '@highered/suite-showcase', '--', '--host', LOOPBACK, '--port', String(ports.showcase), '--strictPort'], { cwd: root, env: { ...base } })
    children.push(api, suite, showcase)
    const ready = (child, url, label) => until(async () => {
      if (!child.alive()) throw Object.assign(new Error(`${child.name} stopped while starting:\n${child.tail.join('\n')}`), { fatal: true })
      return (await fetch(url)).status === 200
    }, label, timeoutMs)
    await Promise.all([
      ready(api, `${urls.api}/v1/platform/health`, 'the platform server'),
      ready(suite, `${urls.suite}/`, 'ui-suite'),
      ready(showcase, urls.showcase, 'the suite showcase'),
    ])
    // The suite must reach the API through its own origin, or sign-in cannot work in a browser.
    await until(async () => (await fetch(`${urls.suite}/v1/platform/health`)).status === 200, 'the suite proxy to the platform server', timeoutMs)
    fs.writeFileSync(path.join(dataDir, 'run.json'), `${JSON.stringify({ startedAt: new Date().toISOString(), orchestrator: process.pid, pids: children.map((child) => child.pid), urls }, null, 2)}\n`)
    return { urls, pids: children.map((child) => child.pid), stop }
  } catch (error) {
    await stop()
    throw error
  }
}

/** Stops a stack started by another process, from the record it left. Returns what it did. */
export const stopDemoSuite = ({ root = ROOT } = {}) => {
  const file = path.join(root, '.data', 'demo-suite', 'run.json')
  if (!fs.existsSync(file)) return { stopped: false, reason: 'No demo stack is recorded as running.' }
  const run = JSON.parse(fs.readFileSync(file, 'utf8'))
  let signalled = 0
  for (const pid of [run.orchestrator, ...run.pids]) {
    if (!Number.isInteger(pid) || pid <= 1 || pid === process.pid) continue
    for (const target of [-pid, pid]) { try { process.kill(target, 'SIGTERM'); signalled += 1; break } catch { /* not running */ } }
  }
  fs.rmSync(file, { force: true })
  return { stopped: true, signalled }
}
