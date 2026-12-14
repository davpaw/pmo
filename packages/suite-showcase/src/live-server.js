import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { signIn } from './provost-run.js'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))

const freePort = () => new Promise((resolve) => {
  const probe = net.createServer().listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)) })
})

/**
 * Starts the platform server alone, on this machine, with demonstration data and the simulated sign-in, in a throwaway data
 * directory, and stops it afterwards. It never reads .env.local (a shim turns the file loader off) and refuses nothing
 * itself: the server's own checks apply. Use it to capture figures or to check journeys without a browser or the suite.
 * @returns {Promise<{ base: string, stop: () => Promise<void> }>}
 */
export const startDemoServer = async ({ timeoutMs = 30000 } = {}) => {
  const port = await freePort()
  const base = `http://127.0.0.1:${port}`
  const dataDir = mkdtempSync(join(tmpdir(), 'provost-server-'))
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(PLATFORM_|HIGHERED_|VITE_|DEMO_)/.test(name)))
  const child = spawn(process.execPath, ['--import', 'data:text/javascript,process.loadEnvFile=()=>{}', join(ROOT, 'scripts/serve-platform.mjs')], {
    cwd: ROOT, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...inherited, NODE_ENV: 'development', PLATFORM_HOST: '127.0.0.1', PLATFORM_PORT: String(port), PLATFORM_DATA_DIR: dataDir, PLATFORM_DEMONSTRATION_DATA: 'true', PLATFORM_OIDC_STUB: 'true', PLATFORM_ORIGINS: base },
  })
  const tail = []
  const keep = (chunk) => { for (const line of String(chunk).split('\n')) if (line.trim()) { tail.push(line); if (tail.length > 20) tail.shift() } }
  child.stdout.on('data', keep)
  child.stderr.on('data', keep)
  let exited = false
  child.on('exit', () => { exited = true })
  const stop = async () => {
    if (!exited) {
      try { process.kill(-child.pid, 'SIGTERM') } catch { /* gone */ }
      for (let i = 0; i < 20 && !exited; i += 1) await new Promise((resolve) => setTimeout(resolve, 200))
      if (!exited) { try { process.kill(-child.pid, 'SIGKILL') } catch { /* gone */ } }
    }
    rmSync(dataDir, { recursive: true, force: true })
  }
  const deadline = Date.now() + timeoutMs
  for (;;) {
    if (exited) { await stop(); throw new Error(`the demo server stopped while starting:\n${tail.join('\n')}`) }
    try { if ((await fetch(`${base}/v1/platform/health`)).status === 200) return { base, stop } } catch { /* not up yet */ }
    if (Date.now() > deadline) { await stop(); throw new Error(`the demo server did not start in ${timeoutMs} ms:\n${tail.join('\n')}`) }
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
}

/** Explicit synthetic fixture approval for local journey capture; never used by normal server startup. */
export const authorizeDemoJourneys = async (base) => {
  const author = await signIn(base, 'admin'), reviewer = await signIn(base, 'reviewer-1')
  const policy = JSON.parse(readFileSync(join(ROOT, 'packages/platform-server/src/access-policy.test-fixture.json'), 'utf8'))
  const made = await author.call('/v1/platform/access-policy/drafts', { method: 'POST', body: { policy, changeNote: 'Explicit synthetic provost journey capture policy.' } })
  if (made.status !== 201) throw Error('Could not create the synthetic journey access policy.')
  const { draft } = made.body
  const reviewed = await reviewer.call(`/v1/platform/access-policy/drafts/${draft.id}/review`, { method: 'POST', body: { expectedRevision: draft.revision, rationale: 'Independently reviewed the synthetic journey fixture.' } })
  if (reviewed.status !== 200) throw Error('Could not independently review the synthetic journey access policy.')
  const published = await author.call(`/v1/platform/access-policy/drafts/${draft.id}/publish`, { method: 'POST', body: { expectedRevision: draft.revision } })
  if (published.status !== 200) throw Error('Could not publish the reviewed synthetic journey access policy.')
}
