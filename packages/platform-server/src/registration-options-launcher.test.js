import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// Step 8.27.50: the real scripts/serve-platform.mjs wires the generator into the registration read. Each start has its own data
// directory, the simulated sign-in provider and no .env.local; the recorded calendar is the only setting that differs.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
const BLANK = ['HIGHERED_DATABASE_URL', 'PLATFORM_OIDC_ISSUER', 'PLATFORM_OIDC_AUDIENCE', 'PLATFORM_OIDC_JWKS_URI', 'PLATFORM_OIDC_ROLE_MAP_FILE', 'PLATFORM_OIDC_ROLE_MAP_JSON', 'PLATFORM_OIDC_CLIENT_ID', 'PLATFORM_SESSION_SECRET', 'PLATFORM_OIDC_CLIENT_SECRET']

const withPlatform = async (calendar, run) => {
  const port = await freePort(), dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-regopts-'))
  const env = {
    ...process.env, ...Object.fromEntries(BLANK.map((name) => [name, ''])), PLATFORM_PORT: String(port), PLATFORM_HOST: '127.0.0.1', PLATFORM_DATA_DIR: dataDir,
    PLATFORM_DEV_TOKENS: 'true', PLATFORM_DEMONSTRATION_DATA: 'true', PLATFORM_DEMO_PUBLISH_ACCESS_POLICY: 'true', PLATFORM_OIDC_STUB: 'true',
    PLATFORM_OIDC_REDIRECT_URI: 'http://127.0.0.1:5180/v1/platform/auth/callback', PLATFORM_ORIGINS: 'http://127.0.0.1:5180', HIGHERED_INSTITUTION_POLICY_FILE: '',
    REGISTRATION_CALENDAR_JSON: calendar,
  }
  const child = spawn(process.execPath, ['--import', 'data:text/javascript,process.loadEnvFile=()=>{}', path.join(root, 'scripts', 'serve-platform.mjs')], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', (chunk) => { output += chunk }); child.stderr.on('data', (chunk) => { output += chunk })
  const exited = new Promise((resolve) => child.once('exit', resolve))
  try {
    const end = Date.now() + 40_000
    while (!/^\s+scheduler-demo[^\S\r\n]+\S+[^\S\r\n]+\S+\r?\n/m.test(output)) {
      assert.ok(child.exitCode === null && Date.now() < end, `the platform starts: ${output.replace(/[A-Za-z0-9_-]{24,}/g, '[token]').slice(0, 300)}`)
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    const token = /^\s+student-full\s+\S+\s+(\S+)/m.exec(output)[1]
    const read = async () => (await (await fetch(`http://127.0.0.1:${port}/v1/registration/schedule`, { headers: { authorization: `Bearer ${token}` } })).json()).data
    return await run(read)
  } finally { child.kill('SIGTERM'); await exited; fs.rmSync(dataDir, { recursive: true, force: true }) }
}

const calendar = (rules) => JSON.stringify({ terms: [{ term: '2026-fall', timeZone: 'America/New_York', opens: '2026-11-02T08:00', closes: '2026-12-18T17:00', options: [{ id: 'A', name: 'Mornings', sections: ['2026-fall-AFRCNA0031-01'], rules }] }] })
const LOAD = { id: 'load', level: 'must', kind: 'credits', min: 3, max: 9, label: '3 to 9 credits' }

test('the running platform carries a generated block on the registration read, and says why when it cannot generate', { timeout: 120_000 }, async () => {
  // Rule fields recorded: the generator ran. The demonstration data publishes no course credits, and the platform invents none, so it says so.
  await withPlatform(calendar([LOAD, { id: 'nofri', level: 'nice', kind: 'days-off', days: ['F'], label: 'No Fridays' }]), async (read) => {
    const { registration } = await read()
    assert.equal(registration.options[0].id, 'A', 'the college\'s own option is still served')
    assert.equal(registration.generated.status, 'unavailable')
    assert.equal(registration.generated.reason, 'no_sections', 'no published credits means no option is built, and the read says so')
    assert.equal(registration.generated.proposal, true)
    assert.ok(registration.generated.withoutCredits > 0)
  })
  // No rule fields (only the college's met statement): generation is unavailable because the rule cannot be checked.
  await withPlatform(calendar([{ id: 'x', level: 'must', met: true, label: 'Credits are fine' }]), async (read) => {
    const { registration } = await read()
    assert.equal(registration.generated.status, 'unavailable'); assert.equal(registration.generated.reason, 'unverifiable_rule')
    assert.deepEqual(registration.generated.options, [])
  })
  // Rules without a recorded credit maximum: no limit is invented.
  await withPlatform(calendar([{ id: 'nofri', level: 'nice', kind: 'days-off', days: ['F'], label: 'No Fridays' }]), async (read) => {
    const { registration } = await read()
    assert.equal(registration.generated.status, 'unavailable'); assert.equal(registration.generated.reason, 'no_credit_limit')
  })
  // A rule the parser cannot understand makes generation unavailable and is never guessed.
  await withPlatform(calendar([LOAD, { id: 'odd', level: 'must', kind: 'no-pe-on-monday', label: 'Odd' }]), async (read) => {
    const { registration } = await read()
    assert.equal(registration.generated.reason, 'unverifiable_rule'); assert.deepEqual(registration.generated.ruleIds, ['odd'])
  })
})
